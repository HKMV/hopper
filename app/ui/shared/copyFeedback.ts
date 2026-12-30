import { effect } from "nsgo";

// Keep errors available for retry. Success only temporarily replaces the action label.
export function clearCopiedLabel(active: () => boolean, reset: () => void) {
  effect(() => {
    if (!active()) return;
    const timer = setTimeout(reset, 2200);
    return () => clearTimeout(timer);
  });
}
