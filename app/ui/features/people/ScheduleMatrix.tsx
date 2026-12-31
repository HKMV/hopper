import { animateDisclosure } from "../../shared/motion";
import { cleanup, computed, effect, signal, Text, View, untracked } from "nsgo";
import { Button as Cell, ResizablePanel } from "nsgo/base";
import { ResizablePanelGroup } from "nsgo/ui";
import { IconButton } from "../../shared/Tooltip";
import { t } from "nsgo/i18n";
import type { scheduleLoad } from "hopper/native";
import type { State } from "../../state/workspace";
import { HelpNote } from "../../shared/Typography";
import { ScheduleDetails } from "../../shared/schedule/ScheduleDetails";
import { peopleColumn } from "./peopleColumn";

export function ScheduleMatrix({ s }: { s: State }) {
  const c = s.colors,
    width = signal(0),
    focusColumn = signal(0),
    selected = signal("");
  const matrix = computed(() => {
    s.revision();
    return s.go.scheduleMatrix(s.span(), s.anchor());
  });
  const matrixWidth = peopleColumn(s, "matrixWidth");
  const room = () => Math.min(s.availableWidth(), 1500) - (s.phone() ? 24 : 52);
  const split = () => !!selected() && room() >= 930;
  const available = () => width() || room();
  const nameWidth = () => (available() < 500 ? 68 : 118);
  const size = () => Math.max(2, Math.floor((available() - nameWidth() - 20) / 64));
  const count = () => matrix().columns?.length || 0;
  // Keep the focused date visible as tablet orientation or sidebar width changes.
  const page = () => Math.floor(focusColumn() / size());
  const offset = () => page() * size();
  const end = () => Math.min(count(), offset() + size());
  const cols = computed(() =>
    (matrix().columns || []).map((col, i) => ({ ...col, index: i })).slice(offset(), end()),
  );
  const rows = computed(() =>
    (matrix().rows || []).map((row, i) => ({
      ...row,
      entries: cols().map((col) => ({
        col,
        owner: row.name,
        load: row.loads![col.index],
        id: i + "-" + col.index,
        key: row.name + "/" + col.start,
      })),
    })),
  );
  const active = computed(() =>
    selected()
      ? rows()
          .flatMap((row) => row.entries)
          .find((item) => item.key === selected())
      : undefined,
  );
  // Changing navigation shells remounts the whole page. Keep the active
  // cell across that boundary, but never revive a dismissed selection.
  const mountedCompact = untracked(() => s.phone());
  cleanup(() => {
    if (s.tab() !== 2 || s.phone() === mountedCompact || s.returnCell()) return;
    const entry = active();
    if (entry?.owner && entry.col.start) s.returnCell.set({ owner: entry.owner, plan: entry.col.start });
  });
  // Restore by person and period, not by the old row index. New tasks can
  // change the data and the returned cell may be on another mobile page.
  effect(() => {
    s.anchor();
    s.span();
    untracked(() => {
      const resume = s.returnCell();
      if (resume) s.returnCell.set(null);
      const index =
        resume && matrix().rows?.some((row) => row.name === resume.owner)
          ? (matrix().columns?.findIndex((col) => col.start === resume.plan) ?? -1)
          : -1;
      focusColumn.set(Math.max(index, 0));
      selected.set(resume && index >= 0 ? resume.owner + "/" + resume.plan : "");
    });
  });
  function turn(delta: number) {
    const first = (page() + delta) * size();
    if (first < 0 || first >= count()) return;
    selected.set("");
    focusColumn.set(first);
  }
  const status = (load: scheduleLoad, capacity: number) =>
    t(
      load.over
        ? "scheduleViews.over"
        : load.full
          ? capacity
            ? "scheduleViews.full"
            : "scheduleViews.off"
          : load.taskIDs?.length
            ? "scheduleViews.partial"
            : "scheduleViews.free",
    );
  const detail = (load: scheduleLoad, capacity: number) =>
    t("scheduleViews.busy", { days: load.used }) +
    " · " +
    (load.full
      ? status(load, capacity)
      : t(load.over ? "team.over" : "team.available", { days: load.balance }));
  const range = () => {
    const col = active()?.col;
    return (col?.start || "") + (col?.start !== col?.end ? " – " + col?.end : "");
  };
  function toggle(key: string) {
    animateDisclosure(s);
    selected.set(selected() === key ? "" : key);
  }
  function details() {
    return (
      <ScheduleDetails
        s={s}
        title={(active()?.owner || "") + " · " + range()}
        owner={active()?.owner || ""}
        start={active()?.col.start || ""}
        summary={active() ? detail(active()!.load, active()!.col.capacity) : ""}
        ids={active()?.load.taskIDs || []}
        prefix="matrix"
        dismiss={() => toggle("")}
      />
    );
  }
  return (
    <ResizablePanelGroup
      testID="matrix-layout"
      style={{ width: "100%", height: matrixWidth.height(split()) }}
      handleAccessibilityLabel={t("peopleNext.resizeMatrix")}
    >
      <ResizablePanel
        minSize={split() ? 588 : 0}
        size={
          split()
            ? Math.min(room() - 330, Math.max(588, matrixWidth.width() || Math.round(room() * 0.64)))
            : null
        }
        maxSize={split() ? room() - 330 : null}
        onResize={({ size }) => {
          if (split()) matrixWidth.resize(size);
        }}
      >
        <View
          testID="matrix-grid"
          panActivation={{ activeOffsetX: 16, failOffsetY: 12 }}
          onPanEnd={({ cancelled, translation }) => {
            if (
              cancelled ||
              Math.abs(translation.x) < 42 ||
              Math.abs(translation.x) < 2 * Math.abs(translation.y)
            )
              return;
            if (translation.x < 0 && end() < count()) turn(1);
            else if (translation.x > 0 && page()) turn(-1);
          }}
          class="rounded-xl gap-2"
          style={{
            flexShrink: 0,
            backgroundColor: c().surface,
            padding: 8,
            borderWidth: 1,
            borderColor: c().line,
          }}
          onLayout={({ bounds }) => {
            width.set(bounds.size.width);
            matrixWidth.primary.set(bounds.size.height);
          }}
        >
          <View class="flex-row items-center gap-1">
            <Text class="flex-1" style={{ color: c().text, fontSize: 15, fontWeight: 600 }}>
              {t("scheduleViews.matrix")}
            </Text>
            <If when={count() > size()}>
              <IconButton
                s={s}
                testID="matrix-prev"
                size={44}
                iconSize={16}
                icon="chevron-left"
                disabled={!page()}
                accessibilityLabel={t("period.previous")}
                onPress={() => turn(-1)}
              />
              <Text style={{ fontSize: 12, color: c().muted }}>
                {offset() + 1 + "–" + end() + " / " + count()}
              </Text>
              <IconButton
                s={s}
                testID="matrix-next"
                size={44}
                iconSize={16}
                icon="chevron-right"
                disabled={end() >= count()}
                accessibilityLabel={t("period.next")}
                onPress={() => turn(1)}
              />
            </If>
          </View>
          <View class="flex-row items-center gap-1">
            <Text style={{ width: nameWidth(), fontSize: 12, color: c().muted }}>{t("editor.owner")}</Text>
            <Each of={cols()} key={(col) => col.index}>
              {(col) => (
                <View class="flex-1 items-center">
                  <Text style={{ fontSize: 12, color: c().muted, fontWeight: 600 }}>
                    {s.span() === 0
                      ? t("scheduleViews.weekdays").split(" ")[col().index] + " " + col().label
                      : s.span() === 2
                        ? t("period.monthName", { month: col().label })
                        : col().label}
                  </Text>
                </View>
              )}
            </Each>
          </View>
          <Each of={rows()} key={(row) => row.name}>
            {(row) => (
              <View class="gap-1">
                <View class="flex-row items-center gap-1">
                  <Text
                    style={{
                      width: nameWidth(),
                      fontSize: 13,
                      fontWeight: 600,
                      color: c().text,
                      numberOfLines: 2,
                    }}
                  >
                    {row().name}
                  </Text>
                  <Each of={row().entries} key={(entry) => entry.key}>
                    {(item) => (
                      <Cell
                        class="flex-1 min-w-0 rounded-lg justify-center items-center active:opacity-70"
                        testID={"matrix-" + item().id}
                        selected={selected() === item().key}
                        accessibilityLabel={
                          row().name +
                          " · " +
                          item().col.start +
                          " · " +
                          detail(item().load, item().col.capacity)
                        }
                        onPress={() => {
                          focusColumn.set(item().col.index);
                          toggle(item().key);
                        }}
                        style={{
                          height: s.dense() ? 44 : 50,
                          backgroundColor: item().load.over
                            ? c().amberTint
                            : item().load.taskIDs?.length
                              ? c().tint
                              : c().rail,
                          borderWidth: selected() === item().key ? 2 : 1,
                          borderColor:
                            selected() === item().key
                              ? c().accent
                              : item().load.over
                                ? c().amberTint
                                : item().load.taskIDs?.length
                                  ? c().tint
                                  : c().rail,
                        }}
                      >
                        <If when={!!item().load.taskIDs?.length}>
                          <Text
                            style={{
                              color: item().load.over ? c().warn : c().accent,
                              fontSize: 14,
                              fontWeight: 600,
                              numberOfLines: 1,
                            }}
                          >
                            {item().load.used}
                          </Text>
                        </If>
                        <Text
                          style={{
                            color: item().load.over ? c().warn : c().muted,
                            fontSize: 12,
                            numberOfLines: 1,
                          }}
                        >
                          {status(item().load, item().col.capacity)}
                        </Text>
                      </Cell>
                    )}
                  </Each>
                </View>
                <If when={!split() && !!active() && row().entries.some((item) => item.key === selected())}>
                  {details()}
                </If>
              </View>
            )}
          </Each>
          <HelpNote
            s={s}
            id="matrix"
            summary={t(s.span() === 0 ? "scheduleViews.dailySummary" : "scheduleViews.totalsSummary")}
            detail={t(s.span() === 0 ? "scheduleViews.daily" : "scheduleViews.totals")}
          />
        </View>
      </ResizablePanel>
      <ResizablePanel visible={split()} minSize={split() ? 300 : 0}>
        <If when={split() && !!active()}>
          <View
            testID="matrix-inspector"
            class="pl-2"
            style={{ flexShrink: 0 }}
            onLayout={({ bounds }) => matrixWidth.secondary.set(bounds.size.height)}
          >
            {details()}
          </View>
        </If>
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
