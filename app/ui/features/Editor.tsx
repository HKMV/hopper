import type { Section } from "./design";
import { BackHandler } from "nsgo/mobile";
import { Advice } from "./Advice";
import { Split } from "./Split";
import { keepLocalDraft, loadLocalDraft, removeLocalDraft } from "./DraftTray";
import type { draft as RequestDraft, splitRow } from "hopper/native";
import { Studio } from "./Studio";
import { Clipboard, cleanup, keymap, computed, keyboardFrame, signal, Scroll, Text, View } from "nsgo";
import { Button, DatePicker, Icon, IconButton, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";
import { PanelHeader } from "../shared/PanelHeader";

export function Editor({ s }: { s: State }) {
  const c = s.colors;
  let localID = s.resumeID();
  let original = s.go.edit(localID >= 0 ? 0 : s.selected());
  const draft = signal<RequestDraft>({
    ...original,
    ...s.capture(),
    ...(s.composing() ? { text: s.quickText().trim() } : {}),
  });
  let initial = JSON.stringify(s.capture() ? original : draft());
  const dialog = signal<"" | "exit" | "save" | "loading" | "failed">(localID >= 0 ? "loading" : "");
  const busy = signal(false),
    detached = signal(false),
    justSaved = signal(false);
  const studioBack = { request: undefined as (() => void) | undefined };
  const studioSection = signal<Section>("requirements");
  const splitBack = { request: undefined as (() => void) | undefined };
  let pendingFinish = false,
    addNext = false;
  const projects = computed(() => {
    s.revision();
    return s.go.suggestions("") || [];
  });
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
    if (!term || modules().includes(draft().module || "")) return modules().slice(0, 6);
    return matches(modules(), term);
  });
  const picks = signal<splitRow[]>([]);
  const staged = computed(() => (picks().length ? s.go.reviewSplit(draft(), picks()) : undefined));
  function stagedSummary() {
    return (
      <Text style={{ fontSize: 13, color: staged()?.error ? c().warn : c().muted }}>
        {staged()?.error
          ? t(staged()?.error || "split.nothing")
          : `${staged()?.count || 0} ${t("split.count")} · ${staged()?.total || "0"} ${t("split.days")}`}
      </Text>
    );
  }
  const linked = computed(() => (draft().id ? s.go.linkedWork(draft().id) || [] : []));
  const related = computed(() =>
    draft().parentID || !draft().text?.trim() ? [] : s.go.similarRequests(draft()) || [],
  );
  let mounted = true;
  if (localID >= 0) void restore();
  async function restore() {
    try {
      const entry = await loadLocalDraft(localID);
      if (!mounted) return;
      original = s.go.edit(entry.task.id || 0);
      const stale = !!entry.task.id && JSON.stringify(original) !== JSON.stringify(entry.original);
      if (stale) {
        original = s.go.edit(0);
        detached.set(true);
      }
      draft.set(
        stale
          ? {
              ...original,
              text: entry.task.text,
              source: entry.task.source,
              design: entry.task.design,
              headline: entry.task.headline,
              project: entry.task.project,
              module: entry.task.module,
              owner: entry.task.owner,
              days: entry.task.days,
              plan: entry.task.plan,
            }
          : entry.task,
      );
      initial = JSON.stringify(original);
      picks.set(entry.rows);
      dialog.set("");
    } catch {
      if (mounted) dialog.set("failed");
    }
  }
  cleanup(() => {
    mounted = false;
    s.closeEditor.request = undefined;
    s.resumeID.set(-1);
    s.splitPage.set("");
    s.studio.set(false);
    s.aiSetup.set(false);
    s.go.editing(false);
    s.planning.set(false);
    s.composing.set(false);
    s.capture.set(null);
  });
  function cancel() {
    if (busy()) return;
    if (dialog() === "loading" || dialog() === "failed") {
      s.navigate(s.tab());
      return;
    }
    if (dialog()) {
      dialog.set("");
      s.notice.set("");
      return;
    }
    if (s.aiSetup()) {
      s.aiSetup.set(false);
      return;
    }
    if (s.planning()) {
      s.planning.set(false);
      return;
    }
    if (s.splitPage()) {
      if (splitBack.request) splitBack.request();
      else s.splitPage.set("");
      return;
    }
    if (s.studio()) {
      if (studioBack.request) studioBack.request();
      else s.studio.set(false);
      return;
    }
    if (picks().length || localID >= 0 || JSON.stringify(draft()) !== initial) {
      s.notice.set("");
      dialog.set("exit");
      return;
    }
    s.navigate(s.tab());
  }
  s.closeEditor.request = cancel;
  cleanup(
    BackHandler.onBackPress(
      () => {
        cancel();
        return true;
      },
      { ignoreEscape: true },
    ),
  );
  keymap.bind("mod+enter", () => save(!!draft().finished));
  keymap.bind("escape", cancel);
  async function leave(keep: boolean) {
    if (busy()) return;
    busy.set(true);
    try {
      if (keep) await keepLocalDraft(localID, { original, task: draft(), rows: picks() });
      else await removeLocalDraft(localID);
      if (!mounted) return;
      if (keep && s.composing()) s.quickText.set("");
      s.revision.update((n) => n + 1);
      s.navigate(s.tab());
    } catch {
      if (mounted) s.notice.set("uxedit.localError");
    } finally {
      busy.set(false);
    }
  }
  async function paste() {
    try {
      const text = (await Clipboard.readText()).trim();
      if (!mounted || draft().text || busy() || dialog()) return;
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
            disabled={busy()}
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
    if (busy()) return;
    justSaved.set(false);
    if (id === "owner" || id === "days") previous.set(null);
    const current = draft();
    const changedProject = id === "project" && current.project?.trim() !== value.trim();
    draft.set({ ...current, [id]: value, ...(changedProject ? { module: "" } : {}) });
    s.notice.set("");
  }
  function field(id: FieldID, name: string, hint: string) {
    return (
      <View class="gap-2">
        <View
          class="flex-row items-center"
          style={{ minHeight: id === "text" || id === "source" ? 30 : s.phone() ? 36 : 26 }}
        >
          <Text class="flex-1" style={{ color: c().text, fontWeight: 600, fontSize: 13 }}>
            {t("editor." + name)}
          </Text>
          <If when={(id === "project" || id === "module" || id === "owner") && !!draft()[id]}>
            <IconButton
              testID={"clear-" + id}
              icon="x"
              size={s.phone() ? 36 : 26}
              iconSize={14}
              accessibilityLabel={t("uxedit.clear", { field: t("editor." + name) })}
              onPress={() => setField(id, "")}
            />
          </If>
          <If when={id === "text" && !draft().text}>
            <Button testID="paste" size="small" variant="tinted" text={t("capture.paste")} onPress={paste} />
          </If>
        </View>
        <Input
          testID={id}
          disabled={busy()}
          accessibilityLabel={t("editor." + name)}
          multiline={id === "text"}
          value={draft()[id] || ""}
          placeholder={t("editor." + hint)}
          onChange={(e) => setField(id, e.value)}
          style={{ height: id === "text" ? (s.phone() ? 104 : 150) : s.phone() ? 44 : 40 }}
        />
        <If
          when={
            !!draft()[id]?.trim() &&
            ((id === "owner" && !s.data().people?.includes(draft().owner?.trim() || "")) ||
              (id === "project" && !projects().includes(draft().project?.trim() || "")) ||
              (id === "module" &&
                !!draft().project?.trim() &&
                !modules().includes(draft().module?.trim() || "")))
          }
        >
          <Text style={{ fontSize: 12, color: c().muted }}>{t("uxedit.addName")}</Text>
        </If>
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
  async function commit(finished: boolean, children?: splitRow[], again = false): Promise<string> {
    if (
      busy() ||
      s.planning() ||
      !mounted ||
      s.page() !== "edit" ||
      (!children && (s.studio() || s.splitPage()))
    )
      return "";
    busy.set(true);
    try {
      const r = await s.go.save({ ...draft(), finished, children }, s.tab());
      if (!mounted) return "";
      if (r.error) {
        if (!s.splitPage()) {
          dialog.set("");
          s.notice.set(r.error);
        }
        return r.error;
      }
      let cleanupFailed = false;
      try {
        await removeLocalDraft(localID);
      } catch {
        cleanupFailed = true;
      }
      if (!mounted) return "";
      if (s.composing()) s.quickText.set("");
      s.search.set("");
      s.revision.update((n) => n + 1);
      if (again) {
        localID = -1;
        s.resumeID.set(-1);
        s.composing.set(false);
        s.capture.set(null);
        s.selected.set(0);
        original = s.go.edit(0);
        initial = JSON.stringify(original);
        picks.set([]);
        draft.set(original);
        previous.set(null);
        detached.set(false);
        justSaved.set(true);
        dialog.set("");
        s.notice.set(cleanupFailed ? "uxedit.leftover" : "");
        return "";
      }
      if (r.anchor) s.anchor.set(r.anchor);
      s.lane.set(r.lane);
      if (!draft().id && !r.anchor) s.anchor.set("");
      if (!draft().id) s.span.set(0);
      s.navigate(r.tab);
      if (cleanupFailed) s.notice.set("uxedit.leftover");
      return "";
    } catch {
      if (mounted && !s.splitPage()) {
        dialog.set("");
        s.notice.set("storage.writeError");
      }
      return "storage.writeError";
    } finally {
      busy.set(false);
    }
  }
  function save(finished: boolean, again = false) {
    if (busy() || dialog() || s.planning() || s.studio() || s.splitPage()) return;
    if (picks().length) {
      pendingFinish = finished;
      addNext = again;
      s.notice.set("");
      dialog.set("save");
      return;
    }
    void commit(finished, undefined, again);
  }
  function prompt() {
    return (
      <Scroll class="flex-1" contentStyle={{ flexGrow: 1, justifyContent: "center" }}>
        <View
          class="self-center gap-4"
          style={{ padding: s.phone() ? 20 : 32, width: "100%", maxWidth: 480 }}
        >
          <Text role="header" style={{ fontSize: 20, fontWeight: 700, color: c().text }}>
            {t(
              dialog() === "exit"
                ? "uxedit.unsaved"
                : dialog() === "save"
                  ? "uxedit.commit"
                  : dialog() === "loading"
                    ? "uxedit.restore"
                    : "uxedit.unavailable",
            )}
          </Text>
          <If when={!!s.notice()}>
            <Text style={{ color: c().warn, fontSize: 14 }}>{t(s.notice())}</Text>
          </If>
          <If when={dialog() === "exit"}>
            <Text style={{ fontSize: 14, lineHeight: 22, color: c().muted }}>{t("uxedit.unsavedHint")}</Text>
            <Button
              testID="draft-keep"
              variant="primary"
              text={t("uxedit.leave")}
              disabled={busy()}
              onPress={() => leave(true)}
            />
            <Button
              testID="draft-continue"
              variant="outline"
              text={t("uxedit.resume")}
              disabled={busy()}
              onPress={cancel}
            />
            <Button
              testID="draft-discard"
              variant="danger"
              text={t("uxedit.discard")}
              disabled={busy()}
              onPress={() => leave(false)}
            />
          </If>
          <If when={dialog() === "save"}>
            <Text style={{ fontSize: 15, fontWeight: 600, color: c().accent }}>
              {t("uxedit.staged", { count: picks().length })}
            </Text>
            {stagedSummary()}
            <Text style={{ fontSize: 14, lineHeight: 22, color: c().muted }}>{t("uxedit.stagedHint")}</Text>
            <If when={!pendingFinish}>
              <Button
                testID="save-with-tasks"
                variant="primary"
                disabled={busy() || !!staged()?.error || !staged()?.count}
                text={t("uxedit.withTasks")}
                onPress={() => commit(false, picks(), addNext)}
              />
            </If>
            <Button
              testID="save-review"
              variant="outline"
              text={t("uxedit.review")}
              disabled={busy()}
              onPress={() => {
                dialog.set("");
                s.splitPage.set("raw");
              }}
            />
            <Button
              testID="save-parent"
              variant="secondary"
              text={t("uxedit.parentOnly")}
              disabled={busy()}
              onPress={() => commit(pendingFinish, undefined, addNext)}
            />
            <Button
              testID="save-back"
              variant="secondary"
              text={t("uxedit.backToForm")}
              disabled={busy()}
              onPress={cancel}
            />
          </If>
          <If when={dialog() === "failed"}>
            <Button testID="draft-back" variant="outline" text={t("common.close")} onPress={cancel} />
          </If>
        </View>
      </Scroll>
    );
  }
  function plan(day: string) {
    if (busy()) return;
    previous.set(null);
    draft.set({ ...draft(), plan: day });
  }
  return (
    <View class="flex-1" style={{ paddingBottom: s.phone() ? keyboardFrame().height : 0 }}>
      <If
        when={!!dialog()}
        else={
          <If
            when={s.planning()}
            else={
              <If
                when={!!s.splitPage()}
                else={
                  <If
                    when={s.studio()}
                    else={
                      <View class="flex-1">
                        <PanelHeader
                          s={s}
                          title={t(draft().id ? "editor.edit" : s.capture() ? "capture.title" : "editor.new")}
                          onClose={cancel}
                          saveText={t(draft().id || s.phone() ? "common.save" : "editor.saveNew")}
                          onSave={() => save(!!draft().finished)}
                        />
                        <Scroll class="flex-1" keyboardShouldPersistTaps="handled">
                          <If when={detached() || justSaved() || busy()}>
                            <Text
                              class="px-4 pt-3"
                              style={{ color: detached() ? c().warn : c().accent, fontSize: 14 }}
                            >
                              {t(detached() ? "uxedit.detached" : busy() ? "uxedit.busy" : "uxedit.saved")}
                            </Text>
                          </If>
                          <View style={{ flexDirection: s.phone() ? "column" : "row" }}>
                            <View
                              class="gap-4 min-w-0"
                              style={{
                                padding: s.phone() ? 16 : 24,
                                flexGrow: 1,
                                flexBasis: s.phone() ? "auto" : 0,
                              }}
                            >
                              <If when={!s.phone()}>
                                <Text style={{ fontSize: 15, fontWeight: 600, color: c().text }}>
                                  {t("uxedit.group")}
                                </Text>
                              </If>
                              <If when={!!draft().headline || !!draft().design}>
                                {field("headline", "headline", "headline")}
                              </If>
                              {field("text", "requirement", "sourceHint")}
                              <View class="flex-row flex-wrap gap-2">
                                <Button
                                  testID="open-studio"
                                  disabled={busy()}
                                  icon="file-text"
                                  variant="tinted"
                                  text={t("studio.title")}
                                  onPress={() => s.studio.set(true)}
                                />
                                <If when={!draft().parentID && !draft().finished}>
                                  <Button
                                    testID="open-split"
                                    disabled={busy()}
                                    icon="columns-3"
                                    variant="outline"
                                    text={t("split.title")}
                                    onPress={() => s.splitPage.set("raw")}
                                  />
                                </If>
                              </View>
                              <If when={!!picks().length}>
                                <View class="rounded-lg p-3 gap-2" style={{ backgroundColor: c().tint }}>
                                  <Text
                                    testID="staged-count"
                                    style={{ fontSize: 14, color: c().accent, fontWeight: 600 }}
                                  >
                                    {t("uxedit.staged", { count: picks().length })}
                                  </Text>
                                  {stagedSummary()}
                                  <Button
                                    testID="staged-review"
                                    variant="outline"
                                    text={t("uxedit.review")}
                                    onPress={() => s.splitPage.set("raw")}
                                  />
                                </View>
                              </If>
                              <If when={s.phone()}>{scheduling()}</If>
                              <If when={related().length > 0}>
                                <Text style={{ color: c().warn, fontSize: 13 }}>{t("split.similar")}</Text>
                                <Each of={related()} key="index">
                                  {(v) => <Text style={{ fontSize: 13, color: c().muted }}>{v()}</Text>}
                                </Each>
                              </If>
                              <If when={!!draft().parentID}>
                                <Text style={{ fontSize: 13, color: c().accent }}>
                                  {t("split.parent") +
                                    " #" +
                                    draft().parentID +
                                    " · " +
                                    (draft().reference || "")}
                                </Text>
                                <If when={!!draft().acceptance}>
                                  <Text style={{ fontSize: 14, color: c().text }}>
                                    {t("split.acceptance") + " · " + draft().acceptance}
                                  </Text>
                                </If>
                                <If when={!!draft().depends}>
                                  <Text style={{ fontSize: 13, color: c().warn }}>
                                    {t("split.needs") + " #" + draft().depends?.split(",").join(", #")}
                                  </Text>
                                </If>
                              </If>
                              <If when={!draft().container && linked().length > 0}>
                                <Text style={{ color: c().text, fontWeight: 600, fontSize: 13 }}>
                                  {t("split.linked")}
                                </Text>
                                <Each of={linked()} key="index">
                                  {(v) => <Text style={{ fontSize: 13, color: c().muted }}>{v()}</Text>}
                                </Each>
                              </If>
                              <If when={s.capture() !== null}>
                                <Text
                                  testID="capture-status"
                                  style={{ color: c().accent, fontSize: 13, fontWeight: 600 }}
                                >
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
                                  {choices("project", () =>
                                    matches(
                                      projects(),
                                      projects().includes(draft().project || "") ? "" : draft().project,
                                    ),
                                  )}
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
                                minHeight: s.phone() ? 0 : 590,
                                width: s.phone() ? "100%" : "43%",
                                backgroundColor: c().canvas,
                                borderColor: c().line,
                                borderLeftWidth: s.phone() ? 0 : 1,
                                borderTopWidth: s.phone() ? 1 : 0,
                                padding: s.phone() ? 16 : 24,
                              }}
                            >
                              <If
                                when={!draft().container}
                                else={
                                  <View class="gap-3">
                                    <Text style={{ color: c().text, fontWeight: 600, fontSize: 15 }}>
                                      {t("split.linked")}
                                    </Text>
                                    <Text style={{ color: c().accent, fontSize: 13 }}>
                                      {t("split.scope")}
                                    </Text>
                                    <Each of={linked()} key="index">
                                      {(v) => <Text style={{ fontSize: 14, color: c().text }}>{v()}</Text>}
                                    </Each>
                                  </View>
                                }
                              >
                                <View class="flex-row items-center gap-2">
                                  <Icon name="calendar-days" color={c().accent} size={17} />
                                  <Text style={{ fontSize: 15, fontWeight: 600, color: c().text }}>
                                    {t("editor.scheduling")}
                                  </Text>
                                </View>
                                <If when={!s.phone()}>{scheduling()}</If>
                                <View class="flex-row gap-3">
                                  <View class="flex-1">{field("owner", "owner", "ownerHint")}</View>
                                  <View style={{ width: s.phone() ? 94 : 104 }}>
                                    {field("days", "effort", "estimate")}
                                  </View>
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
                                          onPress={() => setField("owner", name())}
                                        />
                                      )}
                                    </Each>
                                  </View>
                                </If>
                                <View class="gap-3 pt-4" style={{ borderTopWidth: 1, borderColor: c().line }}>
                                  <Text style={{ fontSize: 13, fontWeight: 600, color: c().text }}>
                                    {t("editor.planDate")}
                                  </Text>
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
                                          ? t(load().over ? "team.over" : "team.available", {
                                              days: load().balance,
                                            })
                                          : t("task.pending"))}
                                  </Text>
                                </View>
                                <If when={!!draft().id}>
                                  <Button
                                    testID="toggle"
                                    variant="tinted"
                                    text={t(draft().finished ? "editor.reopen" : "editor.complete")}
                                    onPress={() => save(!draft().finished)}
                                  />
                                </If>
                              </If>
                            </View>
                          </View>
                        </Scroll>
                        <If when={!draft().id}>
                          <View
                            class="flex-row justify-end px-4 py-2"
                            style={{ backgroundColor: c().surface, borderTopWidth: 1, borderColor: c().line }}
                          >
                            <Button
                              testID="save-next"
                              variant="tinted"
                              disabled={busy() || !draft().text?.trim()}
                              text={t("uxedit.saveAgain")}
                              onPress={() => save(false, true)}
                            />
                          </View>
                        </If>
                      </View>
                    }
                  >
                    <Studio
                      back={studioBack}
                      section={studioSection}
                      staged={picks().length}
                      s={s}
                      save={() => {
                        s.studio.set(false);
                        save(!!draft().finished);
                      }}
                      draft={draft}
                      setDraft={(value) => draft.set(value)}
                    />
                  </If>
                }
              >
                <Split
                  s={s}
                  back={splitBack}
                  draft={draft}
                  rows={picks}
                  setRows={(items) => picks.set(items)}
                  close={() => s.splitPage.set("")}
                  commit={() => commit(false, picks())}
                />
              </If>
            }
          >
            <Advice s={s} task={draft} apply={accept} close={() => s.planning.set(false)} />
          </If>
        }
      >
        {prompt()}
      </If>
    </View>
  );
}
