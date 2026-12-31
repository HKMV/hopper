import { appInfo, computed, effect, openUrl, platform, Text, View } from "nsgo";
import { Button, FormRow, FormSection, Icon, Switch } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { State } from "../../state/workspace";
import { Note } from "../../shared/Typography";
import { actionStyle } from "../../shared/controls";

const repository = "https://github.com/HKMV/hopper";

// Keep the reminder out of editors and modal workflows. Visiting About also counts as seeing it.
export function watchUpdates(s: State) {
  if (s.data().failed) return;
  s.go.startUpdates();
  let shown = false;
  effect(() => {
    const u = s.go.updateStatus();
    if (shown || !u.background || (!u.version && u.phase !== "reload")) return;
    if (s.page() === "settings" && s.settingsGroup() === "aboutTab") shown = true;
    const host = s.toasts();
    if (!host || s.page() !== "home" || s.finder() || s.panelOpen() || s.assigning() || s.dataBusy()) return;
    shown = true;
    void host.show({
      id: "update",
      type: "info",
      duration: 10000,
      title: u.version ? t("updates.available", { version: u.version }) : t("updates.reload"),
      action: t("updates.view"),
      onAction: () => {
        host.dismiss("update");
        s.openSettings(false, "aboutTab");
      },
    });
  });
}

export function About(p: { s: State; targetField: string; locate: (field: string, y: number) => void }) {
  const s = p.s,
    c = s.colors;
  const version = appInfo().version;
  const u = computed(() => s.go.updateStatus());
  const phase = () => u().phase || "idle";
  const android = platform.os === "android";
  const highlighted = (field: string) => (p.targetField === field ? c().tint : "transparent");
  const busy = () => ["checking", "installing", "downloading"].includes(phase());
  const ready = () => ["scheduled", "ready", "installError"].includes(phase());
  async function visit(path: string) {
    try {
      if (await openUrl(repository + path)) return;
    } catch {}
    s.notice.set("updates.linkError");
  }
  async function preference(startup: boolean, auto: boolean) {
    if (s.dataBusy()) return;
    s.dataBusy.set(true);
    try {
      if (!(await s.go.configureUpdates(startup, auto))) s.notice.set("settings.error");
    } finally {
      s.dataBusy.set(false);
    }
  }
  function act() {
    if (ready()) s.go.installUpdate();
    else if (phase() === "available" || phase() === "reload") s.go.downloadUpdate();
    else if (phase() === "manual") void visit("/releases/latest");
    else s.go.checkUpdates();
  }
  function button() {
    if (ready()) return t(android ? "updates.install" : "updates.restart");
    if (phase() === "reload") return t("updates.refresh");
    if (phase() === "manual") return t("updates.get");
    if (phase() === "available") return t("updates.download");
    return t("updates.check");
  }
  function line() {
    if (phase() === "downloading") return t("updates.downloading", { percent: u().percent });
    if (phase() === "available" || phase() === "manual")
      return t("updates.available", { version: u().version || "" });
    return t("updates." + phase());
  }
  return (
    <View class="gap-3">
      <View
        class="flex-row items-center gap-3 py-3"
        style={{ backgroundColor: highlighted("version") }}
        onLayout={({ bounds }) => p.locate("version", bounds.origin.y)}
      >
        <Icon name={s.logo()} size={52} />
        <View class="flex-1 gap-1">
          <View class="flex-row items-center gap-2">
            <Text style={{ fontSize: 21, fontWeight: 700, color: c().text }}>Hopper</Text>
            <Text style={{ fontSize: 13, fontWeight: 600, color: c().accent }}>
              {version ? "v" + version : t("updates.dev")}
            </Text>
          </View>
          <Note s={s} text={t("desk.about")} />
        </View>
      </View>
      <View
        class="rounded-xl border px-4"
        style={{
          backgroundColor: c().surface,
          borderColor: p.targetField === "updates" ? c().accent : c().line,
        }}
        onLayout={({ bounds }) => p.locate("updates", bounds.origin.y)}
      >
        <View
          class="gap-3 py-4"
          style={{
            flexDirection: s.phone() ? "column" : "row",
            alignItems: s.phone() ? "stretch" : "center",
          }}
        >
          <View class="gap-1" style={{ flexGrow: 1, flexShrink: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: 600, color: c().text }}>{t("updates.title")}</Text>
            <Text
              testID={"update-" + phase()}
              style={{ fontSize: 13, color: phase().endsWith("Error") ? c().warn : c().muted }}
            >
              {line()}
            </Text>
          </View>
          <Button
            testID="update-action"
            style={actionStyle(s)}
            busy={busy()}
            disabled={busy() || s.dataBusy()}
            text={button()}
            onPress={act}
          />
        </View>
        <View class="flex-row items-center gap-3 py-3" style={{ borderTopWidth: 1, borderColor: c().line }}>
          <Text class="flex-1" style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>
            {t("updates.startup")}
          </Text>
          <Switch
            testID="update-startup"
            accessibilityLabel={t("updates.startup")}
            checked={!!u().startup}
            disabled={s.dataBusy()}
            onChange={({ checked }) => preference(checked, false)}
          />
        </View>
        <If
          when={u().canInstall}
          else={
            <View class="pb-3">
              <Note s={s} text={t(platform.os === "web" ? "updates.browser" : "updates.external")} />
            </View>
          }
        >
          <View class="flex-row items-center gap-3 py-3" style={{ borderTopWidth: 1, borderColor: c().line }}>
            <View class="flex-1 gap-1">
              <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("updates.auto")}</Text>
              <Note s={s} text={t(android ? "updates.android" : "updates.desktop")} />
            </View>
            <Switch
              testID="update-auto"
              accessibilityLabel={t("updates.auto")}
              checked={!!u().automatic}
              disabled={s.dataBusy() || !u().startup}
              onChange={({ checked }) => preference(true, checked)}
            />
          </View>
        </If>
      </View>
      <View class="gap-2 pt-1" onLayout={({ bounds }) => p.locate("github", bounds.origin.y)}>
        <Text style={{ fontSize: 14, fontWeight: 600, color: c().muted }}>{t("updates.github")}</Text>
        <FormSection cardStyle={{ backgroundColor: p.targetField === "github" ? c().tint : c().surface }}>
          <FormRow
            testID="about-repo"
            icon="code"
            title="HKMV/hopper"
            minHeight={48}
            onPress={() => void visit("")}
          />
          <FormRow
            testID="about-releases"
            icon="download"
            title={t("updates.releases")}
            minHeight={48}
            onPress={() => void visit("/releases")}
          />
          <FormRow
            testID="about-issues"
            icon="circle-alert"
            title={t("updates.issues")}
            minHeight={48}
            onPress={() => void visit("/issues")}
          />
        </FormSection>
      </View>
    </View>
  );
}
