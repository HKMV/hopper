import {
  computed,
  effect,
  signal,
  Text,
  View,
  type GestureResponderEvent,
  type ResponderGestureState,
} from "nsgo";
import { Button as CardButton } from "nsgo/base";
import { Button, Tabs } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { card } from "hopper/native";
import { stages, type State } from "../state";
import { Heading, Note } from "../shared/Typography";
import { BoardActions, boardDraft } from "./BoardActions";

const gutter = 12;

export function Board({ s }: { s: State }) {
  const c = s.colors;
  // Measure the board itself: the native sidebar can be resized independently.
  const width = signal(0);
  const narrow = () => s.phone() || (width() || s.availableWidth() - 52) < 684;
  const groups = computed(() =>
    stages.map((_, i) => {
      const items = s.data().lanes?.[i] || [];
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
  const count = () => groups().reduce((n, g) => n + g.scheduled.length, 0);
  const done = () => groups()[2].scheduled.length;
  const percent = () => (count() ? Math.round((done() * 100) / count()) : 0);
  const stageColor = (i: number) => (i === 0 ? c().amber : i === 1 ? c().accent : c().muted);
  const action = signal<ReturnType<typeof boardDraft> | null>(null);
  effect(() => {
    if (s.page() !== "home") action.set(null);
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
            onContextMenu={() => open(item())}
            style={{
              zIndex: moving(item().id) ? 2 : 0,
              transform: moving(item().id)
                ? [{ translateX: drag()?.dx || 0 }, { translateY: drag()?.dy || 0 }]
                : [],
              backgroundColor: c().surface,
              borderWidth: s.phone() ? 0 : 1,
              borderColor: moving(item().id) ? c().accent : c().line,
            }}
          >
            <CardButton
              testID={"item-" + item().id}
              accessibilityLabel={item().title}
              class="rounded-xl active:opacity-75"
              style={{
                padding: s.dense() ? 10 : 12,
                gap: s.dense() ? 4 : s.phone() ? 6 : 8,
                cursor: narrow() ? "pointer" : "grab",
              }}
              accessibilityHint={t("actions.hold")}
              onLongPress={() => {
                if (!drag()) open(item());
              }}
              onPress={() => {
                if (!action()) s.edit(item().id);
              }}
            >
              <View class="flex-row items-center gap-2" style={{ paddingRight: s.phone() ? 40 : 32 }}>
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
                  paddingRight: s.phone() ? 38 : 0,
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
              <View class="flex-row flex-wrap items-center gap-2">
                <Text class="flex-1 min-w-0" style={{ fontSize: 13, color: c().text, numberOfLines: 1 }}>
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
              testID={"board-more-" + item().id}
              accessibilityLabel={t("uxboard.actionsFor", { title: item().title })}
              class="items-center justify-center rounded-lg active:opacity-60"
              style={{
                position: "absolute",
                right: 1,
                top: 1,
                width: s.phone() ? 44 : 36,
                height: s.phone() ? 44 : 32,
              }}
              hoverStyle={{ backgroundColor: c().tint }}
              onPress={() => open(item())}
            >
              <Text style={{ fontSize: 18, color: c().muted, fontWeight: 700 }}>{"···"}</Text>
            </CardButton>
          </View>
        )}
      </Each>
    );
  }
  return (
    <View class="gap-3">
      <View class="flex-row flex-wrap items-center gap-2">
        <Heading s={s} title={t("board.title")} />
        <View class="flex-1" />
        <If when={!narrow()}>
          <Note s={s} text={t("uxboard.drag")} />
        </If>
        <Text testID="board-rate" style={{ fontSize: 13, color: c().accent, fontWeight: 600 }}>
          {count()
            ? t("uxboard.progress", { count: count(), done: done(), percent: percent() })
            : t("uxboard.none")}
        </Text>
      </View>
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
                  <Text style={{ fontSize: 12, color: c().muted }}>
                    {t("uxboard.effort", {
                      count: groups()[i()].scheduled.length,
                      days: groups()[i()].days,
                    })}
                  </Text>
                </View>
                {cards(() => groups()[i()].scheduled, i())}
                <If when={!groups()[i()].scheduled.length && !groups()[i()].backlog.length}>
                  <View
                    class="gap-3 items-center justify-center rounded-lg py-6 px-2"
                    style={{ borderWidth: 1, borderColor: c().line }}
                  >
                    <Note s={s} text={t("board.emptyLane")} />
                    <If when={i() === 0 && !s.data().pool?.length}>
                      <Button
                        testID="board-add"
                        size="small"
                        variant="tinted"
                        text={t("editor.new")}
                        onPress={() => s.edit(0)}
                      />
                    </If>
                  </View>
                </If>
                <If when={!!groups()[i()].backlog.length}>
                  <View class="flex-row items-center gap-2 px-1 pt-2">
                    <Text
                      testID={"board-backlog-" + i()}
                      style={{ fontSize: 13, fontWeight: 600, color: c().amber }}
                    >
                      {t("uxboard.backlog", { count: groups()[i()].backlog.length })}
                    </Text>
                    <View class="flex-1" style={{ height: 1, backgroundColor: c().line }} />
                  </View>
                  {cards(() => groups()[i()].backlog, i())}
                </If>
              </View>
            </If>
          )}
        </Each>
      </View>
      <If when={!!action() && s.page() === "home"}>
        <BoardActions s={s} draft={action()!} close={() => action.set(null)} />
      </If>
    </View>
  );
}
