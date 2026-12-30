import {
  Storage,
  cleanup,
  batch,
  effect,
  untracked,
  reduceMotion,
  colorScheme,
  setColorScheme,
  signal,
  windowSize,
  computed,
  keymap,
  platform,
} from "nsgo";
import type { ToastsRef } from "nsgo/ui";
import { setLocale, t } from "nsgo/i18n";
import type { Workspace, preferences } from "hopper/native";

export const emptyBoardFilter = { project: "", module: "", owner: "", issue: "" };

export function createState(go: Workspace) {
  go.applyShortcut();
  const prefs = signal(go.preferences());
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
  const sidebarOpen = signal(windowSize().width >= 1100);
  const sidebarWidth = signal(226);
  const availableWidth = computed(() => windowSize().width - (sidebarOpen() ? sidebarWidth() + 10 : 0));
  const wide = computed(() => windowSize().width >= 1100);
  let previousWide = wide();
  effect(() => {
    const next = wide();
    if (previousWide !== next) {
      previousWide = next;
      sidebarOpen.set(next);
    }
  });
  // These are device-specific UI choices. A late startup read must not undo a tap.
  function localOption(key: string, fallback: string, alternate: string) {
    const option = signal(fallback);
    let changed = false;
    let writing = Promise.resolve();
    Storage.getItem(key)
      .then((value) => {
        if (!changed && value === alternate) option.set(value);
      })
      .catch(() => {});
    function save(value: string) {
      changed = true;
      option.set(value);
      writing = writing
        .then(() => Storage.setItem(key, value))
        .catch(() => {
          notice.set("settings.error");
        });
    }
    return [option, save] as const;
  }
  const [density, setDensity] = localOption("hopper.ui.density", "comfortable", "compact");
  const [motion, setMotion] = localOption("hopper.ui.motion", "system", "reduced");
  const reduced = computed(() => reduceMotion() || motion() === "reduced");
  const instantEditor = signal(false);
  const phone = computed(() => platform.idiom === "phone" || windowSize().width < 820);
  const touch = computed(() => phone() || platform.idiom === "pad");
  const medium = computed(() => phone() && windowSize().width >= 600);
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
  const pool = {
    everywhere: signal(false),
    scope: signal("pending"),
    project: signal(""),
    source: signal(""),
    status: signal(""),
    order: signal("defaultOrder"),
    chosen: signal<number[]>([]),
    folded: signal<number[]>([]),
    multi: signal(false),
    scroll: 0,
    width: signal(0),
    handoff: signal<{ owner: string; plan: string; days?: string } | null>(null),
  };
  const columnKey = "hopper.views.pool.width";
  let widthTimer: ReturnType<typeof setTimeout> | undefined;
  let writingWidth = Promise.resolve();
  Storage.getItem(columnKey)
    .then((value) => {
      const n = Number(value);
      if (!pool.width() && Number.isFinite(n) && n >= 306 && n <= 730) pool.width.set(n);
    })
    .catch(() => {});
  function flushWidth() {
    if (widthTimer === undefined) return;
    clearTimeout(widthTimer);
    widthTimer = undefined;
    const width = String(pool.width());
    writingWidth = writingWidth
      .then(() => Storage.setItem(columnKey, width))
      .catch(() => {
        notice.set("settings.error");
      });
  }
  cleanup(flushWidth);
  function savePoolWidth(n: number) {
    if (n < 306 || n > 730 || n === pool.width()) return;
    pool.width.set(Math.round(n));
    if (widthTimer !== undefined) clearTimeout(widthTimer);
    widthTimer = setTimeout(flushWidth, 250);
  }
  function clearPool() {
    pool.everywhere.set(false);
    pool.scope.set("pending");
    pool.status.set("");
    pool.source.set("");
    pool.project.set("");
    pool.order.set("defaultOrder");
    pool.folded.set([]);
    pool.chosen.set([]);
    pool.multi.set(false);
    pool.handoff.set(null);
    pool.scroll = 0;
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
      prefs.set(go.preferences());
      apply(prefs());
      go.applyTheme();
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
  const dense = computed(() => density() === "compact");
  const revision = signal(0);
  const data = computed(() => {
    revision();
    return go.view(tab(), span(), anchor());
  });
  const colors = computed(() => {
    const dark = colorScheme() === "dark",
      indigo = prefs().theme === "indigo";
    const accent = indigo ? (dark ? "#B6B1FF" : "#5047B7") : dark ? "#69DEBF" : "#086C5D";
    return {
      dark,
      canvas: dark ? "#11181D" : "#F3F6F7",
      surface: dark ? "#1C252C" : "#FFFFFF",
      rail: dark ? "#151F25" : "#F8FAFA",
      track: dark ? "#263139" : "#E9EFF0",
      text: dark ? "#F0F5F5" : "#172B32",
      muted: dark ? "#A7B8C0" : "#586C75",
      line: dark ? "#324049" : "#DCE5E7",
      warn: dark ? "#FFB398" : "#A64122",
      amber: dark ? "#F3C577" : "#90500A",
      amberTint: dark ? "#443321" : "#FFF1D6",
      accent,
      solid: indigo ? "#554BC0" : "#087465",
      tint: indigo ? (dark ? "#33335B" : "#EAE9FC") : dark ? "#163F3B" : "#DCF2EC",
    };
  });
  function apply(p: preferences) {
    setLocale(p.language || null);
    setColorScheme(p.mode === "dark" || p.mode === "light" ? p.mode : "system");
  }
  go.applyTheme();
  apply(prefs());
  const logo = computed(() => {
    const key = prefs().logo || "";
    return ["indigo", "coral", "violet", "graphite"].includes(key) ? "hopper-" + key : "hopper";
  });
  // Merge each change with the last successful write, even during rapid taps.
  let pending = Promise.resolve();
  function configure(change: preferences) {
    pending = pending.then(async () => {
      const next = { ...prefs(), ...change };
      if (!(await go.configure(next))) {
        notice.set("settings.error");
        return;
      }
      if (next.noShortcut !== prefs().noShortcut) go.applyShortcut();
      if (next.theme !== prefs().theme) go.applyTheme();
      prefs.set(next);
      if (change.language !== undefined || change.mode !== undefined) apply(next);
      notice.set("");
    });
    return pending;
  }
  function openSettings(keyboard = false) {
    if (page() !== "home" || panelOpen() || data().failed) return;
    guarded(() => {
      instantSettings.set(keyboard);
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
