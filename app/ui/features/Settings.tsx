import { fadeOnChange } from "../shared/motion";
import { AISettings } from "./AISettings";
import { Button } from "nsgo/base";
import { keymap, platform, reduceMotion, Scroll, Text, View, type YNode } from "nsgo";
import { Icon, Switch, Tabs } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";
import { PanelHeader } from "../shared/PanelHeader";
import { Note } from "../shared/Typography";

export function Settings({ s }: { s: State }) {
  const c = s.colors;
  const group = s.settingsGroup;
  const opacity = fadeOnChange(s, group);
  let scroll: YNode | undefined;
  const close = () => (s.aiSetup() ? s.aiSetup.set(false) : s.navigate(s.tab()));
  keymap.bind("escape", close);

  const sections = [
    { key: "appearance", icon: "palette" },
    { key: "interaction", icon: "sliders-horizontal" },
    { key: "captureTab", icon: "clipboard-list" },
    { key: "aiTab", icon: "sparkles" },
  ];
  function sectionLink({ key, icon }: (typeof sections)[number]) {
    const ai = key === "aiTab";
    const active = () => group() === key;
    const color = () => (active() ? c().accent : c().muted);
    return (
      <Button
        testID={ai ? "open-ai" : "settings-" + key}
        accessibilityLabel={t(ai ? "aiSettings.title" : "settings." + key)}
        selected={active()}
        class="items-center rounded-lg active:opacity-75"
        style={{
          backgroundColor: active() ? c().tint : "transparent",
          flexDirection: s.phone() ? "column" : "row",
          flexGrow: s.phone() ? 1 : 0,
          flexBasis: s.phone() ? 0 : "auto",
          gap: s.phone() ? 4 : 10,
          paddingHorizontal: s.phone() ? 0 : 12,
          minHeight: s.phone() ? 56 : 46,
          justifyContent: s.phone() ? "center" : "flex-start",
        }}
        onPress={() => {
          if (ai) s.aiSetup.set(true);
          else {
            group.set(key);
            scroll?.scrollTo({ y: 0, animated: false });
          }
        }}
      >
        <Icon name={icon} color={color()} size={17} />
        <Text
          style={{
            color: active() ? c().accent : c().text,
            fontWeight: active() ? 700 : 500,
            fontSize: s.phone() ? 12 : 14,
          }}
        >
          {t(ai && !s.phone() ? "aiSettings.title" : "settings." + key)}
        </Text>
        <If when={ai && !s.phone()}>
          <View class="flex-1" />
          <Icon name="chevron-right" color={c().muted} size={15} />
        </If>
      </Button>
    );
  }
  const rowStyle = () => ({
    flexDirection: s.phone() ? ("column" as const) : ("row" as const),
    alignItems: s.phone() ? ("stretch" as const) : ("center" as const),
    paddingVertical: s.phone() ? 12 : 18,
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
          height: 76,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: active() ? c().accent : c().line,
          backgroundColor: active() ? c().tint : "transparent",
        }}
        onPress={() => s.configure({ logo: value })}
      >
        <Icon name={name} size={32} />
        <Text
          style={{
            width: "100%",
            textAlign: "center",
            fontSize: s.phone() ? 11 : 12,
            numberOfLines: 1,
            color: active() ? c().accent : c().text,
          }}
        >
          {t("settings." + key)}
        </Text>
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
        <If when={!s.phone()}>
          <View class="flex-1" />
        </If>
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
  function display() {
    return (
      <View testID="display-options">
        {row("theme", t("settings.accent"), [
          { value: "default", label: t("settings.teal"), testID: "theme-teal" },
          { value: "indigo", label: t("settings.indigo"), testID: "theme-indigo" },
        ])}
        <View class="gap-2" style={rowStyle()}>
          <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("settings.logo")}</Text>
          <If when={!s.phone()}>
            <View class="flex-1" />
          </If>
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
      </View>
    );
  }

  function interaction() {
    const modifier = () => t(platform.os === "macos" ? "settings.command" : "settings.modifier");
    return (
      <View testID="interaction-options">
        <View class="gap-2" style={rowStyle()}>
          <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("inbox.density")}</Text>
          <If when={!s.phone()}>
            <View class="flex-1" />
          </If>
          <View style={{ width: s.phone() ? "100%" : 328 }}>
            <Tabs
              variant="segmented"
              equal
              accessibilityLabel={t("inbox.density")}
              value={s.density()}
              options={["comfortable", "compact"].map((value) => ({
                value,
                label: t("inbox." + value),
                testID: "density-" + value,
              }))}
              onChange={({ value }) => s.setDensity(value)}
            />
          </View>
        </View>
        <View class="flex-row items-center gap-3 py-4">
          <View class="flex-1 gap-1">
            <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("settings.reduced")}</Text>
            <Note s={s} text={t(reduceMotion() ? "settings.systemMotion" : "settings.motionHint")} />
          </View>
          <Switch
            testID="reduce-motion"
            accessibilityLabel={t("settings.reduced")}
            checked={s.reduced()}
            disabled={reduceMotion()}
            onChange={({ checked }) => s.setMotion(checked ? "reduced" : "system")}
          />
        </View>
        <If when={!s.phone()}>
          <View class="gap-3 pt-4" style={{ borderTopWidth: 1, borderColor: c().line }}>
            <Text style={{ color: c().text, fontWeight: 600, fontSize: 14 }}>
              {t("settings.shortcuts")}
            </Text>
            {[
              ["editor.new", "N"],
              ["nav.toggleSidebar", "B"],
              ["common.save", "Enter"],
            ].map(([label, key]) => (
              <View class="flex-row items-center gap-2">
                <Text class="flex-1" style={{ color: c().muted, fontSize: 13 }}>
                  {t(label)}
                </Text>
                <Text
                  class="rounded-md px-2 py-1"
                  style={{ color: c().text, backgroundColor: c().canvas, fontSize: 12 }}
                >
                  {modifier() + " + " + key}
                </Text>
              </View>
            ))}
          </View>
        </If>
      </View>
    );
  }

  function capture() {
    return (
      <View testID="capture-options" class="gap-3 py-4">
        <View class="flex-row items-center gap-2">
          <Text class="flex-1" style={{ color: c().text, fontSize: 15, fontWeight: 600 }}>
            {t("capture.title")}
          </Text>
          <If when={s.shortcut() !== "manual"}>
            <Switch
              testID="hotkey"
              accessibilityLabel={t("capture.title")}
              checked={!s.prefs().noShortcut}
              onChange={({ checked }) => s.configure({ noShortcut: !checked })}
            />
          </If>
        </View>
        <View class="gap-3 p-4 rounded-xl" style={{ backgroundColor: c().rail }}>
          <Text style={{ color: c().accent, fontWeight: 600, fontSize: 14 }}>
            {s.shortcut() === "manual"
              ? t("settings.manual")
              : t("settings.global") + "  ·  Ctrl + Alt + H"}
          </Text>
          <Note s={s} text={t("capture." + s.shortcut())} />
          <If when={s.shortcut() === "ready"}>
            <Note s={s} text={t("capture.browser")} />
          </If>
        </View>
      </View>
    );
  }
  function overview() {
    const ai = s.go.aiSettings();
    return (
      <View class="flex-1">
        <PanelHeader s={s} title={t("nav.settings")} onClose={close} />
        <View class="flex-1" style={{ flexDirection: s.phone() ? "column" : "row" }}>
          <View
            class="gap-1"
            style={{
              flexDirection: s.phone() ? "row" : "column",
              padding: s.phone() ? 6 : 12,
              paddingTop: s.phone() ? 6 : 20,
              backgroundColor: c().rail,
              width: s.phone() ? "100%" : 188,
              borderColor: c().line,
              borderBottomWidth: s.phone() ? 1 : 0,
              borderRightWidth: s.phone() ? 0 : 1,
            }}
          >
            {sections.map(sectionLink)}
            <If when={!s.phone()}>
              <View class="flex-1" />
              <Text class="px-3 pb-2" style={{ fontSize: 12, numberOfLines: 1, color: c().muted }}>
                {t("settings.aiTab") + " · " + (ai.enabled ? ai.model || t("ai.model") : t("studio.off"))}
              </Text>
            </If>
          </View>
          <Scroll
            class="flex-1"
            ref={(node) => {
              scroll = node;
            }}
          >
            <View
              style={{
                opacity,
                paddingHorizontal: s.phone() ? 14 : 26,
                paddingTop: s.phone() ? 4 : 14,
                paddingBottom: 20,
              }}
            >
              <If when={s.data().preferenceError}>
                <Note s={s} text={t("settings.error")} />
              </If>
              <If when={group() === "appearance"}>{display()}</If>
              <If when={group() === "interaction"}>{interaction()}</If>
              <If when={group() === "captureTab"}>{capture()}</If>
            </View>
          </Scroll>
        </View>
      </View>
    );
  }
  return (
    <If when={s.aiSetup()} else={overview()}>
      <AISettings s={s} close={() => s.aiSetup.set(false)} />
    </If>
  );
}
