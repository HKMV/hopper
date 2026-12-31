import { About } from "./About";
import { settingSections, matchingSettings, settingsTarget } from "./settingsIndex";
import { PageHeader } from "../../shared/PageHeader";
import { fadeOnChange } from "../../shared/motion";
import { Backup } from "./Backup";
import { AISettings } from "./AISettings";
import { Button } from "nsgo/base";
import { BackHandler } from "nsgo/mobile";
import {
  appInfo,
  cleanup,
  signal,
  computed,
  Keyboard,
  keymap,
  platform,
  reduceMotion,
  Scroll,
  Storage,
  Text,
  View,
  type YNode,
} from "nsgo";
import { Input, FormRow, FormSection, Icon, Switch, Tabs } from "nsgo/ui";
import { IconButton } from "../../shared/Tooltip";
import { t } from "nsgo/i18n";
import { type State } from "../../state/workspace";
import { PanelHeader } from "../../shared/PanelHeader";
import { HelpNote, Note } from "../../shared/Typography";
import { actionStyle } from "../../shared/controls";

export function Settings({ s }: { s: State }) {
  const c = s.colors;
  const version = appInfo().version;
  const group = s.settingsGroup;
  const opacity = fadeOnChange(s, group);
  let scroll: YNode | undefined;
  const current = () => group() || "appearance";
  const close = () => s.leaveSettings(() => s.navigate(s.tab()));
  let lastGroup = "";
  const revision = signal(0);
  const aiSummary = computed(() => {
    revision();
    return s.go.aiSettings();
  });
  function finishAI() {
    revision.update((n) => n + 1);
    group.set(s.phone() ? "" : lastGroup);
  }

  keymap.bind("escape", s.backSettings);
  cleanup(
    BackHandler.onBackPress(
      () => {
        s.backSettings();
        return true;
      },
      { ignoreEscape: true },
    ),
  );

  const sections = settingSections;
  const query = s.settingsQuery;
  const matches = computed(() => matchingSettings(query()));
  const target = signal(settingsTarget(current(), query()));
  const highlight = (key: string) => (target() === key ? c().tint : "transparent");
  const positions = new Map<string, number>();
  function locate(key: string, y: number) {
    positions.set(key, y);
    if (target() === key) scroll?.scrollTo({ y: Math.max(0, y - 6), animated: false });
  }
  function find() {
    return (
      <View class="gap-2">
        <View class="flex-row items-center gap-1">
          <View class="flex-1 min-w-0">
            <Input
              testID="settings-search"
              style={{ height: actionStyle(s).height }}
              accessibilityLabel={t("desk.search")}
              placeholder={t("desk.search")}
              value={query()}
              onChange={({ value }) => query.set(value)}
            />
          </View>
          <If when={!!query()}>
            <IconButton
              s={s}
              testID="settings-clear"
              accessibilityLabel={t("work.reset")}
              icon="x"
              iconSize={16}
              size={actionStyle(s).height}
              onPress={() => query.set("")}
            />
          </If>
        </View>
        <If when={!matches().length}>
          <Note s={s} text={t("finder.noSetting")} />
        </If>
      </View>
    );
  }
  function choose(key: string) {
    if (s.dataBusy()) return;
    Keyboard.dismiss();
    const field = settingsTarget(key, query());
    const select = () => {
      if (key !== current()) positions.clear();
      if (key === "aiTab" && current() !== key) lastGroup = group();
      target.set(field);
      group.set(key);
      scroll?.scrollTo({ y: Math.max(0, (positions.get(field) || 0) - 6), animated: false });
    };
    if (key === current()) select();
    else s.leaveSettings(select);
  }
  function sectionLink({ key, icon }: (typeof sections)[number]) {
    const ai = key === "aiTab";
    const active = () => current() === key;
    return (
      <Button
        testID={ai ? "open-ai" : "settings-" + key}
        accessibilityLabel={t(ai ? "aiSettings.title" : "settings." + key)}
        selected={active()}
        class="flex-row items-center rounded-lg active:opacity-75"
        style={{
          backgroundColor: active() ? c().tint : "transparent",
          gap: 10,
          paddingHorizontal: 12,
          minHeight: 46,
        }}
        onPress={() => choose(key)}
      >
        <Icon name={icon} color={active() ? c().accent : c().muted} size={17} />
        <Text
          class="flex-1"
          style={{ color: active() ? c().accent : c().text, fontWeight: active() ? 700 : 500, fontSize: 14 }}
        >
          {t(ai ? "aiSettings.title" : "settings." + key)}
        </Text>
      </Button>
    );
  }
  function mobileGroups() {
    const ai = aiSummary;
    function summary(key: string) {
      if (key === "dataTab") return t("desk.data");
      if (key === "aboutTab") return version ? "Hopper · " + version : "Hopper";
      if (key === "appearance") {
        const lang = s.prefs().language;
        return [
          t(s.prefs().theme === "indigo" ? "settings.indigo" : "settings.teal"),
          t("settings." + (s.prefs().mode || "automatic")),
          lang && t(lang === "zh-Hans" ? "settings.chinese" : "settings.english"),
        ]
          .filter(Boolean)
          .join(" · ");
      }
      if (key === "interaction")
        return t("inbox." + s.density()) + (s.reduced() ? " · " + t("settings.reduced") : "");
      if (key === "captureTab") return s.shortcut() === "ready" ? "Ctrl + Alt + H" : t("settings.manual");
      return ai().enabled ? ai().model || t("ai.model") : t("studio.off");
    }
    function entry({ key, icon }: (typeof sections)[number]) {
      const ai = key === "aiTab";
      return (
        <FormRow
          testID={ai ? "open-ai" : "settings-" + key}
          icon={icon}
          tileSize={30}
          minHeight={66}
          title={t(ai ? "aiSettings.title" : "settings." + key)}
          detail={summary(key)}
          onPress={() => choose(key)}
        />
      );
    }
    return (
      <Scroll
        keyboardShouldPersistTaps="handled"
        testID="settings-groups"
        class="flex-1"
        style={{ backgroundColor: c().canvas }}
      >
        <View class="gap-4 p-4 self-center" style={{ width: "100%", maxWidth: 600 }}>
          {find()}
          <FormSection cardStyle={{ backgroundColor: c().surface }}>
            <Each of={matches()} key={(row) => row.key}>
              {(section) => entry(section())}
            </Each>
          </FormSection>
        </View>
      </Scroll>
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
    field: "theme" | "mode" | "language" | "closeAction",
    label: string,
    options: { value: string; label: string; testID: string; disabled?: () => boolean }[],
  ) {
    return (
      <View
        class="gap-2"
        onLayout={({ bounds }) => locate(field, bounds.origin.y)}
        style={{ ...rowStyle(), backgroundColor: highlight(field) }}
      >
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
            value={field === "closeAction" ? s.go.closeAction() : s.prefs()[field] || "default"}
            onChange={async ({ value }) => {
              if (field === "closeAction") {
                s.notice.set((await s.go.saveCloseAction(value)) ? "" : "settings.error");
              } else {
                await s.configure({ [field]: value === "default" ? "" : value });
              }
            }}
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
        <View
          class="gap-2"
          onLayout={({ bounds }) => locate("logo", bounds.origin.y)}
          style={{ ...rowStyle(), backgroundColor: highlight("logo") }}
        >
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
        <View
          class="gap-2"
          onLayout={({ bounds }) => locate("density", bounds.origin.y)}
          style={{ ...rowStyle(), backgroundColor: highlight("density") }}
        >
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
        <View
          class="flex-row items-center gap-3 py-4"
          style={{ backgroundColor: highlight("reduced") }}
          onLayout={({ bounds }) => locate("reduced", bounds.origin.y)}
        >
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
        <If when={!!s.go.closeAction()}>
          {row("closeAction", t("windowClose.setting"), [
            { value: "ask", label: t("windowClose.ask"), testID: "on-close-ask" },
            {
              value: "tray",
              label: t("windowClose.tray"),
              testID: "on-close-tray",
              disabled: () => !s.go.trayVisible(),
            },
            { value: "quit", label: t("windowClose.quit"), testID: "on-close-quit" },
          ])}
        </If>
        <If when={!s.phone()}>
          <View
            class="gap-3 pt-4"
            onLayout={({ bounds }) => locate("shortcuts", bounds.origin.y)}
            style={{ backgroundColor: highlight("shortcuts"), borderTopWidth: 1, borderColor: c().line }}
          >
            <Text style={{ color: c().text, fontWeight: 600, fontSize: 14 }}>{t("settings.shortcuts")}</Text>
            {[
              ["editor.new", "N"],
              ["nav.settings", ","],
              ["nav.toggleSidebar", "B"],
              ["work.find", "F"],
              ["finder.title", "K"],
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
            {s.shortcut() === "manual" ? t("settings.manual") : t("settings.global")}
          </Text>
          <If
            when={s.shortcut() === "ready" || s.shortcut() === "manual"}
            else={<Note s={s} text={t("capture." + s.shortcut())} />}
          >
            <HelpNote
              s={s}
              id="capture"
              summary={t(s.shortcut() === "ready" ? "capture.readySummary" : "capture.manualSummary")}
              detail={
                s.shortcut() === "ready"
                  ? t("capture.ready") + " " + t("capture.browser")
                  : t("capture.manual")
              }
            />
          </If>
        </View>
        <If when={s.shortcut() !== "manual"}>
          <View class="gap-2">
            <View class="flex-row items-center gap-2">
              <Text class="flex-1" style={{ color: c().text, fontSize: 15, fontWeight: 600 }}>
                {t("capture.copyMode")}
              </Text>
              <Switch
                testID="capture-copy"
                accessibilityLabel={t("capture.copyMode")}
                checked={s.go.copyCaptureEnabled()}
                onChange={({ checked }) =>
                  Storage.setItem("hopper.capture.copy", checked ? "on" : "off").catch(() => s.notice.set("settings.error"))
                }
              />
            </View>
            <Note s={s} text={t("capture.copyHint")} />
          </View>
        </If>
      </View>
    );
  }
  function overview() {
    const ai = aiSummary;
    return (
      <View class="flex-1">
        <If when={s.phone()} else={<PanelHeader s={s} title={t("nav.settings")} onClose={close} />}>
          <If when={current() !== "aiTab"}>
            <PageHeader
              s={s}
              title={t(group() ? "settings." + group() : "nav.settings")}
              backID={group() ? "settings-back" : "close-settings"}
              back={s.backSettings}
            />
          </If>
          <If when={s.notice()}>
            <Note s={s} text={t(s.notice())} />
          </If>
        </If>
        <View class="flex-1 flex-row">
          <If when={!s.phone()}>
            <View
              class="gap-1 p-3 pt-5"
              style={{ backgroundColor: c().rail, width: 188, borderColor: c().line, borderRightWidth: 1 }}
            >
              {find()}
              <Scroll class="flex-1" keyboardShouldPersistTaps="handled">
                <Each of={matches()} key={(row) => row.key}>
                  {(section) => sectionLink(section())}
                </Each>
              </Scroll>
              <Text class="px-3 pb-2" style={{ fontSize: 12, numberOfLines: 1, color: c().muted }}>
                {t("settings.aiTab") + " · " + (ai().enabled ? ai().model || t("ai.model") : t("studio.off"))}
              </Text>
            </View>
          </If>
          <If when={!s.phone() || !!group()} else={mobileGroups()}>
            <If
              when={current() !== "aiTab"}
              else={<AISettings s={s} close={finishAI} embedded targetField={target()} />}
            >
              <Scroll
                class="flex-1"
                keyboardShouldPersistTaps="handled"
                ref={(node) => {
                  scroll = node;
                }}
              >
                <View
                  class="self-center"
                  style={{
                    opacity,
                    width: "100%",
                    maxWidth: 640,
                    paddingHorizontal: s.phone() ? 16 : 26,
                    paddingTop: s.phone() ? 4 : 14,
                    paddingBottom: 20,
                  }}
                >
                  <If when={!s.phone() && !!s.notice()}>
                    <Note s={s} text={t(s.notice())} />
                  </If>
                  <If when={s.data().preferenceError}>
                    <Note s={s} text={t("settings.error")} />
                  </If>
                  <If when={current() === "appearance"}>{display()}</If>
                  <If when={current() === "interaction"}>{interaction()}</If>
                  <If when={current() === "captureTab"}>{capture()}</If>
                  <If when={current() === "dataTab"}>
                    <Backup s={s} targetField={target()} locate={locate} />
                  </If>
                  <If when={current() === "aboutTab"}>
                    <About s={s} targetField={target()} locate={locate} />
                  </If>
                </View>
              </Scroll>
            </If>
          </If>
        </View>
      </View>
    );
  }
  return overview();
}
