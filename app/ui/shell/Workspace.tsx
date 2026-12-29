import { Scroll, Text, View } from "nsgo";
import { Button, Icon, IconButton, Sidebar, SidebarShell, TabShell } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { tabs, type State } from "../state";
import { Timeline } from "../shared/Timeline";
import { Pool } from "../features/Pool";
import { Board } from "../features/Board";
import { People } from "../features/People";

const icons = ["inbox", "columns-3", "users", "chart-no-axes-column"];
function Home({ s }: { s: State }) {
  return (
    <Scroll class="flex-1">
      <View
        class="gap-4 pb-6 self-center"
        style={{
          width: "100%",
          maxWidth: 1440,
          paddingTop: s.phone() ? 10 : 16,
          paddingHorizontal: s.phone() ? 12 : 22,
        }}
      >
        <If
          when={s.tab() === 0}
          else={
            <View class="gap-4">
              <Timeline s={s} />
              <If when={s.tab() === 1} else={<People s={s} />}>
                <Board s={s} />
              </If>
            </View>
          }
        >
          <Pool s={s} />
        </If>
      </View>
    </Scroll>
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
        size={s.phone() ? 40 : 32}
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
      defaultWidth={214}
      minWidth={176}
      maxWidth={320}
      sidebar={[
        <View testID="sidebar-brand" class="flex-row items-center gap-2 px-4 py-3">
          <Icon name={s.logo()} size={28} />
          <Text style={{ fontSize: 18, fontWeight: 700, color: s.colors().text }}>{t("app.name")}</Text>
        </View>,
        <Sidebar
          testID="sidebar"
          selected={tabs[s.tab()]}
          onSelect={({ id }) => s.navigate(tabs.indexOf(id))}
          sections={[
            {
              items: tabs.map((id, i) => ({
                id,
                text: t(id),
                icon: icons[i],
                testID: `nav-${i}`,
                iconTint: i === s.tab() ? s.colors().accent : s.colors().muted,
              })),
            },
          ]}
        />,
      ]}
      header={[
        <If when={!open()}><Icon name={s.logo()} size={22} /></If>,
        <Text role="header" style={{ fontSize: 14, fontWeight: 600, color: s.colors().text }}>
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
        style={{ minHeight: 54, backgroundColor: s.colors().surface }}
      >
        <If when={showLogo}>
          <View class="mr-1"><Icon name={s.logo()} size={26} /></View>
        </If>
        <Text class="flex-1" style={{ fontSize: 19, fontWeight: 700, color: s.colors().text }}>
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
