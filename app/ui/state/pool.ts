import { signal } from "nsgo";
import { columnWidth } from "./columnWidth";

// Keep filters, selection and scroll position alive across page changes.
export function createPoolState(onStorageError: () => void) {
  const { width, resize } = columnWidth("pool.width", onStorageError, 306, 730);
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
    width,
    handoff: signal<{ owner: string; plan: string; days?: string } | null>(null),
  };
  function savePoolWidth(n: number) {
    if (n !== width()) resize(n);
  }
  function resetPool() {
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
  }
  return { pool, savePoolWidth, resetPool };
}
