import { cleanup, signal, Storage } from "nsgo";

// Save only the last user drag. A narrow window must never overwrite the
// preferred width, or an older storage read supersede a fresh adjustment.
let pending = Promise.resolve();
export function columnWidth(key: string, onError: () => void, min = 0, max = Infinity) {
  const valid = (n: number) => Number.isFinite(n) && n > 0 && n >= min && n <= max;
  const width = signal(0);
  const id = "hopper.views." + key;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let touched = false;
  pending
    .then(() => Storage.getItem(id))
    .then((value) => {
      const n = Number(value);
      if (!touched && valid(n)) width.set(n);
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
        onError();
      });
  }
  cleanup(flush);
  function resize(n: number) {
    if (!valid(n)) return;
    touched = true;
    width.set(Math.round(n));
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(flush, 250);
  }
  return { width, resize };
}
