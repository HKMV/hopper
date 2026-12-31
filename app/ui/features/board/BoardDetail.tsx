import { computed, Text, View } from "nsgo";
import { Button } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { card } from "hopper/native";
import type { State } from "../../state/workspace";
import { Note } from "../../shared/Typography";
import { actionStyle } from "../../shared/controls";

export function BoardDetail(p: { s: State; row: card; open: (item: card) => void }) {
  const s = p.s,
    c = s.colors;
  const task = computed(() => {
    s.revision();
    return s.go.edit(p.row.id);
  });
  const links = computed(() => {
    s.revision();
    return s.go.linkedWork(p.row.id) || [];
  });
  return (
    <View
      testID="board-detail"
      class="rounded-xl gap-3 p-4"
      style={{ backgroundColor: c().surface, borderWidth: 1, borderColor: c().line }}
    >
      <Text style={{ fontSize: 13, color: c().accent, fontWeight: 600 }}>
        {"#" + p.row.id + "  " + (p.row.category || t("task.other"))}
      </Text>
      <Text style={{ fontSize: 17, lineHeight: 23, color: c().text, fontWeight: 700 }}>{p.row.title}</Text>
      <Note
        s={s}
        text={[
          p.row.owner || t("task.pending"),
          p.row.plan || t("task.unscheduled"),
          t("common.days", { days: p.row.days }),
        ].join(" · ")}
      />
      <View class="flex-row flex-wrap gap-2">
        <Button
          text={t("editor.edit")}
          testID="board-detail-edit"
          onPress={() => s.edit(p.row.id)}
          style={actionStyle(s)}
        />
        <Button
          text={t("uxboard.actions")}
          testID="board-detail-actions"
          variant="secondary"
          onPress={() => p.open(p.row)}
          style={actionStyle(s)}
        />
      </View>
      <If when={!!p.row.source}>
        <Note s={s} text={t("editor.sourceApp") + " · " + p.row.source} />
      </If>
      <If when={!!p.row.sourcePerson}>
        <Note s={s} text={t("editor.sourcePerson") + " · " + p.row.sourcePerson} />
      </If>
      <If when={task().text !== p.row.title}>
        <Text style={{ fontSize: 14, lineHeight: 21, color: c().text, numberOfLines: 18 }}>
          {task().text}
        </Text>
      </If>
      <If when={!!task().acceptance}>
        <Text style={{ fontSize: 14, color: c().text }}>{task().acceptance}</Text>
      </If>
      <Each of={links()} key="index">
        {(line) => <Note s={s} text={line()} />}
      </Each>
    </View>
  );
}
