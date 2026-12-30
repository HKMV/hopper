import { cleanup, Keyboard, platform, signal, Storage, Text, View } from "nsgo";
import { Button, Checkbox, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { backupResult } from "hopper/native";
import type { State } from "../state";
import { ActionFooter, sharedRowAction } from "../shared/ActionFooter";
import { ConfirmDialog } from "../shared/ConfirmDialog";
import { Note } from "../shared/Typography";

const profile = "hopper.dav.v1";

// Archive names are UTC timestamps followed by a random nonce. Keep the
// nonce visible when two devices create a backup within the same second.
function stamp(name: string) {
  return `${name.slice(7, 11)}-${name.slice(11, 13)}-${name.slice(13, 15)} ${name.slice(16, 18)}:${name.slice(18, 20)}:${name.slice(20, 22)} UTC · ${name.slice(28, 32)}`;
}

export function Backup({ s }: { s: State }) {
  const c = s.colors;
  const remote = signal(false),
    endpoint = signal(""),
    user = signal(""),
    password = signal("");
  const location = signal(""),
    allowHTTP = signal(false),
    savedName = signal("");
  const names = signal<string[]>([]),
    limit = signal(6),
    loaded = signal(false);
  const message = signal(""),
    error = signal(""),
    pending = signal("");
  const preview = signal<backupResult | null>(null),
    removing = signal("");
  let alive = true,
    touched = false;
  const busy = () => !!pending();
  const target = () =>
    remote()
      ? {
          remote: true,
          allowHTTP: allowHTTP(),
          endpoint: endpoint().trim(),
          username: user().trim(),
          password: password(),
        }
      : { remote: false };
  cleanup(() => {
    alive = false;
    if (preview()?.token && pending() !== "restore") void s.go.cancelRestore(preview()!.token!);
  });

  function reset() {
    names.set([]);
    loaded.set(false);
    limit.set(6);
    error.set("");
    message.set("");
  }
  function select(value: boolean) {
    if (busy() || remote() === value) return;
    reset();
    remote.set(value);
    if (!value) {
      password.set("");
      void run("list");
    }
  }
  async function remember() {
    try {
      await Storage.setItem(profile, JSON.stringify([endpoint().trim(), user().trim()]));
    } catch {
      if (alive) error.set("settings.error");
    }
  }
  async function run(action: "list" | "create" | "preview" | "restore" | "remove", name = "") {
    if (busy()) return;
    if (action !== "list") Keyboard.dismiss();
    pending.set(action);
    error.set("");
    message.set("");
    const changing = action === "restore";
    if (changing) s.dataBusy.set(true);
    try {
      if (action === "remove") {
        const problem = await s.go.backupRemove(removing());
        if (!alive) return;
        if (problem) {
          error.set(problem);
          return;
        }
        names.set(names().filter((n) => n !== removing()));
        message.set("backup.deleted");
        return;
      }
      const result =
        action === "preview"
          ? await s.go.backupPreview(target(), name)
          : action === "restore"
            ? await s.go.backupRestore(preview()?.token || "")
            : action === "create"
              ? await s.go.backupCreate(target())
              : await s.go.backupList(target());
      if (changing && !result.error) s.restored();
      if (!alive) {
        if (result.token) void s.go.cancelRestore(result.token);
        return;
      }
      if (result.error) {
        error.set(result.error);
        return;
      }
      if (action === "preview") {
        preview.set(result);
        return;
      }
      if (action === "list") {
        names.set(result.names || []);
        location.set(result.location || "");
        loaded.set(true);
        if (remote()) {
          message.set("backup.connected");
          await remember();
        }
        return;
      }
      if (!changing || !remote()) names.set([result.name || "", ...names()]);
      savedName.set(result.name || "");
      message.set(changing ? "backup.restored" : "backup.saved");
    } catch {
      if (alive) error.set(remote() ? "backup.connection" : "backup.localError");
    } finally {
      if (changing) s.dataBusy.set(false);
      if (alive) {
        if (changing) preview.set(null);
        if (action === "remove") removing.set("");
        pending.set("");
      }
    }
  }
  async function initialize() {
    try {
      const saved = JSON.parse((await Storage.getItem(profile)) || "[]");
      if (
        alive &&
        !touched &&
        Array.isArray(saved) &&
        saved.length === 2 &&
        saved.every((x) => typeof x === "string")
      ) {
        endpoint.set(saved[0]);
        user.set(saved[1]);
      }
    } catch {
      if (alive) error.set("settings.error");
    }
  }
  void initialize();
  void run("list");

  function field(key: "endpoint" | "username" | "password", control: typeof user) {
    return (
      <View class="gap-1">
        <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("backup." + key)}</Text>
        <Input
          testID={"backup-" + key}
          accessibilityLabel={t("backup." + key)}
          value={control()}
          autoCapitalize={1}
          autoCorrect={false}
          autoComplete={1}
          masked={key === "password"}
          placeholder={key === "endpoint" ? t("backup.example") : undefined}
          style={{ height: 44 }}
          disabled={busy()}
          onChange={({ value }) => {
            touched = true;
            reset();
            control.set(value);
            if (key !== "password") password.set("");
            if (key === "endpoint") allowHTTP.set(false);
          }}
        />
      </View>
    );
  }
  return (
    <View class="gap-3 py-2" testID="backup-settings">
      <View class="flex-row gap-2">
        <Button
          testID="backup-local"
          text={t("backup.local")}
          style={sharedRowAction}
          variant={remote() ? "secondary" : "tinted"}
          disabled={busy()}
          onPress={() => select(false)}
        />
        <Button
          testID="backup-dav"
          text={t("backup.remote")}
          style={sharedRowAction}
          variant={remote() ? "tinted" : "secondary"}
          disabled={busy()}
          onPress={() => select(true)}
        />
      </View>
      <Note s={s} text={t("backup.scope")} />
      <Note s={s} text={t("backup.privacy")} />
      <If when={!remote() && !!location()}>
        <Note s={s} text={t("backup.location", { path: location() })} />
      </If>
      <If when={remote()}>
        <View class="gap-3">
          {field("endpoint", endpoint)}
          {field("username", user)}
          {field("password", password)}
        </View>
        <Note s={s} text={t("backup.session")} />
        <View>
          <If when={endpoint().trim().toLowerCase().startsWith("http://")}>
            <Checkbox
              testID="backup-http"
              checked={allowHTTP()}
              text={t("backup.http")}
              disabled={busy()}
              onChange={({ checked }) => {
                reset();
                allowHTTP.set(checked);
              }}
            />
          </If>
        </View>
        <If when={platform.os === "web"}>
          <Note s={s} text={t("backup.web")} />
        </If>
      </If>
      <If when={s.phone() && remote()}>
        <Button
          testID="backup-connect"
          text={t("backup.connect")}
          variant="secondary"
          style={{ height: 48 }}
          busy={pending() === "list"}
          disabled={busy() || !endpoint().trim()}
          onPress={() => run("list")}
        />
      </If>
      <ActionFooter
        s={s}
        inline
        equal
        secondary={
          remote() && s.phone()
            ? undefined
            : {
                id: remote() ? "backup-connect" : "backup-refresh",
                text: t(remote() ? "backup.connect" : "backup.refresh"),
                busy: pending() === "list",
                disabled: busy() || (remote() && !endpoint().trim()),
                press: () => run("list"),
              }
        }
        primary={{
          id: "backup-create",
          text: t(remote() ? "backup.upload" : "backup.create"),
          busy: pending() === "create",
          disabled: busy() || !loaded(),
          press: () => run("create"),
        }}
      />
      <View class="gap-3">
        <If when={!!error() || !!message()}>
          <Text
            testID="backup-status"
            role="alert"
            style={{ color: error() ? c().warn : c().accent, fontSize: 14, lineHeight: 20 }}
          >
            {t(error() || message(), { name: savedName() })}
          </Text>
        </If>
        <If when={loaded()}>
          <Text style={{ color: c().text, fontSize: 16, fontWeight: 600 }}>
            {t("backup.count", { count: names().length })}
          </Text>
          <Each of={names().slice(0, limit())} key={(name) => name}>
            {(name, i) => (
              <View class="gap-2 pt-3" style={{ borderTopWidth: 1, borderColor: c().line }}>
                <Text style={{ fontSize: 14, color: c().text }}>{stamp(name())}</Text>
                <ActionFooter
                  s={s}
                  inline
                  equal
                  secondary={
                    !remote()
                      ? {
                          id: "backup-remove-" + i(),
                          text: t("backup.remove"),
                          disabled: busy(),
                          press: () => removing.set(name()),
                        }
                      : undefined
                  }
                  primary={{
                    id: "backup-restore-" + i(),
                    text: t("backup.preview"),
                    variant: "tinted",
                    disabled: busy(),
                    press: () => run("preview", name()),
                  }}
                />
              </View>
            )}
          </Each>
          <If when={names().length > limit()}>
            <Button text={t("backup.more")} variant="secondary" onPress={() => limit.update((n) => n + 6)} />
          </If>
        </If>
      </View>
      <If when={!!preview()}>
        <ConfirmDialog
          s={s}
          id="backup-confirmation"
          title={t("backup.restoreTitle")}
          busy={busy()}
          description={t("backup.restoreHint", {
            time: preview()?.created || "",
            tasks: preview()?.tasks || 0,
            projects: preview()?.projects || 0,
            people: preview()?.people || 0,
          })}
          cancelID="backup-cancel"
          cancel={() => {
            if (preview()?.token) void s.go.cancelRestore(preview()!.token!);
            preview.set(null);
          }}
          confirmID="backup-confirm"
          confirmText={t("backup.restore")}
          confirm={() => run("restore")}
        />
      </If>
      <If when={!!removing()}>
        <ConfirmDialog
          s={s}
          id="backup-delete"
          title={t("backup.deleteTitle")}
          busy={busy()}
          description={t("backup.deleteHint", { name: stamp(removing()) })}
          cancelID="backup-keep"
          cancel={() => removing.set("")}
          confirmID="backup-delete-confirm"
          confirmText={t("backup.remove")}
          confirm={() => run("remove")}
        />
      </If>
    </View>
  );
}
