import { animateDisclosure } from "../motion";
import { computed, effect, signal, Text, View } from "nsgo";
import { Button as Cell } from "nsgo/base";
import { t } from "nsgo/i18n";
import type { calendarDay, cell } from "hopper/native";
import type { State } from "../../state/workspace";
import { ScheduleDetails } from "./ScheduleDetails";
import { HelpNote, Note } from "../Typography";

const columns = [0, 1, 2, 3, 4, 5, 6];

export function ScheduleCalendar({ s }: { s: State }) {
  const c = s.colors;
  const year = () => s.span() === 2;
  const inBoard = s.tab() === 1;
  const chosen = inBoard ? s.board.day : signal("");
  if (!inBoard)
    effect(() => {
      s.span();
      s.anchor();
      chosen.set("");
    });
  const blocks = computed(() => {
    s.revision();
    return s.go.scheduleCalendar(s.tab(), s.span(), s.anchor()) || [];
  });
  const periods = computed(() =>
    (s.data().cells || []).map((it, i) => ({
      ...it,
      daysInGrid: (blocks()[i]?.days || []).map((day, col) => ({ ...day, col })),
    })),
  );
  const summary = (period: cell) => t("period.cell", { count: period.count, days: period.days });
  const drill = (period: cell) => s.period(s.span() - 1, period.start || "");
  const heat = (n: number) => (n === 0 ? c().track : c().accent);
  const opacity = (n: number) => (n === 1 ? 0.32 : n === 2 ? 0.62 : 1);
  const label = (d: calendarDay) => d.date + " · " + d.count + (d.title ? " · " + d.title : "");
  const width = signal(0);
  const tight = () => (width() || s.availableWidth() - 52) < 600;
  const weekWidth = () => (tight() ? 44 : 128);
  const active = computed(() =>
    chosen()
      ? periods()
          .flatMap((row) => row.daysInGrid)
          .find((d) => d.date === chosen())
      : undefined,
  );
  function toggle(key: string) {
    animateDisclosure(s);
    chosen.set(chosen() === key ? "" : key);
  }
  return (
    <View
      class="gap-2 min-w-0"
      style={{ width: "100%" }}
      onLayout={({ bounds }) => width.set(bounds.size.width)}
    >
      <View class="flex-row items-center gap-2 flex-wrap">
        <Text class="flex-1" style={{ fontSize: 16, fontWeight: 600, color: c().text }}>
          {t(year() ? "scheduleViews.heat" : "scheduleViews.calendar")}
        </Text>
        <If when={year()}>
          <View class="flex-row items-center gap-1">
            <Text style={{ fontSize: 12, color: c().muted }}>{t("scheduleViews.level")}</Text>
            <Each of={[0, 1, 2, 3]} key={(n) => n}>
              {(n) => (
                <View class="flex-row items-center gap-1">
                  <View
                    class="rounded-sm"
                    style={{ width: 10, height: 10, backgroundColor: heat(n()), opacity: opacity(n()) }}
                  />
                  <Text style={{ fontSize: 12, color: c().muted }}>{n() === 3 ? "3+" : String(n())}</Text>
                </View>
              )}
            </Each>
          </View>
        </If>
      </View>
      <If
        when={year()}
        else={
          <View
            class="rounded-xl gap-1"
            style={{
              backgroundColor: c().surface,
              padding: tight() ? 4 : 10,
              borderWidth: 1,
              borderColor: c().line,
            }}
          >
            <View class="flex-row items-center" style={{ height: 24 }}>
              <Each of={columns} key={(n) => n}>
                {(n) => (
                  <View class="flex-1 items-center">
                    <Text style={{ fontSize: 12, fontWeight: 600, color: c().muted }}>
                      {t("scheduleViews.weekdays").split(" ")[n()]}
                    </Text>
                  </View>
                )}
              </Each>
              <View class="items-center" style={{ width: weekWidth() }}>
                <Text style={{ fontSize: 12, color: c().muted }}>{t("period.week")}</Text>
              </View>
            </View>
            <Each of={periods()} key={(row) => row.index}>
              {(row) => (
                <View class="gap-1">
                  <View class="flex-row items-center">
                    <Each of={row().daysInGrid} key={(d) => d.col}>
                      {(day) => (
                        <View class="flex-1 min-w-0" style={{ paddingHorizontal: tight() ? 0 : 1 }}>
                          <If when={!!day().number}>
                            <Cell
                              class="rounded-md justify-center active:opacity-70"
                              testID={"calendar-day-" + day().number}
                              accessibilityLabel={label(day())}
                              selected={chosen() === day().date}
                              onPress={() => toggle(day().date || "")}
                              style={{
                                height: tight() ? 48 : s.dense() ? 54 : 66,
                                borderWidth: 1,
                                borderColor:
                                  chosen() === day().date || day().today
                                    ? c().accent
                                    : day().count
                                      ? c().tint
                                      : c().rail,
                                backgroundColor:
                                  chosen() === day().date ? c().solid : day().count ? c().tint : c().rail,
                              }}
                            >
                              <View class="items-center">
                                <Text
                                  style={{
                                    fontSize: 14,
                                    fontWeight: day().today ? 700 : 500,
                                    color:
                                      chosen() === day().date
                                        ? "#FFFFFF"
                                        : day().today
                                          ? c().accent
                                          : c().text,
                                  }}
                                >
                                  {String(day().number)}
                                </Text>
                                <If when={day().count > 0}>
                                  <Text
                                    style={{
                                      fontSize: 12,
                                      color: chosen() === day().date ? "#FFFFFF" : c().accent,
                                      numberOfLines: 1,
                                      maxWidth: "92%",
                                      fontWeight: 600,
                                    }}
                                  >
                                    {tight()
                                      ? day().count > 99
                                        ? "99+"
                                        : String(day().count)
                                      : (day().count > 1 ? day().count + " · " : "") + (day().title || "")}
                                  </Text>
                                </If>
                              </View>
                              <If when={!!day().continued || !!day().continues}>
                                <View
                                  style={{
                                    height: 3,
                                    marginTop: 3,
                                    marginLeft: day().continued ? 0 : 10,
                                    marginRight: day().continues ? 0 : 10,
                                    backgroundColor: chosen() === day().date ? "#FFFFFF" : c().accent,
                                  }}
                                />
                              </If>
                            </Cell>
                          </If>
                        </View>
                      )}
                    </Each>
                    <Cell
                      class="items-center justify-center rounded-md active:opacity-70"
                      style={{
                        width: weekWidth(),
                        height: tight() ? 48 : s.dense() ? 54 : 66,
                        backgroundColor: c().canvas,
                      }}
                      testID={"period-" + row().index}
                      accessibilityLabel={t("period.weekOf", { date: row().start }) + " · " + summary(row())}
                      onPress={() => drill(row())}
                    >
                      <Text style={{ fontSize: tight() ? 18 : 14, color: c().accent, fontWeight: 600 }}>
                        {tight()
                          ? "›"
                          : t("period.dayRange", { first: row().first, last: row().last }) + "  ›"}
                      </Text>
                      <If when={!tight()}>
                        <Text style={{ fontSize: 12, color: c().muted, numberOfLines: 1 }}>
                          {summary(row())}
                        </Text>
                      </If>
                    </Cell>
                  </View>
                  <If when={!!chosen() && row().daysInGrid.some((d) => d.date === chosen())}>
                    <ScheduleDetails
                      s={s}
                      title={chosen()}
                      start={chosen()}
                      ids={active()?.taskIDs || []}
                      prefix="calendar"
                      dismiss={() => toggle("")}
                    />
                  </If>
                </View>
              )}
            </Each>
          </View>
        }
      >
        <View class="flex-row flex-wrap">
          <Each of={periods()} key={(row) => row.index}>
            {(row) => (
              <View style={{ width: tight() ? "50%" : "25%", padding: 3 }}>
                <Cell
                  class="rounded-xl gap-1 active:opacity-70"
                  style={{
                    padding: tight() ? 8 : 11,
                    backgroundColor: c().surface,
                    borderColor: c().line,
                    borderWidth: 1,
                  }}
                  testID={"period-" + row().index}
                  onPress={() => drill(row())}
                  accessibilityLabel={t("period.monthName", { month: row().first }) + " · " + summary(row())}
                >
                  <View class="flex-row items-center">
                    <Text class="flex-1" style={{ fontSize: 14, color: c().text, fontWeight: 600 }}>
                      {t("period.monthName", { month: row().first })}
                    </Text>
                    <Text style={{ fontSize: 16, color: c().accent }}>›</Text>
                  </View>
                  <View
                    testID={"heat-" + row().index}
                    class="flex-row flex-wrap"
                    style={{ height: tight() ? 54 : 66 }}
                  >
                    <Each of={row().daysInGrid} key={(d) => d.col}>
                      {(day) => (
                        <View style={{ width: "14.28%", padding: 1, height: tight() ? 9 : 11 }}>
                          <If when={!!day().number}>
                            <View
                              class="flex-1 rounded-sm"
                              style={{
                                backgroundColor: heat(day().count),
                                opacity: opacity(day().count),
                                borderWidth: day().today ? 1 : 0,
                                borderColor: c().text,
                              }}
                            />
                          </If>
                        </View>
                      )}
                    </Each>
                  </View>
                  <Text style={{ fontSize: 12, color: c().muted, numberOfLines: 1 }}>{summary(row())}</Text>
                </Cell>
              </View>
            )}
          </Each>
        </View>
      </If>
      <If when={s.tab() !== 3} else={<Note s={s} text={t("scheduleViews.completed")} />}>
        <HelpNote
          s={s}
          id="calendar"
          summary={t(year() ? "scheduleViews.annualSummary" : "scheduleViews.projectedSummary")}
          detail={t(year() ? "scheduleViews.annual" : "scheduleViews.projected")}
        />
      </If>
    </View>
  );
}

// Form Monday–Sunday from the same projected calendar days as the month
// view, including weeks crossing a month or year boundary.
export function WeekAgenda({ s }: { s: State }) {
  const c = s.colors;
  const chosen = s.board.day;
  const days = computed(() => {
    const start = s.go.view(1, 0, s.data().previous || "").next || "";
    const end = s.data().next || "";
    const months = start.slice(0, 7) === end.slice(0, 7) ? [start] : [start, end];
    return months
      .flatMap((date) => s.go.scheduleCalendar(1, 1, date) || [])
      .flatMap((week) => week.days || [])
      .filter((day) => !!day.date && day.date >= start && day.date < end);
  });
  const count = computed(() => new Set(days().flatMap((day) => day.taskIDs || [])).size);
  return (
    <View class="gap-2">
      <Text role="header" style={{ fontSize: 16, fontWeight: 600, color: c().text }}>
        {t("views.schedule")}
      </Text>
      <Note s={s} text={t("views.inWeek", { count: count() })} />
      <Each of={days()} key={(day) => day.date}>
        {(day, i) => (
          <View class="gap-1">
            <Cell
              class="flex-row items-center gap-2 px-3 py-2 rounded-lg active:opacity-70"
              testID={"agenda-day-" + i()}
              style={{ backgroundColor: day().date === chosen() ? c().tint : c().surface, minHeight: 54 }}
              expanded={day().date === chosen()}
              onPress={() => chosen.set(day().date === chosen() ? "" : day().date || "")}
            >
              <Text style={{ fontSize: 14, fontWeight: 600, color: day().today ? c().accent : c().text }}>
                {t("scheduleViews.weekdays").split(" ")[i()] + "  " + day().date?.slice(5)}
              </Text>
              <Text class="flex-1 min-w-0" style={{ fontSize: 14, color: c().muted, numberOfLines: 2 }}>
                {day().title || "—"}
              </Text>
              <Text style={{ fontSize: 14, color: c().accent }}>{String(day().count) + "  ›"}</Text>
            </Cell>
            <If when={day().date === chosen()}>
              <ScheduleDetails
                s={s}
                title={chosen()}
                start={chosen()}
                prefix="agenda"
                ids={day().taskIDs || []}
                dismiss={() => chosen.set("")}
              />
            </If>
          </View>
        )}
      </Each>
    </View>
  );
}
