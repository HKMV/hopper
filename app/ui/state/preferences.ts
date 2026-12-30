import { colorScheme, computed, reduceMotion, setColorScheme, signal, Storage } from "nsgo";
import { setLocale } from "nsgo/i18n";
import type { Workspace, preferences } from "hopper/native";

export function createPreferences(go: Workspace, notice: { set(message: string): void }) {
  const prefs = signal(go.preferences());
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
  const dense = computed(() => density() === "compact");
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
  function reloadPreferences() {
    prefs.set(go.preferences());
    apply(prefs());
    go.applyTheme();
  }
  return {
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
  };
}
