import { ActionFooter } from "../shared/ActionFooter";
import { animateDisclosure, fadeOnChange } from "../shared/motion";
import { batch, computed, keyboardFrame, Scroll, signal, Text, View, type YNode } from "nsgo";
import { Button, Icon, IconButton, Input } from "nsgo/ui";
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
  const narrow = () => phone() || s.availableWidth() < 720;
  const scope = signal("pending"),
    project = signal(""),
    source = signal(""),
    status = signal("");
  const order = signal(orders[0]),
    expanded = signal("");
  const filters = signal(false),
    multi = signal(false),
    chosen = signal<number[]>([]),
    folded = signal<number[]>([]);
  const editing = signal<card[]>([]),
    updated = signal(0);
  const feedback = fadeOnChange(s, updated, true);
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
  const filtered = computed(() => {
    const q = s.search().trim().toLowerCase();
    const matches = rows().filter((r) => {
      if (
        (project() && r.project !== project()) ||
        (source() && r.source !== source()) ||
        (status() && String(stage(r)) !== status())
      )
        return false;
      if (q && ![r.title, r.category, r.owner, r.source, "#" + r.id].join(" ").toLowerCase().includes(q))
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
  const first = computed(() =>
    current() && eligible(current()) ? s.go.recommend(detail()).options?.[0] : undefined,
  );
  const available = computed(() => visible().filter(eligible));
  const checked = computed(() => new Set(chosen()));
  const selection = computed(() => available().filter((r) => checked().has(r.id)));
  const activeFilters = () =>
    order() !== orders[0] || scope() !== "pending" || !!project() || !!source() || !!status();
  let listNode: YNode | undefined;
  function reset() {
    batch(() => {
      scope.set("pending");
      project.set("");
      source.set("");
      status.set("");
      filters.set(false);
      order.set(orders[0]);
      expanded.set("");
      s.search.set("");
      chosen.set([]);
      multi.set(false);
      folded.set([]);
      updated.set(0);
    });
    listNode?.scrollTo({ y: 0, animated: false });
  }
  function select(id: number) {
    if (editing().length) return;
    if (multi()) {
      if (available().some((r) => r.id === id))
        chosen.update((ids) => (ids.includes(id) ? ids.filter((n) => n !== id) : [...ids, id]));
      return;
    }
    updated.set(0);
    if (phone()) s.edit(id);
    else s.selected.set(id);
  }
  function assign(row: card) {
    if (!multi() && !editing().length && eligible(row)) editing.set([row]);
  }
  function done(count: number) {
    batch(() => {
      editing.set([]);
      chosen.set([]);
      multi.set(false);
      updated.set(count);
      s.revision.update((n) => n + 1);
    });
  }
  function filterMenu() {
    const expand = (id: string) => expanded.set(id);
    return (
      <View
        class="gap-2 rounded-xl p-3"
        style={{ backgroundColor: c().surface, borderWidth: phone() ? 0 : 1, borderColor: c().line }}
      >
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
        <If when={!phone()}>
          <Button testID="filters-reset" text={t("inbox.reset")} variant="secondary" onPress={reset} />
        </If>
      </View>
    );
  }
  function actions(id: number) {
    const row = () => byID().get(id);
    return (
      <If when={!multi() && !editing().length}>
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
          <Button testID="assign" text={t("inbox.full")} variant="outline" onPress={() => s.edit(id)} />
        </If>
      </If>
    );
  }
  function toolbar() {
    return (
      <View class="gap-2">
        <View class="flex-row items-center gap-2">
          <Text
            class="flex-1 min-w-0"
            style={{ color: c().text, fontWeight: 700, fontSize: phone() ? 16 : 20 }}
          >
            {t("inbox." + scope()) + "  " + filtered().length}
          </Text>
          <Button
            testID="manage-projects"
            style={phone() ? { height: 44 } : {}}
            text={t("directory.projects")}
            icon="inbox"
            size="small"
            variant="outline"
            onPress={() => s.page.set("project")}
          />
        </View>
        <If when={!!rows().length}>
          <View class="flex-row gap-1 items-center">
            <View class="flex-1 min-w-0">
              <Input
                testID="pool-search"
                accessibilityLabel={t("work.find")}
                value={s.search()}
                placeholder={t("work.filter")}
                onChange={({ value }) => {
                  chosen.set([]);
                  s.search.set(value);
                  folded.set([]);
                  listNode?.scrollTo({ y: 0, animated: false });
                }}
                style={{ height: 42 }}
              />
            </View>
            <If when={!!s.search()}>
              <IconButton
                testID="clear-search"
                icon="x"
                accessibilityLabel={t("work.reset")}
                size={phone() ? 44 : 34}
                iconSize={16}
                onPress={() => {
                  chosen.set([]);
                  s.search.set("");
                }}
              />
            </If>
            <Button
              testID="pool-filters"
              style={phone() ? { height: 44 } : {}}
              text={t("inbox.filters")}
              accessibilityLabel={t("actions.filters")}
              size="small"
              variant={filters() || activeFilters() ? "tinted" : "secondary"}
              onPress={() => {
                if (!phone()) animateDisclosure(s);
                expanded.set("");
                multi.set(false);
                chosen.set([]);
                filters.set(!filters());
                listNode?.scrollTo({ y: 0, animated: false });
              }}
            />
            <Button
              testID="pool-multi"
              style={phone() ? { height: 44 } : {}}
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
          <If when={!filters() && activeFilters()}>
            <View class="flex-row items-center gap-2">
              <Text class="flex-1" style={{ fontSize: 13, color: c().accent, numberOfLines: 2 }}>
                {[
                  t("inbox." + scope()),
                  project(),
                  source(),
                  status() ? t(stages[Number(status())]) : "",
                  order() !== orders[0] ? t("actions." + order()) : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              <Button
                testID="clear-filters"
                text={t("inbox.reset")}
                size="small"
                variant="secondary"
                onPress={reset}
              />
            </View>
          </If>
          <If when={multi() && !phone()}>
            <View class="flex-row flex-wrap gap-2 items-center">
              <Button
                size="small"
                testID="pool-all"
                variant="secondary"
                text={t("inbox.selectAll")}
                onPress={() => chosen.set(available().map((r) => r.id))}
              />
              <Button
                size="small"
                testID="pool-batch"
                variant="primary"
                disabled={!selection().length}
                text={t("inbox.batch") + " (" + selection().length + ")"}
                onPress={() => editing.set(selection())}
              />
            </View>
          </If>
          <If when={multi()}>
            <Note s={s} text={t("inbox.handoff")} />
          </If>
        </If>
        <If when={!!updated()}>
          <Text testID="assigned-count" style={{ opacity: feedback, color: c().accent, fontSize: 13 }}>
            {t("inbox.updated", { count: updated() })}
          </Text>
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
          <Text style={{ color: c().text, fontSize: 15, lineHeight: 22, numberOfLines: 10 }}>
            {detail().text}
          </Text>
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
        <View class="flex-row flex-wrap gap-2">
          <If when={!current()?.container && !current()?.done}>
            <Button
              testID="direct-open"
              variant="primary"
              text={t("inbox.quick")}
              onPress={() => editing.set([current()])}
            />
          </If>
          <Button
            testID="assign"
            text={t("inbox.full")}
            variant="outline"
            onPress={() => s.edit(detail().id)}
          />
        </View>
        <If when={!!first()}>
          <View class="rounded-lg gap-2 p-3" style={{ backgroundColor: c().tint }}>
            <View class="flex-row items-center gap-2">
              <Icon name="calendar-days" size={16} color={c().accent} />
              <Text style={{ color: c().accent, fontSize: 13, fontWeight: 600 }}>{t("advice.title")}</Text>
            </View>
            <Text style={{ color: c().text, fontSize: 16, fontWeight: 600 }}>
              {first()?.owner + " · " + first()?.plan}
            </Text>
            <Note s={s} text={t("advice.finish", { date: first()?.finish })} />
            <Button
              testID="pool-advice"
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
  return (
    <View
      class="flex-1"
      style={{
        backgroundColor: c().canvas,
        paddingBottom: phone() && !editing().length && !filters() ? keyboardFrame().height : 0,
      }}
    >
      <View
        class="flex-1 self-center"
        style={{
          width: "100%",
          maxWidth: 1280,
          flexDirection: phone() ? "column-reverse" : "column",
          paddingHorizontal: phone() ? 12 : 20,
          paddingVertical: s.dense() ? 8 : 12,
          gap: 12,
        }}
      >
        <View>
          <If when={!multi() && (phone() || !editing().length)}>
            <QuickCapture s={s} onSaved={reset} />
          </If>
          <If when={phone() && multi()}>
            <View class="px-1">
              <ActionFooter
                s={s}
                inline
                secondary={{
                  id: "pool-all",
                  text: t("actions.all"),
                  press: () => chosen.set(available().map((r) => r.id)),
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
        <View class="flex-1 flex-row gap-4">
          <If when={phone() || !narrow() || !editing().length}>
            <View
              class="gap-3 min-w-0"
              style={{
                width: narrow() || !visible().length || (multi() && !editing().length) ? "100%" : "44%",
              }}
            >
              <If when={phone() || !editing().length}>{toolbar()}</If>
              <Scroll
                class="flex-1"
                ref={(node) => {
                  listNode = node;
                }}
                keyboardShouldPersistTaps="handled"
              >
                <View class="gap-2 pb-4">
                  <DraftTray s={s} />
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
                        <Note s={s} text={t(activeFilters() || s.search() ? "work.noMatch" : "pool.empty")} />
                      }
                    >
                      <Cards
                        s={s}
                        list={visible()}
                        select={!phone()}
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
          </If>
          <If
            when={!!editing().length}
            else={
              <If when={!narrow() && !!current() && !multi()}>
                <Scroll class="flex-1">{inspector()}</Scroll>
              </If>
            }
          >
            <Assignment s={s} tasks={editing()} cancel={() => editing.set([])} done={done} />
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
