import {
  batch,
  effect,
  untracked,
  token,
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
  const planning = signal(false);
  const splitPage = signal("");
  const studio = signal(false), aiSetup = signal(false);
  const page = signal("home"),
    selected = signal(0),
    notice = signal("");
  const sidebarOpen = signal(true);
  const phone = computed(() => platform.idiom === "phone" || windowSize().width < 820);
  const revision = signal(0);
  const data = computed(() => {
    revision();
    return go.view(tab(), span(), anchor());
  });
  const colors = computed(() => {
    const dark = colorScheme() === "dark",
      indigo = prefs().theme === "indigo";
    return {
      track: dark ? "#263139" : "#E9EFF0",
      amber: dark ? "#F3C577" : "#A46113",
      amberTint: dark ? "#443321" : "#FFF1D6",
      canvas: token("background"),
      surface: token("surface"),
      text: token("text"),
      muted: token("textMuted"),
      line: token("border"),
      warn: dark ? "#FFAF92" : "#B64728",
      accent: indigo ? (dark ? "#B1ACFF" : "#5049C5") : dark ? "#60D4BF" : "#087666",
      tint: indigo ? (dark ? "#313050" : "#EAE9FF") : dark ? "#173B39" : "#DDF3ED",
    };
  });
  function apply(p: preferences) {
    setLocale(p.language || null);
    setColorScheme(p.mode === "dark" || p.mode === "light" ? p.mode : "system");
  }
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
      prefs.set(next);
      if (change.language !== undefined || change.mode !== undefined) apply(next);
      notice.set("");
    });
    return pending;
  }
  function navigate(index: number) {
    notice.set("");
    planning.set(false);
    tab.set(index);
    splitPage.set("");
    studio.set(false);
    aiSetup.set(false);
    page.set("home");
  }
  const capture = signal<{ text?: string; source?: string } | null>(null);
  const shortcut = computed(() => {
    prefs();
    return go.shortcut();
  });
  function edit(id: number, incoming: ReturnType<typeof capture> = null) {
    go.editing(true);
    capture.set(incoming);
    selected.set(id);
    notice.set("");
    page.set("edit");
  }
  effect(() => {
    const request = go.captureRequest();
    if (!request.active) return;
    untracked(() =>
      batch(() => {
        const editing = ["edit", "project", "person"].includes(page());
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
  keymap.bind("mod+b", () => {
    if (!phone() && page() === "home") sidebarOpen.update((value) => !value);
  });
  keymap.bind("mod+n", () => {
    if (page() === "home" && !data().failed) edit(0);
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
    page,
    selected,
    notice,
    phone,
    planning,
    sidebarOpen,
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
