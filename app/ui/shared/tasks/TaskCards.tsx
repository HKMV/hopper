import { Button } from "nsgo/base";
import { signal, Text, View, type YNode, type JSX } from "nsgo";
import { t } from "nsgo/i18n";
import { type card } from "hopper/native";
import { BoardActions, boardDraft } from "./BoardActions";
import { type State } from "../../state/workspace";

export function Cards(p: {
  s: State;
  list: card[];
  prefix?: string;
  select?: boolean;
  excerpt?: (id: number) => string;
  activeID?: number;
  actions?: (id: number) => JSX.Element;
  onAssign?: (row: card) => void;
  blurRow?: (id: number) => void;
  keyRow?: (id: number, key: string) => boolean;
  register?: (id: number, node: YNode) => void;
  onSelect?: (id: number) => void;
  checked?: (id: number) => boolean;
}) {
  const chosen = (id?: number) =>
    p.checked ? p.checked(id || 0) : !!p.select && (p.activeID ?? p.s.selected()) === id;
  const s = p.s,
    c = s.colors;
  const action = signal<ReturnType<typeof boardDraft> | null>(null);
  const direct = (row: card) => !!p.onAssign && !p.checked && !row.container && !row.done;
  function hold(row: card) {
    if (p.checked) {
      p.onSelect?.(row.id);
    } else if (direct(row)) {
      p.onAssign?.(row);
    } else if (!row.container) {
      action.set(boardDraft(s, row, -1));
    } else s.edit(row.id);
  }
  // Keep the conditional action host mounted alongside the dynamic list.
  return (
    <View class="gap-2">
      <Each of={p.list} key={(item) => item.id}>
        {(item) => (
          <View
            class="gap-1 min-w-0"
            style={{ paddingLeft: item().parentID ? 12 : 0 }}
            ref={(node) => p.register?.(item().id, node)}
            focusable={!!p.keyRow && !s.phone() && !p.checked}
            onBlur={() => p.blurRow?.(item().id)}
            onKeyDown={(e) => p.keyRow?.(item().id, e.key)}
          >
            <Button
              focus={!p.keyRow || s.phone() || !!p.checked}
              selected={chosen(item().id)}
              accessibilityLabel={item().title}
              testID={(p.prefix || "item-") + item().id}
              class="rounded-xl active:opacity-75"
              style={{
                padding: s.dense() ? 10 : s.phone() ? 12 : 15,
                gap: s.dense() ? 4 : s.phone() ? 6 : 8,
                backgroundColor: chosen(item().id) ? c().tint : c().surface,
                borderWidth: s.phone() && !chosen(item().id) ? 0 : 1,
                borderColor: chosen(item().id) ? c().accent : c().line,
              }}
              accessibilityHint={!p.checked && !item().container ? t("actions.hold") : undefined}
              onLongPress={() => hold(item())}
              onPress={() => {
                if (action()) return;
                if (p.onSelect) p.onSelect(item().id);
                else if (p.select) s.selected.set(item().id);
                else s.edit(item().id);
              }}
            >
              <View
                class="flex-row items-center gap-2"
                style={{ paddingRight: s.phone() && direct(item()) ? 38 : 0 }}
              >
                <If when={!!p.checked && !item().container && !item().done}>
                  <View
                    class="rounded-md items-center justify-center"
                    style={{
                      width: 19,
                      height: 19,
                      borderWidth: 1,
                      borderColor: c().accent,
                      backgroundColor: chosen(item().id) ? c().solid : c().surface,
                    }}
                  >
                    <If when={chosen(item().id)}>
                      <Text style={{ color: "#FFFFFF", fontSize: 13 }}>✓</Text>
                    </If>
                  </View>
                </If>
                <Text style={{ fontSize: s.touch() ? 13 : 12, color: c().muted, fontWeight: 500 }}>
                  {"#" + item().id}
                </Text>
                <Text
                  class="flex-1 min-w-0"
                  style={{
                    fontSize: s.touch() ? 13 : 12,
                    numberOfLines: 1,
                    color: c().accent,
                    fontWeight: 600,
                  }}
                >
                  {item().category || t("task.other")}
                </Text>
                <If when={!!item().source}>
                  <Text
                    style={{
                      fontSize: s.touch() ? 13 : 12,
                      numberOfLines: 1,
                      maxWidth: "40%",
                      color: c().muted,
                    }}
                  >
                    {item().source}
                  </Text>
                </If>
              </View>
              <Text
                style={{
                  fontSize: s.touch() ? 16 : 15,
                  lineHeight: 22,
                  color: c().text,
                  fontWeight: 600,
                  numberOfLines: 3,
                  paddingRight: s.phone() && direct(item()) ? 38 : 0,
                }}
              >
                {item().title}
              </Text>
              <If when={!!p.excerpt?.(item().id)}>
                <Text
                  testID={"match-" + item().id}
                  class="rounded-md px-2 py-1"
                  style={{
                    fontSize: 13,
                    lineHeight: 19,
                    numberOfLines: 2,
                    backgroundColor: c().tint,
                    color: c().accent,
                  }}
                >
                  {p.excerpt?.(item().id)}
                </Text>
              </If>
              <If when={item().container || item().parentID}>
                <Text style={{ color: c().accent, fontSize: s.touch() ? 13 : 12 }}>
                  {item().container
                    ? t("inbox.progress", { done: item().completed, total: item().childCount })
                    : t("split.parent") + " #" + item().parentID}
                </Text>
              </If>
              <If when={!!item().designProgress}>
                <Text style={{ fontSize: s.touch() ? 13 : 12, color: c().accent }}>
                  {t("studio.progress") + " · " + item().designProgress}
                </Text>
              </If>
              <If when={!item().container}>
                <View class="flex-row flex-wrap items-center gap-2 pt-1">
                  <View class="flex-1 min-w-0 flex-row items-center gap-1">
                    <View
                      class="rounded-full"
                      style={{
                        width: 7,
                        height: 7,
                        backgroundColor: item().done ? c().accent : item().owner ? c().muted : c().amber,
                      }}
                    />
                    <Text
                      class="flex-1"
                      style={{ fontSize: s.touch() ? 13 : 12, color: c().muted, numberOfLines: 1 }}
                    >
                      {item().owner || t("task.pending")}
                    </Text>
                  </View>
                  <Text style={{ fontSize: s.touch() ? 13 : 12, color: c().muted }}>
                    {item().done
                      ? t("task.doneDate", { date: item().done })
                      : item().schedule || t("task.unscheduled")}
                  </Text>
                  <If when={Number(item().days) > 0}>
                    <View
                      class="rounded-md px-2 py-1"
                      style={{ backgroundColor: chosen(item().id) ? c().surface : c().canvas }}
                    >
                      <Text style={{ fontSize: s.touch() ? 13 : 12, color: c().text, fontWeight: 600 }}>
                        {t("common.days", { days: item().days })}
                      </Text>
                    </View>
                  </If>
                </View>
              </If>
            </Button>
            <If when={!!p.actions}>{p.actions?.(item().id)}</If>
          </View>
        )}
      </Each>
      <If when={!!action() && s.page() === "home"}>
        <BoardActions s={s} draft={action()!} close={() => action.set(null)} />
      </If>
    </View>
  );
}
