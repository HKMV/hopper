import { computed, signal, Text, View, untracked } from "nsgo";
import { Button as Row } from "nsgo/base";
import { Button, Meter, Select, Tabs } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { group } from "hopper/native";
import type { State } from "../state";
import { Heading, Note } from "../shared/Typography";
import { ScheduleMatrix } from "./ScheduleMatrix";
import { Cards } from "../shared/TaskCards";
import { PeriodOverview } from "../shared/Timeline";
import { touchTab, viewPreference } from "../shared/viewPreference";

const orders = ["byFree", "byUsed", "byName"];
const modes = ["overview", "matrix", "details"];

export function People({ s }: { s: State }) {
  const c = s.colors;
  const report = () => s.tab() === 3;
  const mode = viewPreference(s, "people", modes);
  const sort = viewPreference(s, "peopleOrder", orders);
  const owner = signal(untracked(() => s.returnCell()?.owner || ""));
  const overview = () => !report() && mode.current() === "overview";
  const groups = computed(() => {
    const list = s.data().groups || [];
    if (report()) return list;
    return [...list].sort((a, b) => {
      if (sort.current() === "byName") return (a.name || "").localeCompare(b.name || "");
      const diff = Number(a.used) - Number(b.used);
      return sort.current() === "byUsed" ? -diff : diff;
    });
  });
  const allocated = computed(() =>
    Number(
      groups()
        .reduce((sum, g) => sum + Number(g.used), 0)
        .toFixed(2),
    ),
  );
  const over = computed(() => groups().filter((g) => g.over).length);
  // One following-period snapshot supplies every person's weekly load and
  // the current period's start date for assignment, even across year boundaries.
  const following = computed(() => s.go.view(2, s.span(), s.data().next || ""));
  const nextLoads = computed(() => new Map((following().groups || []).map((g) => [g.name, g])));
  const selected = computed(() => groups().find((g) => g.name === owner()));
  const visible = computed(() => {
    const current = selected();
    return !report() && current && mode.current() === "details" ? [current] : groups();
  });
  function inspect(name: string) {
    owner.set(name);
    mode.select("details");
  }
  return (
    <View class="gap-3">
      <If when={!report()}>
        <View class="flex-row items-center gap-2">
          <View class="flex-1 min-w-0">
            <Heading s={s} title={t("team.workload")} />
          </View>
          <Button
            testID="manage-people"
            icon="users"
            text={t("directory.people")}
            variant="tinted"
            style={{ minHeight: 44 }}
            size="small"
            onPress={() => s.page.set("person")}
          />
        </View>
        <View
          class="gap-2"
          style={{ flexDirection: s.phone() || s.availableWidth() < 720 ? "column" : "row" }}
        >
          <View style={{ flexGrow: 1, maxWidth: 480 }}>
            <Tabs
              variant="underline"
              equal
              tabStyle={touchTab}
              accessibilityLabel={t("team.workload")}
              value={mode.current()}
              options={modes.map((value) => ({
                value,
                label: t("views." + value),
                testID: "people-view-" + value,
              }))}
              onChange={({ value }) => {
                owner.set("");
                s.returnCell.set(null);
                mode.select(value);
              }}
            />
          </View>
          <If when={mode.current() !== "matrix" && groups().length > 1}>
            <If
              when={!!selected() && mode.current() === "details"}
              else={
                <Select
                  testID="people-sort"
                  accessibilityLabel={t("actions.sort")}
                  style={{ width: s.phone() ? "100%" : 196, height: 44 }}
                  value={sort.current()}
                  options={orders.map((value) => ({ value, label: t("views." + value) }))}
                  onChange={({ value }) => sort.select(value)}
                />
              }
            >
              <Button
                testID="people-show-all"
                variant="secondary"
                text={t("views.backAll")}
                style={{ minHeight: 44 }}
                onPress={() => owner.set("")}
              />
            </If>
          </If>
        </View>
        <If when={overview() && !!groups().length}>
          <View class="flex-row flex-wrap gap-2 items-center">
            <Text testID="team-capacity" style={{ fontSize: 15, fontWeight: 600, color: c().text }}>
              {t("views.capacity", { capacity: groups().length * s.data().capacity, used: allocated() })}
            </Text>
            <If when={!!over()}>
              <Text testID="team-over" style={{ fontSize: 14, fontWeight: 600, color: c().warn }}>
                {t("views.teamOver", { count: over() })}
              </Text>
            </If>
          </View>
        </If>
        <If when={mode.current() === "matrix" && !!groups().length}>
          <ScheduleMatrix s={s} />
        </If>
        <Note s={s} text={t("team.workDays", { days: s.data().capacity })} />
        <If when={!s.data().count}>
          <Note s={s} text={t("team.noPlans")} />
        </If>
      </If>
      <If when={report() || mode.current() !== "matrix"}>
        <Each of={visible()} key={(g) => g.name}>
          {(g, index) => (
            <View class="rounded-xl gap-2 p-3" style={{ backgroundColor: c().surface }}>
              <If
                when={overview()}
                else={
                  <View class="flex-row items-center gap-2">
                    <View class="flex-1 min-w-0">
                      <Heading s={s} title={g().name || ""} />
                    </View>
                    <Text style={{ color: c().accent, fontWeight: 700 }}>
                      {t("common.days", { days: g().used })}
                    </Text>
                  </View>
                }
              >
                <Row
                  testID={"person-detail-" + index()}
                  class="gap-2 active:opacity-70"
                  style={{ minHeight: 44 }}
                  accessibilityLabel={g().name + " · " + t("views.details")}
                  onPress={() => inspect(g().name || "")}
                >
                  <View class="flex-row items-center gap-2">
                    <View class="flex-1 min-w-0">
                      <Heading s={s} title={g().name || ""} />
                    </View>
                    <Text style={{ color: g().over ? c().warn : c().accent, fontWeight: 600, fontSize: 14 }}>
                      {t("common.days", { days: g().used }) +
                        "   ·   " +
                        Math.round((Number(g().used) * 100) / Math.max(1, s.data().capacity)) +
                        "%   ›"}
                    </Text>
                  </View>
                  <Meter value={g().ratio} variant={g().over ? "warn" : "accent"} />
                </Row>
                <View class="flex-row items-center gap-2">
                  <View class="flex-1 min-w-0 gap-1">
                    <Text style={{ color: g().over ? c().warn : c().text, fontSize: 14 }}>
                      {t(g().over ? "team.over" : "team.available", { days: g().balance })}
                    </Text>
                    <If when={s.span() === 0}>
                      <NextWeek s={s} name={g().name || ""} load={nextLoads().get(g().name)} />
                    </If>
                  </View>
                  <Button
                    testID={"person-assign-" + index()}
                    style={{ minHeight: 44 }}
                    variant="tinted"
                    size="small"
                    text={t("views.assign")}
                    onPress={() => s.startFor(g().name || "", following().previous || "")}
                  />
                </View>
              </If>
              <If when={!overview() || (groups().length === 1 && s.span() === 0)}>
                <If when={!g().items?.length}>
                  <Note s={s} text={t("scheduleViews.empty")} />
                </If>
                <Cards s={s} list={g().items || []} prefix={report() ? "report-" : "item-"} />
              </If>
            </View>
          )}
        </Each>
        <If when={!report() && (overview() || !selected()) && !!s.data().unowned?.length}>
          <Heading s={s} title={t("team.needsOwner")} />
          <Cards s={s} list={s.data().unowned || []} />
          <Button testID="go-pool" text={t("team.goPool")} variant="tinted" onPress={() => s.navigate(0)} />
        </If>
        <If when={!report() && !!s.data().waiting?.length}>
          <If when={overview() || !selected() || s.data().waiting?.some((task) => task.owner === owner())}>
            <Heading s={s} title={t("team.needsPlan")} />
            <Cards
              s={s}
              list={(s.data().waiting || []).filter(
                (task) => overview() || !selected() || task.owner === owner(),
              )}
            />
          </If>
        </If>
      </If>
      <If when={!report() && mode.current() !== "details"}>
        <PeriodOverview s={s} />
      </If>
    </View>
  );
}

function NextWeek(p: { s: State; name: string; load?: group }) {
  const s = p.s;
  return (
    <Row
      testID={"next-load-" + p.name}
      class="justify-center active:opacity-70"
      style={{ minHeight: 44 }}
      onPress={() => s.startFor(p.name, s.data().next || "")}
    >
      <Text style={{ fontSize: 13, color: s.colors().muted }}>
        {t("views.adjacent", { date: s.data().next })}
      </Text>
      <Text style={{ fontSize: 13, color: p.load?.over ? s.colors().warn : s.colors().accent }}>
        {t(p.load?.over ? "team.over" : "team.available", { days: p.load?.balance }) + "  ›"}
      </Text>
    </Row>
  );
}
