import {
  cleanup,
  effect,
  untracked,
  type YNode,
  Keyboard,
  platform,
  signal,
  Scroll,
  Storage,
  Text,
  View,
} from "nsgo";
import { Button, Checkbox, Input, Select } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { backupResult } from "hopper/native";
import type { State } from "../state";
import { ActionFooter } from "../shared/ActionFooter";
import { PageDialog } from "../shared/PageDialog";
import { ConfirmDialog } from "../shared/ConfirmDialog";
import { HelpNote, Note } from "../shared/Typography";
import { actionStyle } from "../shared/controls";

const profile = "hopper.dav.v1";

// Archive names are UTC timestamps followed by a random nonce. Keep the
// nonce visible when two devices create a backup within the same second.
function stamp(name: string) {
  return `${name.slice(7, 11)}-${name.slice(11, 13)}-${name.slice(13, 15)} ${name.slice(16, 18)}:${name.slice(18, 20)}:${name.slice(20, 22)} UTC · ${name.slice(28, 32)}`;
}

// Install once at the application root. No service is left running after exit.
export function watchBackups(s: State) {
  let alive = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function tick() {
    try {
      if (!s.dataBusy() && !s.data().failed) {
        const result = await s.go.runBackupSchedule();
        if (alive && (result.error || result.policyError))
          s.notice.set(result.error || result.policyError || "");
      }
    } catch {
      if (alive) s.notice.set("backup.localError");
    } finally {
      if (alive) timer = setTimeout(tick, 5 * 60 * 1000);
    }
  }
  cleanup(() => {
    alive = false;
    if (timer !== undefined) clearTimeout(timer);
  });
  void tick();
}

export function Backup(p: { s: State; targetField?: string; locate?: (field: string, y: number) => void }) {
  const { s } = p;
  const c = s.colors;
  const fieldTarget = () => (p.targetField === "user" ? "username" : p.targetField || "");
  const wantsDAV = () => ["password", "endpoint", "username", "dav"].includes(fieldTarget());
  const remote = signal(wantsDAV()),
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
  const changesLimit = signal(0),
    remotePreview = signal(false),
    activeHours = signal("0"),
    last = signal(""),
    safety = signal("");
  const hours = signal("0"),
    keep = signal("0"),
    auto = signal(false);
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
    last.set("");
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
  async function schedule() {
    if (busy() || remote()) return;
    pending.set("schedule");
    error.set("");
    message.set("");
    try {
      const saved = await s.go.setBackupSchedule(Number(hours()), Number(keep()));
      if (!alive) return;
      if (saved.error) {
        error.set(saved.error);
        return;
      }
      activeHours.set(hours());
      const result = await s.go.runBackupSchedule();
      if (!alive) return;
      if (result.name) {
        names.set([result.name, ...names()]);
        last.set(result.last || "");
      }
      if (result.error || result.policyError) {
        error.set(result.error || result.policyError || "");
        return;
      }
      if (result.name) {
        const fresh = await s.go.backupList({ remote: false });
        if (!alive) return;
        if (fresh.error) {
          error.set(fresh.error);
          return;
        }
        names.set(fresh.names || []);
      }
      message.set("backupNext.scheduled");
      auto.set(false);
    } catch {
      if (alive) error.set("backup.localError");
    } finally {
      if (alive) pending.set("");
    }
  }
  function cancelPreview() {
    if (busy()) return;
    if (preview()?.token) void s.go.cancelRestore(preview()!.token!);
    preview.set(null);
  }
  async function run(action: "list" | "create" | "preview" | "restore" | "remove" | "safety", name = "") {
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
        if (removing() === safety()) safety.set(names().find((n) => n.endsWith("-safety.json")) || "");
        message.set("backup.deleted");
        return;
      }
      const result =
        action === "preview" || action === "safety"
          ? await s.go.backupPreview(action === "safety" ? { remote: false } : target(), name)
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
      if (action === "preview" || action === "safety") {
        changesLimit.set(0);
        remotePreview.set(action === "preview" && remote());
        preview.set(result);
        return;
      }
      if (result.policyError) error.set(result.policyError);
      if (action === "list") {
        if (!remote()) {
          safety.set(result.safety || "");
          hours.set(String(result.hours || 0));
          activeHours.set(hours());
          keep.set(String(result.keep || 0));
        }
        last.set(result.last || "");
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
      if (changing) safety.set(result.name || "");
      else last.set(result.last || "");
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
  if (!remote()) void run("list");
  // The desktop search can point to another field without remounting the section.
  // Jump once per search, then leave navigation to the user, including tab changes.
  let requested = "";
  let groupY = 0;
  const positions = new Map<string, number>();
  const nodes = new Map<string, YNode>();
  function jump(key: string) {
    if (!key || requested !== key || !remote()) return;
    const y = positions.get(key);
    if (p.locate && y !== undefined) p.locate(p.targetField || key, groupY + y);
    else if (!p.locate) nodes.get(key)?.focus();
  }
  effect(() => {
    const target = fieldTarget();
    if (target === requested || busy()) return;
    requested = target;
    if (!target) return;
    untracked(() => {
      select(wantsDAV());
      if (target === "schedule") auto.set(true);
      else jump(target);
    });
  });

  function field(key: "endpoint" | "username" | "password", control: typeof user) {
    return (
      <View
        class="gap-1 rounded-lg"
        style={{ backgroundColor: fieldTarget() === key ? c().tint : "transparent" }}
        onLayout={({ bounds }) => {
          positions.set(key, bounds.origin.y);
          jump(key);
        }}
      >
        <Text style={{ color: fieldTarget() === key ? c().accent : c().text, fontSize: 14, fontWeight: 600 }}>
          {t("backup." + key)}
        </Text>
        <Input
          testID={"backup-" + key}
          ref={(node) => {
            if (node) nodes.set(key, node);
            else nodes.delete(key);
          }}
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
          style={{ ...actionStyle(s), flexBasis: 0, flexGrow: 1 }}
          variant={remote() ? "secondary" : "tinted"}
          disabled={busy()}
          onPress={() => select(false)}
        />
        <Button
          testID="backup-dav"
          text={t("backup.remote")}
          style={{ ...actionStyle(s), flexBasis: 0, flexGrow: 1 }}
          variant={remote() ? "tinted" : "secondary"}
          disabled={busy()}
          onPress={() => select(true)}
        />
      </View>
      <HelpNote
        s={s}
        id="backup"
        summary={t("backup.summary")}
        detail={t("backup.scope") + " " + t("backup.privacy")}
      />
      <If when={!!last()}>
        <Text testID="backup-last" style={{ fontSize: 14, fontWeight: 600, color: c().accent }}>
          {t("backupNext.last", { time: last() })}
        </Text>
      </If>
      <If when={!remote() && !!location()}>
        <Note s={s} text={t("backup.location", { path: location() })} />
      </If>
      <If when={!remote() && loaded()}>
        <Button
          testID="backup-automation"
          style={actionStyle(s)}
          variant="secondary"
          text={t("backupNext.schedule", { interval: t("backupNext.interval" + activeHours()) })}
          disabled={busy()}
          onPress={() => auto.set(!auto())}
        />
        <If when={auto()}>
          <View
            class="gap-2 p-3 rounded-xl"
            style={{ backgroundColor: fieldTarget() === "schedule" ? c().tint : c().rail }}
            onLayout={({ bounds }) => p.locate?.("schedule", bounds.origin.y)}
          >
            <HelpNote
              s={s}
              id="backup-auto"
              summary={t("backupNext.autoSummary")}
              detail={t("backupNext.autoHint")}
            />
            <Select
              testID="backup-interval"
              style={{ height: 44, width: "100%" }}
              accessibilityLabel={t("backupNext.interval")}
              value={hours()}
              options={["0", "6", "24", "168"].map((value) => ({
                value,
                label: t("backupNext.interval" + value),
                testID: "backup-hours-" + value,
              }))}
              disabled={busy()}
              onChange={({ value }) => hours.set(value)}
            />
            <If when={hours() !== "0"}>
              <HelpNote
                s={s}
                id="backup-retention"
                summary={t("backupNext.retentionSummary")}
                detail={t("backupNext.retention")}
              />
              <Select
                testID="backup-keep-count"
                style={{ height: 44, width: "100%" }}
                accessibilityLabel={t("backupNext.retentionSummary")}
                value={keep()}
                options={["0", "3", "7", "30"].map((value) => ({
                  value,
                  label: value === "0" ? t("backupNext.all") : t("backupNext.keep", { count: Number(value) }),
                  testID: "backup-keep-" + value,
                }))}
                disabled={busy()}
                onChange={({ value }) => keep.set(value)}
              />
            </If>
            <Button
              testID="backup-set-schedule"
              style={actionStyle(s)}
              variant="tinted"
              text={t("backupNext.save")}
              busy={pending() === "schedule"}
              disabled={busy()}
              onPress={schedule}
            />
          </View>
        </If>
      </If>
      <If when={remote()}>
        <View
          class="gap-3"
          onLayout={({ bounds }) => {
            groupY = bounds.origin.y;
            if (p.locate) jump(fieldTarget());
          }}
        >
          {field("endpoint", endpoint)}
          {field("username", user)}
          {field("password", password)}
        </View>
        <HelpNote
          s={s}
          id="backup-session"
          summary={t("backup.sessionSummary")}
          detail={t("backup.session")}
        />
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
          <HelpNote s={s} id="backup-web" summary={t("backup.webSummary")} detail={t("backup.web")} />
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
        <If when={!!safety() && (!remote() || message() === "backup.restored")}>
          <Button
            testID="backup-rollback"
            text={t("backupNext.rollback")}
            variant="tinted"
            style={actionStyle(s)}
            disabled={busy()}
            onPress={() => run("safety", safety())}
          />
        </If>
        <If when={loaded()}>
          <Text style={{ color: c().text, fontSize: 16, fontWeight: 600 }}>
            {t("backup.count", { count: names().length })}
          </Text>
          <Each of={names().slice(0, limit())} key={(name) => name}>
            {(name, i) => (
              <View class="gap-2 pt-3" style={{ borderTopWidth: 1, borderColor: c().line }}>
                <Text style={{ fontSize: 14, color: c().text }}>
                  {(name().endsWith("-auto.json")
                    ? t("backupNext.auto") + " · "
                    : name().endsWith("-safety.json")
                      ? t("backupNext.safety") + " · "
                      : "") + stamp(name())}
                </Text>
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
            <Button
              style={actionStyle(s)}
              text={t("backup.more")}
              variant="secondary"
              onPress={() => limit.update((n) => n + 6)}
            />
          </If>
        </If>
      </View>
      <If when={!!preview()}>
        <PageDialog
          s={s}
          id="backup-confirmation"
          title={t("backup.restoreTitle")}
          width={540}
          height={536}
          confirm
          close={cancelPreview}
        >
          <View role="alertdialog" class="flex-1 p-4 gap-3" accessibilityLabel={t("backup.restoreTitle")}>
            <Text role="header" style={{ color: c().text, fontSize: 18, fontWeight: 600 }}>
              {t("backup.restoreTitle")}
            </Text>
            <Scroll class="flex-1">
              <View class="gap-3">
                <Note
                  s={s}
                  text={t("backupNext.source", {
                    place: t(remotePreview() ? "backup.remote" : "backup.local"),
                    time: preview()?.created || "",
                  })}
                />
                <View class="gap-2 p-3 rounded-xl" style={{ backgroundColor: c().rail }}>
                  <View class="flex-row gap-1">
                    <View class="flex-1" />
                    <Text style={{ width: 78, textAlign: "right", fontSize: 13, color: c().muted }}>
                      {t("backupNext.before")}
                    </Text>
                    <Text style={{ width: 78, textAlign: "right", fontSize: 13, color: c().muted }}>
                      {t("backupNext.after")}
                    </Text>
                  </View>
                  <Each
                    of={[
                      ["task", preview()?.beforeTasks, preview()?.tasks],
                      ["project", preview()?.beforeProjects, preview()?.projects],
                      ["person", preview()?.beforePeople, preview()?.people],
                    ]}
                    key="index"
                  >
                    {(row) => (
                      <View class="flex-row gap-1">
                        <Text style={{ flexGrow: 1, flexBasis: 0, fontSize: 14, color: c().text }}>
                          {t("backupNext." + row()[0])}
                        </Text>
                        <Text style={{ width: 78, textAlign: "right", fontSize: 14, color: c().muted }}>
                          {String(row()[1] || 0)}
                        </Text>
                        <Text
                          style={{
                            width: 78,
                            textAlign: "right",
                            fontSize: 14,
                            fontWeight: 600,
                            color: c().text,
                          }}
                        >
                          {String(row()[2] || 0)}
                        </Text>
                      </View>
                    )}
                  </Each>
                </View>
                <Text
                  testID="backup-diff"
                  style={{ fontSize: 14, fontWeight: 600, color: preview()?.removed ? c().warn : c().text }}
                >
                  {t("backupNext.summary", {
                    added: preview()?.added || 0,
                    changed: preview()?.changed || 0,
                    removed: preview()?.removed || 0,
                  })}
                </Text>
                <Note s={s} text={t("backupNext.warning")} />
                <If when={!!preview()?.changes?.length}>
                  <Button
                    testID="backup-show-diff"
                    disabled={busy()}
                    style={actionStyle(s)}
                    variant="secondary"
                    text={t(changesLimit() ? "backupNext.hide" : "backupNext.details", {
                      count: preview()?.changes?.length || 0,
                    })}
                    onPress={() => changesLimit.set(changesLimit() ? 0 : 30)}
                  />
                  <Each of={(preview()?.changes || []).slice(0, changesLimit())} key="index">
                    {(item, i) => (
                      <Text
                        testID={"backup-change-" + i()}
                        style={{
                          fontSize: 14,
                          lineHeight: 20,
                          color: item().action === "remove" ? c().warn : c().text,
                        }}
                      >
                        {t("backupNext." + item().action) +
                          " · " +
                          t("backupNext." + item().kind) +
                          "  " +
                          item().label}
                      </Text>
                    )}
                  </Each>
                  <If when={changesLimit() > 0 && changesLimit() < (preview()?.changes?.length || 0)}>
                    <Button
                      testID="backup-more-diff"
                      style={actionStyle(s)}
                      variant="secondary"
                      text={t("backup.more")}
                      onPress={() => changesLimit.update((n) => n + 30)}
                    />
                  </If>
                </If>
              </View>
            </Scroll>
            <ActionFooter
              s={s}
              inline
              equal
              secondary={{
                id: "backup-cancel",
                text: t("common.cancel"),
                variant: "outline",
                press: cancelPreview,
              }}
              primary={{
                id: "backup-confirm",
                text: t("backup.restore"),
                variant: "danger",
                busy: busy(),
                press: () => run("restore"),
              }}
            />
          </View>
        </PageDialog>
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
