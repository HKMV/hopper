import { fadeOnChange } from "../shared/motion";
import { Scroll, Text, View } from "nsgo";
import { Button, Icon, IconButton, SidebarShell, TabShell } from "nsgo/ui";
import { Button as NavItem } from "nsgo/base";
import { t } from "nsgo/i18n";
import { tabs, type State } from "../state";
import { Report } from "../features/Report";
import { Timeline, PeriodOverview } from "../shared/Timeline";
import { Pool } from "../features/Pool";
import { Board } from "../features/Board";
import { People } from "../features/People";

const icons = ["inbox", "columns-3", "users", "chart-no-axes-column"];
function Home({ s }: { s: State }) {
  const opacity = fadeOnChange(s, () => `${s.tab()}/${s.span()}/${s.anchor()}`);
  return (
    <View class="flex-1" style={{ opacity }}>
      <If
        when={s.tab() === 0}
        else={
          <Scroll class="flex-1" style={{ backgroundColor: s.colors().canvas }}>
            <View
              class="gap-4 pb-6 self-center"
              style={{
                width: "100%",
                maxWidth: 1500,
                paddingTop: s.phone() ? 14 : 24,
                paddingHorizontal: s.phone() ? 12 : 26,
              }}
            >
              <View class="gap-4">
                <Timeline s={s} />
                <If when={s.tab() === 3}>
                  <Report s={s} />
                </If>
                <PeriodOverview s={s} />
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
    </View>
  );
}

function Tools({ s }: { s: State }) {
  return (
    <View class="flex-row items-center gap-2">
      <IconButton
        testID="settings"
        icon="settings"
        accessibilityLabel={t("nav.settings")}
        tooltip={t("nav.settings")}
        size={s.phone() ? 44 : 32}
        iconSize={17}
        onPress={() => s.page.set("settings")}
      />
      <Button
        testID="new"
        icon="plus"
        size={s.phone() ? "default" : "small"}
        text={t("editor.new")}
        variant="primary"
        onPress={() => s.edit(0)}
      />
    </View>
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
            style={{ minHeight: 40 }}
            onPress={() => s.page.set("project")}
          >
            <Icon name="inbox" size={16} color={s.colors().muted} />
            <Text style={{ fontSize: 13, color: s.colors().muted }}>{t("directory.projects")}</Text>
          </NavItem>
          <NavItem
            testID="rail-people"
            class="flex-row items-center px-3 gap-3 rounded-lg active:opacity-75"
            style={{ minHeight: 40 }}
            onPress={() => s.page.set("person")}
          >
            <Icon name="users" size={16} color={s.colors().muted} />
            <Text style={{ fontSize: 13, color: s.colors().muted }}>{t("directory.people")}</Text>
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
                  size={34}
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
          </View>
        </If>,
        <Text role="header" style={{ fontSize: 16, fontWeight: 700, color: s.colors().text }}>
          {t(tabs[s.tab()])}
        </Text>,
      ]}
      actions={[<Tools s={s} />]}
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
          minHeight: 58,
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
        <Tools s={s} />
      </View>
      <TabShell
        edge="bottom"
        selected={s.tab()}
        onChange={({ index }) => s.navigate(index)}
        tabs={tabs.map((key, i) => ({
          textFunc: () => t(key),
          icon: icons[i],
          testID: `nav-${i}`,
          content: <Home s={s} />,
        }))}
      />
    </View>
  );
}
