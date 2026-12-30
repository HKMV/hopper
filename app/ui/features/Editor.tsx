import { Advice } from "./Advice";
import { Split } from "./Split";
import type { splitRow } from "hopper/native";
import { Studio } from "./Studio";
import { Clipboard, cleanup, keymap, computed, keyboardFrame, signal, Scroll, Text, View } from "nsgo";
import { Button, DatePicker, Icon, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";
import { PanelHeader } from "../shared/PanelHeader";

export function Editor({ s }: { s: State }) {
  const c = s.colors,
    draft = signal({ ...s.go.edit(s.selected()), ...s.capture() });
  const projects = s.go.suggestions("") || [];
  function matches(names: string[], query = "") {
    const term = query.trim().toLowerCase();
    return names.filter((name) => name.toLowerCase().includes(term)).slice(0, 6);
  }
  const owners = computed(() => matches(s.data().people || [], draft().owner));
  const modules = computed(() =>
    draft().project?.trim() ? s.go.suggestions(draft().project || "") || [] : [],
  );
  const matchingModules = computed(() => {
    const term = draft().module?.trim().toLowerCase();
    if (!term || modules().includes(draft().module || "")) return modules();
    return modules().filter((item) => item.toLowerCase().includes(term));
  });
  const picks = signal<splitRow[]>([]);
  const linked = computed(() => draft().id ? s.go.linkedWork(draft().id) || [] : []);
  const related = computed(() => draft().parentID || !draft().text?.trim() ? [] : s.go.similarRequests(draft()) || []);
  let mounted = true;
  cleanup(() => {
    mounted = false;
    s.planning.set(false);
    s.splitPage.set("");
    s.studio.set(false);
    s.aiSetup.set(false);
    s.go.editing(false);
    s.capture.set(null);
  });
  function cancel() {
    if (s.planning()) { s.planning.set(false); return; }
    if (s.aiSetup()) { s.aiSetup.set(false); return; }
    if (s.splitPage()) { s.splitPage.set(""); return; }
    if (s.studio()) { s.studio.set(false); return; }
    s.navigate(s.tab());
  }
  keymap.bind("mod+enter", () => save(!!draft().finished));
  keymap.bind("escape", cancel);
  async function paste() {
    try {
      const text = (await Clipboard.readText()).trim();
      if (!mounted || draft().text) return;
      if (!text) {
        s.notice.set("capture.empty");
        return;
      }
      draft.set({ ...draft(), text });
      s.notice.set("");
    } catch {
      if (mounted) s.notice.set("capture.denied");
    }
  }
  const previous = signal<{ owner?: string; days?: string; plan?: string } | null>(null);
  function accept(owner: string, days: string, plan: string) {
    const task = draft();
    previous.set({ owner: task.owner, days: task.days, plan: task.plan });
    draft.set({ ...task, owner, days, plan });
    s.notice.set("");
    s.planning.set(false);
  }
  function undoPlan() {
    const before = previous();
    if (before) draft.set({ ...draft(), ...before });
    previous.set(null);
    s.notice.set("");
  }
  function scheduling() {
    return (
      <If when={!draft().container && !draft().finished}>
        <View class="gap-2">
          <Button
            testID="open-advice"
            icon="calendar-days"
            text={t("advice.open")}
            variant="tinted"
            onPress={() => {
              s.notice.set("");
              s.planning.set(true);
            }}
          />
          <If when={!!previous()}>
            <View class="flex-row items-center gap-1">
              <Text class="flex-1" style={{ fontSize: 13, color: c().accent }}>
                {t("advice.selected")}
              </Text>
              <Button
                size="small"
                variant="outline"
                testID="undo-advice"
                text={t("advice.undo")}
                onPress={undoPlan}
              />
            </View>
          </If>
        </View>
      </If>
    );
  }
  const load = computed(() => s.go.preview(draft().owner || "", draft().plan || "", draft().id));
  type FieldID = "headline" | "source" | "text" | "project" | "module" | "owner" | "days";
  function setField(id: FieldID, value: string) {
    if (id === "owner" || id === "days") previous.set(null);
    const current = draft();
    const changedProject = id === "project" && current.project?.trim() !== value.trim();
    draft.set({ ...current, [id]: value, ...(changedProject ? { module: "" } : {}) });
    s.notice.set("");
  }
  function field(
    id: FieldID,
    name: string,
    hint: string,
  ) {
    return (
      <View class="gap-2">
        <View class="flex-row items-center" style={{ minHeight: id === "text" ? 30 : 18 }}>
          <Text class="flex-1" style={{ color: c().text, fontWeight: 600, fontSize: 13 }}>{t("editor." + name)}</Text>
          <If when={id === "text" && !draft().text}>
            <Button testID="paste" size="small" variant="tinted" text={t("capture.paste")} onPress={paste} />
          </If>
        </View>
        <Input
          testID={id}
          accessibilityLabel={t("editor." + name)}
          multiline={id === "text"}
          value={draft()[id] || ""}
          placeholder={t("editor." + hint)}
          onChange={(e) => setField(id, e.value)}
          style={{ height: id === "text" ? (s.phone() ? 108 : 152) : 40 }}
        />
      </View>
    );
  }
  function choices(id: "project" | "module", values: () => string[]) {
    return (
      <If when={values().length}>
        <View class="flex-row flex-wrap gap-1">
          <Each of={values()}>
            {(value) => (
              <Button
                size="small"
                testID={"suggest-" + id + "-" + value()}
                text={value()}
                variant={draft()[id] === value() ? "tinted" : "outline"}
                onPress={() => setField(id, value())}
              />
            )}
          </Each>
        </View>
      </If>
    );
  }
  let saving = false;
  async function commit(finished: boolean, children?: splitRow[]): Promise<string> {
    if (s.planning() || (!children && (s.studio() || !!s.splitPage())) || !mounted || s.page() !== "edit") return "";
    if (saving) return "";
    saving = true;
    const r = await s.go.save({ ...draft(), finished, children }, s.tab());
    saving = false;
    if (s.planning() || (!children && (s.studio() || !!s.splitPage())) || !mounted || s.page() !== "edit") return "";
    if (r.error) {
      if (children) return r.error;
      s.notice.set(r.error);
      return "";
    }
    s.revision.update((n) => n + 1);
    if (r.anchor) s.anchor.set(r.anchor);
    s.lane.set(r.lane);
    if (!draft().id && !r.anchor) s.anchor.set("");
    if (!draft().id) s.span.set(0);
    s.splitPage.set("");
    s.studio.set(false);
    s.navigate(r.tab);
    return "";
  }
  function save(finished: boolean) {
    void commit(finished);
  }
  function plan(day: string) {
    previous.set(null);
    draft.set({ ...draft(), plan: day });
  }
  return (
    <View class="flex-1" style={{ paddingBottom: s.phone() ? keyboardFrame().height : 0 }}>
      <If when={s.planning()} else={
      <If when={!!s.splitPage()} else={
      <If when={s.studio()} else={
        <View class="flex-1">
          <PanelHeader
        s={s}
        title={t(draft().id ? "editor.edit" : s.capture() ? "capture.title" : "editor.new")}
        onClose={cancel}
        saveText={t(draft().id || s.phone() ? "common.save" : "editor.saveNew")}
        onSave={() => save(!!draft().finished)}
      />
      <Scroll class="flex-1">
        <View style={{ flexDirection: s.phone() ? "column" : "row" }}>
          <View
            class="gap-4 min-w-0"
            style={{ padding: s.phone() ? 16 : 24, flexGrow: 1, flexBasis: s.phone() ? "auto" : 0 }}
          >
            <If when={!!draft().headline || !!draft().design}>
              {field("headline", "headline", "headline")}
            </If>
            {field("text", "requirement", "sourceHint")}
            <Button testID="open-studio" variant="tinted" text={t("studio.title")} onPress={() => s.studio.set(true)} />
            <If when={!draft().parentID && !draft().finished}>
              <Button testID="open-split" variant="outline" text={t("split.title")} onPress={() => s.splitPage.set("raw")} />
            </If>
            <If when={related().length > 0}>
              <Text style={{color:c().warn,fontSize:13}}>{t("split.similar")}</Text>
              <Each of={related()} key="index">{(v) => <Text style={{fontSize:13,color:c().muted}}>{v()}</Text>}</Each>
            </If>
            <If when={!!draft().container}><Text style={{color:c().accent,fontSize:13}}>{t("split.scope")}</Text></If>
            <If when={!!draft().parentID}>
              <Text style={{fontSize:13,color:c().accent}}>{t("split.parent")+" #"+draft().parentID+" · "+(draft().reference||"")}</Text>
              <If when={!!draft().acceptance}><Text style={{fontSize:14,color:c().text}}>{t("split.acceptance")+" · "+draft().acceptance}</Text></If>
              <If when={!!draft().depends}><Text style={{fontSize:13,color:c().warn}}>{t("split.needs")+" #"+draft().depends?.split(",").join(", #")}</Text></If>
            </If>
            <If when={linked().length>0}>
              <Text style={{color:c().text,fontWeight:600,fontSize:13}}>{t("split.linked")}</Text>
              <Each of={linked()} key="index">{(v) => <Text style={{fontSize:13,color:c().muted}}>{v()}</Text>}</Each>
            </If>
            <If when={s.capture() !== null}>
              <Text testID="capture-status" style={{ color: c().accent, fontSize: 13, fontWeight: 600 }}>
                {t(
                  s.capture()?.text && s.capture()?.text === draft().text
                    ? "capture.selected"
                    : draft().text?.trim()
                      ? "capture.verify"
                      : "capture.missing",
                )}
              </Text>
            </If>
            {field("source", "sourceApp", "appHint")}
            <View class="flex-row gap-3">
              <View class="flex-1 min-w-0 gap-2">
                {field("project", "project", "projectHint")}
                {choices("project", () => matches(projects, projects.includes(draft().project || "") ? "" : draft().project))}
              </View>
              <View class="flex-1 min-w-0 gap-2">
                {field("module", "module", "moduleHint")}
                {choices("module", matchingModules)}
              </View>
            </View>
          </View>
          <View
            class="gap-4"
            style={{
              minHeight: s.phone() ? 0 : 442,
              width: s.phone() ? "100%" : "42%",
              backgroundColor: c().canvas,
              borderColor: c().line,
              borderLeftWidth: s.phone() ? 0 : 1,
              borderTopWidth: s.phone() ? 1 : 0,
              padding: s.phone() ? 16 : 24,
            }}
          >
            <View class="flex-row items-center gap-2">
              <Icon name="calendar-days" color={c().accent} size={17} />
              <Text style={{ fontSize: 15, fontWeight: 600, color: c().text }}>{t("editor.scheduling")}</Text>
            </View>
            {scheduling()}
            <View class="flex-row gap-3">
              <View class="flex-1">{field("owner", "owner", "ownerHint")}</View>
              <View style={{ width: s.phone() ? 94 : 104 }}>{field("days", "effort", "estimate")}</View>
            </View>
            <If when={owners().length}>
              <View class="flex-row flex-wrap gap-2">
                <Each of={owners()}>
                  {(name) => (
                    <Button
                      testID={"pick-" + name()}
                      size="small"
                      text={name()}
                      variant={draft().owner === name() ? "tinted" : "outline"}
                      onPress={() => draft.set({ ...draft(), owner: name() })}
                    />
                  )}
                </Each>
              </View>
            </If>
            <View class="gap-3 pt-4" style={{ borderTopWidth: 1, borderColor: c().line }}>
              <Text style={{ fontSize: 13, fontWeight: 600, color: c().text }}>{t("editor.planDate")}</Text>
              <DatePicker
                style={{ width: "100%" }}
                testID="date"
                accessibilityLabel={t("editor.planDate")}
                placeholder={t("editor.noDate")}
                cleanable
                value={draft().plan || null}
                firstDayOfWeek={1}
                dateFormat="%Y-%m-%d"
                onChange={(e) => plan(typeof e.value === "string" ? e.value : "")}
              />
              <View class="flex-row flex-wrap gap-1">
                <Button
                  testID="this-week"
                  size="small"
                  variant={draft().plan === s.go.monday(0) ? "tinted" : "outline"}
                  text={t("period.currentWeek")}
                  onPress={() => plan(s.go.monday(0))}
                />
                <Button
                  testID="next-week"
                  size="small"
                  variant={draft().plan === s.go.monday(1) ? "tinted" : "outline"}
                  text={t("period.nextWeek")}
                  onPress={() => plan(s.go.monday(1))}
                />
                <Button
                  testID="later-week"
                  size="small"
                  variant={draft().plan === s.go.monday(2) ? "tinted" : "outline"}
                  text={t("capture.later")}
                  onPress={() => plan(s.go.monday(2))}
                />
                <Button
                  testID="clear-week"
                  size="small"
                  variant={!draft().plan ? "tinted" : "outline"}
                  text={t("task.unscheduled")}
                  onPress={() => plan("")}
                />
              </View>
            </View>

            <View class="rounded-lg p-3" style={{ backgroundColor: c().tint }}>
              <Text style={{ fontSize: 13, lineHeight: 19, color: c().accent }}>
                {!draft().plan
                  ? t("editor.waiting")
                  : load().week +
                    "   ·   " +
                    (draft().owner?.trim()
                      ? t(load().over ? "team.over" : "team.available", { days: load().balance })
                      : t("task.pending"))}
              </Text>
            </View>
            <If when={draft().id && !draft().container}>
              <Button
                testID="toggle"
                variant="tinted"
                text={t(draft().finished ? "editor.reopen" : "editor.complete")}
                onPress={() => save(!draft().finished)}
              />
            </If>
          </View>
        </View>
      </Scroll>
        </View>
      }>
        <Studio s={s} save={() => { s.studio.set(false); save(!!draft().finished); }} draft={draft} setDraft={(value) => draft.set(value)} />
      </If>
      }>
        <Split s={s} draft={draft} rows={picks} setRows={(items) => picks.set(items)} close={() => s.splitPage.set("")} commit={() => commit(false, picks())} />
      </If>
      }>
        <Advice s={s} task={draft} apply={accept} close={() => s.planning.set(false)} />
      </If>
    </View>
  );
}
