import {
  Storage,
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
import { setLocale } from "nsgo/i18n";
import type { Workspace, preferences } from "hopper/native";

export function createState(go: Workspace) {
  go.applyShortcut();
  const prefs = signal(go.preferences());
  const tab = signal(0),
    span = signal(0),
    anchor = signal(""),
    lane = signal(0);
  // AI settings use a separate dialog size. Retain the originating category
  // across native dialog reconstruction until the user exits settings.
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
      amber: dark ? "#F3C577" : "#A46113",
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
    instantSettings.set(keyboard);
    page.set("settings");
  }
  function backSettings() {
    if (aiSetup()) {
      aiSetup.set(false);
      if (phone()) settingsGroup.set("");
    } else if (phone() && settingsGroup()) settingsGroup.set("");
    else navigate(tab());
  }
  function navigate(index: number) {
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
        const editing = panelOpen() || assigning() || ["edit", "project", "person"].includes(page());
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
  keymap.bind("mod+,", () => openSettings(true));
  keymap.bind("mod+b", () => {
    if (!panelOpen() && !phone() && page() === "home") sidebarOpen.update((value) => !value);
  });
  keymap.bind("mod+n", () => {
    if (!panelOpen() && page() === "home" && !data().failed) edit(0, null, true);
  });
  return {
    go,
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
