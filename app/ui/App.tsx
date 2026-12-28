import { mount, platform, safeAreaInsets, Text, View } from "nsgo";
import { TitleBar } from "nsgo/base";
import { setAdapt } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { createState } from "./state";
import { Note, Heading } from "./shared/Typography";
import { Desktop, Compact } from "./shell/Workspace";
import { Editor } from "./features/Editor";
import { Settings } from "./features/Settings";

const desktop = platform.os === "windows" || platform.os === "macos" || platform.os === "linux";

function App() {
  setAdapt({ touch: "auto", compact: "auto" });
  const s = createState(),
    c = s.colors,
    inset = safeAreaInsets();
  const home = () => s.page() === "home" && !s.data().failed;
  return (
    <View
      class="flex-1"
      style={{
        paddingTop: inset().top,
        paddingBottom: home() && s.phone() ? 0 : inset().bottom,
        paddingLeft: inset().left,
        paddingRight: inset().right,
      }}
    >
      <If when={desktop && (s.phone() || !home())}>
        <TitleBar
          testID="title-bar"
          class="flex-row items-center justify-center"
          style={{ height: 48, backgroundColor: c().canvas }}
        >
          <Text style={{ fontSize: 13, fontWeight: 600, color: c().muted }}>{t("app.name")}</Text>
        </TitleBar>
      </If>
      <If when={s.data().preferenceError}>
        <Note s={s} text={t("settings.error")} />
      </If>
      <If when={s.notice() && s.notice() !== "report.copied"}>
        <Text class="px-4 py-2" style={{ color: c().warn }}>
          {t(s.notice())}
        </Text>
      </If>
      <If
        when={home()}
        else={
          <View class="flex-1" style={{ padding: s.phone() ? 12 : 20, backgroundColor: c().canvas }}>
            <If
              when={s.data().failed}
              else={
                <If when={s.page() === "edit"} else={<Settings s={s} />}>
                  <Editor s={s} />
                </If>
              }
            >
              <Heading s={s} title={t("storage.error")} />
              <Note s={s} text={t("storage.hint")} />
            </If>
          </View>
        }
      >
        <If when={s.phone()} else={<Desktop s={s} />}>
          <Compact s={s} />
        </If>
      </If>
    </View>
  );
}

mount(App);
