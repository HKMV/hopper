import { cleanup, platform, signal, Text, View, windowSize } from "nsgo";
import { Icon } from "nsgo/ui";
import { Tooltip } from "nsgo/base";
import { IconButton, TooltipBubble } from "./Tooltip";
import { t } from "nsgo/i18n";
import { actionStyle } from "./controls";
import { type State } from "../state/workspace";

export function Heading(p: { s: State; title: string }) {
  return (
    <Text style={{ color: p.s.colors().text, fontSize: p.s.phone() ? 17 : 20, fontWeight: 700 }}>
      {p.title}
    </Text>
  );
}

export function Note(p: { s: State; text: string }) {
  return <Text style={{ color: p.s.colors().muted, fontSize: 13 }}>{p.text}</Text>;
}

// Narrow desktop windows still use hover and keyboard focus.
export function HelpIcon(p: {
  s: State;
  id: string;
  size: number;
  detail: string;
  label: string;
  expanded: boolean;
  toggle: () => void;
}) {
  const c = p.s.colors;
  const webMouse = platform.os === "web" && p.s.go.hasFinePointer();
  if (platform.idiom === "desktop" || platform.idiom === "mac" || webMouse) {
    const open = signal(false);
    // nsgo disables automatic hover below 600px on the web, even with a mouse.
    let timer: ReturnType<typeof setTimeout> | undefined;
    function cancelHover() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    }
    cleanup(cancelHover);
    function hover() {
      if (!webMouse || windowSize().width >= 600) return;
      cancelHover();
      timer = setTimeout(() => open.set(true), 500);
    }
    return (
      <Tooltip
        margin={8}
        offset={6}
        open={open()}
        onOpenChange={(e) => open.set(e.open)}
        trigger={
          <View
            testID={p.id}
            role="image"
            accessibilityLabel={p.detail}
            focusable
            onMouseEnter={hover}
            onMouseLeave={cancelHover}
            class="items-center justify-center"
            style={{ width: p.size, height: p.size, cursor: "default" }}
          >
            <Icon name="circle-alert" size={17} color={c().muted} />
          </View>
        }
      >
        <TooltipBubble s={p.s} text={p.detail} />
      </Tooltip>
    );
  }
  return (
    <IconButton
      s={p.s}
      testID={p.id}
      icon="circle-alert"
      size={p.size}
      iconSize={17}
      tint={p.expanded ? c().accent : c().muted}
      selected={p.expanded}
      accessibilityLabel={p.label}
      tooltip={p.expanded ? "" : p.detail}
      onPress={p.toggle}
    />
  );
}

export function HelpNote(p: { s: State; id: string; summary: string; detail: string }) {
  const expanded = signal(false);
  const c = p.s.colors;
  return (
    <View>
      <View class="flex-row items-center gap-1">
        <Text style={{ color: c().muted, fontSize: 13, flexShrink: 1, minWidth: 0 }}>{p.summary}</Text>
        <HelpIcon
          s={p.s}
          id={p.id + "-help"}
          size={actionStyle(p.s).height}
          detail={p.detail}
          label={t(expanded() ? "common.hideHelp" : "common.showHelp", { text: p.summary })}
          expanded={expanded()}
          toggle={() => expanded.update((value) => !value)}
        />
      </View>
      <If when={expanded()}>
        <Text testID={p.id + "-detail"} style={{ color: c().text, fontSize: 13, lineHeight: 20 }}>
          {p.detail}
        </Text>
      </If>
    </View>
  );
}
