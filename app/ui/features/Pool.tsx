import { computed, Text, View } from "nsgo";
import { Button, Icon } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";
import { Heading, Note } from "../shared/Typography";
import { Cards } from "../shared/TaskCards";

export function Pool({ s }: { s: State }) {
  const c = s.colors,
    list = () => s.data().pool || [];
  const current = computed(() => list().find((it) => it.id === s.selected()) || list()[0]);
  const detail = computed(() => s.go.edit(current()?.id || 0));
  function weekly(name: string) {
    const load = s.go.preview(name, detail().plan || "", detail().id);
    return name + "    " + t(load.over ? "team.over" : "team.available", { days: load.balance });
  }
  return (
    <View class="gap-4">
      <If when={list().length}>
        <Note s={s} text={t("pool.queue", { count: list().length })} />
      </If>
      <If
        when={list().length}
        else={
          <View
            class="items-center justify-center gap-3 self-center"
            style={{ maxWidth: 420, paddingHorizontal: 12, paddingVertical: s.phone() ? 74 : 136 }}
          >
            <View
              class="items-center justify-center rounded-2xl mb-1"
              style={{ width: 64, height: 64, backgroundColor: c().tint }}
            >
              <Icon name="inbox" size={32} color={c().accent} />
            </View>
            <Heading s={s} title={t("pool.empty")} />
            <Text style={{ color: c().muted, textAlign: "center", fontSize: 14, lineHeight: 21 }}>
              {t("pool.captureHint")}
            </Text>
            <Button
              testID="capture"
              text={t("editor.new")}
              icon="plus"
              variant="primary"
              onPress={() => s.edit(0)}
            />
          </View>
        }
      >
        <View class="flex-row gap-4 items-start">
          <View class="flex-1 gap-3">
            <Cards s={s} select={!s.phone()} list={list()} />
          </View>
          <If when={!s.phone()}>
            <View
              class="flex-1 gap-4 rounded-lg p-5"
              style={{ backgroundColor: c().surface, borderWidth: 1, borderColor: c().line }}
            >
              <Heading s={s} title={t("pool.details")} />
              <Text style={{ fontSize: 16, color: c().text }}>{detail().text}</Text>
              <Note
                s={s}
                text={
                  (current()?.category || t("task.other")) +
                  "   ·   " +
                  (current()?.schedule || t("task.unscheduled"))
                }
              />
              <Button
                testID="assign"
                variant="primary"
                text={t("pool.assign")}
                onPress={() => s.edit(detail().id)}
              />
              <If when={detail().plan}>
                <Heading s={s} title={t("pool.sameWeek")} />
                <Each of={s.data().people || []}>{(name) => <Note s={s} text={weekly(name())} />}</Each>
              </If>
            </View>
          </If>
        </View>
      </If>
    </View>
  );
}
