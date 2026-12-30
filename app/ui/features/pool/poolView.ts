import { computed } from "nsgo";
import type { card } from "hopper/native";
import type { State } from "../../state/workspace";

export const scopes = ["pending", "today", "uncategorized", "unscheduled", "review", "all"];
export const orders = ["defaultOrder", "planned", "effort", "number"];
export const eligible = (r: card) => !r.container && !r.done;
const stage = (r: card) => (r.done ? 2 : r.owner && !r.container ? 1 : 0);

export function createPoolView(s: State) {
  const { scope, project, source, status, order, chosen, folded, handoff } = s.pool;
  const rows = () => s.data().inbox || [];
  const byID = computed(() => new Map(rows().map((row) => [row.id, row])));
  const projects = computed(() => {
    s.revision();
    return s.go.suggestions("") || [];
  });
  const sources = computed(() =>
    Array.from(
      new Set(
        rows()
          .map((r) => r.source || "")
          .filter(Boolean),
      ),
    ),
  );
  const excerpts = computed(() => {
    s.revision();
    const term = s.search().trim();
    return new Map((term ? s.go.searchRequests(term) || [] : []).map((hit) => [hit.id, hit.excerpt || ""]));
  });
  const everywhere = () => !!s.search().trim() && s.pool.everywhere();
  const filtered = computed(() => {
    const q = s.search().trim().toLowerCase();
    const matches = rows().filter((r) => {
      if (handoff() && !eligible(r)) return false;
      if (q && !excerpts().has(r.id)) return false;
      if (everywhere()) return true;
      if (
        (project() && r.project !== project()) ||
        (source() && r.source !== source()) ||
        (status() && String(stage(r)) !== status())
      )
        return false;

      switch (scope()) {
        case "pending":
          return stage(r) === 0;
        case "today":
          return r.today;
        case "uncategorized":
          return !r.project;
        case "unscheduled":
          return eligible(r) && !r.plan;
        case "review":
          return !r.done && !!r.designProgress && r.designProgress !== "4/4";
        default:
          return true;
      }
    });
    // Sort the view only, before grouping. Children stay under their parent.
    switch (order()) {
      case "number":
        return matches.sort((a, b) => a.id - b.id);
      case "effort":
        return matches.sort((a, b) => Number(b.days || 0) - Number(a.days || 0));
      case "planned":
        return matches.sort((a, b) => {
          if (!a.plan || !b.plan) return Number(!!b.plan) - Number(!!a.plan);
          return a.plan === b.plan ? 0 : a.plan < b.plan ? -1 : 1;
        });
      default:
        return matches;
    }
  });
  // A matching child stays visible even when its parent is filtered out.
  const children = computed(() => {
    const map = new Map<number, card[]>();
    for (const r of filtered()) if (r.container) map.set(r.id, []);
    for (const r of filtered()) if (r.parentID) map.get(r.parentID)?.push(r);
    return map;
  });
  const visible = computed(() => {
    const list: card[] = [];
    for (const r of filtered()) {
      if (r.parentID && children().has(r.parentID)) continue;
      list.push(r);
      if (r.container && !folded().includes(r.id)) list.push(...(children().get(r.id) || []));
    }
    return list;
  });
  const current = computed(() => visible().find((r) => r.id === s.selected()) || visible()[0]);
  const detail = computed(() => {
    s.revision();
    return s.go.edit(current()?.id || 0);
  });
  const suggestion = computed(() => s.go.recommend(detail()));
  const first = computed(() => (current() && eligible(current()) ? suggestion().options?.[0] : undefined));
  const available = computed(() => visible().filter(eligible));
  const checked = computed(() => new Set(chosen()));
  const selection = computed(() => rows().filter((r) => eligible(r) && checked().has(r.id)));
  const visibleChosen = computed(() => available().filter((r) => checked().has(r.id)).length);
  function selectResults() {
    chosen.set(Array.from(new Set([...chosen(), ...available().map((r) => r.id)])));
  }
  const hasExtraFilters = () => order() !== orders[0] || !!project() || !!source() || !!status();
  const activeFilters = () => scope() !== "pending" || hasExtraFilters();
  return {
    rows,
    byID,
    projects,
    sources,
    excerpts,
    everywhere,
    filtered,
    children,
    visible,
    current,
    detail,
    suggestion,
    first,
    available,
    checked,
    selection,
    visibleChosen,
    selectResults,
    hasExtraFilters,
    activeFilters,
  };
}
