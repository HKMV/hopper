import { signal, Text, View } from "nsgo";
import { IconButton } from "nsgo/ui";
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

// Hover and keyboard focus use the native tooltip. Press to keep the same
// information readable inline, including on devices without a pointer.
export function HelpNote(p: { s: State; id: string; summary: string; detail: string }) {
  const expanded = signal(false);
  const c = p.s.colors;
  return (
    <View>
      <View class="flex-row items-center gap-1">
        <Text style={{ color: c().muted, fontSize: 13, flexShrink: 1, minWidth: 0 }}>{p.summary}</Text>
        <IconButton
          testID={p.id + "-help"}
          icon="circle-alert"
          size={actionStyle(p.s).height}
          iconSize={17}
          tint={expanded() ? c().accent : c().muted}
          selected={expanded()}
          accessibilityLabel={t(expanded() ? "common.hideHelp" : "common.showHelp", { text: p.summary })}
          tooltip={expanded() ? "" : p.detail}
          onPress={() => expanded.update((value) => !value)}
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
