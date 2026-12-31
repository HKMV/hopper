import { Text, View } from "nsgo";
import { Button } from "nsgo/ui";
import { IconButton } from "./Tooltip";
import { t } from "nsgo/i18n";
import type { State } from "../state/workspace";
import type { Action } from "./ActionFooter";

// NavHeader's title follows its leading content. Equal side slots keep the
// title centered even when only one side has an action.
export function PageHeader(p: {
  s: State;
  title: string;
  backID: string;
  back: () => void;
  action?: Action;
  busy?: boolean;
}) {
  const c = p.s.colors;
  const side = () => (p.action ? 68 : 44);
  return (
    <View
      class="flex-row items-center px-2"
      style={{ minHeight: 54, backgroundColor: c().surface, borderBottomWidth: 1, borderColor: c().line }}
    >
      <View class="items-start" style={{ width: side() }}>
        <IconButton
          s={p.s}
          testID={p.backID}
          icon="chevron-left"
          size={44}
          iconSize={21}
          accessibilityLabel={t("common.close")}
          disabled={!!p.busy}
          onPress={p.back}
        />
      </View>
      <Text
        role="header"
        class="flex-1 min-w-0"
        style={{
          fontSize: 17,
          fontWeight: 600,
          lineHeight: 21,
          color: c().text,
          textAlign: "center",
          numberOfLines: 2,
        }}
      >
        {p.title}
      </Text>
      <View class="items-end" style={{ width: side() }}>
        <If when={!!p.action}>
          <Button
            testID={p.action?.id}
            text={p.action?.text}
            variant={p.action?.variant || "tinted"}
            style={{ height: 44, minWidth: 52, borderRadius: 12 }}
            disabled={!!p.busy || !!p.action?.disabled}
            busy={!!p.action?.busy}
            onPress={() => p.action?.press()}
          />
        </If>
      </View>
    </View>
  );
}
