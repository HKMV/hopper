import {
  batch,
  cleanup,
  Storage,
  Scroll,
  windowSize,
  computed,
  effect,
  signal,
  Text,
  View,
  type GestureResponderEvent,
  type ResponderGestureState,
} from "nsgo";
import { Button as CardButton, ResizablePanel } from "nsgo/base";
import { Button, Meter, Tabs, ResizablePanelGroup } from "nsgo/ui";
import { IconButton } from "../../shared/Tooltip";
import { t } from "nsgo/i18n";
import type { card } from "hopper/native";
import { emptyBoardFilter, stages, type State } from "../../state/workspace";
import { Heading, Note } from "../../shared/Typography";
import { touchTab, viewPreference } from "../../shared/viewPreference";
import { ScheduleCalendar, WeekAgenda } from "../../shared/schedule/ScheduleCalendar";
import { BoardActions, boardDraft } from "../../shared/tasks/BoardActions";
import { BoardBatch } from "./BoardBatch";
import { BoardDetail } from "./BoardDetail";
import { BoardFilters, matchesBoard, type BoardFilter } from "./BoardFilters";
import { ScheduleTabs } from "../../shared/schedule/ScheduleTabs";
import { actionStyle, rowAction } from "../../shared/controls";

const gutter = 12;

export function Board({ s }: { s: State }) {
  const c = s.colors;
  const mode = viewPreference(s, "board", ["board", "calendar", "stats"]);
  const split = viewPreference(s, "boardSplit", ["off", "on", "detail"]);
  const canSplit = () => !s.phone() && s.availableWidth() >= 1200;
  const sideBySide = () => canSplit() && split.current() === "on";
  const detailsWidth = signal(0);
  // Persist a settled divider width, not every intermediate drag position.
  const widthKey = "hopper.views.boardDetailWidth";
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  Storage.getItem(widthKey)
    .then((raw) => {
      const size = Number(raw);
      if (!detailsWidth() && Number.isFinite(size) && size >= 296) detailsWidth.set(size);
    })
    .catch(() => {});
  function saveWidth() {
    resizeTimer = undefined;
    void Storage.setItem(widthKey, String(detailsWidth())).catch(() => s.notice.set("settings.error"));
  }
  function resize(size: number) {
    if (!inspecting()) return;
    detailsWidth.set(size);
    if (resizeTimer !== undefined) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(saveWidth, 350);
  }
  cleanup(() => {
    if (resizeTimer !== undefined) {
      clearTimeout(resizeTimer);
      saveWidth();
    }
  });
  const { focused, filters, offsets, offsetRevision } = s.board;
  const filtering = signal(false);
  const summary = computed(() => {
    const { project, module, owner, issue } = filters();
    return [project, module, owner, issue ? t("boardNext." + issue) : ""].filter(Boolean).join(" · ");
  });
  const selecting = signal(false),
    selection = signal<number[]>([]),
    movingRows = signal<card[]>([]);
  const all = computed(() => (s.data().lanes || []).flat());
  const issueCount = computed(() => all().filter((row) => !!row.blocked || !!row.overdue).length);
  // Store scroll events without re-rendering. Only a filter/period reset
  // needs to push a new offset into the currently mounted lane.
  function resetOffsets() {
    offsets.fill(0);
    offsetRevision.update((n) => n + 1);
  }
  function laneOffset(index: number) {
    offsetRevision();
    return offsets[index];
  }

  function resetSelection() {
    selecting.set(false);
    selection.set([]);
  }
  function chooseFilter(next: BoardFilter) {
    batch(() => {
      filters.set(next);
      filtering.set(false);
      resetOffsets();
      const first = groups().findIndex((g) => g.scheduled.length + g.backlog.length > 0);
      if (first >= 0) s.lane.set(first);
    });
  }
  const over = computed(() => {
    // Use the same capacity model as the people page. Avoid one preview
    // request per card on large boards.
    s.revision();
    return new Set(
      (s.go.view(2, s.span(), s.anchor()).groups || []).filter((g) => g.over).map((g) => g.name),
    );
  });
  // Measure the board itself: the native sidebar can be resized independently.
  const width = signal(0);
  const narrow = () => (width() || s.availableWidth() - 52) < (s.touch() ? 760 : 684);
  const groups = computed(() =>
    stages.map((_, i) => {
      const items = (s.data().lanes?.[i] || []).filter((row) => matchesBoard(row, filters()));
      // Completed work without a plan is still visible in its completion period,
      // but no undated item contributes to planned effort or completion rate.
      const scheduled = items.filter((item) => !!item.plan);
      return {
        scheduled,
        backlog: items.filter((item) => !item.plan),
        days: Number(scheduled.reduce((sum, item) => sum + Number(item.days || 0), 0).toFixed(2)),
      };
    }),
  );
  const visible = computed(() => groups().flatMap((g) => [...g.scheduled, ...g.backlog]));
  const picked = computed(() => {
    const ids = new Set(selection());
    return visible().filter((row) => ids.has(row.id));
  });
  const current = computed(() => visible().find((row) => row.id === focused()) || visible()[0]);
  const canInspect = () => !s.phone() && s.availableWidth() >= 860 && !!current();
  const inspecting = () => canInspect() && split.current() === "detail";
  const chosen = (id: number) =>
    selecting() ? selection().includes(id) : inspecting() && current()?.id === id;
  function toggle(id: number) {
    selection.update((ids) => (ids.includes(id) ? ids.filter((n) => n !== id) : [...ids, id]));
  }
  function moved(stage: number, count: number) {
    batch(() => {
      movingRows.set([]);
      resetSelection();
      s.revision.update((n) => n + 1);
      s.lane.set(stage);
    });
    s.feedback(t("inbox.updated", { count }), t("desk.undo"), async () => {
      if (s.page() !== "home" || s.panelOpen()) return;
      const key = await s.go.undoAssignment();
      if (key) s.notice.set(key);
      else {
        s.revision.update((n) => n + 1);
        s.feedback(t("boardNext.undone"));
      }
    });
  }
  effect(() => {
    s.span();
    s.anchor();
    resetSelection();
  });
  const count = () => groups().reduce((n, g) => n + g.scheduled.length, 0);
  const plannedDays = computed(() =>
    Number(
      groups()
        .reduce((sum, g) => sum + g.days, 0)
        .toFixed(2),
    ),
  );
  const done = () => groups()[2].scheduled.length;
  const percent = () => (count() ? Math.round((done() * 100) / count()) : 0);
  const stageColor = (i: number) => (i === 0 ? c().amber : i === 1 ? c().accent : c().muted);
  const action = signal<ReturnType<typeof boardDraft> | null>(null);
  effect(() => {
    if (s.page() !== "home") {
      action.set(null);
      filtering.set(false);
      movingRows.set([]);
    }
  });
  const open = (item: card, target = -1) => {
    s.notice.set("");
    action.set(boardDraft(s, item, target));
  };

  // Claim only a deliberate horizontal drag. Taps still open the editor, and
  // vertical moves are left to the outer Scroll. Do not mutate until confirmed.
  let left = 0,
    top = 0,
    height = 0,
    startX = 0,
    startY = 0;
  const drag = signal<{ id: number; lane: number; target: number; dx: number; dy: number } | null>(null);
  function track(e: GestureResponderEvent) {
    left = e.pageX - e.locationX;
    top = e.pageY - e.locationY;
    startX = e.pageX;
    startY = e.pageY;
  }
  function claim(_e: GestureResponderEvent, gesture: ResponderGestureState) {
    return (
      !narrow() &&
      !action() &&
      !selecting() &&
      gesture.numberActiveTouches === 1 &&
      Math.abs(gesture.dx) > 6 &&
      Math.abs(gesture.dx) > Math.abs(gesture.dy)
    );
  }
  function destination(e: GestureResponderEvent) {
    const x = e.pageX - left,
      y = e.pageY - top;
    if (narrow() || x < 0 || x >= width() || y < 0 || y > height) return -1;
    const pitch = (width() + gutter) / 3;
    return x % pitch <= pitch - gutter ? Math.floor(x / pitch) : -1;
  }
  function move(e: GestureResponderEvent, item: card, lane: number) {
    drag.set({ id: item.id, lane, target: destination(e), dx: e.pageX - startX, dy: e.pageY - startY });
    return true;
  }
  function release(e: GestureResponderEvent, item: card, lane: number) {
    const target = destination(e);
    const moving = drag()?.id === item.id;
    drag.set(null);
    if (moving && target >= 0 && target !== lane) open(item, target);
  }
  effect(() => {
    if (narrow() || s.page() !== "home") drag.set(null);
  });
  const moving = (id: number) => drag()?.id === id;
  const highlight = (lane: number) => drag()?.target === lane && drag()?.lane !== lane;

  const stats = computed(() => {
    const scheduled = groups().flatMap((g) => g.scheduled);
    const backlog = groups().flatMap((g) => g.backlog);
    const open = [...scheduled, ...backlog].filter((item) => !item.done);
    return [
      { key: "overdue", rows: open.filter((item) => !!item.overdue) },
      { key: "blocked", rows: open.filter((item) => !!item.blocked) },
      { key: "overload", rows: open.filter((item) => !!item.plan && !!item.owner && over().has(item.owner)) },
      { key: "unassigned", rows: open.filter((item) => !item.owner) },
      { key: "unscheduled", rows: open.filter((item) => !item.plan) },
    ].filter((group) => group.rows.length);
  });
  const expanded = signal("");
  function statsPanel() {
    return (
      <View testID="board-stats" class="gap-4">
        <Each of={groups()} key="index">
          {(g, i) => (
            <CardButton
              testID={"board-stat-" + i()}
              class="gap-2 rounded-xl p-3 active:opacity-70"
              style={{ backgroundColor: c().surface }}
              onPress={() => {
                s.lane.set(i());
                mode.select("board");
              }}
            >
              <View class="flex-row items-center gap-1">
                <Text class="flex-1" style={{ fontSize: 15, fontWeight: 600, color: c().text }}>
                  {t(stages[i()])}
                </Text>
                <Text style={{ fontSize: 13, color: c().muted }}>
                  {g().scheduled.length
                    ? t("uxboard.effort", { count: g().scheduled.length, days: g().days })
                    : g().backlog.length
                      ? t("uxboard.backlog", { count: g().backlog.length })
                      : t("board.emptyLane")}
                </Text>
              </View>
              <Meter value={g().scheduled.length / Math.max(1, count())} />
              <If when={!!g().scheduled.length && !!g().backlog.length}>
                <Note s={s} text={t("uxboard.backlog", { count: g().backlog.length })} />
              </If>
            </CardButton>
          )}
        </Each>
        <Heading s={s} title={t("views.focus")} />
        <If when={!stats().length}>
          <Note s={s} text={t("views.allClear")} />
        </If>
        <Each of={stats()} key={(g) => g.key}>
          {(g) => (
            <View class="gap-1">
              <CardButton
                class="flex-row items-center gap-2 active:opacity-70"
                testID={"board-alert-" + g().key}
                expanded={expanded() === g().key}
                style={{ minHeight: 44, borderBottomWidth: 1, borderColor: c().line }}
                onPress={() => expanded.set(expanded() === g().key ? "" : g().key)}
              >
                <Text class="flex-1" style={{ fontSize: 15, color: c().warn, fontWeight: 600 }}>
                  {g().key === "overload"
                    ? t("views.overload") + " · " + g().rows.length
                    : t("views." + g().key, { count: g().rows.length })}
                </Text>
                <Text style={{ color: c().muted }}>{expanded() === g().key ? "−" : "+"}</Text>
              </CardButton>
              <If when={expanded() === g().key}>
                <Each of={g().rows} key={(row) => row.id}>
                  {(item) => (
                    <CardButton
                      class="justify-center px-2 py-1 active:opacity-70"
                      testID={"board-review-" + item().id}
                      style={{ minHeight: 44 }}
                      onPress={() => s.edit(item().id)}
                    >
                      <Text style={{ color: c().text, fontSize: 14, numberOfLines: 2 }}>
                        {"#" + item().id + "  " + item().title}
                      </Text>
                    </CardButton>
                  )}
                </Each>
              </If>
            </View>
          )}
        </Each>
      </View>
    );
  }
  function calendar() {
    return (
      <If when={s.span() > 0} else={<WeekAgenda s={s} />}>
        <ScheduleCalendar s={s} />
      </If>
    );
  }
  function cards(items: () => card[], lane: number) {
    return (
      <Each of={items()} key={(row) => row.id}>
        {(item) => (
          <View
            class="rounded-xl"
            onMoveShouldSetResponderCapture={claim}
            onResponderGrant={(e) => move(e, item(), lane)}
            onResponderMove={(e) => move(e, item(), lane)}
            onResponderRelease={(e) => release(e, item(), lane)}
            onResponderTerminate={() => drag.set(null)}
            onResponderTerminationRequest={() => !drag()}
            onContextMenu={() => {
              if (!selecting()) open(item());
            }}
            style={{
              zIndex: moving(item().id) ? 2 : 0,
              transform: moving(item().id)
                ? [{ translateX: drag()?.dx || 0 }, { translateY: drag()?.dy || 0 }]
                : [],
              backgroundColor: chosen(item().id) ? c().tint : c().surface,
              borderWidth: s.phone() && !selecting() ? 0 : 1,
              borderColor: chosen(item().id) || moving(item().id) ? c().accent : c().line,
            }}
          >
            <CardButton
              testID={"item-" + item().id}
              accessibilityLabel={item().title}
              class="rounded-xl active:opacity-75"
              style={{
                padding: s.dense() ? 10 : 12,
                gap: s.dense() ? 4 : s.phone() ? 6 : 8,
                cursor: narrow() || selecting() ? "pointer" : "grab",
              }}
              selected={chosen(item().id)}
              accessibilityHint={selecting() ? t("inbox.multi") : t("actions.hold")}
              onLongPress={() => {
                if (!drag() && !selecting()) open(item());
              }}
              onPress={() => {
                if (selecting()) toggle(item().id);
                else if (inspecting()) focused.set(item().id);
                else if (!action()) s.edit(item().id);
              }}
            >
              <View class="flex-row items-center gap-2" style={{ paddingRight: 40 }}>
                <Text style={{ fontSize: 12, color: c().muted }}>{"#" + item().id}</Text>
                <Text
                  class="flex-1 min-w-0"
                  style={{ fontSize: 12, fontWeight: 600, color: c().accent, numberOfLines: 1 }}
                >
                  {item().category || t("task.other")}
                </Text>
              </View>
              <Text
                style={{
                  fontSize: 15,
                  lineHeight: 21,
                  fontWeight: 600,
                  color: c().text,
                  numberOfLines: 3,
                  paddingRight: 38,
                }}
              >
                {item().title}
              </Text>
              <If when={!!item().source || !!item().parentID}>
                <Text style={{ color: c().muted, fontSize: 12, numberOfLines: 1 }}>
                  {[item().source, item().parentID ? t("split.parent") + " #" + item().parentID : ""]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </If>
              <If when={!!item().designProgress}>
                <Text style={{ fontSize: 12, color: c().accent }}>
                  {t("studio.progress") + " · " + item().designProgress}
                </Text>
              </If>
              <If when={!!item().blocked && !item().done}>
                <Text
                  testID={"board-blocked-" + item().id}
                  style={{ color: c().warn, fontSize: 13, fontWeight: 600 }}
                >
                  {t("uxboard.blocked", { id: item().blocked })}
                </Text>
              </If>
              <If when={!item().done && !!item().owner && !!item().plan && over().has(item().owner)}>
                <Text
                  testID={"board-over-" + item().id}
                  style={{ color: c().warn, fontSize: 13, fontWeight: 600 }}
                >
                  {t("views.overload")}
                </Text>
              </If>
              <View class="flex-row flex-wrap items-center gap-2">
                <Text
                  class="flex-1 min-w-0"
                  style={{ fontSize: 13, color: item().owner ? c().text : c().warn, numberOfLines: 1 }}
                >
                  {item().owner || t("task.pending")}
                </Text>
                <If when={Number(item().days) > 0}>
                  <Text style={{ fontSize: 12, fontWeight: 600, color: c().muted }}>
                    {t("common.days", { days: item().days })}
                  </Text>
                </If>
              </View>
              <If when={!!item().done || !!item().plan}>
                <Text
                  testID={"board-date-" + item().id}
                  style={{ fontSize: 12, color: item().overdue ? c().warn : c().muted }}
                >
                  {item().done
                    ? t("task.doneDate", { date: item().done })
                    : (item().overdue ? t("uxboard.late") + " · " : "") + item().schedule}
                </Text>
              </If>
            </CardButton>
            <CardButton
              testID={(selecting() ? "board-pick-item-" : "board-more-") + item().id}
              accessibilityLabel={
                selecting()
                  ? t("inbox.multi") + " · " + item().title
                  : t("uxboard.actionsFor", { title: item().title })
              }
              selected={chosen(item().id)}
              class="items-center justify-center rounded-lg active:opacity-60"
              style={{
                position: "absolute",
                right: 1,
                top: 1,
                width: 44,
                height: 44,
              }}
              hoverStyle={{ backgroundColor: c().tint }}
              onPress={() => (selecting() ? toggle(item().id) : open(item()))}
            >
              <Text style={{ fontSize: 18, color: c().muted, fontWeight: 700 }}>
                {selecting() ? (chosen(item().id) ? "✓" : "○") : "···"}
              </Text>
            </CardButton>
          </View>
        )}
      </Each>
    );
  }
  function laneRows(i: () => number) {
    return (
      <View style={{ gap: s.dense() ? 6 : s.phone() ? 8 : 12 }}>
        {cards(() => groups()[i()].scheduled, i())}
        <If when={!groups()[i()].scheduled.length && !groups()[i()].backlog.length}>
          <View
            class="gap-3 items-center justify-center rounded-lg py-6 px-2"
            style={{ borderWidth: 1, borderColor: c().line }}
          >
            <Note s={s} text={t(summary() ? "boardNext.empty" : "board.emptyLane")} />
            <If when={i() === 0 && !s.data().pool?.length}>
              <Button
                testID="board-add"
                style={actionStyle(s)}
                variant="tinted"
                text={t("editor.new")}
                onPress={() => s.edit(0)}
              />
            </If>
          </View>
        </If>
        <If when={!!groups()[i()].backlog.length}>
          <View
            class="flex-row items-center gap-2 px-1"
            style={{ paddingTop: s.phone() && !groups()[i()].scheduled.length ? 0 : 8 }}
          >
            <Text testID={"board-backlog-" + i()} style={{ fontSize: 13, fontWeight: 600, color: c().warn }}>
              {t("uxboard.backlog", { count: groups()[i()].backlog.length })}
            </Text>
            <View class="flex-1" style={{ height: 1, backgroundColor: c().line }} />
          </View>
          {cards(() => groups()[i()].backlog, i())}
        </If>
      </View>
    );
  }
  function lanes() {
    return (
      <View class="flex-1 min-w-0" style={{ gap: s.phone() ? 8 : 12 }}>
        <If when={!!visible().length}>
          <View
            class="flex-row flex-wrap items-center gap-2"
            testID={s.phone() && narrow() ? "board-stage-" + s.lane() : undefined}
          >
            <If when={visible().length > count() && !!count()}>
              <Text testID="board-unscheduled" style={{ fontSize: 13, color: c().muted }}>
                {t("uxboard.backlog", { count: visible().length - count() })}
              </Text>
            </If>
            <Text testID="board-rate" style={{ fontSize: 13, color: c().accent, fontWeight: 600 }}>
              {count()
                ? t("boardNext.progress", { count: count(), done: done(), percent: percent() })
                : t("uxboard.none")}
            </Text>
            <If when={plannedDays() > 0}>
              <Text testID="board-planned-days" style={{ fontSize: 13, color: c().muted }}>
                {t("advice.estimate", { days: plannedDays() })}
              </Text>
            </If>
            <If when={!s.phone() && !narrow() && !selecting()}>
              <View class="flex-1" />
              <Note s={s} text={t("uxboard.drag")} />
            </If>
          </View>
        </If>
        <If when={!!count()}>
          <View
            testID="board-track"
            class="rounded-full"
            role="progressbar"
            accessibilityLabel={t("board.scheduled", { count: count() })}
            accessibilityValue={{ min: 0, max: count(), now: done() }}
            style={{ height: 5, backgroundColor: c().track }}
          >
            <View
              class="rounded-full"
              testID="board-progress"
              style={{ height: 5, backgroundColor: c().accent, width: `${percent()}%` }}
            />
          </View>
        </If>
        <If when={narrow()}>
          <Tabs
            variant="segmented"
            equal
            tabStyle={touchTab}
            size="small"
            accessibilityLabel={t("board.title")}
            options={stages.map((stage, i) => ({
              value: String(i),
              label: t(stage) + "  " + (groups()[i].scheduled.length + groups()[i].backlog.length),
              testID: `lane-${i}`,
            }))}
            value={String(s.lane())}
            onChange={({ value }) => s.lane.set(Number(value))}
          />
        </If>
        <View
          class="flex-row"
          style={{ gap: gutter }}
          onTouchStartCapture={track}
          onLayout={({ bounds }) => {
            height = bounds.size.height;
            width.set(bounds.size.width);
          }}
        >
          <Each of={stages}>
            {(stage, i) => (
              <If when={!narrow() || i() === s.lane()}>
                <View
                  class="flex-1 min-w-0 rounded-xl"
                  testID={"board-column-" + i()}
                  style={{
                    gap: s.dense() ? 6 : s.phone() ? 8 : 12,
                    padding: narrow() ? 0 : s.dense() ? 6 : 9,
                    backgroundColor: narrow() ? undefined : highlight(i()) ? c().tint : c().track,
                    borderWidth: narrow() ? 0 : 1,
                    borderColor: highlight(i()) ? c().accent : "transparent",
                    zIndex: drag()?.lane === i() ? 1 : 0,
                  }}
                >
                  <If when={!s.phone() || !narrow()}>
                    <View
                      class="flex-row flex-wrap items-center gap-2 px-1"
                      testID={"board-stage-" + i()}
                      style={{ minHeight: 28 }}
                    >
                      <If when={!narrow()}>
                        <View
                          class="rounded-full"
                          style={{ width: 8, height: 8, backgroundColor: stageColor(i()) }}
                        />
                        <Text style={{ fontSize: 15, fontWeight: 600, color: c().text }}>{t(stage())}</Text>
                      </If>
                      <View class="flex-1" />
                      <If when={!!groups()[i()].scheduled.length}>
                        <Text style={{ fontSize: 12, color: c().muted }}>
                          {t("uxboard.effort", {
                            count: groups()[i()].scheduled.length,
                            days: groups()[i()].days,
                          })}
                        </Text>
                      </If>
                    </View>
                  </If>
                  <If when={narrow()} else={laneRows(i)}>
                    <Scroll
                      testID={"board-list-" + i()}
                      style={{ maxHeight: Math.max(200, windowSize().height - 216) }}
                      contentOffset={{ y: laneOffset(i()) }}
                      onScroll={({ offset, stale }) => {
                        if (!stale && narrow()) offsets[i()] = offset.y;
                      }}
                    >
                      {laneRows(i)}
                    </Scroll>
                  </If>
                </View>
              </If>
            )}
          </Each>
        </View>
      </View>
    );
  }
  // Keep the active calendar tree for the selected period so switching views
  // preserves the expanded day without retaining previous periods.
  const calendarVisible = () => mode.current() === "calendar" || (mode.current() === "board" && sideBySide());
  const visited = signal("");
  const scope = () => `${s.span()}/${s.anchor()}`;
  effect(() => {
    if (calendarVisible()) visited.set(scope());
  });
  return (
    <View class="gap-3">
      <View class="flex-row items-center justify-between gap-2">
        <ScheduleTabs
          value={mode.current()}
          accessibilityLabel={t("nav.board")}
          options={["board", "calendar", "stats"].map((value, index) => ({
            value,
            icon: ["columns-3", "calendar-days", "chart-no-axes-column"][index],
            label: t(value === "board" ? "nav.board" : "views." + value),
            testID: "board-view-" + value,
          }))}
          onChange={({ value }) => {
            resetSelection();
            mode.select(value);
          }}
        />
        <View class="flex-row items-center gap-2" style={{ minWidth: s.phone() ? rowAction.height : 0 }}>
          <If when={mode.current() !== "calendar" && !selecting()}>
            <If
              when={s.phone()}
              else={
                <Button
                  testID="board-filters"
                  icon="sliders-horizontal"
                  text={t("inbox.filters")}
                  variant={summary() ? "tinted" : "outline"}
                  style={rowAction}
                  onPress={() => filtering.set(true)}
                />
              }
            >
              <IconButton
                s={s}
                testID="board-filters"
                icon="sliders-horizontal"
                size={rowAction.height}
                iconSize={18}
                accessibilityLabel={t("inbox.filters")}
                tint={summary() ? c().accent : c().muted}
                onPress={() => filtering.set(true)}
              />
            </If>
          </If>
          <If
            when={
              mode.current() === "board" &&
              (selecting() || (!!visible().length && (!s.phone() || s.medium())))
            }
          >
            <Button
              testID="board-multi"
              variant={selecting() ? "tinted" : "outline"}
              style={rowAction}
              text={t(selecting() ? "common.cancel" : "inbox.multi")}
              onPress={() => (selecting() ? resetSelection() : selecting.set(true))}
            />
          </If>
          <If when={mode.current() === "board" && canInspect() && !selecting()}>
            <Button
              testID="board-detail-toggle"
              variant={inspecting() ? "tinted" : "outline"}
              style={rowAction}
              text={t(inspecting() ? "boardNext.single" : "boardNext.detail")}
              onPress={() => split.select(inspecting() ? "off" : "detail")}
            />
          </If>
          <If when={mode.current() === "board" && canSplit() && !selecting()}>
            <Button
              testID="board-side-calendar"
              text={t(sideBySide() ? "views.single" : "views.split")}
              variant={sideBySide() ? "tinted" : "outline"}
              style={rowAction}
              onPress={() => split.select(sideBySide() ? "off" : "on")}
            />
          </If>
        </View>
      </View>
      <If when={mode.current() !== "calendar" && !selecting() && (!!summary() || !!issueCount())}>
        <View class="flex-row items-center gap-2">
          <If
            when={!!summary()}
            else={
              <Button
                testID="board-issues"
                style={actionStyle(s)}
                variant="tinted"
                text={t("boardNext.issues") + " · " + issueCount()}
                onPress={() => chooseFilter({ ...emptyBoardFilter, issue: "issues" })}
              />
            }
          >
            <Text class="flex-1 min-w-0" style={{ fontSize: 14, color: c().accent, numberOfLines: 1 }}>
              {summary()}
            </Text>
            <Button
              testID="board-filter-clear"
              variant="secondary"
              style={actionStyle(s)}
              text={t("inbox.reset")}
              onPress={() => chooseFilter(emptyBoardFilter)}
            />
          </If>
        </View>
      </If>
      <If when={selecting()}>
        <View class="flex-row items-center flex-wrap gap-2">
          <Note s={s} text={t("boardNext.selected", { count: picked().length })} />
          <Button
            testID="board-select-all"
            style={actionStyle(s)}
            variant="secondary"
            text={t(
              picked().length && picked().length === visible().length ? "desk.clear" : "boardNext.select",
            )}
            onPress={() =>
              selection.set(picked().length === visible().length ? [] : visible().map((row) => row.id))
            }
          />
          <Button
            testID="board-move"
            style={actionStyle(s)}
            text={t("boardNext.move", { count: picked().length })}
            disabled={!picked().length}
            onPress={() => movingRows.set(picked())}
          />
        </View>
      </If>
      <View
        class="gap-4 min-w-0"
        style={{
          flexDirection: mode.current() === "board" ? "row" : "column",
          display: mode.current() === "stats" ? "none" : "flex",
        }}
      >
        <If when={mode.current() === "board"}>
          <ResizablePanelGroup
            testID="board-layout"
            handleAccessibilityLabel={t("boardNext.resize")}
            style={{ flexGrow: 1, flexBasis: 0, minWidth: 0 }}
          >
            <ResizablePanel minSize={inspecting() ? 400 : 0}>{lanes()}</ResizablePanel>
            <ResizablePanel
              visible={inspecting()}
              minSize={inspecting() ? 296 : 0}
              size={
                inspecting()
                  ? Math.min(
                      s.availableWidth() - 475,
                      detailsWidth() || Math.min(400, Math.round(s.availableWidth() * 0.32)),
                    )
                  : null
              }
              maxSize={inspecting() ? s.availableWidth() - 475 : null}
              onResize={({ size }) => resize(size)}
            >
              <If when={inspecting()}>
                <View class="pl-2">
                  <BoardDetail s={s} row={current()!} open={open} />
                </View>
              </If>
            </ResizablePanel>
          </ResizablePanelGroup>
        </If>
        <If when={visited() === scope()}>
          <View
            class="min-w-0"
            accessibilityElementsHidden={!calendarVisible()}
            style={{
              display: calendarVisible() ? "flex" : "none",
              width: mode.current() === "board" ? "33%" : undefined,
            }}
          >
            {calendar()}
          </View>
        </If>
      </View>
      <If when={filtering()}>
        <BoardFilters
          s={s}
          rows={all()}
          value={filters()}
          apply={chooseFilter}
          cancel={() => filtering.set(false)}
        />
      </If>
      <If when={!!movingRows().length}>
        <BoardBatch s={s} rows={movingRows()} close={() => movingRows.set([])} moved={moved} />
      </If>
      <If when={mode.current() === "stats"}>{statsPanel()}</If>
      <If when={!!action() && !selecting() && s.page() === "home"}>
        <BoardActions s={s} draft={action()!} close={() => action.set(null)} />
      </If>
    </View>
  );
}
