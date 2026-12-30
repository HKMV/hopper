import { cleanup, signal, Storage } from "nsgo";
import type { State } from "../state";

// Save only the last user drag. A narrow window must never overwrite the
// preferred width, or an older storage read supersede a fresh adjustment.
let pending = Promise.resolve();
export function peopleColumn(s: State, key: string) {
  const width = signal(0);
  const id = "hopper.views." + key;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let touched = false;
  pending
    .then(() => Storage.getItem(id))
    .then((value) => {
      const n = Number(value);
      if (!touched && Number.isFinite(n) && n > 0) width.set(n);
    })
    .catch(() => {});
  function flush() {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    const value = String(width());
    pending = pending
      .then(() => Storage.setItem(id, value))
      .catch(() => {
        s.notice.set("settings.error");
      });
  }
  cleanup(flush);
  function resize(n: number) {
    if (n <= 0) return;
    touched = true;
    width.set(Math.round(n));
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(flush, 250);
  }
  // A horizontal resizer in the workspace's vertical scroller needs the
  // natural height of its tallest visible child to avoid empty space.
  const primary = signal(0),
    secondary = signal(0);
  const height = (showDetail: boolean) => Math.max(primary(), showDetail ? secondary() : 0) || undefined;
  return { width, resize, primary, secondary, height };
}
