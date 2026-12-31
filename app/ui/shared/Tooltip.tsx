import { Text, View, windowSize } from "nsgo";
import { Button } from "nsgo/base";
import { Icon, type IconButtonProps } from "nsgo/ui";
import type { State } from "../state/workspace";

// The stock ui.Tooltip reverses the page's text and background colors.
// Use a raised surface for both short icon labels and longer help text.
export function TooltipBubble(p: { s: State; text: string }) {
  const c = p.s.colors;
  return (
    <View
      style={{
        maxWidth: Math.min(300, windowSize().width - 24),
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 9,
        backgroundColor: c().dark ? c().track : c().surface,
        borderWidth: 1,
        borderColor: c().line,
        boxShadow: [{ x: 0, y: 3, blur: 10, color: c().dark ? "#00000050" : "#172B321F" }],
      }}
    >
      <Text style={{ color: c().text, fontSize: 13, lineHeight: 19 }}>{p.text}</Text>
    </View>
  );
}

type IconAction = Pick<IconButtonProps, "testID" | "tint" | "iconSize" | "disabled" | "selected"> & {
  s: State;
  icon: NonNullable<IconButtonProps["icon"]>;
  size: number;
  accessibilityLabel: string;
  tooltip?: string;
  onPress: () => void;
};

// base.Button accepts a themed tooltip node and owns hover, keyboard focus and dismissal.
const buttonDesktop = { windowDrag: 2, dropValueActions: 0 }; // core.WindowDragOff in the frameless title bar.

export function IconButton(p: IconAction) {
  const c = p.s.colors;
  return (
    <Button
      testID={p.testID}
      accessibilityLabel={p.accessibilityLabel}
      tooltip={
        <If when={p.tooltip !== ""}>
          <TooltipBubble s={p.s} text={p.tooltip ?? p.accessibilityLabel} />
        </If>
      }
      desktop={buttonDesktop}
      selected={p.selected}
      disabled={p.disabled}
      onPress={p.onPress}
      class="items-center justify-center"
      style={{ width: p.size, height: p.size, borderRadius: 8 }}
      selectedStyle={{ backgroundColor: c().tint }}
      hoverStyle={{ backgroundColor: c().text + "14" }}
      activeStyle={{ backgroundColor: c().text + "24" }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: c().accent, outlineOffset: -2 }}
      disabledStyle={{ opacity: 0.45 }}
    >
      <Icon name={p.icon} size={p.iconSize || p.size * 0.6} color={p.tint || c().text} />
    </Button>
  );
}
