import { OriginalEditor } from "./OriginalEditor";
import { BackHandler } from "nsgo/mobile";
import { ActionFooter } from "../shared/ActionFooter";
import { animateDisclosure } from "../shared/motion";
import {
  batch,
  computed,
  keymap,
  effect,
  windowSize,
  keyboardFrame,
  Scroll,
  Storage,
  signal,
  Text,
  View,
  type YNode,
} from "nsgo";
import { ResizablePanel } from "nsgo/base";
import { Button, Icon, IconButton, Input, ResizablePanelGroup } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { card } from "hopper/native";
import { stages, type State } from "../state";
import { Note } from "../shared/Typography";
import { ActionPanel } from "../shared/ActionPanel";
import { Cards } from "../shared/TaskCards";
import { PoolFilter } from "./PoolFilter";
import { DraftTray } from "./DraftTray";
import { Assignment } from "./Assignment";
import { QuickCapture } from "./QuickCapture";

const scopes = ["pending", "today", "uncategorized", "unscheduled", "review", "all"];
const orders = ["defaultOrder", "planned", "effort", "number"];
const eligible = (r: card) => !r.container && !r.done;
const stage = (r: card) => (r.done ? 2 : r.owner && !r.container ? 1 : 0);

export function Pool({ s }: { s: State }) {
  const c = s.colors;
  const phone = s.phone;
  const narrow = () => s.availableWidth() < 720;
  const { scope, project, source, status, order, multi, chosen, folded, handoff } = s.pool;
  const expanded = signal(""),
    filters = signal(false),
    fullText = signal(0),
    writing = signal(true);
  const short = () =>
    phone() &&
    !!keyboardFrame().height &&
    windowSize().height - keyboardFrame().height < 460 &&
    !filters() &&
    !editing().length &&
    s.page() === "home";
  const focusCapture = () => short() && writing() && !multi() && !originalID() && !handoff();
  const nodes = new Map<number, YNode>();
  let searchInput: YNode | undefined;
  const editing = signal<card[]>([]);
  const originalID = signal(0);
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
  const foldedCapture = signal(false);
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
  let listNode: YNode | undefined;
  // Save a reusable view on this device without storing free-text searches or selected IDs.
  const favoriteKey = "hopper.views.pool.v1";
  const snapshot = () => ({
    scope: scope(),
    order: order(),
    project: project(),
    source: source(),
    status: status(),
    width: s.pool.width(),
  });
  type SavedView = ReturnType<typeof snapshot>;
  const favorite = signal<SavedView | null>(null),
    saving = signal(false);
  let modified = false;
  Storage.getItem(favoriteKey)
    .then((raw) => {
      if (!raw || modified) return;
      const v = JSON.parse(raw);
      if (
        v &&
        scopes.includes(v.scope) &&
        orders.includes(v.order) &&
        typeof v.project === "string" &&
        typeof v.source === "string" &&
        ["", "0", "1", "2"].includes(v.status) &&
        Number.isFinite(v.width)
      )
        favorite.set(v);
    })
    .catch(() => s.notice.set("settings.error"));
  async function saveView(view: SavedView | null) {
    if (saving()) return;
    modified = true;
    saving.set(true);
    try {
      if (view) await Storage.setItem(favoriteKey, JSON.stringify(view));
      else await Storage.removeItem(favoriteKey);
      favorite.set(view);
      if (view) {
        filters.set(false);
        s.feedback(t("desk.pinned"));
      }
    } catch {
      s.notice.set("settings.error");
    } finally {
      saving.set(false);
    }
  }
  function applyView() {
    const view = favorite();
    if (!view) return;
    batch(() => {
      scope.set(view.scope);
      order.set(view.order);
      project.set(view.project);
      source.set(view.source);
      status.set(view.status);
      if (view.width >= 306 && view.width <= 730) s.savePoolWidth(view.width);
      folded.set([]);
      expanded.set("");
      filters.set(false);
    });
    listNode?.scrollTo({ y: 0, animated: false });
  }
  function reset() {
    batch(() => {
      scope.set("pending");
      project.set("");
      source.set("");
      status.set("");
      filters.set(false);
      order.set(orders[0]);
      expanded.set("");
      s.pool.everywhere.set(false);
      s.search.set("");
      folded.set([]);
    });
    listNode?.scrollTo({ y: 0, animated: false });
  }
  function select(id: number) {
    if (originalID()) {
      s.guarded(() => {
        s.selected.set(id);
      });
      return;
    }
    if (editing().length) return;
    if (multi()) {
      if (available().some((r) => r.id === id))
        chosen.update((ids) => (ids.includes(id) ? ids.filter((n) => n !== id) : [...ids, id]));
      return;
    }
    if (handoff() && byID().get(id) && eligible(byID().get(id)!)) assign(byID().get(id)!);
    else if (phone() && narrow()) s.edit(id);
    else {
      keySelection.set(id);
      s.selected.set(id);
      nodes.get(id)?.focus();
    }
  }
  function assign(row: card) {
    if (!originalID() && !multi() && !editing().length && eligible(row)) editing.set([row]);
  }
  effect(() => {
    if (!s.picking() || editing().length || s.page() !== "home" || s.panelOpen()) return;
    const cancel = () => {
      s.finishHandoff();
      return true;
    };
    const off = keymap.bind("escape", cancel),
      back = BackHandler.onBackPress(cancel, { ignoreEscape: true });
    return () => {
      off();
      back();
    };
  });
  async function undo() {
    if (s.assigning() || s.page() !== "home" || (s.panelOpen() && filters())) return;
    const error = await s.go.undoAssignment();
    s.revision.update((n) => n + 1);
    if (error) s.notice.set(error);
    else s.feedback(t("desk.undone"));
  }
  const undoable = computed(() => {
    s.revision();
    return s.go.canUndoAssignment();
  });
  function done(count: number) {
    batch(() => {
      editing.set([]);
      chosen.set([]);
      multi.set(false);
      s.revision.update((n) => n + 1);
      if (s.picking()) s.finishHandoff();
      else handoff.set(null);
    });
    s.feedback(t("inbox.updated", { count }), t("desk.undo"), undo);
  }
  function move(id: number, step: number) {
    const list = visible();
    const i = list.findIndex((row) => row.id === id);
    const row = list[Math.min(list.length - 1, Math.max(0, i + step))];
    if (row) {
      keySelection.set(row.id);
      s.selected.set(row.id);
      nodes.get(row.id)?.focus();
    }
  }
  effect(() => {
    if (phone() || s.page() !== "home" || s.panelOpen() || editing().length || filters() || multi()) return;
    return keymap.bind("mod+f", () => searchInput?.focus());
  });
  // Filtered or removed cards no longer own a native focus target.
  effect(() => {
    const ids = new Set(visible().map((row) => row.id));
    for (const id of nodes.keys()) if (!ids.has(id)) nodes.delete(id);
  });
  // Pointer selection need not focus a button in nsgo. Keep list navigation
  // active only until a different surface, control or input takes over.
  const keySelection = signal(0);
  effect(() => {
    const id = keySelection();
    if (!id) return;
    if (
      phone() ||
      s.page() !== "home" ||
      editing().length ||
      filters() ||
      multi() ||
      s.panelOpen() ||
      current()?.id !== id
    ) {
      keySelection.set(0);
      return;
    }
    return keymap.bind(
      {
        escape: () => keySelection.set(0),
        down: () => keyRow(id, "down"),
        up: () => keyRow(id, "up"),
        enter: () => keyRow(id, "enter"),
      },
      { when: "notEditing", repeat: true },
    );
  });
  function keyRow(id: number, key: string) {
    if (phone() || s.page() !== "home" || editing().length || filters() || multi() || s.panelOpen())
      return false;
    if (key === "up" || key === "down") move(id, key === "up" ? -1 : 1);
    else if (key === "enter" || key === "space") s.edit(id, null, true);
    else return false;
    return true;
  }
  function filterMenu() {
    const expand = (id: string) => expanded.set(id);
    return (
      <View
        class="gap-2 rounded-xl p-3"
        style={{ backgroundColor: c().surface, borderWidth: phone() ? 0 : 1, borderColor: c().line }}
      >
        <If when={undoable() && !handoff()}>
          <Button
            testID="undo-assignment"
            variant="tinted"
            text={t("finder.undo")}
            style={{ minHeight: 44 }}
            onPress={() => {
              filters.set(false);
              void Promise.resolve().then(undo);
            }}
          />
        </If>
        <PoolFilter
          s={s}
          id="pool-scope"
          title={t("inbox.view")}
          value={scope()}
          expanded={expanded() === "pool-scope"}
          expand={expand}
          options={scopes.map((value) => ({ value, label: t("inbox." + value) }))}
          change={(value) => {
            scope.set(value);
            status.set("");
            folded.set([]);
          }}
        />
        <PoolFilter
          s={s}
          id="pool-sort"
          title={t("actions.sort")}
          value={order()}
          expanded={expanded() === "pool-sort"}
          expand={expand}
          options={orders.map((value) => ({ value, label: t("actions." + value) }))}
          change={(value) => order.set(value)}
        />
        <PoolFilter
          s={s}
          id="pool-project"
          title={t("editor.project")}
          searchable
          empty={t("inbox.anyProject")}
          value={project()}
          expanded={expanded() === "pool-project"}
          expand={expand}
          options={projects().map((name) => ({ value: name, label: name }))}
          change={(value) => project.set(value)}
        />
        <PoolFilter
          s={s}
          id="pool-source"
          title={t("editor.sourceApp")}
          searchable
          empty={t("inbox.anySource")}
          value={source()}
          expanded={expanded() === "pool-source"}
          expand={expand}
          options={sources().map((name) => ({ value: name, label: name }))}
          change={(value) => source.set(value)}
        />
        <PoolFilter
          s={s}
          id="pool-status"
          title={t("actions.status")}
          empty={t("inbox.anyStatus")}
          value={status()}
          expanded={expanded() === "pool-status"}
          expand={expand}
          options={stages.map((key, i) => ({ value: String(i), label: t(key) }))}
          change={(value) => {
            status.set(value);
            if (value && scope() === "pending") scope.set("all");
          }}
        />
        <View class="flex-row flex-wrap gap-2">
          <Button
            testID="filters-pin"
            style={{ minHeight: s.touch() ? 44 : 32 }}
            size="small"
            text={t(favorite() ? "desk.replace" : "desk.pin")}
            variant="outline"
            disabled={saving()}
            onPress={() => saveView(snapshot())}
          />
          <If when={!!favorite()}>
            <Button
              testID="filters-load"
              style={{ minHeight: s.touch() ? 44 : 32 }}
              size="small"
              text={t("desk.load")}
              variant="tinted"
              disabled={saving()}
              onPress={applyView}
            />
            <Button
              testID="filters-forget"
              style={{ minHeight: s.touch() ? 44 : 32 }}
              size="small"
              text={t("desk.forget")}
              variant="ghost"
              disabled={saving()}
              onPress={() => saveView(null)}
            />
          </If>
        </View>
        <If when={!phone()}>
          <Button
            testID="filters-reset"
            style={s.touch() ? { minHeight: 44, minWidth: 44 } : {}}
            text={t("inbox.reset")}
            variant="secondary"
            onPress={reset}
          />
        </If>
      </View>
    );
  }
  function actions(id: number) {
    const row = () => byID().get(id);
    return (
      <If when={!originalID() && !multi() && !editing().length}>
        <If when={!!children().get(id)?.length}>
          <Button
            testID={"fold-" + id}
            size="small"
            variant="secondary"
            text={t(folded().includes(id) ? "inbox.expandChildren" : "inbox.collapseChildren")}
            onPress={() => {
              animateDisclosure(s);
              folded.update((ids) => (ids.includes(id) ? ids.filter((n) => n !== id) : [...ids, id]));
            }}
          />
        </If>
        <If when={phone() && !!row() && !row()?.container && !row()?.done}>
          <View style={{ position: "absolute", right: 2, top: 2 }}>
            <IconButton
              testID={"direct-" + id}
              icon="users"
              iconSize={18}
              size={44}
              accessibilityLabel={t("actions.assign", { title: row()?.title || "" })}
              tint={c().accent}
              onPress={() => assign(row()!)}
            />
          </View>
        </If>
        <If when={narrow() && !phone() && !!row() && !row()?.container && !row()?.done}>
          <Button
            testID={"direct-" + id}
            size="small"
            variant="tinted"
            text={t("inbox.quick")}
            onPress={() => assign(row()!)}
          />
        </If>
        <If when={narrow() && !phone() && s.selected() === id}>
          <Button
            testID="assign"
            style={s.touch() ? { minHeight: 44, minWidth: 44 } : {}}
            text={t("inbox.full")}
            variant="outline"
            onPress={() => s.edit(id)}
          />
        </If>
      </If>
    );
  }
  function toolbar() {
    return (
      <View class="gap-2">
        <View class="flex-row items-center gap-2">
          <View class="flex-1 min-w-0 gap-1">
            <Text style={{ color: c().text, fontWeight: 700, fontSize: phone() ? 16 : 20 }}>
              {t(everywhere() ? "finder.allScope" : "inbox." + scope()) + "  " + filtered().length}
            </Text>
          </View>
          <If when={!!rows().length && !filters() && activeFilters()}>
            <Button
              testID="clear-filters"
              style={s.touch() ? { minHeight: 44, minWidth: 44 } : {}}
              text={t("inbox.reset")}
              size="small"
              variant="secondary"
              onPress={reset}
            />
          </If>
          <Button
            testID="manage-projects"
            style={s.touch() ? { height: 44, minWidth: 44 } : {}}
            text={t("directory.projects")}
            icon="inbox"
            size="small"
            variant="outline"
            onPress={() => s.page.set("project")}
          />
        </View>
        <If when={!!rows().length && !phone() && !multi() && !filters()}>
          <View class="flex-row gap-1 flex-wrap">
            <Each of={["pending", "today", "all"]}>
              {(key) => (
                <Button
                  testID={"scope-" + key()}
                  text={t("inbox." + key())}
                  size="small"
                  style={{ minHeight: s.touch() ? 44 : 30 }}
                  variant={scope() === key() ? "tinted" : "ghost"}
                  onPress={() => {
                    s.pool.everywhere.set(false);
                    scope.set(key());
                    status.set("");
                    folded.set([]);
                    listNode?.scrollTo({ y: 0, animated: false });
                  }}
                />
              )}
            </Each>
          </View>
        </If>
        <If when={!!rows().length}>
          <View class="flex-row gap-1 items-center">
            <View class="flex-1 min-w-0">
              <Input
                testID="pool-search"
                accessibilityLabel={t("work.find")}
                ref={(node) => {
                  searchInput = node;
                }}
                onFocus={() => {
                  keySelection.set(0);
                  writing.set(false);
                }}
                value={s.search()}
                placeholder={t("finder.filter")}
                onChange={({ value }) => {
                  if (!value.trim()) s.pool.everywhere.set(false);
                  s.search.set(value);
                  folded.set([]);
                  listNode?.scrollTo({ y: 0, animated: false });
                }}
                style={{ height: s.touch() ? 44 : 42 }}
              />
            </View>
            <If when={!!s.search()}>
              <IconButton
                testID="clear-search"
                icon="x"
                accessibilityLabel={t("work.reset")}
                size={s.touch() ? 44 : 34}
                iconSize={16}
                onPress={() => {
                  s.pool.everywhere.set(false);
                  s.search.set("");
                }}
              />
            </If>
            <Button
              testID="pool-filters"
              style={s.touch() ? { height: 44, minWidth: 44 } : {}}
              text={t("inbox.filters")}
              accessibilityLabel={t("actions.filters")}
              size="small"
              variant={filters() || activeFilters() ? "tinted" : "secondary"}
              onPress={() => {
                if (!phone()) animateDisclosure(s);
                expanded.set("");
                s.pool.everywhere.set(false);
                filters.set(!filters());
                listNode?.scrollTo({ y: 0, animated: false });
              }}
            />
            <Button
              testID="pool-multi"
              style={s.touch() ? { height: 44, minWidth: 44 } : {}}
              text={t(multi() ? "common.cancel" : "inbox.multi")}
              size="small"
              variant="outline"
              onPress={() => {
                animateDisclosure(s);
                multi.set(!multi());
                filters.set(false);
                chosen.set([]);
              }}
            />
          </View>
          <If
            when={
              !!s.search().trim() &&
              !filters() &&
              !handoff() &&
              (everywhere() || excerpts().size > filtered().length)
            }
          >
            <Button
              testID="search-everywhere"
              size="small"
              style={{ minHeight: s.touch() ? 44 : 32 }}
              variant="tinted"
              text={t(everywhere() ? "finder.scoped" : "finder.all", { count: excerpts().size })}
              onPress={() => {
                s.pool.everywhere.update((v) => !v);
                folded.set([]);
                listNode?.scrollTo({ y: 0, animated: false });
              }}
            />
          </If>
          <If when={!filters() && !everywhere() && hasExtraFilters()}>
            <Text style={{ fontSize: 13, color: c().accent, numberOfLines: 2 }}>
              {[
                project(),
                source(),
                status() ? t(stages[Number(status())]) : "",
                order() !== orders[0] ? t("actions." + order()) : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </If>
          <If when={multi() && !phone()}>
            <View class="flex-row flex-wrap gap-2 items-center">
              <Button
                size="small"
                testID="pool-all"
                style={s.touch() ? { minHeight: 44, minWidth: 44 } : {}}
                variant="secondary"
                text={t("inbox.selectAll")}
                onPress={selectResults}
              />
              <Button
                size="small"
                testID="pool-batch"
                style={s.touch() ? { minHeight: 44, minWidth: 44 } : {}}
                variant="primary"
                disabled={!selection().length}
                text={t("inbox.batch") + " (" + selection().length + ")"}
                onPress={() => editing.set(selection())}
              />
            </View>
          </If>
          <If when={multi()}>
            <View class="flex-row items-center gap-2">
              <Text class="flex-1" style={{ fontSize: 13, color: c().muted }}>
                {selection().length
                  ? t("desk.selected", { count: selection().length, visible: visibleChosen() })
                  : t("inbox.handoff")}
              </Text>
              <If when={!!chosen().length}>
                <Button
                  testID="pool-clear"
                  text={t("desk.clear")}
                  variant="ghost"
                  size="small"
                  style={{ minHeight: s.touch() ? 44 : 32 }}
                  onPress={() => chosen.set([])}
                />
              </If>
            </View>
          </If>
        </If>
        <If when={!!handoff() && !editing().length}>
          <View class="gap-2 rounded-lg p-2" style={{ backgroundColor: c().tint }}>
            <Text style={{ fontSize: 14, color: c().accent }}>
              {t("desk.pick", { person: handoff()?.owner || "", date: handoff()?.plan || "" })}
            </Text>
            <View class="flex-row flex-wrap items-center gap-2">
              <Button
                testID="pool-handoff-new"
                style={{ minHeight: 44 }}
                size="small"
                text={t("finder.create")}
                variant="primary"
                onPress={s.newForPlan}
              />
              <Button
                testID="pool-handoff-cancel"
                style={s.touch() ? { minHeight: 44, minWidth: 44 } : {}}
                variant="secondary"
                text={t("common.cancel")}
                onPress={() => s.finishHandoff()}
              />
            </View>
          </View>
        </If>
      </View>
    );
  }
  function inspector() {
    return (
      <View
        class="gap-4 p-4 rounded-xl"
        style={{ backgroundColor: c().surface, borderWidth: 1, borderColor: c().line }}
      >
        <View class="flex-row gap-2 items-center">
          <Text class="flex-1" style={{ color: c().accent, fontWeight: 600, fontSize: 13, numberOfLines: 1 }}>
            {"#" + detail().id + "    " + (current()?.category || t("task.other"))}
          </Text>
          <If when={!!detail().source}>
            <Text style={{ fontSize: 13, color: c().muted, maxWidth: "48%", numberOfLines: 1 }}>
              {detail().source}
            </Text>
          </If>
        </View>
        <Text style={{ color: c().text, fontWeight: 700, fontSize: 20, lineHeight: 28, numberOfLines: 3 }}>
          {current()?.title}
        </Text>
        <If when={detail().text?.trim() !== current()?.title}>
          <Text
            style={{
              color: c().text,
              fontSize: 15,
              lineHeight: 22,
              numberOfLines: fullText() === current()?.id ? undefined : 6,
            }}
          >
            {detail().text}
          </Text>
        </If>
        <If when={(detail().text?.length || 0) > 140 || (detail().text?.split("\n").length || 0) > 6}>
          <Button
            variant="ghost"
            size="small"
            text={t(fullText() === current()?.id ? "desk.collapse" : "desk.more")}
            onPress={() => fullText.set(fullText() === current()?.id ? 0 : current()?.id || 0)}
          />
        </If>
        <View class="flex-row flex-wrap gap-2 items-center">
          <If when={!current()?.container}>
            <Note
              s={s}
              text={[
                current()?.owner || t("task.pending"),
                detail().plan || t("task.unscheduled"),
                detail().days ? t("common.days", { days: detail().days }) : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          </If>
          <If when={!!current()?.container}>
            <Note
              s={s}
              text={t("inbox.progress", { done: current()?.completed, total: current()?.childCount })}
            />
          </If>
        </View>
        <If when={!!first() && !handoff()}>
          <View class="rounded-lg gap-2 p-3" style={{ backgroundColor: c().tint }}>
            <View class="flex-row items-center gap-2">
              <Icon name="calendar-days" size={16} color={c().accent} />
              <Text style={{ color: c().accent, fontSize: 13, fontWeight: 600 }}>{t("advice.title")}</Text>
            </View>
            <Text style={{ color: c().text, fontSize: 16, fontWeight: 600 }}>
              {first()?.owner + " · " + first()?.plan}
            </Text>
            <Note s={s} text={t("advice.finish", { date: first()?.finish })} />
            <Note s={s} text={t("advice.estimate", { days: suggestion().days || "0" })} />
            <Button
              testID="pool-adopt"
              style={s.touch() ? { minHeight: 44, minWidth: 44 } : {}}
              variant="tinted"
              text={t("advice.apply")}
              onPress={() => {
                const opt = first();
                if (!opt) return;
                handoff.set({ owner: opt.owner || "", plan: opt.plan || "", days: suggestion().days });
                editing.set([current()]);
              }}
            />
            <Button
              testID="pool-advice"
              style={s.touch() ? { minHeight: 44, minWidth: 44 } : {}}
              text={t("advice.open")}
              variant="outline"
              onPress={() => {
                s.edit(detail().id);
                s.planning.set(true);
              }}
            />
          </View>
        </If>
        <If when={!!detail().plan && !detail().container}>
          <Note s={s} text={t("pool.sameWeek")} />
          <Each of={s.data().people || []}>{(name) => <Note s={s} text={weekly(name())} />}</Each>
        </If>
      </View>
    );
  }
  function weekly(name: string) {
    const load = s.go.preview(name, detail().plan || "", detail().id);
    return name + "    " + t(load.over ? "team.over" : "team.available", { days: load.balance });
  }
  const split = () => !originalID() && !narrow() && !!current() && !multi() && !editing().length;
  return (
    <View
      class="flex-1"
      onTouchStartCapture={() => keySelection.set(0)}
      style={{
        backgroundColor: c().canvas,
        paddingBottom:
          (phone() || originalID()) && !editing().length && !filters() ? keyboardFrame().height : 0,
      }}
    >
      <View
        class="flex-1 self-center"
        style={{
          width: "100%",
          maxWidth: s.medium() && narrow() ? 680 : 1480,
          flexDirection: phone() ? "column-reverse" : "column",
          paddingHorizontal: phone() ? 12 : 20,
          paddingVertical: s.dense() ? 8 : 12,
          gap: 12,
        }}
      >
        <View>
          <If
            when={
              !originalID() &&
              !handoff() &&
              !multi() &&
              (narrow() || !editing().length) &&
              (!short() || writing())
            }
          >
            <If
              when={!foldedCapture() || !phone() || !!s.quickText()}
              else={
                <Button
                  testID="show-quick"
                  variant="secondary"
                  style={{ minHeight: 44 }}
                  text={t("work.quick")}
                  onPress={() => foldedCapture.set(false)}
                />
              }
            >
              <QuickCapture
                s={s}
                onSaved={s.collected}
                onFocus={() => {
                  keySelection.set(0);
                  writing.set(true);
                }}
              />
            </If>
          </If>
          <If when={phone() && multi()}>
            <View class="px-1">
              <ActionFooter
                s={s}
                inline
                secondary={{
                  id: "pool-all",
                  text: t("actions.all"),
                  press: selectResults,
                }}
                primary={{
                  id: "pool-batch",
                  text: t("inbox.batch") + " (" + selection().length + ")",
                  disabled: !selection().length,
                  press: () => editing.set(selection()),
                }}
              />
            </View>
          </If>
        </View>
        <View
          class="flex-1 flex-row min-h-0"
          style={{ gap: (originalID() || editing().length) && !narrow() ? 16 : 0, overflow: "hidden" }}
        >
          <If
            when={
              (!originalID() || !narrow()) && !focusCapture() && (phone() || !narrow() || !editing().length)
            }
          >
            <ResizablePanelGroup
              testID="pool-columns"
              handleAccessibilityLabel={t("desk.resize")}
              style={{ flexGrow: 1, flexBasis: 0, minWidth: 0 }}
            >
              <ResizablePanel
                size={
                  split()
                    ? Math.min(
                        s.availableWidth() - 390,
                        s.pool.width() || Math.round(s.availableWidth() * 0.41),
                      )
                    : null
                }
                minSize={split() ? 306 : 0}
                maxSize={split() ? Math.min(730, s.availableWidth() - 390) : null}
                onResize={({ size }) => {
                  if (split()) s.savePoolWidth(size);
                }}
              >
                <View class="gap-3 min-w-0 flex-1" style={{ paddingRight: split() ? 6 : 0 }}>
                  <If when={!originalID() && (phone() || !editing().length)}>{toolbar()}</If>
                  <Scroll
                    class="flex-1"
                    ref={(node) => {
                      listNode = node;
                    }}
                    testID="pool-list"
                    anchorContent
                    contentOffset={{ y: s.pool.scroll }}
                    onScroll={({ offset, stale }) => {
                      if (!stale && !focusCapture() && s.tab() === 0) {
                        s.pool.scroll = Math.max(0, offset.y);
                        if (offset.y < 16) foldedCapture.set(false);
                        else if (offset.y > 132 && !keyboardFrame().height && !s.quickText())
                          foldedCapture.set(true);
                      }
                    }}
                    keyboardShouldPersistTaps="handled"
                  >
                    <View class="gap-2">
                      <If when={!originalID() && !handoff()}>
                        <DraftTray s={s} />
                      </If>
                      <If when={filters() && !phone()}>{filterMenu()}</If>
                      <If
                        when={!!rows().length}
                        else={
                          <View class="gap-2 py-3">
                            <Note s={s} text={t("work.emptyHint")} />
                            <Note
                              s={s}
                              text={t(
                                s.shortcut() === "ready"
                                  ? "capture.ready"
                                  : s.shortcut() === "taken"
                                    ? "capture.taken"
                                    : "pool.captureHint",
                              )}
                            />
                          </View>
                        }
                      >
                        <If
                          when={!!visible().length}
                          else={
                            <Note
                              s={s}
                              text={t(activeFilters() || s.search() ? "work.noMatch" : "pool.empty")}
                            />
                          }
                        >
                          <Cards
                            s={s}
                            keyRow={keyRow}
                            blurRow={(id) => {
                              if (keySelection() === id) keySelection.set(0);
                            }}
                            register={(id, node) => {
                              nodes.set(id, node);
                            }}
                            list={visible()}
                            excerpt={(id) => excerpts().get(id) || ""}
                            select={!narrow() || !phone()}
                            activeID={current()?.id}
                            checked={multi() ? (id) => checked().has(id) : undefined}
                            onSelect={select}
                            onAssign={assign}
                            actions={actions}
                          />
                        </If>
                      </If>
                    </View>
                  </Scroll>
                </View>
              </ResizablePanel>
              <ResizablePanel visible={split()} minSize={316}>
                <If when={split()}>
                  <View class="flex-1 pl-2 gap-3">
                    <Scroll class="flex-1">{inspector()}</Scroll>
                    <View class="flex-row flex-wrap gap-2">
                      <If when={!current()?.container && !current()?.done}>
                        <Button
                          testID="direct-open"
                          style={s.touch() ? { minHeight: 44, minWidth: 44 } : {}}
                          variant="primary"
                          text={t("inbox.quick")}
                          onPress={() => editing.set([current()])}
                        />
                      </If>
                      <If when={!handoff()}>
                        <Button
                          testID="original-edit"
                          text={t("finder.edit")}
                          style={{ minHeight: s.touch() ? 44 : 34 }}
                          variant="secondary"
                          onPress={() => originalID.set(current().id)}
                        />
                      </If>
                      <Button
                        testID="assign"
                        style={s.touch() ? { minHeight: 44, minWidth: 44 } : {}}
                        text={t("inbox.full")}
                        variant="outline"
                        onPress={() => s.edit(detail().id)}
                      />
                    </View>
                  </View>
                </If>
              </ResizablePanel>
            </ResizablePanelGroup>
          </If>
          <If when={!!originalID()}>
            <OriginalEditor s={s} id={originalID()} close={() => originalID.set(0)} />
          </If>
          <If when={!!editing().length}>
            <Assignment
              s={s}
              tasks={editing()}
              visible={multi() ? visibleChosen() : editing().length}
              cancel={() => {
                editing.set([]);
                if (!s.picking()) handoff.set(null);
              }}
              done={done}
            />
          </If>
        </View>
      </View>
      <If when={phone() && filters() && s.page() === "home"}>
        <ActionPanel
          s={s}
          id="pool-filters-panel"
          title={t("actions.filters")}
          height={500}
          close={() => filters.set(false)}
          footer={
            <ActionFooter
              s={s}
              secondary={{ id: "filters-reset", text: t("inbox.reset"), press: reset }}
              primary={{
                id: "filters-results",
                text: t("actions.results", { count: filtered().length }),
                press: () => filters.set(false),
              }}
            />
          }
        >
          <Scroll class="flex-1" keyboardShouldPersistTaps="handled">
            {filterMenu()}
          </Scroll>
        </ActionPanel>
      </If>
    </View>
  );
}
