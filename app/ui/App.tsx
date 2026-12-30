import { Directory } from "./features/Directory";
import { computed, signal, mount, platform, untracked, windowSize, safeAreaInsets, Text, View } from "nsgo";
import { Dialog, TitleBar } from "nsgo/base";
import { Icon, setAdapt } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { Workspace } from "hopper/native";
import { createState } from "./state";
import { Note, Heading } from "./shared/Typography";
import { Desktop, Compact } from "./shell/Workspace";
import { Editor } from "./features/Editor";
import { Settings } from "./features/Settings";

const desktop = platform.os === "windows" || platform.os === "macos" || platform.os === "linux";

function App() {
  const go = new Workspace();
  const ready = signal(false);
  go.load().then(() => ready.set(true));
  return <If when={ready()}><Content go={go} /></If>;
}

function Content(props: { go: Workspace }) {
  setAdapt({ touch: "auto", compact: "auto" });
  const s = createState(props.go),
    c = s.colors,
    inset = safeAreaInsets();
  const popup = () => s.page() !== "home" && !s.data().failed;
  // nsgo remounts the dialog subtree if its animation changes. Choose once
  // per opening so changing motion preferences keeps the active form intact.
  const dialogEffect = computed<"none" | "fade">(() => {
    const page = s.page();
    return untracked(() => (s.reduced() || (page === "edit" && s.instantEditor()) ? "none" : "fade"));
  });
  const directory = () => s.page() === "project" || s.page() === "person";
  const settings = () => s.page() === "settings";
  const title = () =>
    t(s.page() === "project" ? "directory.projects" : s.page() === "person" ? "directory.people" : settings() ? "nav.settings" : s.capture() ? "capture.title" : s.selected() ? "editor.edit" : "editor.new");
  const width = () => {
    if (s.phone()) return windowSize().width;
    const panel = settings() ? (s.aiSetup() ? 684 : 816) : directory() ? 684 : 1016;
    return Math.min(windowSize().width - 48, panel);
  };
  const height = () => {
    if (s.phone()) return windowSize().height;
    if (s.studio() || s.splitPage()) return Math.min(792, windowSize().height - 64);
    const settingsHeight = s.aiSetup() ? 730 : 546;
    return Math.min(windowSize().height - 64, directory() ? 620 : settings() ? settingsHeight : 674);
  };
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
        <If when={s.phone()} else={<Desktop s={s} />}>
          <Compact s={s} showLogo={!desktop} />
        </If>
      </If>
      <If when={popup()}>
        <Dialog
          open
          animation={dialogEffect()}
          testID={directory() ? "directory-dialog" : settings() ? "settings-dialog" : s.capture() ? "capture-dialog" : "editor-dialog"}
          accessibilityLabel={title()}
          onOpenChange={({ open, reason }) => {
            if (open) return;
            if (s.page() === "edit") {
              if (reason === "cancel") s.closeEditor.request?.();
            } else if (s.aiSetup()) s.aiSetup.set(false);
            else if (settings() || reason === "cancel") s.navigate(s.tab());
          }}
          backdropStyle={{ backgroundColor: "#0C222D65" }}
          style={{
            width: width(),
            height: height(),
            marginLeft: (windowSize().width - width()) / 2,
            marginTop: (windowSize().height - height()) / 2,
            overflow: "hidden",
            paddingTop: s.phone() ? inset().top + (desktop ? 48 : 0) : 0,
            paddingBottom: s.phone() ? inset().bottom : 0,
            paddingLeft: s.phone() ? inset().left : 0,
            paddingRight: s.phone() ? inset().right : 0,
            backgroundColor: c().surface,
            borderRadius: s.phone() ? 0 : 20,
          }}
        >
          <If when={directory()} else={
            <If when={settings()} else={<Editor s={s} />}>
              <Settings s={s} />
            </If>
          }>
            <Directory s={s} kind={s.page() === "project" ? "project" : "person"} />
          </If>
        </Dialog>
      </If>
    </View>
  );
}

mount(App);
