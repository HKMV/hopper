import { View } from "nsgo";
import { Button, type ButtonVariant } from "nsgo/ui";
import type { State } from "../state/workspace";
import { actionStyle } from "./controls";

export const touchAction = { height: 48, borderRadius: 12 };
export const sharedRowAction = { ...touchAction, flexBasis: 0, flexGrow: 1 };

export type Action = {
  id: string;
  text: string;
  press: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  busy?: boolean;
};

// The surrounding sheet or page owns keyboard and safe-area insets. Inline
// rows share the same hit targets without adding a second border or padding.
export function ActionFooter(p: {
  s: State;
  primary: Action;
  secondary?: Action;
  equal?: boolean;
  inline?: boolean;
}) {
  const compact = p.s.phone;
  function button(primary: boolean) {
    const action = () => (primary ? p.primary : p.secondary);
    return (
      <Button
        testID={action()?.id}
        text={action()?.text}
        variant={action()?.variant || (primary ? "primary" : "secondary")}
        disabled={!!action()?.disabled || !!p.primary.busy || !!p.secondary?.busy}
        busy={!!action()?.busy}
        onPress={() => action()?.press()}
        style={
          compact()
            ? {
                flexBasis: 0,
                flexGrow: p.equal ? 1 : primary ? 65 : 35,
                minWidth: 0,
                ...touchAction,
              }
            : actionStyle(p.s)
        }
        textStyle={{ flexShrink: 1, minWidth: 0 }}
      />
    );
  }
  return (
    <View
      class="flex-row items-center justify-end"
      style={{
        gap: compact() ? 12 : 8,
        paddingHorizontal: p.inline ? 0 : 16,
        paddingVertical: p.inline ? 0 : 12,
        borderTopWidth: p.inline ? 0 : 1,
        borderColor: p.s.colors().line,
      }}
    >
      <If when={!!p.secondary}>{button(false)}</If>
      {button(true)}
    </View>
  );
}
