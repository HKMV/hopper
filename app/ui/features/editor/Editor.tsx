import { HelpNote } from "../../shared/Typography";
import { ActionFooter, touchAction, sharedRowAction } from "../../shared/ActionFooter";
import { ActionPanel } from "../../shared/dialogs/ActionPanel";
import { PageDialog } from "../../shared/dialogs/PageDialog";
import { RequestFields, NameOptions, type NameField } from "./RequestFields";
import { confirmed, readBook, type Section } from "../studio/design";
import { BackHandler } from "nsgo/mobile";
import { Advice } from "./Advice";
import { Split } from "./Split";
import { keepLocalDraft, loadLocalDraft, removeLocalDraft } from "./localDrafts";
import type { draft as RequestDraft, splitRow } from "hopper/native";
import { Studio } from "../studio/Studio";
import { DesignFlow } from "../studio/DesignFlow";
import { createGeneration } from "../studio/generation";
import { ConfirmDialog } from "../../shared/dialogs/ConfirmDialog";
import {
  Clipboard,
  Keyboard,
  cleanup,
  keymap,
  computed,
  signal,
  Scroll,
  Text,
  View,
  type YNode,
  platform,
} from "nsgo";
import { Button, DatePicker, Icon, Input } from "nsgo/ui";
import { IconButton } from "../../shared/Tooltip";
import { t } from "nsgo/i18n";
import { type State } from "../../state/workspace";
import { PanelHeader } from "../../shared/PanelHeader";
import { actionStyle } from "../../shared/controls";

export function Editor({ s }: { s: State }) {
  const c = s.colors;
  const touch = s.touch;
  const compact = () => s.phone() && platform.idiom !== "phone";
  const loaded = signal("");
  const fieldError = signal("");
  const detailed = signal(
    !s.phone() || !!s.selected() || s.resumeID() >= 0 || !!s.splitPage() || s.instantEditor(),
  );
  const short = () => !detailed() && s.phone() && !s.splitPage() && !s.studio() && !s.planning();
  const picker = signal<NameField | null>(null);
  function choose(id: NameField | null) {
    Keyboard.dismiss();
    picker.set(id);
  }
  let localID = s.resumeID();
  let original = s.go.edit(localID >= 0 ? 0 : s.selected());
  const draft = signal<RequestDraft>({
    ...original,
    ...s.planDraft(),
    ...s.capture(),
    ...(s.composing() ? { text: s.quickText().trim() } : {}),
  });
  let initial = JSON.stringify(s.capture() ? original : draft());
  const dialog = signal<"" | "exit" | "save" | "loading" | "failed">(localID >= 0 ? "loading" : "");
  const busy = signal(false),
    detached = signal(false),
    justSaved = signal(false);
  const job = createGeneration(s);
  const stopping = signal(false);
  const blocked = () => busy() || job.busy();
  function openSplit() {
    if (blocked()) return;
    stopping.set(false);
    job.stop();
    s.splitPage.set("raw");
  }
  function showResult() {
    const stage = job.hidden();
    if (!stage || job.busy()) return;
    if (stage === "split") openSplit();
    else openStudio(stage);
  }
  const studioBack = { request: undefined as (() => void) | undefined };
  const studioSection = signal<Section>("requirements");
  const canDesign = computed(() => !!draft().design && confirmed(readBook(draft()), draft(), "requirements"));
  function openStudio(section: Section) {
    if (blocked()) return;
    stopping.set(false);
    job.stop();
    Keyboard.dismiss();
    fieldError.set("");
    studioSection.set(section);
    s.studio.set(true);
  }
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
  const restored = computed(() => !!loaded() && loaded() === JSON.stringify([draft(), picks()]));
  const modified = computed(() => !restored() && (picks().length > 0 || JSON.stringify(draft()) !== initial));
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
      // Drafts saved before sourcePerson existed have no key for an empty requester.
      const snapshot = (v: RequestDraft) =>
        JSON.stringify({ ...v, sourcePerson: v.sourcePerson || undefined });
      const stale = !!entry.task.id && snapshot(original) !== snapshot(entry.original);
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
              sourcePerson: entry.task.sourcePerson,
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
      loaded.set(JSON.stringify([draft(), picks()]));
      dialog.set("");
    } catch {
      if (mounted) dialog.set("failed");
    }
  }
  cleanup(() => {
    mounted = false;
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
    if (picker()) {
      choose(null);
      return;
    }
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
    if (job.busy()) {
      stopping.set(!stopping());
      return;
    }
    if (picks().length || localID >= 0 || JSON.stringify(draft()) !== initial) {
      s.notice.set("");
      Keyboard.dismiss();
      dialog.set("exit");
      return;
    }
    s.navigate(s.tab());
  }
  keymap.bind("mod+enter", () => save(!!draft().finished));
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
      if (keep) s.feedback(t("compose.savedDraft"));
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
      fieldError.set("");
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
    fieldError.set("");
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
            style={actionStyle(s)}
            disabled={blocked()}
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
                style={actionStyle(s)}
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
  type FieldID = "headline" | "source" | "sourcePerson" | "text" | "project" | "module" | "owner" | "days";
  const fieldsByError: Record<string, string> = {
    "editor.emptyText": "text",
    "editor.needOwner": "owner",
    "editor.invalidDays": "days",
    "editor.invalidDate": "date",
  };
  const invalid = () => fieldsByError[fieldError()];
  const controls: Record<string, YNode> = {};
  let form: YNode | undefined;
  // Measure in page coordinates so the same logic works in one or two columns.
  async function reveal(target: string) {
    const container = form,
      input = controls[target];
    if (!container || !input) return;
    const [viewport, box] = await Promise.all([container.measure(), input.measure()]);
    if (!mounted || !viewport || !box || form !== container || controls[target] !== input) return;
    container.scrollBy({ y: box.pagePosition.y - viewport.pagePosition.y - (touch() ? 68 : 52) });
    if (target !== "date") input.focus();
  }
  function setField(id: FieldID, value: string) {
    if (busy()) return;
    justSaved.set(false);
    if (id === "owner" || id === "days") previous.set(null);
    const current = draft();
    const changedProject = id === "project" && current.project?.trim() !== value.trim();
    if (invalid() === id) fieldError.set("");
    draft.set({ ...current, [id]: value, ...(changedProject ? { module: "" } : {}) });
    s.notice.set("");
  }
  function field(id: FieldID, name: string, hint: string) {
    return (
      <View class="gap-2">
        <View
          class="flex-row items-center"
          style={{
            minHeight:
              id === "source" || id === "sourcePerson" || id === "headline" ? 20 : actionStyle(s).height,
          }}
        >
          <Text class="flex-1" style={{ color: c().text, fontWeight: 600, fontSize: 13 }}>
            {t("editor." + name)}
          </Text>
          <If when={id === "project" || id === "module" || id === "owner"}>
            <IconButton
              s={s}
              icon="chevron-right"
              size={actionStyle(s).height}
              iconSize={15}
              accessibilityLabel={t("nav.choose", { field: t("editor." + name) })}
              testID={"choose-" + id}
              onPress={() => choose(id as NameField)}
            />
          </If>
          <If
            when={(id === "owner" || (!s.phone() && (id === "project" || id === "module"))) && !!draft()[id]}
          >
            <IconButton
              s={s}
              testID={"clear-" + id}
              icon="x"
              size={actionStyle(s).height}
              iconSize={14}
              accessibilityLabel={t("uxedit.clear", { field: t("editor." + name) })}
              onPress={() => setField(id, "")}
            />
          </If>
          <If when={id === "text" && !draft().text}>
            <Button
              testID="paste"
              style={actionStyle(s)}
              variant="tinted"
              text={t("capture.paste")}
              onPress={paste}
            />
          </If>
        </View>
        <Input
          testID={id}
          ref={(node) => {
            controls[id] = node;
          }}
          autoFocus={id === "text" && !draft().id && !draft().text && !touch()}
          invalid={invalid() === id}
          disabled={busy()}
          accessibilityLabel={t("editor." + name)}
          multiline={id === "text"}
          scrollbar={id === "text"}
          value={draft()[id] || ""}
          placeholder={id === "headline" ? t("compose.firstLine") : t("editor." + hint)}
          onChange={(e) => setField(id, e.value)}
          style={{ height: id === "text" ? (s.phone() ? 104 : 124) : touch() ? 44 : 40 }}
        />
        <If when={invalid() === id && id !== "days" && id !== "owner"}>
          <Text testID={"invalid-" + id} role="alert" style={{ color: c().warn, fontSize: 13 }}>
            {t(fieldError())}
          </Text>
        </If>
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
                style={actionStyle(s)}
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
          const field = fieldsByError[r.error];
          fieldError.set(field ? r.error : "");
          s.notice.set(field ? "" : r.error);
          if (field) void reveal(field);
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
      s.revision.update((n) => n + 1);
      if (again) {
        localID = -1;
        s.resumeID.set(-1);
        s.composing.set(false);
        s.capture.set(null);
        s.selected.set(0);
        original = s.go.edit(0);
        const preset = { ...original, ...s.planDraft() };
        initial = JSON.stringify(preset);
        job.stop();
        studioSection.set("requirements");
        picks.set([]);
        draft.set(preset);
        previous.set(null);
        detached.set(false);
        fieldError.set("");
        loaded.set("");
        justSaved.set(true);
        dialog.set("");
        s.notice.set(cleanupFailed ? "uxedit.leftover" : "");
        void reveal("text");
        return "";
      }
      if (s.planDraft()) s.finishHandoff();
      else {
        if (r.anchor) s.anchor.set(r.anchor);
        s.lane.set(r.lane);
        if (!draft().id && !r.anchor) s.anchor.set("");
        if (!draft().id) s.span.set(0);
        s.navigate(r.tab);
      }
      if (!draft().id && r.id) s.collected(r.id);
      else if (!cleanupFailed) s.feedback(t("compose.saved", { id: r.id }));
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
    if (blocked() || picker() || dialog() || s.planning() || s.studio() || s.splitPage()) return;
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
          class="self-center gap-3"
          style={{ padding: s.phone() ? 20 : 32, width: "100%", maxWidth: 480 }}
        >
          <Text
            role="header"
            style={{
              fontSize: 20,
              fontWeight: 700,
              color: c().text,
              textAlign: s.phone() ? "center" : "left",
            }}
          >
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
              style={s.phone() ? touchAction : actionStyle(s)}
              testID="draft-keep"
              variant="primary"
              text={t("uxedit.leave")}
              disabled={busy()}
              onPress={() => leave(true)}
            />
            <Button
              style={s.phone() ? touchAction : actionStyle(s)}
              testID="draft-continue"
              variant="outline"
              text={t("uxedit.resume")}
              disabled={busy()}
              onPress={cancel}
            />
            <Button
              style={s.phone() ? touchAction : actionStyle(s)}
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
                style={s.phone() ? touchAction : actionStyle(s)}
                testID="save-with-tasks"
                variant="primary"
                disabled={busy() || !!staged()?.error || !staged()?.count}
                text={t("uxedit.withTasks")}
                onPress={() => commit(false, picks(), addNext)}
              />
            </If>
            <Button
              style={s.phone() ? touchAction : actionStyle(s)}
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
              style={s.phone() ? touchAction : actionStyle(s)}
              testID="save-parent"
              variant="secondary"
              text={t("uxedit.parentOnly")}
              disabled={busy()}
              onPress={() => commit(pendingFinish, undefined, addNext)}
            />
            <Button
              style={s.phone() ? touchAction : actionStyle(s)}
              testID="save-back"
              variant="secondary"
              text={t("uxedit.backToForm")}
              disabled={busy()}
              onPress={cancel}
            />
          </If>
          <If when={dialog() === "failed"}>
            <Button
              style={s.phone() ? touchAction : actionStyle(s)}
              testID="draft-back"
              variant="outline"
              text={t("common.close")}
              onPress={cancel}
            />
          </If>
        </View>
      </Scroll>
    );
  }
  function plan(day: string) {
    if (busy()) return;
    previous.set(null);
    s.notice.set("");
    fieldError.set("");
    draft.set({ ...draft(), plan: day });
  }
  function weeks() {
    return (
      <View class="flex-row flex-wrap gap-1">
        <Button
          style={actionStyle(s)}
          testID="this-week"
          variant={draft().plan === s.go.monday(0) ? "tinted" : "outline"}
          text={t("period.currentWeek")}
          onPress={() => plan(s.go.monday(0))}
        />
        <Button
          style={actionStyle(s)}
          testID="next-week"
          variant={draft().plan === s.go.monday(1) ? "tinted" : "outline"}
          text={t("period.nextWeek")}
          onPress={() => plan(s.go.monday(1))}
        />
        <Button
          style={actionStyle(s)}
          testID="later-week"
          variant={draft().plan === s.go.monday(2) ? "tinted" : "outline"}
          text={t("capture.later")}
          onPress={() => plan(s.go.monday(2))}
        />
        <Button
          style={actionStyle(s)}
          testID="clear-week"
          variant={!draft().plan ? "tinted" : "outline"}
          text={t("task.unscheduled")}
          onPress={() => plan("")}
        />
      </View>
    );
  }
  const title = () => t(s.selected() ? "editor.edit" : s.capture() ? "capture.title" : "editor.new");
  const pickTitle = () => t("nav.choose", { field: t("editor." + (picker() || "project")) });
  function names() {
    return (
      <NameOptions
        s={s}
        field={picker() || "project"}
        names={
          picker() === "project" ? projects() : picker() === "module" ? modules() : s.data().people || []
        }
        selected={draft()[picker() || "project"] || ""}
        taskID={draft().id}
        choose={(value) => {
          const id = picker();
          if (id) setField(id, value);
          choose(null);
        }}
      />
    );
  }
  function sourceFields() {
    return (
      <View class="pt-3 gap-2" style={{ borderTopWidth: 1, borderColor: c().line }}>
        <Text role="header" style={{ fontSize: 13, fontWeight: 500, color: c().muted }}>
          {t("compose.source")}
        </Text>
        <View class="flex-row gap-3">
          <View class="flex-1 min-w-0">{field("source", "sourceApp", "appHint")}</View>
          <View class="flex-1 min-w-0">{field("sourcePerson", "sourcePerson", "personHint")}</View>
        </View>
      </View>
    );
  }
  function quick() {
    return (
      <ActionPanel
        s={s}
        id="editor-dialog"
        height={682}
        title={picker() ? pickTitle() : title()}
        close={cancel}
        footer={
          <If when={!picker()}>
            <ActionFooter
              s={s}
              secondary={{
                id: "editor-expand",
                text: t("inbox.full"),
                disabled: busy(),
                press: () => {
                  Keyboard.dismiss();
                  detailed.set(true);
                },
              }}
              primary={{ id: "save", text: t("editor.saveNew"), busy: busy(), press: () => save(false) }}
            />
          </If>
        }
      >
        <If
          when={!!picker()}
          else={
            <Scroll
              class="flex-1"
              ref={(node) => {
                form = node;
              }}
              keyboardShouldPersistTaps="handled"
            >
              <View class="gap-2 px-4 py-2 self-center" style={{ width: "100%", maxWidth: 620 }}>
                <If when={!!s.notice()}>
                  <Text style={{ color: c().warn, fontSize: 13 }}>{t(s.notice())}</Text>
                </If>
                {field("text", "requirement", "sourceHint")}
                <RequestFields s={s} task={draft()} choose={choose} />
                <Text class="pt-1" style={{ fontSize: 13, color: c().muted }}>
                  {t("editor.planDate") + (draft().plan ? " · " + draft().plan : "")}
                </Text>
                {weeks()}
                {sourceFields()}
              </View>
            </Scroll>
          }
        >
          {names()}
        </If>
      </ActionPanel>
    );
  }
  function details() {
    return (
      <PageDialog
        s={s}
        id={s.capture() ? "capture-dialog" : "editor-dialog"}
        title={title()}
        instant={s.instantEditor()}
        close={cancel}
        width={1016}
        height={s.studio() || s.splitPage() ? 792 : 740}
      >
        <View class="flex-1">
          <EditorBack cancel={cancel} />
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
                          busy={busy()}
                          disabled={job.busy()}
                          onSave={() => save(!!draft().finished)}
                        />
                        <If when={!!job.hidden()}>
                          <View
                            class="flex-row items-center px-4 py-2 gap-2"
                            style={{ backgroundColor: c().tint }}
                          >
                            <Text
                              role="alert"
                              testID="flow-notice"
                              class="flex-1"
                              style={{ fontSize: 13, color: job.failure() ? c().warn : c().accent }}
                            >
                              {t(job.busy() ? "flowAI.running" : job.failure() || "flowAI.ready", {
                                stage: t(
                                  job.hidden() === "split"
                                    ? "studioFlow.split"
                                    : "studio." + (job.hidden() || "requirements"),
                                ),
                              })}
                            </Text>
                            <Button
                              testID={job.busy() ? "flow-stop" : "flow-review"}
                              variant="outline"
                              style={actionStyle(s)}
                              text={t(job.busy() ? "common.cancel" : "flowAI.review")}
                              onPress={() => (job.busy() ? job.stop() : showResult())}
                            />
                          </View>
                        </If>
                        <If when={stopping() && job.busy()}>
                          <ConfirmDialog
                            s={s}
                            id="flow-stop-dialog"
                            title={t("flowAI.stopTitle")}
                            description={t("flowAI.stopHint")}
                            cancelID="flow-wait"
                            cancel={() => stopping.set(false)}
                            confirmID="flow-cancel"
                            confirmText={t("flowAI.stop")}
                            confirm={() => {
                              stopping.set(false);
                              job.stop();
                            }}
                          />
                        </If>
                        <Scroll
                          class="flex-1"
                          ref={(node) => {
                            form = node;
                          }}
                          keyboardShouldPersistTaps="handled"
                        >
                          <If when={detached() || (justSaved() && !modified()) || busy()}>
                            <Text
                              class="px-4 pt-3"
                              style={{ color: detached() ? c().warn : c().accent, fontSize: 14 }}
                            >
                              {t(detached() ? "uxedit.detached" : busy() ? "uxedit.busy" : "uxedit.saved")}
                            </Text>
                          </If>
                          <View
                            class="self-center"
                            style={{
                              width: "100%",
                              maxWidth: compact() ? 660 : 1016,
                              flexDirection: s.phone() ? "column" : "row",
                            }}
                          >
                            <View
                              class="gap-3 min-w-0"
                              style={{
                                paddingHorizontal: s.phone() ? 16 : 24,
                                paddingVertical: 16,
                                flexGrow: 1,
                                flexBasis: s.phone() ? "auto" : 0,
                              }}
                            >
                              <View class="flex-row items-center gap-2">
                                <Text
                                  role="header"
                                  class="flex-1"
                                  style={{ fontSize: 16, fontWeight: 600, color: c().text }}
                                >
                                  {t("uxedit.group")}
                                </Text>
                                <If when={restored() || modified()}>
                                  <Text
                                    testID="editor-draft-state"
                                    style={{ fontSize: 13, color: restored() ? c().accent : c().muted }}
                                  >
                                    {t(restored() ? "compose.restored" : "compose.changed")}
                                  </Text>
                                </If>
                              </View>
                              {field("text", "requirement", "sourceHint")}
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
                              {field("headline", "headline", "headline")}
                              <View class="flex-row flex-wrap gap-2">
                                <Button
                                  testID="open-studio"
                                  style={s.phone() ? sharedRowAction : actionStyle(s)}
                                  disabled={blocked()}
                                  icon="file-text"
                                  variant="tinted"
                                  text={t(s.phone() ? "actions.design" : "studio.title")}
                                  accessibilityLabel={t("studio.title")}
                                  onPress={() => openStudio(canDesign() ? studioSection() : "requirements")}
                                />
                                <If when={!draft().parentID && !draft().finished}>
                                  <Button
                                    testID="open-split"
                                    style={s.phone() ? sharedRowAction : actionStyle(s)}
                                    disabled={blocked()}
                                    icon="columns-3"
                                    variant="outline"
                                    text={t(s.phone() ? "studioFlow.split" : "split.title")}
                                    accessibilityLabel={t("split.title")}
                                    onPress={openSplit}
                                  />
                                </If>
                              </View>
                              <If when={!!draft().design}>
                                <DesignFlow
                                  s={s}
                                  task={draft()}
                                  staged={picks().length}
                                  disabled={blocked()}
                                  open={openStudio}
                                  split={openSplit}
                                  plan={() => s.planning.set(true)}
                                />
                              </If>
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
                                    disabled={blocked()}
                                    style={actionStyle(s)}
                                    variant="outline"
                                    text={t("uxedit.review")}
                                    onPress={openSplit}
                                  />
                                </View>
                              </If>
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
                              <View
                                class="flex-row gap-3 pt-2"
                                style={{ borderTopWidth: 1, borderColor: c().line }}
                              >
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
                              <If when={!s.phone()}>{sourceFields()}</If>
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
                                paddingHorizontal: s.phone() ? 16 : 24,
                                paddingVertical: 16,
                              }}
                            >
                              <If
                                when={!draft().container}
                                else={
                                  <View class="gap-3">
                                    <Text style={{ color: c().text, fontWeight: 600, fontSize: 15 }}>
                                      {t("split.linked")}
                                    </Text>
                                    <HelpNote
                                      s={s}
                                      id="linked-scope"
                                      summary={t("split.scopeSummary")}
                                      detail={t("split.scope")}
                                    />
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
                                {scheduling()}
                                <View class="flex-row gap-3">
                                  <View class="flex-1">{field("owner", "owner", "ownerHint")}</View>
                                  <View style={{ width: s.phone() ? 94 : 104 }}>
                                    {field("days", "effort", "estimate")}
                                  </View>
                                </View>
                                <If when={invalid() === "days" || invalid() === "owner"}>
                                  <Text
                                    testID={"invalid-" + invalid()}
                                    role="alert"
                                    style={{ color: c().warn, fontSize: 13 }}
                                  >
                                    {t(fieldError())}
                                  </Text>
                                </If>
                                <View class="flex-row gap-1">
                                  <Each of={["0.5", "1", "2", "3", "5"]}>
                                    {(days) => (
                                      <Button
                                        testID={"effort-" + days()}
                                        variant={draft().days === days() ? "tinted" : "outline"}
                                        text={days()}
                                        disabled={busy()}
                                        style={{ ...actionStyle(s), flexBasis: 0, flexGrow: 1 }}
                                        accessibilityLabel={t("compose.duration", { days: days() })}
                                        onPress={() => setField("days", days())}
                                      />
                                    )}
                                  </Each>
                                </View>
                                <If when={owners().length}>
                                  <View class="flex-row flex-wrap gap-2">
                                    <Each of={owners()}>
                                      {(name) => (
                                        <Button
                                          style={actionStyle(s)}
                                          testID={"pick-" + name()}
                                          text={name()}
                                          variant={draft().owner === name() ? "tinted" : "outline"}
                                          onPress={() => setField("owner", name())}
                                        />
                                      )}
                                    </Each>
                                  </View>
                                </If>
                                <View
                                  ref={(node) => {
                                    controls.date = node;
                                  }}
                                  class="gap-3 pt-4"
                                  style={{ borderTopWidth: 1, borderColor: c().line }}
                                >
                                  <Text style={{ fontSize: 13, fontWeight: 600, color: c().text }}>
                                    {t("editor.planDate")}
                                  </Text>
                                  <DatePicker
                                    style={{ width: "100%", minHeight: touch() ? 44 : 36 }}
                                    testID="date"
                                    accessibilityLabel={t("editor.planDate")}
                                    placeholder={t("editor.noDate")}
                                    cleanable
                                    value={draft().plan || null}
                                    firstDayOfWeek={1}
                                    dateFormat="%Y-%m-%d"
                                    onChange={(e) => plan(typeof e.value === "string" ? e.value : "")}
                                  />
                                  <If when={invalid() === "date"}>
                                    <Text
                                      testID="invalid-date"
                                      role="alert"
                                      style={{ fontSize: 13, color: c().warn }}
                                    >
                                      {t(fieldError())}
                                    </Text>
                                  </If>
                                  {weeks()}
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
                                    disabled={blocked()}
                                    style={s.phone() ? touchAction : actionStyle(s)}
                                    variant="tinted"
                                    text={t(draft().finished ? "editor.reopen" : "editor.complete")}
                                    onPress={() => save(!draft().finished)}
                                  />
                                </If>
                              </If>
                              <If when={s.phone()}>{sourceFields()}</If>
                            </View>
                          </View>
                        </Scroll>
                        <If when={!draft().id}>
                          <ActionFooter
                            s={s}
                            primary={{
                              id: "save-next",
                              variant: "tinted",
                              disabled: blocked() || !draft().text?.trim(),
                              text: t("uxedit.saveAgain"),
                              press: () => save(false, true),
                            }}
                          />
                        </If>
                      </View>
                    }
                  >
                    <Studio
                      job={job}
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
                  job={job}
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
          <If when={!!picker()}>
            <ActionPanel s={s} id="name-options" title={pickTitle()} height={440} close={cancel}>
              {names()}
            </ActionPanel>
          </If>
        </View>
      </PageDialog>
    );
  }
  return (
    <If
      when={!!dialog()}
      else={
        <If when={short()} else={details()}>
          {quick()}
        </If>
      }
    >
      <PageDialog
        s={s}
        id="editor-dialog"
        confirm
        title={title()}
        close={cancel}
        width={480}
        height={dialog() === "save" ? 440 : 365}
      >
        <EditorBack cancel={cancel} />
        {prompt()}
      </PageDialog>
    </If>
  );
}

// Register after the native dialog to consume back at the innermost step.
function EditorBack({ cancel }: { cancel: () => void }) {
  keymap.bind("escape", cancel);
  cleanup(
    BackHandler.onBackPress(
      () => {
        cancel();
        return true;
      },
      { ignoreEscape: true },
    ),
  );
  return <View />;
}
