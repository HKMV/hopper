import { keymap, Scroll, Text, View } from "nsgo";
import { Switch, Tabs } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";
import { PanelHeader } from "../shared/PanelHeader";
import { Note } from "../shared/Typography";

export function Settings({ s }: { s: State }) {
  const c = s.colors;
  const close = () => s.navigate(s.tab());
  keymap.bind("escape", close);

  function row(
    field: "theme" | "mode" | "language",
    label: string,
    options: { value: string; label: string; testID: string }[],
  ) {
    return (
      <View
        class="gap-2"
        style={{
          flexDirection: s.phone() ? "column" : "row",
          alignItems: s.phone() ? "stretch" : "center",
          paddingVertical: s.phone() ? 12 : 16,
          borderBottomWidth: 1,
          borderColor: c().line,
        }}
      >
        <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{label}</Text>
        <If when={!s.phone()}><View class="flex-1" /></If>
        <View style={{ width: s.phone() ? "100%" : 328 }}>
          <Tabs
            variant="segmented"
            equal
            accessibilityLabel={label}
            options={options}
            value={s.prefs()[field] || "default"}
            onChange={({ value }) => s.configure({ [field]: value === "default" ? "" : value })}
          />
        </View>
      </View>
    );
  }
  return (
    <View class="flex-1">
      <PanelHeader s={s} title={t("nav.settings")} onClose={close} />
      <Scroll class="flex-1">
        <View style={{ paddingHorizontal: s.phone() ? 16 : 24, paddingBottom: 20 }}>
          <If when={s.data().preferenceError}>
            <Note s={s} text={t("settings.error")} />
          </If>
          {row("theme", t("settings.appearance"), [
            { value: "default", label: t("settings.teal"), testID: "theme-teal" },
            { value: "indigo", label: t("settings.indigo"), testID: "theme-indigo" },
          ])}
          {row("mode", t("settings.mode"), [
            { value: "default", label: t("settings.automatic"), testID: "mode-system" },
            { value: "light", label: t("settings.light"), testID: "mode-light" },
            { value: "dark", label: t("settings.dark"), testID: "mode-dark" },
          ])}
          {row("language", t("settings.language"), [
            { value: "default", label: t("settings.automatic"), testID: "lang-system" },
            { value: "zh-Hans", label: t("settings.chinese"), testID: "lang-zh" },
            { value: "en", label: t("settings.english"), testID: "lang-en" },
          ])}
          <View class="gap-2 pt-4">
            <View class="flex-row items-center gap-2">
              <Text class="flex-1" style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("capture.title")}</Text>
              <If when={s.shortcut() !== "manual"}>
                <Switch
                  testID="hotkey"
                  accessibilityLabel={t("capture.title")}
                  checked={!s.prefs().noShortcut}
                  onChange={({ checked }) => s.configure({ noShortcut: !checked })}
                />
              </If>
            </View>
            <Note s={s} text={t("capture." + s.shortcut())} />
            <If when={s.shortcut() === "ready"}>
              <Note s={s} text={t("capture.browser")} />
            </If>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
