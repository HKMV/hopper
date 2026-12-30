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
  const first = computed(() =>
    current() && !detail().container && !detail().finished ? s.go.recommend(detail()).options?.[0] : undefined,
  );
  function weekly(name: string) {
    const load = s.go.preview(name, detail().plan || "", detail().id);
    return name + "    " + t(load.over ? "team.over" : "team.available", { days: load.balance });
  }
  return (
    <View class="gap-4">
      <View class="flex-row items-center gap-2">
        <View class="flex-1 min-w-0">
          <If when={list().length}>
            <Note s={s} text={t("pool.queue", { count: list().length })} />
          </If>
        </View>
        <Button
          testID="manage-projects"
          icon="inbox"
          text={t("directory.projects")}
          variant="tinted"
          size={s.phone() ? "default" : "small"}
          onPress={() => s.page.set("project")}
        />
      </View>
      <If
        when={list().length}
        else={
          <View
            class="items-center justify-center gap-3 self-center"
            style={{ maxWidth: 420, paddingHorizontal: 12, paddingVertical: s.phone() ? 48 : 100 }}
          >
            <View
              class="items-center justify-center rounded-2xl mb-1"
              style={{ width: 64, height: 64, backgroundColor: c().tint }}
            >
              <Icon name="inbox" size={32} color={c().accent} />
            </View>
            <Heading s={s} title={t("pool.empty")} />
            <Text style={{ color: c().muted, textAlign: "center", fontSize: 14, lineHeight: 21 }}>
              {t(
                s.shortcut() === "ready"
                  ? "capture.ready"
                  : s.shortcut() === "taken"
                    ? "capture.taken"
                    : "pool.captureHint",
              )}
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
          <View class="gap-3" style={{ width: s.phone() ? "100%" : "40%" }}>
            <Cards s={s} select={!s.phone()} list={list()} />
          </View>
          <If when={!s.phone()}>
            <View
              class="flex-1 gap-4 rounded-lg p-5"
              style={{ backgroundColor: c().surface, borderWidth: 1, borderColor: c().line }}
            >
              <Note s={s} text={t("pool.details")} />
              <Text style={{ fontSize: 17, lineHeight: 25, color: c().text }}>{detail().text}</Text>
              <If when={detail().source}>
                <Note s={s} text={t("capture.from", { app: detail().source })} />
              </If>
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
              <If when={!!first()}>
                <View class="rounded-lg gap-2 p-3" style={{ backgroundColor: c().tint }}>
                  <View class="flex-row items-center gap-2">
                    <Icon name="calendar-days" size={16} color={c().accent} />
                    <Text style={{ color: c().accent, fontSize: 13, fontWeight: 600 }}>{t("advice.title")}</Text>
                  </View>
                  <Text style={{ color: c().text, fontSize: 16, fontWeight: 600 }}>
                    {first()?.owner + " · " + first()?.plan}
                  </Text>
                  <Note s={s} text={t("advice.finish", { date: first()?.finish })} />
                  <Button
                    testID="pool-advice"
                    text={t("advice.open")}
                    variant="outline"
                    onPress={() => {
                      s.edit(detail().id);
                      s.planning.set(true);
                    }}
                  />
                </View>
              </If>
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
