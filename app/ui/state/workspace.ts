import { batch, computed, effect, keymap, signal, untracked } from "nsgo";
import { t } from "nsgo/i18n";
import type { ToastsRef } from "nsgo/ui";
import type { Workspace } from "hopper/native";
import { createLayout } from "./layout";
import { createPoolState } from "./pool";
import { createPreferences } from "./preferences";

export const emptyBoardFilter = { project: "", module: "", owner: "", issue: "" };

export function createState(go: Workspace) {
  go.applyShortcut();
  const tab = signal(0),
    span = signal(0),
    anchor = signal(""),
    lane = signal(0);
  // Keep the board's selection and lane positions through a trip to the picker.
  const board = {
    day: signal(""),
    focused: signal(0),
    filters: signal(emptyBoardFilter),
    offsets: [0, 0, 0],
    offsetRevision: signal(0),
  };
  function resetBoardPeriod() {
    board.day.set("");
    board.focused.set(0);
    board.offsets.fill(0);
    board.offsetRevision.update((n) => n + 1);
  }
  effect(() => {
    span();
    anchor();
    untracked(resetBoardPeriod);
  });
  const settingsQuery = signal("");
  const directoryQuery = signal("");
  const finder = signal(false);
  const settingsGuard: { leave?: (next: () => void) => void } = {};
  const settingsGroup = signal("");
  const closeDirectory = { request: undefined as (() => void) | undefined };
  const instantSettings = signal(false);
  const panelOpen = signal(false);
  const assigning = signal(false);
  const splitPage = signal("");
  const studio = signal(false),
    aiSetup = signal(false);
  const page = signal("home"),
    selected = signal(0),
    notice = signal("");
  // Block the native selection shortcut while an action owns the foreground.
  // Clearing this also releases a capture that raced with the panel opening.
  let previousPanel = false;
  effect(() => {
    const open = panelOpen() || assigning();
    if (previousPanel === open) return;
    previousPanel = open;
    untracked(() => {
      if (page() === "home") go.editing(open);
    });
  });
  const planning = signal(false);
  const composing = signal(false);
  const quickText = signal("");
  const search = signal("");
  const resumeID = signal(-1);
  const { sidebarOpen, sidebarWidth, availableWidth, phone, touch, medium } = createLayout();
  const onStorageError = () => notice.set("settings.error");
  const {
    prefs,
    colors,
    logo,
    configure,
    reloadPreferences,
    density,
    setDensity,
    dense,
    reduced,
    setMotion,
  } = createPreferences(go, notice);
  const instantEditor = signal(false);
  const dataBusy = signal(false);
  const toasts = signal<ToastsRef | null>(null);
  // A message belongs to the screen that produced it, including its action.
  effect(() => {
    if (page() !== "home" || panelOpen() || assigning()) untracked(() => toasts()?.dismissAll());
  });
  function feedback(title: string, action?: string, onAction?: () => void) {
    const host = toasts();
    if (!host) return;
    host.dismissAll();
    void host.show({
      title,
      type: "success",
      action,
      noClose: true,
      duration: action ? 5000 : 2400,
      onAction: onAction
        ? () => {
            host.dismissAll();
            onAction();
          }
        : undefined,
    });
  }
  function collected(id: number) {
    feedback(t("desk.collected", { id }), t("desk.show"), () => {
      if (page() === "home" && !panelOpen() && !assigning() && go.edit(id).text) edit(id);
    });
  }
  const { pool, savePoolWidth, resetPool } = createPoolState(onStorageError);
  function clearPool() {
    resetPool();
    search.set("");
    selected.set(0);
  }
  function restored() {
    batch(() => {
      toasts()?.dismissAll();
      origin = undefined;
      returnCell.set(null);
      resetBoardPeriod();
      board.filters.set(emptyBoardFilter);
      planDraft.set(null);
      clearPool();
      reloadPreferences();
      go.applyShortcut();
      revision.update((n) => n + 1);
      lane.set(0);
      anchor.set("");
      tab.set(0);
    });
  }
  const planDraft = signal<{ owner: string; plan: string } | null>(null);
  const returnCell = signal<{ owner: string; plan: string } | null>(null);
  // The picker has independent filters and selection. Do not persist its transient state.
  function snapshotPool() {
    return {
      tab: tab(),
      anchor: anchor(),
      span: span(),
      lane: lane(),
      search: search(),
      selected: selected(),
      scope: pool.scope(),
      status: pool.status(),
      source: pool.source(),
      project: pool.project(),
      order: pool.order(),
      chosen: pool.chosen(),
      folded: pool.folded(),
      multi: pool.multi(),
      scroll: pool.scroll,
      everywhere: pool.everywhere(),
    };
  }
  let origin: ReturnType<typeof snapshotPool> | undefined;
  function startFor(owner: string, plan: string) {
    if (origin || dataBusy()) return;
    batch(() => {
      origin = snapshotPool();
      clearPool();
      returnCell.set(null);
      pool.handoff.set({ owner, plan });
      navigate(0);
    });
  }
  function finishHandoff(destination?: number) {
    const old = origin;
    if (!old) return;
    origin = undefined;
    batch(() => {
      const next = destination ?? old.tab;
      if (next === 2 && old.tab === 2) returnCell.set(pool.handoff());
      pool.handoff.set(null);
      planDraft.set(null);
      tab.set(next);
      span.set(old.span);
      anchor.set(old.anchor);
      lane.set(old.lane);
      search.set(old.search);
      selected.set(old.selected);
      pool.scope.set(old.scope);
      pool.project.set(old.project);
      pool.source.set(old.source);
      pool.status.set(old.status);
      pool.order.set(old.order);
      pool.folded.set(old.folded);
      pool.chosen.set(old.chosen);
      pool.multi.set(old.multi);
      pool.scroll = old.scroll;
      pool.everywhere.set(old.everywhere);
      changeTab(next);
    });
  }
  function newForPlan() {
    const plan = pool.handoff();
    if (!origin || !plan || assigning()) return;
    batch(() => {
      planDraft.set({ owner: plan.owner, plan: plan.plan });
      edit(0, null, true);
    });
  }
  const leaveAssignment: { request?: (next: () => void) => void } = {};
  function guarded(next: () => void) {
    if (dataBusy()) return;
    if (leaveAssignment.request) leaveAssignment.request(next);
    else next();
  }
  const revision = signal(0);
  const data = computed(() => {
    revision();
    return go.view(tab(), span(), anchor());
  });
  function openSettings(keyboard = false, group = "") {
    if (page() !== "home" || panelOpen() || data().failed) return;
    guarded(() => {
      instantSettings.set(keyboard);
      if (group) settingsGroup.set(group);
      page.set("settings");
    });
  }
  function leaveSettings(next: () => void) {
    if (dataBusy()) return;
    if (settingsGuard.leave) settingsGuard.leave(next);
    else next();
  }
  function backSettings() {
    if (dataBusy()) return;
    leaveSettings(() => {
      if (phone() && settingsGroup()) settingsGroup.set("");
      else navigate(tab());
    });
  }
  function navigate(index: number) {
    if (dataBusy()) return;
    if (assigning() && page() === "home") {
      if (index !== tab()) guarded(() => changeTab(index));
      return;
    }
    changeTab(index);
  }
  function changeTab(index: number) {
    if (origin && index !== 0) {
      finishHandoff(index);
      return;
    }
    planDraft.set(null);
    settingsQuery.set("");
    directoryQuery.set("");
    if (index !== tab()) toasts()?.dismissAll();
    notice.set("");
    planning.set(false);
    tab.set(index);
    splitPage.set("");
    studio.set(false);
    aiSetup.set(false);
    settingsGroup.set("");
    instantSettings.set(false);
    page.set("home");
  }
  const capture = signal<{ text?: string; source?: string } | null>(null);
  const shortcut = computed(() => {
    prefs();
    return go.shortcut();
  });
  function edit(id: number, incoming: ReturnType<typeof capture> = null, keyboard = false) {
    if (dataBusy()) return;
    if (!id && !incoming && origin && !planDraft() && !assigning() && !composing()) {
      newForPlan();
      return;
    }
    if (leaveAssignment.request) {
      guarded(() => edit(id, incoming, keyboard));
      return;
    }
    instantEditor.set(keyboard || !!incoming);
    resumeID.set(-1);
    go.editing(true);
    capture.set(incoming);
    selected.set(id);
    notice.set("");
    page.set("edit");
  }
  function resume(id: number) {
    batch(() => {
      edit(0);
      resumeID.set(id);
    });
  }
  effect(() => {
    const request = go.captureRequest();
    if (!request.active) return;
    untracked(() =>
      batch(() => {
        const editing = dataBusy() || panelOpen() || assigning() || page() !== "home";
        if (editing || data().failed) go.editing(editing);
        else edit(0, { text: request.text || "", source: request.source || "" });
      }),
    );
  });
  function period(unit: number, start: string) {
    notice.set("");
    span.set(unit);
    anchor.set(start);
  }
  function findEverywhere() {
    if (page() === "home" && !dataBusy() && !panelOpen() && !assigning() && !pool.handoff() && !data().failed)
      finder.set(true);
  }
  keymap.bind("mod+k", findEverywhere);
  keymap.bind("mod+,", () => openSettings(true));
  keymap.bind("mod+b", () => {
    if (!panelOpen() && !phone() && page() === "home") sidebarOpen.update((value) => !value);
  });
  keymap.bind("mod+n", () => {
    if (!panelOpen() && page() === "home" && !data().failed) edit(0, null, true);
  });
  return {
    go,
    pool,
    board,
    savePoolWidth,
    startFor,
    picking: () => !!pool.handoff() && !!origin,
    finishHandoff,
    newForPlan,
    returnCell,
    planDraft,
    directoryQuery,
    settingsQuery,
    finder,
    findEverywhere,
    settingsGuard,
    leaveSettings,
    collected,
    feedback,
    toasts,
    dataBusy,
    restored,
    guarded,
    leaveAssignment,
    touch,
    medium,
    prefs,
    logo,
    configure,
    shortcut,
    capture,
    tab,
    span,
    anchor,
    lane,
    splitPage,
    studio,
    aiSetup,
    settingsGroup,
    backSettings,
    openSettings,
    instantSettings,
    closeDirectory,
    assigning,
    panelOpen,
    page,
    selected,
    notice,
    phone,
    planning,
    composing,
    quickText,
    search,
    sidebarOpen,
    sidebarWidth,
    availableWidth,
    density,
    dense,
    setDensity,
    reduced,
    setMotion,
    instantEditor,
    resumeID,
    resume,
    revision,
    data,
    colors,
    navigate,
    edit,
    period,
  };
}
export type State = ReturnType<typeof createState>;
export const tabs = ["nav.pool", "nav.board", "nav.team", "nav.reports"];
export const stages = ["task.pending", "task.active", "task.finished"];
