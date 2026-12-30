import { computed, signal, Scroll, Text, View } from "nsgo";
import { Button } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { card } from "hopper/native";
import { emptyBoardFilter, type State } from "../../state/workspace";
import { ActionPanel } from "../../shared/dialogs/ActionPanel";
import { ActionFooter } from "../../shared/ActionFooter";
import { TaskFilter } from "../../shared/tasks/TaskFilter";
import { actionStyle } from "../../shared/controls";

type Field = "project" | "module" | "owner";
export type BoardFilter = typeof emptyBoardFilter;
export function matchesBoard(row: card, f: BoardFilter) {
  return (
    (!f.project || row.project === f.project) &&
    (!f.module || row.module === f.module) &&
    (!f.owner || row.owner === f.owner) &&
    (!f.issue ||
      (f.issue === "issues"
        ? !!row.blocked || !!row.overdue
        : f.issue === "overdue"
          ? !!row.overdue
          : !!row.blocked))
  );
}
export function BoardFilters(p: {
  s: State;
  rows: card[];
  value: BoardFilter;
  apply: (next: BoardFilter) => void;
  cancel: () => void;
}) {
  const s = p.s,
    c = s.colors;
  const draft = signal(p.value),
    expanded = signal("");
  const count = computed(() => p.rows.filter((row) => matchesBoard(row, draft())).length);
  function field(key: Field, placeholder: string) {
    const options = computed(() =>
      Array.from(
        new Set(
          p.rows
            .filter((row) => key !== "module" || !draft().project || row.project === draft().project)
            .map((row) => row[key] || "")
            .filter(Boolean),
        ),
      )
        .sort()
        .map((value) => ({ value, label: value })),
    );
    return (
      <View class="gap-1">
        <If when={!s.phone()}>
          <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("editor." + key)}</Text>
        </If>
        <TaskFilter
          s={s}
          id={"board-filter-" + key}
          title={t("editor." + key)}
          searchable
          empty={t(placeholder)}
          value={draft()[key]}
          expanded={expanded() === key}
          expand={(id) => expanded.set(id ? key : "")}
          options={options()}
          change={(value) =>
            draft.update((f) => ({ ...f, [key]: value, ...(key === "project" ? { module: "" } : {}) }))
          }
        />
      </View>
    );
  }
  return (
    <ActionPanel
      s={s}
      id="board-filters-panel"
      title={t("boardNext.scope")}
      close={p.cancel}
      height={520}
      width={460}
      footer={
        <ActionFooter
          s={s}
          primary={{
            id: "board-filter-apply",
            text: t("boardNext.filterResults", { count: count() }),
            press: () => p.apply(draft()),
          }}
          secondary={{
            id: "board-filter-reset",
            text: t("inbox.reset"),
            press: () => {
              draft.set(emptyBoardFilter);
              expanded.set("");
            },
          }}
        />
      }
    >
      <Scroll class="flex-1" keyboardShouldPersistTaps="handled">
        <View class="p-4 gap-3">
          <View class="flex-row flex-wrap gap-2">
            <Each of={["any", "issues", "overdue", "blocked"]}>
              {(key) => (
                <Button
                  testID={"board-filter-" + key()}
                  style={actionStyle(s)}
                  text={t("boardNext." + key())}
                  variant={(draft().issue || "any") === key() ? "tinted" : "secondary"}
                  onPress={() => draft.update((f) => ({ ...f, issue: key() === "any" ? "" : key() }))}
                />
              )}
            </Each>
          </View>
          {field("project", "inbox.anyProject")}
          {field("module", "boardNext.allModules")}
          {field("owner", "boardNext.allPeople")}
        </View>
      </Scroll>
    </ActionPanel>
  );
}
