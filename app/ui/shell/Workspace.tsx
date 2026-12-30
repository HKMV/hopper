import { fadeOnChange } from "../shared/motion";
import { Scroll, Text, View, safeAreaInsets, keyboardFrame, signal, effect, type YNode } from "nsgo";
import { Button, Icon, IconButton, SidebarShell } from "nsgo/ui";
import { Button as NavItem } from "nsgo/base";
import { t } from "nsgo/i18n";
import { tabs, type State } from "../state/workspace";
import { Report } from "../features/reports/Report";
import { Timeline, PeriodOverview } from "../shared/schedule/Timeline";
import { Pool } from "../features/pool/Pool";
import { Board } from "../features/board/Board";
import { People } from "../features/people/People";
import { actionStyle } from "../shared/controls";

const icons = ["inbox", "columns-3", "users", "chart-no-axes-column"];
function Home({ s }: { s: State }) {
  let scroll: YNode | undefined;
  let previous = 0;
  const revealPeriod = signal(false);
  effect(() => {
    s.tab();
    s.span();
    s.anchor();
    previous = 0;
    revealPeriod.set(false);
    scroll?.scrollTo({ y: 0, animated: false });
  });
  const opacity = fadeOnChange(s, () => `${s.tab()}/${s.span()}/${s.anchor()}`);
  return (
    <View class="flex-1" style={{ opacity }}>
      <If
        when={s.tab() === 0}
        else={
          <Scroll
            class="flex-1"
            testID="workspace-scroll"
            ref={(node) => {
              scroll = node;
            }}
            onScroll={({ offset, stale }) => {
              if (stale || !s.phone()) return;
              if (offset.y < 140) revealPeriod.set(false);
              else if (Math.abs(offset.y - previous) > 2) revealPeriod.set(offset.y < previous);
              previous = offset.y;
            }}
            style={{ backgroundColor: s.colors().canvas }}
          >
            <View
              class="gap-4 pb-6 self-center"
              style={{
                width: "100%",
                maxWidth: 1500,
                paddingTop: s.phone() ? 8 : 24,
                paddingHorizontal: s.phone() ? 12 : 26,
              }}
            >
              <View style={{ gap: s.phone() ? 10 : 16 }}>
                <Timeline s={s} />
                <If when={s.tab() === 3}>
                  <Report s={s} />
                  <PeriodOverview s={s} />
                </If>
                <If when={s.tab() === 1} else={<People s={s} />}>
                  <Board s={s} />
                </If>
              </View>
            </View>
          </Scroll>
        }
      >
        <Pool s={s} />
      </If>
      <If when={s.phone() && s.tab() !== 0 && revealPeriod()}>
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            paddingHorizontal: 12,
            paddingVertical: 4,
            backgroundColor: s.colors().surface,
            borderBottomWidth: 1,
            borderColor: s.colors().line,
          }}
        >
          <Button
            variant="secondary"
            testID="return-period"
            icon="calendar-days"
            style={actionStyle(s)}
            text={s.data().label}
            onPress={() => {
              revealPeriod.set(false);
              scroll?.scrollTo({ y: 0, animated: false });
            }}
          />
        </View>
      </If>
    </View>
  );
}

function SearchButton({ s }: { s: State }) {
  return (
    <If when={!s.pool.handoff()}>
      <IconButton
        testID="open-finder"
        size={actionStyle(s).height}
        icon="search"
        iconSize={18}
        accessibilityLabel={t("finder.title")}
        tooltip={t("finder.title")}
        onPress={s.findEverywhere}
      />
    </If>
  );
}
function SettingsButton({ s }: { s: State }) {
  return (
    <IconButton
      testID="settings"
      icon="settings"
      accessibilityLabel={t("nav.settings")}
      tooltip={t("nav.settings")}
      size={actionStyle(s).height}
      iconSize={17}
      onPress={() => s.openSettings()}
    />
  );
}

function NewButton({ s }: { s: State }) {
  return (
    <Button
      style={actionStyle(s)}
      testID="new"
      icon="plus"
      text={t("editor.new")}
      variant="primary"
      onPress={() => s.edit(0)}
    />
  );
}

// ui.SidebarShellInset is the second variant in the native enum.
const insetVariant = 1;
export function Desktop({ s }: { s: State }) {
  const open = s.sidebarOpen;
  return (
    <SidebarShell
      testID="shell"
      variant={insetVariant}
      open={open()}
      onOpenChange={({ open: next }) => open.set(next)}
      toggleAccessibilityLabel={t("nav.toggleSidebar")}
      resizeAccessibilityLabel={t("nav.resizeSidebar")}
      defaultWidth={226}
      onWidthChange={({ width }) => s.sidebarWidth.set(width)}
      minWidth={188}
      maxWidth={320}
      sidebar={[
        <View testID="sidebar-brand" class="flex-row items-center gap-3 px-5 py-4">
          <Icon name={s.logo()} size={32} />
          <Text style={{ fontSize: 21, fontWeight: 700, color: s.colors().text }}>{t("app.name")}</Text>
        </View>,
        <View testID="sidebar" class="gap-1 px-3 pt-3">
          <Text class="px-3 pb-2" style={{ fontSize: 12, fontWeight: 600, color: s.colors().muted }}>
            {t("work.space")}
          </Text>
          <Each of={tabs}>
            {(key, index) => (
              <NavItem
                testID={(open() ? "nav-" : "hidden-nav-") + index()}
                accessibilityLabel={t(key())}
                selected={s.tab() === index()}
                class="flex-row items-center gap-3 px-3 rounded-lg active:opacity-75"
                style={{
                  minHeight: 44,
                  backgroundColor: s.tab() === index() ? s.colors().tint : "transparent",
                }}
                onPress={() => s.navigate(index())}
              >
                <Icon
                  name={icons[index()]}
                  size={18}
                  color={s.tab() === index() ? s.colors().accent : s.colors().muted}
                />
                <Text
                  class="flex-1"
                  style={{
                    fontSize: 14,
                    fontWeight: s.tab() === index() ? 700 : 500,
                    color: s.tab() === index() ? s.colors().accent : s.colors().text,
                  }}
                >
                  {t(key())}
                </Text>
                <If when={index() === 0 && !!s.data().pool?.length}>
                  <Text style={{ fontSize: 12, fontWeight: 600, color: s.colors().accent }}>
                    {String(s.data().pool?.length || 0)}
                  </Text>
                </If>
              </NavItem>
            )}
          </Each>
        </View>,
        <View class="flex-1" />,
        <View class="gap-1 px-3 pb-4">
          <View class="mx-3 mb-2" style={{ height: 1, backgroundColor: s.colors().line }} />
          <NavItem
            testID="rail-projects"
            class="flex-row items-center px-3 gap-3 rounded-lg active:opacity-75"
            style={{ minHeight: s.touch() ? 44 : 40 }}
            onPress={() => s.guarded(() => s.page.set("project"))}
          >
            <Icon name="inbox" size={16} color={s.colors().muted} />
            <Text style={{ fontSize: 13, color: s.colors().muted }}>{t("directory.projects")}</Text>
          </NavItem>
          <NavItem
            testID="rail-people"
            class="flex-row items-center px-3 gap-3 rounded-lg active:opacity-75"
            style={{ minHeight: s.touch() ? 44 : 40 }}
            onPress={() => s.guarded(() => s.page.set("person"))}
          >
            <Icon name="users" size={16} color={s.colors().muted} />
            <Text style={{ fontSize: 13, color: s.colors().muted }}>{t("directory.people")}</Text>
          </NavItem>
          <NavItem
            testID={open() ? "settings" : "hidden-settings"}
            accessibilityLabel={t("nav.settings")}
            class="flex-row items-center px-3 gap-3 rounded-lg active:opacity-75"
            style={{ minHeight: s.touch() ? 44 : 40 }}
            onPress={() => s.openSettings()}
          >
            <Icon name="settings" size={16} color={s.colors().muted} />
            <Text style={{ fontSize: 13, color: s.colors().muted }}>{t("nav.settings")}</Text>
          </NavItem>
        </View>,
      ]}
      header={[
        <If when={!open()}>
          <View class="flex-row items-center gap-1">
            <Each of={tabs}>
              {(key, index) => (
                <IconButton
                  testID={"nav-" + index()}
                  size={actionStyle(s).height}
                  iconSize={17}
                  icon={icons[index()]}
                  accessibilityLabel={t(key())}
                  tooltip={t(key())}
                  variant="ghost"
                  selected={s.tab() === index()}
                  tint={s.tab() === index() ? s.colors().accent : s.colors().muted}
                  onPress={() => s.navigate(index())}
                />
              )}
            </Each>
            <SettingsButton s={s} />
          </View>
        </If>,
        <Text role="header" style={{ fontSize: 16, fontWeight: 700, color: s.colors().text }}>
          {t(tabs[s.tab()])}
        </Text>,
      ]}
      actions={[
        <SearchButton s={s} />,
        <View class="pr-3">
          <NewButton s={s} />
        </View>,
      ]}
      content={[<Home s={s} />]}
    />
  );
}

export function Compact({ s, showLogo }: { s: State; showLogo: boolean }) {
  return (
    <View class="flex-1" style={{ backgroundColor: s.colors().canvas }}>
      <View
        class="flex-row items-center px-3 gap-1"
        style={{
          minHeight: 52,
          borderBottomWidth: 1,
          borderColor: s.colors().line,
          backgroundColor: s.colors().surface,
        }}
      >
        <If when={showLogo}>
          <View class="mr-1">
            <Icon name={s.logo()} size={26} />
          </View>
        </If>
        <Text
          class="flex-1"
          style={{ fontSize: 18, numberOfLines: 1, fontWeight: 700, color: s.colors().text }}
        >
          {t(tabs[s.tab()])}
        </Text>
        <If when={s.tab() === 2 && s.availableWidth() < 660}>
          <IconButton
            testID="manage-people"
            icon="users"
            size={actionStyle(s).height}
            iconSize={19}
            tint={s.colors().accent}
            accessibilityLabel={t("directory.people")}
            tooltip={t("directory.people")}
            onPress={() => s.page.set("person")}
          />
        </If>
        <SearchButton s={s} />
        <SettingsButton s={s} />
      </View>
      <Home s={s} />
      <If when={!keyboardFrame().height || s.page() !== "home"}>
        <CompactBar s={s} />
      </If>
    </View>
  );
}

// The center item is a command, never a selected tab. Keep one mounted Home
// so opening it leaves the current scroll position, filters and tab intact.
function CompactBar({ s }: { s: State }) {
  const safe = safeAreaInsets(),
    c = s.colors;
  function tab(i: number) {
    const selected = () => s.tab() === i;
    const color = () => (selected() ? c().accent : c().muted);
    return (
      <NavItem
        testID={"nav-" + i}
        role="tab"
        selected={selected()}
        accessibilityLabel={t(tabs[i])}
        class="flex-1 items-center justify-center gap-1 active:opacity-70"
        style={{ minHeight: 56 }}
        onPress={() => s.navigate(i)}
      >
        <View
          class="items-center justify-center rounded-full"
          style={{ width: 44, height: 26, backgroundColor: selected() ? c().tint : "transparent" }}
        >
          <Icon name={icons[i]} size={18} color={color()} />
        </View>
        <Text style={{ fontSize: 11, fontWeight: selected() ? 700 : 500, color: color(), numberOfLines: 1 }}>
          {t(tabs[i])}
        </Text>
      </NavItem>
    );
  }
  return (
    <View
      testID="tab-bar"
      style={{
        backgroundColor: c().surface,
        borderTopWidth: 1,
        borderColor: c().line,
        paddingBottom: safe().bottom,
      }}
    >
      <View class="flex-row items-center self-center" style={{ width: "100%", maxWidth: 580, minHeight: 64 }}>
        {tab(0)}
        {tab(1)}
        <NavItem
          testID="new"
          class="flex-1 items-center justify-center gap-1 active:opacity-75"
          accessibilityLabel={t("editor.new")}
          style={{ minHeight: 62 }}
          onPress={() => s.edit(0)}
        >
          <View
            class="items-center justify-center rounded-full"
            testID="new-face"
            style={{ width: 46, height: 46, marginTop: -10, backgroundColor: c().accent }}
          >
            <Icon name="plus" size={25} color={c().dark ? c().canvas : "#FFFFFF"} />
          </View>
          <Text style={{ fontSize: 11, fontWeight: 600, color: c().accent }}>{t("nav.create")}</Text>
        </NavItem>
        {tab(2)}
        {tab(3)}
      </View>
    </View>
  );
}
