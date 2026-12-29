import { Button } from "nsgo/base";
import { Text, View } from "nsgo";
import { t } from "nsgo/i18n";
import { type card } from "hopper/native";
import { type State } from "../state";
import { Note } from "./Typography";

export function Cards(p: { s: State; list: card[]; prefix?: string; select?: boolean }) {
  const s = p.s,
    c = s.colors;
  return (
    <Each of={p.list} key={(item) => item.id}>
      {(item) => (
        <Button
          selected={!!p.select && s.selected() === item().id}
          accessibilityLabel={item().title}
          testID={(p.prefix || "item-") + item().id}
          class="gap-2 rounded-lg active:opacity-75"
          style={{
            padding: 13,
            backgroundColor: p.select && s.selected() === item().id ? c().tint : c().surface,
            borderWidth: 1,
            borderColor: p.select && s.selected() === item().id ? c().accent : c().line,
          }}
          onPress={() => (p.select ? s.selected.set(item().id) : s.edit(item().id))}
        >
          <If when={!!item().designProgress}>
            <Text style={{fontSize:12, color:c().accent}}>{t("studio.progress") + " · " + item().designProgress}</Text>
          </If>
          <View class="flex-row items-center gap-2">
            <Text
              class="flex-1"
              style={{ fontSize: 12, numberOfLines: 1, color: c().accent, fontWeight: 600 }}
            >
              {item().category || t("task.other")}
            </Text>
            <If when={item().source}>
              <Text style={{ fontSize: 12, color: c().muted, numberOfLines: 1, maxWidth: "46%" }}>
                {item().source}
              </Text>
            </If>
          </View>
          <If when={item().container || item().parentID}>
            <Text style={{color:c().accent,fontSize:12}}>{item().container?t("split.root"):t("split.parent")+" #"+item().parentID}</Text>
          </If>
          <Text style={{ fontSize: 15, color: c().text, fontWeight: 600, numberOfLines: 3 }}>
            {item().title}
          </Text>
          <View class="flex-row items-center gap-2 pt-2" style={{ borderTopWidth: 1, borderColor: c().line }}>
            <Text class="flex-1" style={{ fontSize: 13, color: c().muted, numberOfLines: 1 }}>
              {item().owner || t("task.pending")}
            </Text>
            <Note
              s={s}
              text={
                item().done
                  ? t("task.doneDate", { date: item().done })
                  : item().schedule || t("task.unscheduled")
              }
            />
            <Text style={{ fontSize: 13, color: c().accent, fontWeight: 600 }}>
              {t("common.days", { days: item().days })}
            </Text>
          </View>
        </Button>
      )}
    </Each>
  );
}
