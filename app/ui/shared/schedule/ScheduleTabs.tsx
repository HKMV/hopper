import { View, windowSize } from "nsgo";
import { Tabs, type TabsProps } from "nsgo/ui";
import { touchTab } from "../viewPreference";

// nsgo reads each tab icon on mount. Switch the tab list at the breakpoint so
// resizing a window or rotating a phone also updates the icons.
export function ScheduleTabs(p: Pick<TabsProps, "accessibilityLabel" | "value" | "options" | "onChange">) {
  function tabs(compact: boolean) {
    return (
      <Tabs
        variant="underline"
        indicatorFit="content"
        equal
        tabStyle={touchTab}
        accessibilityLabel={p.accessibilityLabel}
        value={p.value}
        options={compact ? p.options?.map(({ icon, ...text }) => text) : p.options}
        onChange={p.onChange}
      />
    );
  }
  return (
    <View class="flex-1 min-w-0" style={{ maxWidth: 324 }}>
      <If when={windowSize().width < 420} else={tabs(false)}>
        {tabs(true)}
      </If>
    </View>
  );
}
