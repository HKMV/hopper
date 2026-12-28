import { Clipboard, computed, Text, View } from "nsgo";
import { t } from "nsgo/i18n";
import type { card } from "hopper/native";
import { Action, Heading, Note } from "./controls";
import { stages, type State } from "./state";

function Cards(p: { s: State; list: card[]; prefix?: string; select?: boolean }) {
  const s = p.s,
    c = s.colors;
  return (
    <Each of={p.list} key={(item) => item.id}>
      {(item) => (
        <View
          role="button"
          testID={(p.prefix || "item-") + item().id}
          class="gap-2 rounded-xl active:opacity-75"
          style={{
            padding: 14,
            backgroundColor: c().surface,
            borderWidth: 1,
            borderColor: p.select && s.selected() === item().id ? c().accent : c().line,
          }}
          onPress={() => (p.select ? s.selected.set(item().id) : s.edit(item().id))}
        >
          <Text style={{ fontSize: 12, color: c().accent, fontWeight: 600 }}>
            {item().category || t("task.other")}
          </Text>
          <Text style={{ fontSize: 16, color: c().text, fontWeight: 600, numberOfLines: 3 }}>
            {item().title}
          </Text>
          <View class="flex-row items-center gap-2 pt-2">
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
        </View>
      )}
    </Each>
  );
}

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
      <Note s={s} text={t("pool.queue", { count: list().length })} />
      <If
        when={list().length}
        else={
          <View class="items-center rounded-2xl gap-3 px-6 py-10" style={{ backgroundColor: c().surface }}>
            <Heading s={s} title={t("pool.empty")} />
            <Note s={s} text={t("pool.captureHint")} />
            <Action s={s} id="capture" primary label={t("editor.new")} press={() => s.edit(0)} />
          </View>
        }
      >
        <View class="flex-row gap-4 items-start">
          <View class="flex-1 gap-3">
            <Cards s={s} select={!s.phone()} list={list()} />
          </View>
          <If when={!s.phone()}>
            <View class="flex-1 gap-4 rounded-2xl p-5" style={{ backgroundColor: c().surface }}>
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
              <Action s={s} id="assign" primary label={t("pool.assign")} press={() => s.edit(detail().id)} />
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

export function Board({ s }: { s: State }) {
  const c = s.colors,
    items = (lane: number) => s.data().lanes?.[lane] || [];
  return (
    <View class="gap-3">
      <View class="flex-row items-center gap-2">
        <Heading s={s} title={t("board.title")} />
        <View class="flex-1" />
        <Note s={s} text={t("board.scheduled", { count: s.data().count })} />
      </View>
      <If when={s.data().unplanned}>
        <Note s={s} text={t("board.unplanned", { count: s.data().unplanned })} />
      </If>
      <If when={s.phone()}>
        <View class="flex-row gap-1 flex-wrap">
          <Each of={stages}>
            {(stage, i) => (
              <Action
                s={s}
                id={"lane-" + i()}
                label={t(stage()) + "  " + items(i()).length}
                grow
                small
                active={s.lane() === i()}
                press={() => s.lane.set(i())}
              />
            )}
          </Each>
        </View>
      </If>
      <View class="flex-row gap-3 items-start">
        <Each of={stages}>
          {(stage, i) => (
            <If when={!s.phone() || i() === s.lane()}>
              <View class="flex-1 min-w-0 gap-3">
                <If when={!s.phone()}>
                  <View class="flex-row items-center gap-2 py-2">
                    <View
                      class="rounded-full"
                      style={{
                        width: 9,
                        height: 9,
                        backgroundColor: i() === 0 ? "#D99B3A" : i() === 1 ? c().accent : "#8191AC",
                      }}
                    />
                    <Text style={{ fontSize: 15, fontWeight: 600, color: c().text }}>{t(stage())}</Text>
                    <Note s={s} text={String(items(i()).length)} />
                  </View>
                </If>
                <Cards s={s} list={items(i())} />
                <If when={!items(i()).length}>
                  <View
                    class="items-center rounded-xl py-6 px-3"
                    style={{ borderWidth: 1, borderColor: c().line }}
                  >
                    <Note s={s} text={t("board.emptyLane")} />
                  </View>
                </If>
              </View>
            </If>
          )}
        </Each>
      </View>
    </View>
  );
}

export function People({ s }: { s: State }) {
  const c = s.colors,
    report = () => s.tab() === 3;
  async function copy() {
    try {
      await Clipboard.writeText(s.data().report || "");
      s.notice.set("report.copied");
    } catch {
      s.notice.set("report.copyError");
    }
  }
  return (
    <View class="gap-3">
      <Heading
        s={s}
        title={
          report() ? t(["report.weekly", "report.monthly", "report.annual"][s.span()]) : t("team.workload")
        }
      />
      <If when={report()} else={<Note s={s} text={t("team.workDays", { days: s.data().capacity })} />}>
        <Note s={s} text={t("report.summary", { count: s.data().count, days: s.data().days })} />
        <If when={s.data().count} else={<Note s={s} text={t("report.empty")} />}>
          <Action
            s={s}
            id="copy"
            active
            label={t(s.notice() === "report.copied" ? "report.copied" : "report.copy")}
            press={copy}
          />
        </If>
      </If>
      <If when={!report() && !s.data().count}>
        <Note s={s} text={t("team.noPlans")} />
      </If>
      <Each of={s.data().groups || []} key={(g) => g.name}>
        {(g) => (
          <View class="gap-2">
            <View class="rounded-xl gap-3 p-4" style={{ backgroundColor: c().surface }}>
              <View class="flex-row items-center gap-3">
                <View class="flex-1">
                  <Heading s={s} title={g().name || ""} />
                </View>
                <Text style={{ color: c().accent, fontWeight: 700 }}>
                  {t("common.days", { days: g().used })}
                </Text>
              </View>
              <If when={!report()}>
                <View class="h-2 rounded-full" style={{ backgroundColor: c().canvas }}>
                  <View
                    class="h-2 rounded-full"
                    style={{
                      width: `${g().ratio * 100}%`,
                      backgroundColor: g().over ? c().warn : c().accent,
                    }}
                  />
                </View>
                <Text style={{ color: g().over ? c().warn : c().muted, fontSize: 13 }}>
                  {t(g().over ? "team.over" : "team.available", { days: g().balance })}
                </Text>
              </If>
            </View>
            <Cards s={s} list={g().items || []} prefix={report() ? "report-" : "item-"} />
          </View>
        )}
      </Each>
      <If when={!report() && s.data().unowned?.length}>
        <Heading s={s} title={t("team.needsOwner")} />
        <Cards s={s} list={s.data().unowned || []} />
        <Action s={s} id="go-pool" label={t("team.goPool")} active press={() => s.navigate(0)} />
      </If>
      <If when={!report() && s.data().waiting?.length}>
        <Heading s={s} title={t("team.needsPlan")} />
        <Cards s={s} list={s.data().waiting || []} />
      </If>
    </View>
  );
}
