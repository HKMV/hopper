import { Button as ActionButton } from "nsgo/ui";
import { AISettings } from "./AISettings";
import { Button } from "nsgo/base";
import { keymap, Scroll, Text, View } from "nsgo";
import { Icon, Switch, Tabs } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";
import { PanelHeader } from "../shared/PanelHeader";
import { Note } from "../shared/Typography";

export function Settings({ s }: { s: State }) {
  const c = s.colors;
  const close = () => s.aiSetup() ? s.aiSetup.set(false) : s.navigate(s.tab());
  keymap.bind("escape", close);

  const rowStyle = () => ({
    flexDirection: s.phone() ? "column" as const : "row" as const,
    alignItems: s.phone() ? "stretch" as const : "center" as const,
    paddingVertical: s.phone() ? 12 : 16,
    borderBottomWidth: 1,
    borderColor: c().line,
  });
  const logos = ["teal", "indigo", "coral", "violet", "graphite"];
  function logoOption(key: string) {
    const value = key === "teal" ? "" : key;
    const name = value ? "hopper-" + value : "hopper";
    const active = () => s.logo() === name;
    return (
      <Button
        class="flex-1 items-center justify-center gap-1"
        testID={"logo-" + key}
        accessibilityLabel={t("settings." + key)}
        selected={active()}
        style={{
          height: 68, borderRadius: 10, borderWidth: 1,
          borderColor: active() ? c().accent : c().line,
          backgroundColor: active() ? c().tint : "transparent",
        }}
        onPress={() => s.configure({ logo: value })}
      >
        <Icon name={name} size={32} />
        <Text style={{ width: "100%", textAlign: "center", fontSize: s.phone() ? 11 : 12, color: active() ? c().accent : c().text }}>{t("settings." + key)}</Text>
      </Button>
    );
  }

  function row(
    field: "theme" | "mode" | "language",
    label: string,
    options: { value: string; label: string; testID: string }[],
  ) {
    return (
      <View class="gap-2" style={rowStyle()}>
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
      <If when={s.aiSetup()} else={
        <View class="flex-1">
        <PanelHeader s={s} title={t("nav.settings")} onClose={close} />
      <Scroll class="flex-1">
        <View style={{ padding: s.phone() ? 10 : 18, backgroundColor: c().canvas }}>
          <View class="rounded-xl" style={{ paddingHorizontal: s.phone() ? 12 : 18, paddingBottom: 16, backgroundColor: c().surface }}>
          <If when={s.data().preferenceError}>
            <Note s={s} text={t("settings.error")} />
          </If>
          <View class="flex-row items-center gap-2" style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: c().line }}>
            <View class="flex-1 gap-1">
              <Text style={{ color: c().text, fontWeight: 600, fontSize: 14 }}>{t("aiSettings.title")}</Text>
              <Note s={s} text={s.go.aiSettings().enabled ? s.go.aiSettings().model || t("ai.model") : t("studio.off")} />
            </View>
            <ActionButton testID="open-ai" variant="tinted" text={t("studio.configure")} onPress={() => s.aiSetup.set(true)} />
          </View>
          {row("theme", t("settings.appearance"), [
            { value: "default", label: t("settings.teal"), testID: "theme-teal" },
            { value: "indigo", label: t("settings.indigo"), testID: "theme-indigo" },
          ])}
          <View class="gap-2" style={rowStyle()}>
            <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("settings.logo")}</Text>
            <If when={!s.phone()}><View class="flex-1" /></If>
            <View class="flex-row gap-1" style={{ width: s.phone() ? "100%" : 328 }}>
              {logos.map(logoOption)}
            </View>
          </View>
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
          <If when={!s.phone()}>
            <View class="gap-2" style={rowStyle()}>
              <Text class="flex-1" style={{color:c().text,fontSize:14,fontWeight:600}}>{t("inbox.density")}</Text>
              <View style={{width:328}}>
                <Tabs variant="segmented" equal accessibilityLabel={t("inbox.density")} value={s.density()}
                  options={["comfortable","compact"].map(value => ({value,label:t("inbox."+value),testID:"density-"+value}))}
                  onChange={({value})=>s.setDensity(value)} />
              </View>
            </View>
          </If>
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
        </View>
      </Scroll>
        </View>
      }>
        <AISettings s={s} close={() => s.aiSetup.set(false)} />
      </If>
    </View>
  );
}
