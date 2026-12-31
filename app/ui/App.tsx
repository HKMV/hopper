import { watchUpdates } from "./features/settings/About";
import { CloseDialog } from "./shell/CloseDialog";
import { Finder } from "./shell/Finder";
import { watchBackups } from "./features/settings/backupSchedule";
import { Directory } from "./features/directory/Directory";
import { effect, signal, mount, platform, safeAreaInsets, Text, View } from "nsgo";
import { PageDialog } from "./shared/dialogs/PageDialog";
import { TitleBar } from "nsgo/base";
import { Icon, setAdapt, Toasts } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { Workspace } from "hopper/native";
import { createState } from "./state/workspace";
import { Note, Heading } from "./shared/Typography";
import { Desktop, Compact } from "./shell/Workspace";
import { CaptureForm } from "./features/editor/CaptureForm";
import { Editor } from "./features/editor/Editor";
import { Settings } from "./features/settings/Settings";

const desktop = platform.os === "windows" || platform.os === "macos" || platform.os === "linux";

function App() {
  const go = new Workspace();
  const ready = signal(false);
  go.load().then(() => ready.set(true));
  return (
    <If when={ready()}>
      <Content go={go} />
    </If>
  );
}

function Content(props: { go: Workspace }) {
  setAdapt({ touch: "auto", compact: "auto" });
  const s = createState(props.go),
    c = s.colors,
    inset = safeAreaInsets();
  if (desktop) {
    effect(() =>
      s.go.updateTray(s.prefs().logo || "", t("app.name"), t("windowClose.show"), t("windowClose.exit")),
    );
  }
  watchBackups(s);
  watchUpdates(s);
  const popup = () => s.page() !== "home" && !s.data().failed;
  const settings = () => s.page() === "settings";
  // Leave the bottom of the compact pool clear for quick capture. Keep the
  // same toast host across editor saves, since changing placement remounts it.
  const bottomFeedback = () => s.phone() && s.tab() !== 0;
  // Changing navigation shells remounts Home. Keep the owner of an open
  // action alive until it closes. Its form still adapts to the live width.
  const compactShell = signal(s.phone());
  effect(() => {
    if (!s.assigning() && (popup() || !s.panelOpen())) compactShell.set(s.phone());
  });
  return (
    <View
      class="flex-1"
      style={{
        paddingTop: inset().top,
        paddingBottom: !s.data().failed && s.phone() ? 0 : inset().bottom,
        paddingLeft: inset().left,
        paddingRight: inset().right,
      }}
    >
      <If when={desktop && (s.phone() || s.data().failed)}>
        <TitleBar
          testID="title-bar"
          class="flex-row items-center justify-center gap-2"
          style={{ height: 48, backgroundColor: c().canvas }}
        >
          <Icon name={s.logo()} size={21} />
          <Text style={{ fontSize: 13, fontWeight: 600, color: c().muted }}>{t("app.name")}</Text>
        </TitleBar>
      </If>
      <If when={s.data().preferenceError && !popup()}>
        <Note s={s} text={t("settings.error")} />
      </If>
      <If when={!popup() && s.notice()}>
        <Text class="px-4 py-2" style={{ color: c().warn }}>
          {t(s.notice())}
        </Text>
      </If>
      <If
        when={!s.data().failed}
        else={
          <View class="flex-1 p-5" style={{ backgroundColor: c().canvas }}>
            <Heading s={s} title={t("storage.error")} />
            <Note s={s} text={t("storage.hint")} />
          </View>
        }
      >
        <If when={compactShell()} else={<Desktop s={s} />}>
          <Compact s={s} showLogo={!desktop} />
        </If>
      </If>
      <If when={s.page() === "home" || s.page() === "edit"}>
        <Toasts
          testID="work-feedback"
          ref={s.toasts.set}
          placement={bottomFeedback() ? "bottom" : "top"}
          inset={bottomFeedback() ? 128 : s.phone() ? 52 : 40}
          closeAccessibilityLabel={t("common.close")}
        />
      </If>
      <If when={s.finder()}>
        <Finder s={s} />
      </If>
      <If when={popup()}>
        <If
          when={s.page() === "edit"}
          else={
            <PageDialog
              s={s}
              id={settings() ? "settings-dialog" : "directory-dialog"}
              title={t(
                settings()
                  ? "nav.settings"
                  : s.page() === "project"
                    ? "directory.projects"
                    : "directory.people",
              )}
              width={settings() ? 816 : 684}
              height={settings() ? 646 : 620}
              instant={s.instantSettings()}
              close={() => (settings() ? s.backSettings() : s.closeDirectory.request?.())}
            >
              <If
                when={settings()}
                else={<Directory s={s} kind={s.page() === "project" ? "project" : "person"} />}
              >
                <Settings s={s} />
              </If>
            </PageDialog>
          }
        >
          <Editor s={s} />
        </If>
      </If>
      <If when={s.go.captureRequest().active}>
        <CaptureForm s={s} />
      </If>
      <If when={s.go.closeRequested()}>
        <CloseDialog s={s} />
      </If>
    </View>
  );
}

mount(App);
