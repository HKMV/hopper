import { clearCopiedLabel } from "../shared/copyFeedback";
import { Clipboard, cleanup, computed, Keyboard, platform, signal, Scroll, Text, View } from "nsgo";
import { Button as Stage } from "nsgo/base";
import { fadeOnChange } from "../shared/motion";
import { StudioReader } from "./StudioReader";
import { StudioHistory } from "./StudioHistory";
import { Button, Input, Switch } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { draft, requestData, suggestedField } from "hopper/native";
import type { State } from "../state";
import { ActionFooter, type Action } from "../shared/ActionFooter";
import { PanelHeader } from "../shared/PanelHeader";
import { Note } from "../shared/Typography";
import { AISettings } from "./AISettings";
import { DesignPreview } from "./DesignPreview";
import {
  revisionsOf,
  type Revision,
  reviewedRules,
  baseline,
  confirmed,
  delivery,
  readBook,
  sections,
  type Book,
  type Part,
  type Section,
} from "./design";

export function Studio(p: {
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
    busy = signal(false);
  const pending = signal<requestData | null>(null);
  const wide = () => !s.phone() && kind() !== "ui";
  const baseReady = () => confirmed(book(), p.draft(), "requirements");
  const canDesign = () => kind() === "requirements" || baseReady();
  const isApproved = () => confirmed(book(), p.draft(), kind());
  const status = (key: Section) => {
    const doc = book()[key];
    if (key !== "requirements" && doc.approved && !baseReady()) return "review";
    if (confirmed(book(), p.draft(), key)) return "confirmed";
    if (doc.basis && doc.basis !== baseline(book(), p.draft(), key)) return "review";
    return doc.body || doc.candidate ? "draft" : "empty";
  };
  const next = computed(() => {
    if (!baseReady()) return "requirements";
    return (
      sections.find((key) => status(key) === "review") ||
      sections.find((key) => !confirmed(book(), p.draft(), key))
    );
  });
  const canSplit = () => !p.draft().parentID && !p.draft().finished && (isApproved() || !!p.staged);
  const canPlan = () => !p.draft().container && !p.draft().finished && !p.staged && isApproved();
  const disabled = () => busy() || !!pending();
  let sequence = 0;
  function stop() {
    sequence++;
    if (busy()) s.go.cancelAI();
    busy.set(false);
    pending.set(null);
  }
  cleanup(stop);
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
    const token = ++sequence;
    busy.set(true);
    error.set("");
    try {
      const response = await s.go.generateDesign(requestDraft(), request);
      if (sequence !== token) return;
      if (response.error || !response.body) {
        error.set(response.error || "ai.invalid");
        return;
      }
      patch({ candidate: response });
      pending.set(null);
    } catch {
      if (sequence === token) error.set("ai.connection");
    } finally {
      if (sequence === token) busy.set(false);
    }
  }
  const revisions = computed(() => {
    const proposed = part().candidate?.body;
    if (!proposed || !part().body || kind() === "ui") return [];
    return (s.go.changedRules(part().body, proposed) || []).filter(
      (id) => s.go.mergeRule(part().body, proposed, id) !== part().body,
    );
  });
  function adoptRule(id: string) {
    const body = s.go.mergeRule(part().body, part().candidate?.body || "", id);
    patch({ body });
  }
  function useProposal() {
    const next = part().candidate;
    if (!next?.body) return;
    const previous = part();
    const revised = {
      ...previous,
      body: next.body,
      spec: next.spec || "",
      candidate: undefined,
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
        placeholder={t("studio." + id + "Hint")}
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
          testID="studio-context-toggle"
          variant="outline"
          size="small"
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
                    testID={"accept-" + item().name}
                    disabled={!available(item()) || busy()}
                    variant="tinted"
                    size="small"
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
        <Note s={s} text={(config().model || "") + " · " + (config().endpoint || "")} />
        <Note s={s} text={t("studio.privacy") + (pending()?.directory ? " " + t("studio.names") : "")} />
        <Button
          testID="studio-payload"
          size={s.phone() ? "default" : "small"}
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
        primary={{
          id: "studio-send",
          text: t(busy() ? "studio.generating" : error() ? "studio.retry" : "studio.send"),
          disabled: busy(),
          press: generate,
        }}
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
          press: () => patch({ candidate: undefined }),
        },
        primary: { id: "studio-adopt", text: t("studio.adopt"), press: useProposal },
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
              testID="studio-history"
              variant="outline"
              size="small"
              disabled={disabled()}
              text={t("studioFlow.history") + " · v" + part().version}
              onPress={() => showHistory.set(true)}
            />
          </If>
          <View class="rounded-lg px-2 py-1" style={{ backgroundColor: c().tint }}>
            <Text style={{ color: status(kind()) === "review" ? c().warn : c().accent, fontSize: 12 }}>
              {t("studio." + status(kind()))}
            </Text>
          </View>
        </View>
        <If when={!canDesign()}>
          <Note s={s} text={t("ai.baseline")} />
          <If when={!s.phone()}>
            <Button
              testID="to-requirements"
              size="small"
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
            {label("proposed")}
            <Button
              testID="studio-read-proposal"
              size="small"
              variant="outline"
              style={{ minHeight: s.phone() || platform.idiom === "pad" ? 44 : 32, alignSelf: "flex-start" }}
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
                    testID={"studio-merge-" + id()}
                    variant="outline"
                    size="small"
                    text={t("studio.mergeRule") + " " + id()}
                    onPress={() => adoptRule(id())}
                  />
                )}
              </Each>
              <If when={!s.phone()}>
                <Button
                  testID="studio-adopt"
                  variant="primary"
                  text={t("studio.adopt")}
                  onPress={useProposal}
                />
                <Button
                  testID="studio-reject"
                  variant="secondary"
                  text={t("studio.discard")}
                  onPress={() => patch({ candidate: undefined })}
                />
              </If>
            </View>
          </View>
        </If>
        <If when={!!part().undo}>
          <View class="gap-2 rounded-lg p-3" style={{ backgroundColor: c().tint }}>
            <Note s={s} text={t("studioFlow.restored", { version: part().restoredFrom || 0 })} />
            <Button
              testID="studio-undo"
              disabled={disabled()}
              variant="outline"
              size="small"
              text={t("advice.undo")}
              onPress={undo}
            />
          </View>
        </If>
        {area(
          "body",
          () => part().body,
          (body) => patch({ body }),
          s.phone() ? 156 : 228,
        )}
        <If when={!!part().body.trim() && !pending()}>
          <Button
            testID="studio-read"
            size="small"
            variant="secondary"
            style={{ minHeight: s.phone() || platform.idiom === "pad" ? 44 : 32, alignSelf: "flex-start" }}
            text={t("compose.read")}
            onPress={() => {
              Keyboard.dismiss();
              reading.set("body");
            }}
          />
        </If>
        <If when={kind() === "ui" && !part().candidate}>
          <Button
            testID="studio-edit-preview"
            variant="outline"
            size="small"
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
                    testID="studio-config"
                    variant="tinted"
                    text={t("studio.configureAI")}
                    onPress={() => s.aiSetup.set(true)}
                  />
                }
              >
                <Button
                  testID="studio-prepare"
                  variant="tinted"
                  disabled={!canDesign()}
                  text={t(part().body ? "studio.revise" : "studio.generate")}
                  onPress={prepare}
                />
              </If>
              <Button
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
                      accessibilityLabel={t("studio." + key()) + " · " + t("studio." + status(key()))}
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
                      testID="studio-next"
                      size="small"
                      variant="tinted"
                      disabled={disabled()}
                      text={t("studioFlow.next", { stage: t("studio." + (next() || "requirements")) })}
                      onPress={() => select(next() || "requirements")}
                    />
                  </If>
                  <If when={canSplit()}>
                    <Button
                      size={s.phone() ? "default" : "small"}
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
                      size={s.phone() ? "default" : "small"}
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
                      size="small"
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
                    testID="studio-copy"
                    size="small"
                    variant="outline"
                    disabled={!book().requirements.approved}
                    text={t(copied() ? "studio.copied" : "studio.export")}
                    onPress={copy}
                  />
                  <View class="flex-1" />
                  <Button
                    testID="studio-back"
                    size="small"
                    variant="secondary"
                    text={t("studio.back")}
                    onPress={back}
                  />
                  <Button
                    testID="studio-save"
                    size="small"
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
            <Button testID="studio-back" text={t("studio.back")} onPress={back} />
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
