import { Text, View } from "nsgo";
import type { State } from "./state";

interface ActionProps {
  s: State;
  id: string;
  label: string;
  press: () => void;
  primary?: boolean;
  active?: boolean;
  grow?: boolean;
  small?: boolean;
}

export function Action(p: ActionProps) {
  const c = p.s.colors;
  return (
    <View
      role="button"
      testID={p.id}
      accessibilityLabel={p.label}
      onPress={() => p.press()}
      class="flex-row items-center justify-center rounded-lg active:opacity-70"
      style={{
        flexGrow: p.grow ? 1 : 0,
        minHeight: p.small ? 34 : 42,
        paddingHorizontal: p.small ? 9 : 14,
        backgroundColor: p.primary ? c().fill : p.active ? c().tint : c().surface,
      }}
    >
      <Text
        style={{
          color: p.primary ? "#FFFFFF" : p.active ? c().accent : c().text,
          fontSize: p.small ? 13 : 14,
          fontWeight: 600,
        }}
      >
        {p.label}
      </Text>
    </View>
  );
}

export function Heading(p: { s: State; title: string }) {
  return <Text style={{ color: p.s.colors().text, fontSize: 18, fontWeight: 700 }}>{p.title}</Text>;
}

export function Note(p: { s: State; text: string }) {
  return <Text style={{ color: p.s.colors().muted, fontSize: 13 }}>{p.text}</Text>;
}
