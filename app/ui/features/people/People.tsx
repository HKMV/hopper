import { computed, signal, Text, View, untracked } from "nsgo";
import { Button as Row, ResizablePanel } from "nsgo/base";
import { Button, Icon, Meter, ResizablePanelGroup, Select } from "nsgo/ui";
import { IconButton } from "../../shared/Tooltip";
import { t } from "nsgo/i18n";
import type { group } from "hopper/native";
import type { State } from "../../state/workspace";
import { Heading, HelpIcon, Note } from "../../shared/Typography";
import { ScheduleMatrix } from "./ScheduleMatrix";
import { Cards } from "../../shared/tasks/TaskCards";
import { PeriodOverview } from "../../shared/schedule/Timeline";
import { ScheduleTabs } from "../../shared/schedule/ScheduleTabs";
import { viewPreference } from "../../shared/viewPreference";
import { peopleColumn } from "./peopleColumn";
import { rowAction } from "../../shared/controls";

const orders = ["byFree", "byUsed", "byName"];
const modes = ["overview", "matrix", "details"];

export function People({ s }: { s: State }) {
  const c = s.colors;
  const report = () => s.tab() === 3;
  const mode = viewPreference(s, "people", modes);
  const sort = viewPreference(s, "peopleOrder", orders);
  const owner = signal(untracked(() => s.returnCell()?.owner || ""));
  const rules = signal(false);
  const compact = () => s.availableWidth() < 660;
  const contentWidth = () => Math.min(s.availableWidth(), 1500) - (s.phone() ? 24 : 52);
  const listWidth = peopleColumn(s, "peopleWidth");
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
  const split = () => overview() && contentWidth() >= 690 && groups().length > 1;
  const active = computed(() => selected() || groups().find((g) => g.items?.length) || groups()[0]);
  const maxListWidth = () => Math.min(590, contentWidth() - 360);
  function inspect(name: string) {
    owner.set(name);
    if (!split()) mode.select("details");
  }
  function allPeople() {
    return (
      <Button
        testID="people-show-all"
        variant="secondary"
        text={t("views.backAll")}
        style={rowAction}
        onPress={() => {
          owner.set("");
          mode.select("details");
        }}
      />
    );
  }
  function sorting() {
    return (
      <If when={mode.current() !== "matrix" && groups().length > 1}>
        <If
          when={!!selected() && mode.current() === "details"}
          else={
            <Select
              testID="people-sort"
              accessibilityLabel={t("actions.sort")}
              style={{ width: compact() ? 148 : 182, height: rowAction.height }}
              value={sort.current()}
              options={orders.map((value) => ({ value, label: t("views." + value) }))}
              onChange={({ value }) => sort.select(value)}
            />
          }
        >
          {allPeople()}
        </If>
      </If>
    );
  }
  function summary() {
    return (
      <If when={overview() && !!groups().length}>
        <Row
          testID="people-capacity-rules"
          expanded={rules()}
          class="flex-1 min-w-0 justify-center active:opacity-70"
          style={{ minHeight: 44 }}
          accessibilityLabel={
            t("views.capacity", { capacity: groups().length * s.data().capacity, used: allocated() }) +
            " · " +
            t("peopleNext.capacityHint")
          }
          onPress={() => rules.update((v) => !v)}
        >
          <View class="flex-row gap-1 items-center flex-wrap">
            <Text
              testID="team-capacity"
              style={{ fontSize: compact() ? 13 : 15, fontWeight: 600, color: c().text }}
            >
              {t(compact() ? "peopleNext.usage" : "views.capacity", {
                capacity: groups().length * s.data().capacity,
                used: allocated(),
              })}
            </Text>
            <If when={!!over()}>
              <Text testID="team-over" style={{ fontSize: 13, fontWeight: 600, color: c().warn }}>
                {t("views.teamOver", { count: over() })}
              </Text>
            </If>
          </View>
        </Row>
        <HelpIcon
          s={s}
          id="capacity-help"
          size={rowAction.height}
          detail={t("team.workDays", { days: s.data().capacity })}
          label={t("peopleNext.capacityHint")}
          expanded={rules()}
          toggle={() => rules.update((v) => !v)}
        />
      </If>
    );
  }
  function list() {
    return (
      <View
        testID="people-list"
        onLayout={({ bounds }) => listWidth.primary.set(bounds.size.height)}
        style={{ flexShrink: 0, gap: 8, paddingRight: split() ? 6 : 0 }}
      >
        <Each of={visible()} key={(g) => g.name}>
          {(g, index) => (
            <View
              class="rounded-xl"
              style={{
                backgroundColor: split() && active()?.name === g().name ? c().tint : c().surface,
                borderWidth: split() ? 1 : 0,
                borderColor: active()?.name === g().name ? c().accent : c().line,
                padding: overview() ? 8 : 12,
                gap: overview() ? 4 : 8,
              }}
            >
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
                  class="gap-1 active:opacity-70"
                  selected={split() && active()?.name === g().name}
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
                  <View class="flex-1 min-w-0">
                    <Text style={{ color: g().over ? c().warn : c().text, fontSize: 14 }}>
                      {t(g().over ? "team.over" : "team.available", { days: g().balance })}
                    </Text>
                    <If when={s.span() === 0}>
                      <NextWeek s={s} name={g().name || ""} load={nextLoads().get(g().name)} />
                    </If>
                  </View>
                  <Button
                    testID={"person-assign-" + index()}
                    style={rowAction}
                    variant="tinted"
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
      </View>
    );
  }
  return (
    <View style={{ gap: compact() ? 8 : 12 }}>
      <If when={!report()}>
        <View class="flex-row items-center justify-between gap-2">
          <ScheduleTabs
            accessibilityLabel={t("team.workload")}
            value={mode.current()}
            options={modes.map((value, index) => ({
              value,
              icon: ["chart-no-axes-column", "calendar-days", "clipboard-list"][index],
              label: t("views." + value),
              testID: "people-view-" + value,
            }))}
            onChange={({ value }) => {
              s.returnCell.set(null);
              owner.set("");
              mode.select(value);
            }}
          />
          <If
            when={!compact()}
            else={
              <If when={!s.phone()}>
                <IconButton
                  s={s}
                  testID="manage-people"
                  icon="users"
                  size={rowAction.height}
                  iconSize={19}
                  tint={c().accent}
                  accessibilityLabel={t("directory.people")}
                  onPress={() => s.page.set("person")}
                />
              </If>
            }
          >
            <View class="flex-row items-center gap-2">
              {sorting()}
              <Button
                testID="manage-people"
                icon="users"
                text={t("directory.people")}
                variant="outline"
                style={rowAction}
                onPress={() => s.page.set("person")}
              />
            </View>
          </If>
        </View>
        <If
          when={
            mode.current() !== "matrix" &&
            groups().length > 0 &&
            (overview() || (compact() && groups().length > 1))
          }
        >
          <View class="flex-row items-center gap-1">
            {summary()}
            <If when={compact()}>{sorting()}</If>
          </View>
        </If>
        <If when={rules() && overview()}>
          <Note s={s} text={t("team.workDays", { days: s.data().capacity })} />
        </If>
        <If when={mode.current() === "matrix" && !!groups().length}>
          <ScheduleMatrix s={s} />
        </If>
        <If when={!s.data().count}>
          <If when={!groups().length} else={<Note s={s} text={t("team.noPlans")} />}>
            <View
              class="items-center justify-center gap-3 rounded-xl py-6"
              style={{ backgroundColor: c().track }}
            >
              <Icon name="calendar-days" size={24} color={c().muted} />
              <Note s={s} text={t("team.noPlans")} />
            </View>
          </If>
        </If>
      </If>
      <If when={report() || mode.current() !== "matrix"}>
        <If when={split()} else={list()}>
          <ResizablePanelGroup
            testID="people-layout"
            handleAccessibilityLabel={t("peopleNext.resize")}
            style={{ width: "100%", height: listWidth.height(true) }}
          >
            <ResizablePanel
              minSize={294}
              maxSize={maxListWidth()}
              size={Math.min(
                maxListWidth(),
                Math.max(294, listWidth.width() || Math.round(contentWidth() * 0.41)),
              )}
              onResize={({ size }) => listWidth.resize(size)}
            >
              {list()}
            </ResizablePanel>
            <ResizablePanel minSize={330}>
              <View
                class="pl-2 gap-2"
                testID="people-inspector"
                style={{ flexShrink: 0 }}
                onLayout={({ bounds }) => listWidth.secondary.set(bounds.size.height)}
              >
                <View class="flex-row items-center gap-2">
                  <View class="flex-1 min-w-0">
                    <Heading s={s} title={active()?.name || ""} />
                  </View>
                  {allPeople()}
                </View>
                <If when={!active()?.items?.length}>
                  <Note s={s} text={t("scheduleViews.empty")} />
                </If>
                <Cards s={s} list={active()?.items || []} />
              </View>
            </ResizablePanel>
          </ResizablePanelGroup>
        </If>
        <If when={!report() && (overview() || !selected()) && !!s.data().unowned?.length}>
          <Heading s={s} title={t("team.needsOwner")} />
          <Cards s={s} list={s.data().unowned || []} />
          <Button
            style={rowAction}
            testID="go-pool"
            text={t("team.goPool")}
            variant="tinted"
            onPress={() => s.navigate(0)}
          />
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
