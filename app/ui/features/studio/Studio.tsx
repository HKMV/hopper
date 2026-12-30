import { clearCopiedLabel } from "../../shared/copyFeedback";
import { Clipboard, cleanup, computed, Keyboard, signal, Scroll, Text, View } from "nsgo";
import { Button as Stage } from "nsgo/base";
import { fadeOnChange } from "../../shared/motion";
import { StudioReader } from "./StudioReader";
import { StudioHistory } from "./StudioHistory";
import { Button, Input, Select, Switch } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { draft, requestData, suggestedField } from "hopper/native";
import type { State } from "../../state/workspace";
import { ActionFooter, type Action } from "../../shared/ActionFooter";
import { PanelHeader } from "../../shared/PanelHeader";
import { HelpNote, Note } from "../../shared/Typography";
import { AISettings } from "../settings/AISettings";
import { DesignPreview } from "./DesignPreview";
import {
  revisionsOf,
  type Revision,
  reviewedRules,
  baseline,
  confirmed,
  stageStatus,
  nextStage,
  delivery,
  readBook,
  sections,
  type Book,
  type Part,
  type Section,
} from "./design";

import type { Generation } from "./generation";
import { actionStyle } from "../../shared/controls";

export function Studio(p: {
  job: Generation;
  back: { request: (() => void) | undefined };
  section: { (): Section; set(value: Section): void };
  staged: number;
  save: () => void;
  s: State;
  draft: () => draft;
  setDraft: (d: draft) => void;
}) {
  const s = p.s,
    c = s.colors;
  const book = signal(readBook({ ...p.draft(), text: s.capture()?.text || p.draft().text }));
  const kind = p.section;
  const showHistory = signal(false);
  const reading = signal<"" | "body" | "proposal">("");
  const opacity = fadeOnChange(s, () => `${kind()}/${showHistory()}`);
  const restoring = signal<Revision | null>(null);
  const part = computed(() => book()[kind()]);
  const config = signal(s.go.aiSettings());
  const includeDirectory = signal(false),
    contextOpen = signal(false);
  const error = signal(""),
    copied = signal(false),
    busy = p.job.busy;
  const pending = signal<requestData | null>(null);
  const wide = () => !s.phone();
  const baseReady = () => confirmed(book(), p.draft(), "requirements");
  const canDesign = () => kind() === "requirements" || baseReady();
  const isApproved = () => confirmed(book(), p.draft(), kind());
  const status = (key: Section) => stageStatus(book(), p.draft(), key);
  const next = computed(() => nextStage(book(), p.draft()));
  const stale = () =>
    !canDesign() ||
    (!!part().candidateBasis && part().candidateBasis !== baseline(book(), p.draft(), kind()));
  const rule = signal("");
  const rules = computed(() => s.go.changedRules("", part().body) || []);
  const selectedRule = () => (rules().includes(rule()) ? rule() : "");
  const changes = computed(() =>
    !part().body || !part().candidate
      ? []
      : (s.go.compareDesign(part().body, part().candidate?.body || "") || []).filter(
          (line) => line.kind !== "same",
        ),
  );
  const comparing = signal(false);
  const canSplit = () => !p.draft().parentID && !p.draft().finished && (isApproved() || !!p.staged);
  const canPlan = () => !p.draft().container && !p.draft().finished && !p.staged && isApproved();
  const disabled = () => busy() || !!pending();

  function stop() {
    p.job.stop();
    pending.set(null);
  }

  p.back.request = back;
  cleanup(() => {
    p.back.request = undefined;
  });
  function back() {
    if (reading()) {
      reading.set("");
      return;
    }
    if (pending()) {
      stop();
      error.set("");
      return;
    }
    if (restoring()) {
      restoring.set(null);
      return;
    }
    if (showHistory()) {
      showHistory.set(false);
      return;
    }
    stop();
    s.studio.set(false);
  }
  function update(changes: Partial<Book>, fields: Partial<draft> = {}) {
    const next = { ...book(), ...changes };
    pending.set(null);
    book.set(next);
    p.setDraft({ ...p.draft(), ...fields, design: JSON.stringify(next) });
    copied.set(false);
    error.set("");
  }
  function patch(change: Partial<Part>) {
    update({ [kind()]: { ...part(), ...change } });
  }
  function select(key: Section) {
    if (busy()) return;
    pending.set(null);
    error.set("");
    editingSpec.set(false);
    rule.set("");
    comparing.set(false);
    kind.set(key);
  }
  const changed = computed(() => {
    if (kind() === "requirements" || !part().basis) return "";
    return (s.go.changedRules(reviewedRules(part()), book().requirements.approved) || []).join(", ");
  });
  const editingSpec = signal(false);
  const validSpec = computed(() => !part().spec || s.go.validPreview(part().spec));
  function prepare() {
    if (!p.draft().text?.trim()) {
      error.set("editor.emptyText");
      return;
    }
    if (!canDesign()) {
      error.set("ai.baseline");
      return;
    }
    Keyboard.dismiss();
    inspecting.set(false);
    pending.set({
      kind: kind(),
      rule: selectedRule(),
      language: t("studio.language"),
      requirements: book().requirements.approved,
      previous: part().body,
      previousSpec: part().spec,
      context: book().context,
      answers: book().answers,
      instruction: part().instruction,
      directory: kind() === "requirements" && includeDirectory(),
    });
    error.set("");
  }
  // Keep local revisions out of the request bridge as well as the prompt.
  const requestDraft = () => ({ ...p.draft(), design: "" });
  async function generate() {
    const request = pending();
    if (!request || busy()) return;
    const target = kind(),
      current = book(),
      basis = baseline(current, p.draft(), target);
    const data = requestDraft();
    error.set("");
    await p.job.run(
      () => s.go.generateDesign(data, request),
      (response, minimized) => {
        if (response.error || !response.body) return response.error || "ai.invalid";
        const change = { candidate: response, candidateBasis: basis, candidateRule: request.rule };
        if (minimized) {
          // Keep any changes made to the form during generation. Only stage the
          // new proposal; it cannot replace an approved or manually edited draft.
          const next = { ...current, [target]: { ...current[target], ...change } };
          p.setDraft({ ...p.draft(), design: JSON.stringify(next) });
        } else {
          comparing.set(!!request.rule);
          patch(change);
        }
        return "";
      },
      (key) => error.set(key),
    );
  }
  function discardProposal() {
    patch({ candidate: undefined, candidateBasis: undefined, candidateRule: undefined });
  }
  const revisions = computed(() => {
    const proposed = part().candidate?.body;
    if (!proposed || !part().body || kind() === "ui" || part().candidateRule || stale()) return [];
    return (s.go.changedRules(part().body, proposed) || []).filter(
      (id) => s.go.mergeRule(part().body, proposed, id) !== part().body,
    );
  });
  function adoptRule(id: string) {
    const body = s.go.mergeRule(part().body, part().candidate?.body || "", id);
    patch({ body, basis: part().basis || baseline(book(), p.draft(), kind()) });
  }
  function useProposal() {
    const next = part().candidate;
    if (!next?.body || stale() || !canDesign()) return;
    const previous = part();
    if (previous.candidateRule) {
      const body = s.go.mergeRule(previous.body, next.body, previous.candidateRule);
      if (body === previous.body) {
        error.set("flowAI.noChange");
        return;
      }
      patch({
        body,
        basis: previous.basis || baseline(book(), p.draft(), kind()),
        candidate: undefined,
        candidateBasis: undefined,
        candidateRule: undefined,
        instruction: "",
      });
      return;
    }
    const revised = {
      ...previous,
      body: next.body,
      spec: next.spec || "",
      candidate: undefined,
      candidateBasis: undefined,
      candidateRule: undefined,
      basis: previous.approved ? previous.basis : baseline(book(), p.draft(), kind()),
      instruction: "",
    };
    if (kind() === "requirements" && !wide()) showSource.set(true);
    if (kind() === "requirements")
      update({ requirements: revised, questions: next.questions || [], fields: next.fields || [] });
    else update({ [kind()]: revised });
  }
  function approve() {
    if (!validSpec() || !canDesign() || !part().body.trim() || isApproved() || disabled() || part().candidate)
      return;
    patch({
      history: revisionsOf(part()),
      restoredFrom: undefined,
      undo: undefined,
      requirementsVersion: kind() === "requirements" ? undefined : book().requirements.version,
      approved: part().body,
      approvedSpec: part().spec,
      version: part().version + 1,
      basis: baseline(book(), p.draft(), kind()),
    });
  }
  function restore() {
    const selected = restoring();
    if (!selected || disabled() || part().candidate || part().undo) return;
    const { body, spec } = part();
    patch({ body: selected.body, spec: selected.spec, restoredFrom: selected.version, undo: { body, spec } });
    restoring.set(null);
    showHistory.set(false);
  }
  function undo() {
    const before = part().undo;
    if (!before || disabled()) return;
    patch({ body: before.body, spec: before.spec, restoredFrom: undefined, undo: undefined });
  }
  const names: Record<string, keyof draft> = {
    title: "headline",
    project: "project",
    module: "module",
    owner: "owner",
    days: "days",
    plan: "plan",
  };
  function available(field: suggestedField) {
    const name = names[field.name || ""];
    if (!name || p.draft()[name] || !field.quote || !p.draft().text?.includes(field.quote)) return false;
    if (name === "module")
      return !!p.draft().project && s.go.suggestions(p.draft().project || "")?.includes(field.value || "");
    return true;
  }
  function apply(field: suggestedField) {
    if (!available(field)) return;
    const key = names[field.name || ""];
    update({ fields: book().fields.filter((v) => v.name !== field.name) }, { [key]: field.value });
  }
  clearCopiedLabel(copied, () => copied.set(false));
  async function copy() {
    try {
      await Clipboard.writeText(delivery(book(), p.draft()));
      copied.set(true);
    } catch {
      error.set("studio.copyFailed");
    }
  }
  const label = (id: string) => (
    <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("studio." + id)}</Text>
  );
  function area(id: string, value: () => string, change: (text: string) => void, height: number) {
    return (
      <Input
        testID={"studio-" + id}
        multiline
        scrollbar
        disabled={busy()}
        accessibilityLabel={t("studio." + id)}
        style={{ height }}
        value={value()}
        placeholder={t(id === "body" ? "studio.bodySummary" : "studio." + id + "Hint")}
        onChange={({ value }) => change(value)}
      />
    );
  }
  function sourcePanel() {
    return (
      <View class="gap-3" style={{ padding: s.phone() ? 14 : 20, backgroundColor: c().canvas }}>
        {label("source")}
        <Text style={{ fontSize: 14, color: c().text, lineHeight: 21 }}>
          {p.draft().text || t("editor.emptyText")}
        </Text>
        <If when={book().original !== p.draft().text}>
          <Note s={s} text={t("studio.original") + "\n" + book().original} />
        </If>
        <Button
          style={actionStyle(s)}
          testID="studio-context-toggle"
          variant="outline"
          text={t("studio.context")}
          onPress={() => contextOpen.set(!contextOpen())}
        />
        <If when={contextOpen()}>
          {area(
            "context",
            () => book().context,
            (context) => update({ context }),
            116,
          )}
        </If>
        <If when={kind() === "requirements"}>
          <View class="flex-row items-center gap-2">
            <Text class="flex-1" style={{ fontSize: 13, color: c().text }}>
              {t("studio.directory")}
            </Text>
            <Switch
              testID="studio-directory"
              checked={includeDirectory()}
              disabled={!!pending()}
              accessibilityLabel={t("studio.directory")}
              onChange={({ checked }) => includeDirectory.set(checked)}
            />
          </View>
          <If when={book().fields.length > 0}>
            {label("suggestions")}
            <Each of={book().fields} key="index">
              {(item) => (
                <View class="gap-1">
                  <Text style={{ color: c().text, fontSize: 13 }}>
                    {t(item().name === "title" ? "studio.titleField" : "studio." + item().name) +
                      " · " +
                      item().value}
                  </Text>
                  <Note s={s} text={"“" + item().quote + "”"} />
                  <Button
                    style={actionStyle(s)}
                    testID={"accept-" + item().name}
                    disabled={!available(item()) || busy()}
                    variant="tinted"
                    text={t("studio.apply")}
                    onPress={() => apply(item())}
                  />
                </View>
              )}
            </Each>
          </If>
          <If when={book().questions.length || book().answers}>
            {label("answers")}
            <Each of={book().questions} key="index">
              {(q) => <Text style={{ color: c().text, fontSize: 13 }}>{q()}</Text>}
            </Each>
            {area(
              "answers",
              () => book().answers,
              (answers) => update({ answers }),
              96,
            )}
          </If>
        </If>
      </View>
    );
  }
  function disclosure() {
    return (
      <View class="rounded-lg p-3 gap-2" style={{ backgroundColor: c().tint }}>
        {label("send")}
        <If when={!!pending()?.rule}>
          <Note s={s} text={t("flowAI.only", { rule: pending()?.rule || "" })} />
        </If>
        <If when={busy()}>
          <Note s={s} text={t("studio.generating")} />
        </If>
        <Note s={s} text={(config().model || "") + " · " + (config().endpoint || "")} />
        <Note s={s} text={t("studio.privacy") + (pending()?.directory ? " " + t("studio.names") : "")} />
        <Button
          style={actionStyle(s)}
          testID="studio-payload"
          variant="secondary"
          text={t("studio.inspect")}
          onPress={() => inspecting.set(!inspecting())}
        />
        <If when={inspecting()}>
          <Text style={{ color: c().text, fontSize: 12 }}>{payload()}</Text>
        </If>
      </View>
    );
  }
  function sendBar() {
    return (
      <ActionFooter
        s={s}
        inline={!s.phone()}
        secondary={{ id: "studio-cancel", text: t("common.cancel"), press: back }}
        primary={
          busy()
            ? { id: "studio-minimize", text: t("flowAI.minimize"), press: () => p.job.minimize(kind()) }
            : {
                id: "studio-send",
                text: t(error() ? "studio.retry" : "studio.send"),
                press: generate,
              }
        }
      />
    );
  }
  const exportAction = (): Action => ({
    id: "studio-copy",
    text: t(copied() ? "studio.copied" : "studio.export"),
    press: copy,
  });
  const assistAction = (): Action =>
    config().enabled
      ? { id: "studio-prepare", text: t(part().body ? "studio.revise" : "studio.generate"), press: prepare }
      : {
          id: "studio-config",
          text: t(part().body ? "studio.configure" : "studio.configureAI"),
          press: () => s.aiSetup.set(true),
        };
  const nextAction = (): Action =>
    next()
      ? {
          id: "studio-next",
          text: t("studioFlow.next", { stage: t("studio." + (next() || "requirements")) }),
          press: () => select(next() || "requirements"),
        }
      : exportAction();
  // On mobile, the next decision stays in reach even while reading a long document.
  // A separate disclosure page precedes the send action, never behind scrolled content.
  const decision = computed<{ primary: Action; secondary?: Action }>(() => {
    if (!canDesign())
      return {
        primary: {
          id: "to-requirements",
          text: t("studio.requirements"),
          press: () => select("requirements"),
        },
      };
    if (part().candidate)
      return {
        secondary: {
          id: "studio-reject",
          text: t("studio.discard"),
          press: discardProposal,
        },
        primary: { id: "studio-adopt", text: t("studio.adopt"), disabled: stale(), press: useProposal },
      };
    if (!part().body.trim()) return { primary: assistAction() };
    return {
      secondary: assistAction(),
      primary: isApproved()
        ? nextAction()
        : { id: "studio-confirm", text: t("studio.confirm"), disabled: !validSpec(), press: approve },
    };
  });
  function sectionPanel() {
    return (
      <View class="gap-3" style={{ padding: s.phone() ? 14 : 20 }}>
        <View class="flex-row items-center gap-2">
          <Text class="flex-1" style={{ fontSize: 16, fontWeight: 600, color: c().text }}>
            {t("studio." + kind())}
          </Text>
          <If when={!!part().approved}>
            <Button
              style={actionStyle(s)}
              testID="studio-history"
              variant="outline"
              disabled={disabled()}
              text={t("studioFlow.history") + " · v" + part().version}
              onPress={() => showHistory.set(true)}
            />
          </If>
          <View class="rounded-lg px-2 py-1" style={{ backgroundColor: c().tint }}>
            <Text style={{ color: status(kind()) === "review" ? c().warn : c().accent, fontSize: 12 }}>
              {t(status(kind()) === "proposal" ? "flowAI.proposal" : "studio." + status(kind()))}
            </Text>
          </View>
        </View>
        <If when={!canDesign()}>
          <Note s={s} text={t("ai.baseline")} />
          <If when={!s.phone()}>
            <Button
              style={actionStyle(s)}
              testID="to-requirements"
              variant="tinted"
              text={t("studio.requirements")}
              onPress={() => select("requirements")}
            />
          </If>
        </If>
        <If when={!!changed()}>
          <Note s={s} text={t("studio.changed") + " · " + changed()} />
        </If>
        <If when={part().candidate?.body}>
          <View class="gap-3 rounded-xl p-3" style={{ backgroundColor: c().tint }}>
            <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>
              {part().candidateRule
                ? t("flowAI.only", { rule: part().candidateRule || "" })
                : t("studio.proposed")}
            </Text>
            <If when={stale()}>
              <Text role="alert" testID="studio-stale-proposal" style={{ color: c().warn, fontSize: 13 }}>
                {t("flowAI.stale")}
              </Text>
            </If>
            <If when={!!changes().length}>
              <Button
                testID="studio-compare"
                variant="outline"
                style={actionStyle(s)}
                text={t(comparing() ? "compose.hide" : "compose.changes")}
                onPress={() => comparing.set(!comparing())}
              />
              <If when={comparing()}>
                <Each of={changes()} key="index">
                  {(line, i) => (
                    <Text
                      testID={"studio-delta-" + i()}
                      style={{
                        color: line().kind === "remove" ? c().warn : c().accent,
                        fontSize: 14,
                        lineHeight: 21,
                      }}
                    >
                      {(line().kind === "remove" ? "− " : "+ ") + line().text}
                    </Text>
                  )}
                </Each>
              </If>
            </If>
            <Button
              testID="studio-read-proposal"
              variant="outline"
              style={{ ...actionStyle(s), alignSelf: "flex-start" }}
              text={t("compose.readCandidate")}
              onPress={() => {
                Keyboard.dismiss();
                reading.set("proposal");
              }}
            />
            <Text
              style={{ fontSize: 14, lineHeight: 21, color: c().text, numberOfLines: s.phone() ? 8 : 14 }}
            >
              {part().candidate?.body}
            </Text>
            <If when={!!part().candidate?.spec}>
              <DesignPreview s={s} spec={part().candidate?.spec || ""} />
            </If>
            <View class="flex-row flex-wrap gap-2">
              <Each of={revisions()} key="index">
                {(id) => (
                  <Button
                    style={actionStyle(s)}
                    testID={"studio-merge-" + id()}
                    variant="outline"
                    text={t("studio.mergeRule") + " " + id()}
                    onPress={() => adoptRule(id())}
                  />
                )}
              </Each>
              <If when={!s.phone()}>
                <Button
                  style={actionStyle(s)}
                  testID="studio-adopt"
                  variant="primary"
                  text={t("studio.adopt")}
                  disabled={stale() || !canDesign()}
                  onPress={useProposal}
                />
                <Button
                  style={actionStyle(s)}
                  testID="studio-reject"
                  variant="secondary"
                  text={t("studio.discard")}
                  onPress={discardProposal}
                />
              </If>
            </View>
          </View>
        </If>
        <If when={!!part().undo}>
          <View class="gap-2 rounded-lg p-3" style={{ backgroundColor: c().tint }}>
            <Note s={s} text={t("studioFlow.restored", { version: part().restoredFrom || 0 })} />
            <Button
              style={actionStyle(s)}
              testID="studio-undo"
              disabled={disabled()}
              variant="outline"
              text={t("advice.undo")}
              onPress={undo}
            />
          </View>
        </If>
        <HelpNote s={s} id="studio-body" summary={t("studio.body")} detail={t("studio.bodyHint")} />
        {area(
          "body",
          () => part().body,
          (body) => patch({ body }),
          s.phone() ? 156 : 228,
        )}
        <If when={!!part().body.trim() && !pending()}>
          <Button
            testID="studio-read"
            variant="secondary"
            style={{ ...actionStyle(s), alignSelf: "flex-start" }}
            text={t("compose.read")}
            onPress={() => {
              Keyboard.dismiss();
              reading.set("body");
            }}
          />
        </If>
        <If when={kind() === "ui" && !part().candidate}>
          <Button
            style={actionStyle(s)}
            testID="studio-edit-preview"
            variant="outline"
            text={t("studio.spec")}
            onPress={() => editingSpec.set(!editingSpec())}
          />
          <If when={editingSpec()}>
            {area(
              "spec",
              () => part().spec,
              (spec) => patch({ spec }),
              150,
            )}
          </If>
        </If>
        <If when={!!part().spec && validSpec()}>
          <DesignPreview s={s} spec={part().spec} />
        </If>
        <If when={!validSpec()}>
          <Note s={s} text={t("designPreview.invalid")} />
        </If>
        <If when={!part().candidate && !pending()}>
          <If when={!!config().enabled}>
            <If when={!!rules().length}>
              <Text style={{ color: c().muted, fontSize: 13 }}>{t("flowAI.scope")}</Text>
              <If
                when={rules().length <= 4}
                else={
                  <Select
                    testID="studio-rule"
                    searchable
                    accessibilityLabel={t("flowAI.scope")}
                    style={{ width: "100%", minHeight: 44 }}
                    value={selectedRule() || "all"}
                    options={["all", ...rules()].map((value) => ({
                      value,
                      label: value === "all" ? t("flowAI.all") : value,
                    }))}
                    onChange={({ value }) => rule.set(value === "all" ? "" : value)}
                  />
                }
              >
                <View class="flex-row flex-wrap gap-2">
                  <Each of={["all", ...rules()]} key="index">
                    {(id) => (
                      <Button
                        testID={"studio-rule-" + id()}
                        variant={(selectedRule() || "all") === id() ? "tinted" : "outline"}
                        style={actionStyle(s)}
                        text={id() === "all" ? t("flowAI.all") : id()}
                        onPress={() => rule.set(id() === "all" ? "" : id())}
                      />
                    )}
                  </Each>
                </View>
              </If>
            </If>
            {area(
              "instruction",
              () => part().instruction,
              (instruction) => patch({ instruction }),
              64,
            )}
          </If>
          <If when={!s.phone()}>
            <View class="flex-row flex-wrap gap-2">
              <If
                when={!!config().enabled}
                else={
                  <Button
                    style={actionStyle(s)}
                    testID="studio-config"
                    variant="tinted"
                    text={t("studio.configureAI")}
                    onPress={() => s.aiSetup.set(true)}
                  />
                }
              >
                <Button
                  style={actionStyle(s)}
                  testID="studio-prepare"
                  variant="tinted"
                  disabled={!canDesign()}
                  text={t(part().body ? "studio.revise" : "studio.generate")}
                  onPress={prepare}
                />
              </If>
              <Button
                style={actionStyle(s)}
                testID="studio-confirm"
                variant="primary"
                disabled={!validSpec() || !canDesign() || !part().body.trim() || isApproved()}
                text={t(isApproved() ? "studio.confirmed" : "studio.confirm")}
                onPress={approve}
              />
            </View>
          </If>
        </If>
        <If when={pending() && !s.phone()}>
          {disclosure()}
          {sendBar()}
        </If>
        <If when={s.phone()}>
          <Note s={s} text={t(canPlan() ? "studioFlow.planHint" : "studio.saveHint")} />
          <If when={!!book().requirements.approved && decision().primary.id !== "studio-copy"}>
            <ActionFooter s={s} inline primary={{ ...exportAction(), variant: "outline" }} />
          </If>
        </If>
        <If when={!!error() && !s.phone()}>
          <Text style={{ fontSize: 13, color: c().warn }}>{t(error())}</Text>
        </If>
      </View>
    );
  }
  const inspecting = signal(false);
  const payload = () => (pending() ? s.go.designPayload(requestDraft(), pending()!) : "");
  const layout = () => (
    <View class="flex-1">
      <PanelHeader
        s={s}
        title={t("studio.title")}
        onClose={back}
        backID={s.phone() ? "studio-back" : undefined}
        saveID="studio-save"
        saveText={t("common.save")}
        onSave={s.phone() && !pending() ? p.save : undefined}
        disabled={busy()}
      />
      <If
        when={pending() && s.phone()}
        else={
          <View class="flex-1">
            <View
              class="gap-2"
              style={{
                paddingHorizontal: s.phone() ? 12 : 20,
                paddingVertical: 10,
                borderBottomWidth: 1,
                borderColor: c().line,
                backgroundColor: c().surface,
              }}
            >
              <View class="flex-row gap-1">
                <Each of={sections.slice()} key="index">
                  {(key) => (
                    <Stage
                      class="flex-1 min-w-0 items-center justify-center gap-1 rounded-lg active:opacity-70"
                      testID={"studio-" + key()}
                      selected={kind() === key()}
                      disabled={busy()}
                      onPress={() => select(key())}
                      accessibilityLabel={
                        t("studio." + key()) +
                        " · " +
                        t(status(key()) === "proposal" ? "flowAI.proposal" : "studio." + status(key()))
                      }
                      style={{ minHeight: 54, backgroundColor: kind() === key() ? c().tint : c().canvas }}
                    >
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          color: kind() === key() ? c().accent : c().text,
                        }}
                      >
                        {t("studio." + key())}
                      </Text>
                      <Text
                        testID={"studio-status-" + key()}
                        style={{
                          fontSize: 11,
                          color:
                            status(key()) === "review"
                              ? c().warn
                              : status(key()) === "confirmed"
                                ? c().accent
                                : c().muted,
                        }}
                      >
                        {t(
                          status(key()) === "review"
                            ? "studioFlow.recheck"
                            : status(key()) === "empty"
                              ? "studioFlow.empty"
                              : status(key()) === "proposal"
                                ? "flowAI.proposal"
                                : "studio." + status(key()),
                        )}
                      </Text>
                    </Stage>
                  )}
                </Each>
              </View>
              <If
                when={isApproved() || !!p.staged}
                else={
                  <Note
                    s={s}
                    text={t(
                      !canDesign()
                        ? "ai.baseline"
                        : status(kind()) === "review"
                          ? "studioFlow.review"
                          : kind() === "requirements" && !part().body
                            ? "studioFlow.first"
                            : "studioFlow.check",
                    )}
                  />
                }
              >
                <View class="flex-row flex-wrap items-center gap-1">
                  <If
                    when={!s.phone() && !!next() && next() !== kind()}
                    else={
                      <If when={!next() && (!s.phone() || (!canSplit() && !canPlan()))}>
                        <Note s={s} text={t("studioFlow.ready")} />
                      </If>
                    }
                  >
                    <Button
                      style={actionStyle(s)}
                      testID="studio-next"
                      variant="tinted"
                      disabled={disabled()}
                      text={t("studioFlow.next", { stage: t("studio." + (next() || "requirements")) })}
                      onPress={() => select(next() || "requirements")}
                    />
                  </If>
                  <If when={canSplit()}>
                    <Button
                      style={actionStyle(s)}
                      testID="studio-split"
                      variant="outline"
                      disabled={disabled()}
                      text={p.staged ? t("studioFlow.staged", { count: p.staged }) : t("studioFlow.split")}
                      onPress={() => {
                        stop();
                        s.splitPage.set(isApproved() ? kind() : "raw");
                      }}
                    />
                  </If>
                  <If when={canPlan()}>
                    <Button
                      style={actionStyle(s)}
                      testID="studio-plan"
                      variant="outline"
                      disabled={disabled()}
                      text={t("studioFlow.plan")}
                      onPress={() => {
                        stop();
                        s.planning.set(true);
                      }}
                    />
                  </If>
                </View>
              </If>
            </View>
            <If
              when={wide()}
              else={
                <Scroll class="flex-1">
                  <View style={{ paddingHorizontal: 12, paddingTop: 8 }}>
                    <Button
                      style={actionStyle(s)}
                      variant={showSource() ? "tinted" : "secondary"}
                      testID="studio-source"
                      text={t("studio.source")}
                      onPress={() => showSource.set(!showSource())}
                    />
                  </View>
                  <If when={showSource()}>{sourcePanel()}</If>
                  {sectionPanel()}
                </Scroll>
              }
            >
              <View class="flex-1 flex-row">
                <Scroll
                  style={{
                    width: 272,
                    backgroundColor: c().canvas,
                    borderRightWidth: 1,
                    borderColor: c().line,
                  }}
                >
                  <If when={!!part().body && !!part().candidate}>
                    <View class="gap-2 p-4" style={{ backgroundColor: c().surface }}>
                      {label("body")}
                      <Text testID="studio-before" style={{ color: c().text, fontSize: 14, lineHeight: 21 }}>
                        {part().body}
                      </Text>
                    </View>
                  </If>
                  {sourcePanel()}
                </Scroll>
                <Scroll class="flex-1">{sectionPanel()}</Scroll>
              </View>
            </If>
            <If when={!s.phone()}>
              <View
                class="gap-2"
                style={{
                  borderTopWidth: 1,
                  borderColor: c().line,
                  padding: 16,
                  backgroundColor: c().surface,
                }}
              >
                <Note s={s} text={t(canPlan() ? "studioFlow.planHint" : "studio.saveHint")} />
                <View class="flex-row flex-wrap items-center gap-2">
                  <Button
                    style={actionStyle(s)}
                    testID="studio-copy"
                    variant="outline"
                    disabled={!book().requirements.approved}
                    text={t(copied() ? "studio.copied" : "studio.export")}
                    onPress={copy}
                  />
                  <View class="flex-1" />
                  <Button
                    style={actionStyle(s)}
                    testID="studio-back"
                    variant="secondary"
                    text={t("studio.back")}
                    onPress={back}
                  />
                  <Button
                    style={actionStyle(s)}
                    testID="studio-save"
                    variant="primary"
                    disabled={busy()}
                    text={t("common.save")}
                    onPress={p.save}
                  />
                </View>
              </View>
            </If>
          </View>
        }
      >
        <Scroll class="flex-1">
          <View class="p-4">{disclosure()}</View>
        </Scroll>
      </If>
      <If when={s.phone()}>
        <If when={!!error()}>
          <Text role="alert" class="px-4 py-2" style={{ fontSize: 13, color: c().warn }}>
            {t(error())}
          </Text>
        </If>
        <If
          when={!!pending()}
          else={<ActionFooter s={s} secondary={decision().secondary} primary={decision().primary} />}
        >
          {sendBar()}
        </If>
      </If>
    </View>
  );
  const showSource = signal(false);
  if (book().unreadable)
    return (
      <View class="flex-1 gap-3">
        <PanelHeader
          s={s}
          title={t("studio.title")}
          onClose={back}
          backID={s.phone() ? "studio-back" : undefined}
        />
        <View class="p-4 gap-3">
          <Note s={s} text={t("studioFlow.unreadable")} />
          <If when={!s.phone()}>
            <Button style={actionStyle(s)} testID="studio-back" text={t("studio.back")} onPress={back} />
          </If>
        </View>
      </View>
    );
  // Keep this switch on the root view so both branches mount on navigation.
  return (
    <View class="flex-1" style={{ opacity }}>
      <If
        when={showHistory()}
        else={
          <If
            when={s.aiSetup()}
            else={
              <If when={!!reading()} else={layout()}>
                <StudioReader
                  s={s}
                  title={
                    t("studio." + kind()) +
                    " · " +
                    t(reading() === "proposal" ? "compose.readCandidate" : "studio.body")
                  }
                  body={reading() === "proposal" ? part().candidate?.body || "" : part().body}
                  back={back}
                />
              </If>
            }
          >
            <AISettings
              s={s}
              close={() => {
                s.aiSetup.set(false);
                config.set(s.go.aiSettings());
              }}
            />
          </If>
        }
      >
        <StudioHistory
          s={s}
          part={part()}
          section={kind()}
          close={back}
          select={(item) => restoring.set(item)}
          confirming={restoring()}
          apply={restore}
        />
      </If>
    </View>
  );
}
