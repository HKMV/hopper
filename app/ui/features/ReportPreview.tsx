import { clearCopiedLabel } from "../shared/copyFeedback";
import { ActionFooter } from "../shared/ActionFooter";
import { PageHeader } from "../shared/PageHeader";
import { ConfirmDialog } from "../shared/ConfirmDialog";
import {
  Clipboard,
  Scroll,
  Text,
  View,
  computed,
  cleanup,
  keymap,
  platform,
  effect,
  keyboardFrame,
  safeAreaInsets,
  signal,
  Storage,
  windowSize,
} from "nsgo";
import { PageDialog } from "../shared/PageDialog";
import { language, t } from "nsgo/i18n";
import { BackHandler } from "nsgo/mobile";
import { ReportExport } from "./ReportExport";
import { Button, IconButton, Input, Select, Tabs } from "nsgo/ui";
import type { State } from "../state";
import { actionStyle } from "../shared/controls";

const formats = ["details", "brief", "combined"] as const;
type Format = (typeof formats)[number];
type Drafts = Partial<Record<Format, Draft>> & { preferred?: Format };
type Draft = { source: string; text: string; snapshot?: string };
// Serialize edits across unmounts (tab change or switching to the compact shell).
// Keep a failed write in memory so reopening the report can recover it and retry.
const pending = new Map<string, Drafts>();
let writes = Promise.resolve();
function persist(key: string, value: Drafts) {
  pending.set(key, value);
  const job = writes.then(async () => {
    if (pending.get(key) !== value) return;
    if (formats.some((format) => value[format])) await Storage.setItem(key, JSON.stringify(value));
    else await Storage.removeItem(key);
    if (pending.get(key) === value) pending.delete(key);
  });
  writes = job.catch(() => {});
  return job;
}

export function ReportPreview(p: {
  s: State;
  header: () => string;
  details: () => string;
  raw: () => string;
  snapshot: () => string;
  brief: () => string;
  group: () => string;
  changeGroup: (group: string) => void;
}) {
  const s = p.s,
    c = s.colors;
  const baseKey = computed(() => `hopper.report.v1.${language()}.${s.span()}.${s.data().reportStart}`);
  const groupKey = (by: string) => baseKey() + (by === "owner" ? "" : "." + by);
  const key = computed(() => groupKey(p.group()));
  const otherDraft = signal(false);
  const drafts = signal<Drafts>({});
  const hasDraft = computed(() => formats.some((format) => !!drafts()[format]));
  const state = signal<"loading" | "ready" | "saving" | "failed" | "unreadable">("loading");
  const choices = computed(() =>
    formats.filter((format) => format === "details" || p.brief() || drafts()[format]),
  );
  const choice = signal<Format | null>(null);
  const format = computed<Format>(() => {
    const preferred = choice() || drafts().preferred;
    if (preferred && choices().includes(preferred)) return preferred;
    if (drafts().combined) return "combined";
    if (drafts().details) return "details";
    if (drafts().brief) return "brief";
    return p.brief() ? "combined" : "details";
  });
  const comparing = signal(false),
    tools = signal(false),
    rawCopied = signal(false);
  const draft = computed(() => drafts()[format()]);
  const source = computed(() => {
    if (format() === "brief") return p.brief();
    const intro = format() === "combined" ? p.brief() : p.header();
    return `${intro}\n\n${p.details()}`;
  });
  const open = signal(false),
    editing = signal(false),
    confirming = signal(false);
  const feedback = signal("");
  clearCopiedLabel(
    () => feedback() === "studio.copied",
    () => feedback.set(""),
  );
  clearCopiedLabel(rawCopied, () => rawCopied.set(false));
  const text = computed(() => draft()?.text ?? source());
  // A draft keeps its original tasks through subsequent edits. Legacy drafts
  // have no snapshot, so they must be reviewed before creating a workbook.
  const snapshot = computed(() => (draft() ? draft()?.snapshot || "" : p.snapshot()));
  const stale = computed(() => !!draft() && (draft()?.source !== source() || snapshot() !== p.snapshot()));
  const wide = () =>
    !s.phone() && s.availableWidth() >= 850 && windowSize().height >= 600 && (!!s.data().count || hasDraft());
  const delta = computed(() =>
    s.go.reportChanges(
      snapshot(),
      p.snapshot(),
      comparing() ? draft()?.source || "" : "",
      comparing() ? text() : "",
      comparing() ? source() : "",
    ),
  );
  const deltaText = () =>
    delta().known
      ? t("reportSafe.delta", {
          added: delta().added,
          removed: delta().removed,
          updated: delta().updated,
          days: delta().days,
        })
      : t("reportSafe.legacy");
  const missingSummary = () => format() !== "details" && !p.brief();
  function updateDraft(value: string) {
    if (missingSummary()) return;
    save({ text: value, source: source(), snapshot: p.snapshot() });
    comparing.set(false);
  }
  type Approval = { kind: "copy" | "export" | "approve"; run: () => void };
  const approval = signal<Approval | null>(null);
  function request(kind: Approval["kind"], run: () => void) {
    if (!stale()) return run();
    const scope = key(),
      current = source(),
      saved = draft(),
      tasks = p.snapshot();
    approval.set({
      kind,
      run: () => {
        approval.set(null);
        if (key() === scope && source() === current && saved === draft() && tasks === p.snapshot()) run();
      },
    });
  }
  function approvalDialog() {
    const kind = () => approval()?.kind || "copy";
    return (
      <If when={!!approval()}>
        <ConfirmDialog
          s={s}
          id="report-stale-dialog"
          title={t(kind() === "approve" ? "reportSafe.approve" : "reportSafe.stale")}
          description={deltaText() + "\n" + t("reportSafe." + kind() + "Hint")}
          cancelID="report-stale-cancel"
          cancel={() => approval.set(null)}
          confirmID="report-stale-accept"
          confirmText={t(kind() === "approve" ? "reportSafe.approveAction" : "reportSafe." + kind())}
          confirm={() => approval()?.run()}
        />
      </If>
    );
  }
  let sequence = 0;
  function close() {
    approval.set(null);
    open.set(false);
    editing.set(false);
    confirming.set(false);
    comparing.set(false);
    feedback.set("");
  }
  effect(() => {
    const id = key();
    const token = ++sequence;
    close();
    drafts.set({});
    choice.set(null);
    rawCopied.set(false);
    otherDraft.set(false);
    state.set("loading");
    async function restore() {
      try {
        await writes;
        if (token !== sequence) return;
        if (pending.has(id)) {
          drafts.set(pending.get(id) || {});
          state.set("failed");
          return;
        }
        const raw = await Storage.getItem(id);
        if (token !== sequence) return;
        if (raw !== null) {
          const saved = JSON.parse(raw) as Drafts;
          if (!saved || !formats.some((format) => saved[format])) throw new Error();
          for (const format of formats) {
            const entry = saved[format];
            if (
              entry !== undefined &&
              (typeof entry?.source !== "string" ||
                typeof entry.text !== "string" ||
                (entry.snapshot !== undefined && typeof entry.snapshot !== "string"))
            )
              throw new Error();
          }
          drafts.set(saved);
        }
        state.set("ready");
      } catch {
        if (token === sequence) state.set("unreadable");
      }
    }
    void restore();
    return () => {
      sequence++;
    };
  });
  effect(() => {
    if (s.page() !== "home") close();
  });
  // Keep the grouping control reachable if the last completed task is reopened
  // while the selected grouping has no draft but another one still does.
  effect(() => {
    const id = key();
    if (s.data().count || hasDraft()) return;
    const others = ["owner", "project", "module"].map(groupKey).filter((key) => key !== id);
    let active = true;
    Promise.all(others.map(async (key) => pending.has(key) || !!(await Storage.getItem(key))))
      .then((found) => {
        if (active) otherDraft.set(found.some(Boolean));
      })
      .catch(() => {
        if (active) otherDraft.set(true);
      });
    return () => {
      active = false;
    };
  });
  function changeFormat(next: Format) {
    editing.set(false);
    feedback.set("");
    comparing.set(false);
    choice.set(next);
    if (hasDraft() && state() !== "unreadable") save(draft());
  }
  function show() {
    feedback.set("");
    open.set(true);
  }
  function save(value?: Draft) {
    const token = ++sequence;
    feedback.set("");
    drafts.set({ ...drafts(), preferred: format(), [format()]: value });
    state.set("saving");
    persist(key(), drafts()).then(
      () => {
        if (token === sequence) state.set("ready");
      },
      () => {
        if (token === sequence) state.set("failed");
      },
    );
  }
  async function copy(raw = false) {
    const value = raw ? p.raw() : text();
    const id = key();
    try {
      await Clipboard.writeText(value);
      if (id !== key()) return;
      rawCopied.set(raw);
      feedback.set(value === text() && !raw ? "studio.copied" : "");
    } catch {
      if (id === key()) feedback.set("report.copyError");
    }
  }
  const insets = safeAreaInsets();
  const desktop = ["windows", "macos", "linux"].includes(platform.os);
  const top = () => insets().top + (s.phone() && desktop ? 48 : 0);
  const available = () => windowSize().height - top() - Math.max(insets().bottom, keyboardFrame().height);
  const padding = () => (s.phone() ? 16 : 22);
  const short = () => available() < 320;
  function back() {
    if (comparing()) comparing.set(false);
    else if (editing() && s.phone()) editing.set(false);
    else close();
    return true;
  }
  const status = () => {
    if (state() === "failed") return "uxedit.localError";
    if (state() === "unreadable") return "uxedit.unavailable";
    if (feedback() === "report.copyError") return feedback();
    if (stale()) return "reportSafe.changed";
    if (state() === "saving") return "reportPreview.saving";
    return draft() ? "reportPreview.saved" : "reportPreview.hint";
  };
  return (
    <If
      when={
        open() ||
        !!s.data().count ||
        hasDraft() ||
        otherDraft() ||
        state() === "failed" ||
        state() === "unreadable"
      }
    >
      <View class={wide() ? "flex-row gap-4 items-start" : "gap-2"}>
        <If when={wide()}>
          <View
            testID="report-inline"
            class="flex-1 min-w-0 rounded-lg"
            style={{
              height: Math.min(
                440,
                windowSize().height - 320,
                Math.max(tools() ? 372 : 220, 100 + 24 * text().split("\n").length),
              ),
              borderWidth: 1,
              borderColor: c().line,
            }}
          >
            <ReportPaper inline s={s} text={text} header={p.header} />
          </View>
        </If>
        <View
          testID="report-actions"
          class="gap-2"
          style={wide() ? { width: 352, backgroundColor: c().rail, padding: 12, borderRadius: 12 } : {}}
        >
          <View class={s.phone() || wide() ? "gap-2" : "flex-row flex-wrap gap-3 items-center"}>
            <View class="flex-row items-center gap-2">
              <Select
                testID="report-group"
                style={{ width: s.phone() ? 146 : 172, minHeight: 44 }}
                accessibilityLabel={t("reportNext.group")}
                value={p.group()}
                options={["owner", "project", "module"].map((value) => ({
                  value,
                  label: t("reportNext." + value),
                }))}
                onChange={({ value }) => p.changeGroup(value)}
              />
              <Text style={{ fontSize: 13, color: c().muted }}>{t("reportPreview." + format())}</Text>
            </View>
            <If when={!!s.data().count || hasDraft() || state() === "failed" || state() === "unreadable"}>
              <View style={s.phone() ? {} : { flexGrow: 1 }}>
                <ActionFooter
                  s={s}
                  inline
                  equal
                  secondary={{
                    id: "report-preview",
                    text: t(hasDraft() ? "reportPreview.resume" : "reportPreview.open"),
                    disabled: state() === "loading",
                    press: show,
                  }}
                  primary={{
                    id: "report-copy-final",
                    text: t(feedback() === "studio.copied" ? feedback() : "reportPreview.copy"),
                    disabled: state() === "loading" || state() === "unreadable" || !text().trim(),
                    press: () => request("copy", () => copy()),
                  }}
                />
              </View>
            </If>
          </View>
          <If
            when={
              stale() || state() === "unreadable" || state() === "failed" || feedback() === "report.copyError"
            }
          >
            <Text style={{ fontSize: 13, color: c().warn }}>{t(status())}</Text>
            <If when={stale()}>
              <Text testID="report-change-summary" style={{ fontSize: 13, lineHeight: 18, color: c().text }}>
                {deltaText()}
              </Text>
            </If>
          </If>
          <If when={!!s.data().count || hasDraft()}>
            <View class="flex-row flex-wrap items-center gap-2">
              <Button
                testID="report-tools"
                variant="secondary"
                style={actionStyle(s)}
                text={t(tools() ? "reportNext.hide" : "reportNext.tools")}
                onPress={() => tools.set(!tools())}
              />
              <If when={s.data().count}>
                <Button
                  testID="copy"
                  variant="outline"
                  style={actionStyle(s)}
                  text={t(rawCopied() ? "studio.copied" : "reportNext.raw")}
                  onPress={() => copy(true)}
                />
              </If>
            </View>
            <If when={tools()}>
              <ReportExport
                s={s}
                text={text}
                group={p.group}
                snapshot={snapshot}
                request={(write) => request("export", write)}
                disabled={state() === "loading" || state() === "unreadable"}
              />
            </If>
          </If>
        </View>
      </View>
      <If when={!open()}>{approvalDialog()}</If>
      <If when={open()}>
        <PageDialog
          s={s}
          id="report-preview-dialog"
          title={t("reportPreview.title")}
          width={750}
          height={720}
          close={back}
        >
          <View class="flex-1">
            <ReportBack s={s} onBack={back} />
            <If
              when={s.phone()}
              else={
                <View
                  class="flex-row items-center gap-2"
                  style={{
                    paddingHorizontal: padding(),
                    minHeight: short() ? 44 : s.phone() ? 54 : 64,
                    borderBottomWidth: 1,
                    borderColor: c().line,
                  }}
                >
                  <Text
                    role="header"
                    class="flex-1"
                    style={{ fontSize: s.phone() ? 17 : 19, fontWeight: 700, color: c().text }}
                  >
                    {t("reportPreview.title")}
                  </Text>
                  <If when={!!draft()}>
                    <Button
                      style={actionStyle(s)}
                      testID="report-preview-reset"
                      text={t("reportPreview.reset")}
                      variant="secondary"
                      onPress={() => confirming.set(true)}
                    />
                  </If>
                  <IconButton
                    testID="report-preview-close"
                    icon="x"
                    size={actionStyle(s).height}
                    accessibilityLabel={t("preferences.close")}
                    onPress={close}
                  />
                </View>
              }
            >
              <PageHeader
                s={s}
                title={t("reportPreview.title")}
                backID="report-preview-close"
                back={back}
                action={
                  draft()
                    ? {
                        id: "report-preview-reset",
                        text: t("reportPreview.reset"),
                        press: () => confirming.set(true),
                      }
                    : undefined
                }
              />
            </If>
            <View class="flex-1">
              <If when={choices().length > 1 && !(short() && editing())}>
                <View style={{ paddingHorizontal: padding(), paddingTop: 10 }}>
                  <Tabs
                    variant="segmented"
                    tabStyle={{ minHeight: 44, minWidth: 44 }}
                    size={s.phone() ? "small" : "default"}
                    value={format()}
                    accessibilityLabel={t("reportPreview.title")}
                    options={choices().map((value) => ({
                      value,
                      label: t("reportPreview." + value),
                      testID: "report-format-" + value,
                    }))}
                    onChange={({ value }) => changeFormat(value as Format)}
                  />
                </View>
              </If>
              <If
                when={editing()}
                else={
                  <View class="flex-1">
                    <If when={stale()}>
                      <Button
                        testID="report-review-changes"
                        variant="tinted"
                        style={actionStyle(s)}
                        text={t(comparing() ? "reportNext.return" : "reportNext.changes")}
                        onPress={() => comparing.set(!comparing())}
                      />
                    </If>
                    <If
                      when={comparing() && stale()}
                      else={<ReportPaper s={s} text={text} header={p.header} />}
                    >
                      <Scroll class="flex-1">
                        <View class="p-4 gap-2">
                          <Text
                            testID="report-delta"
                            style={{ fontSize: 14, lineHeight: 21, color: c().text }}
                          >
                            {deltaText()}
                          </Text>
                          <If
                            when={missingSummary()}
                            else={
                              <If
                                when={delta().canMerge}
                                else={
                                  <View class="gap-2">
                                    <Text style={{ fontSize: 13, lineHeight: 19, color: c().warn }}>
                                      {t("reportSafe.conflict")}
                                    </Text>
                                    <Button
                                      testID="report-approve"
                                      style={actionStyle(s)}
                                      variant="outline"
                                      text={t("reportSafe.approve")}
                                      onPress={() => request("approve", () => updateDraft(text()))}
                                    />
                                  </View>
                                }
                              >
                                <Button
                                  testID="report-merge"
                                  style={actionStyle(s)}
                                  variant="tinted"
                                  text={t("reportSafe.merge")}
                                  onPress={() => updateDraft(delta().merged || "")}
                                />
                              </If>
                            }
                          >
                            <Text style={{ fontSize: 13, lineHeight: 19, color: c().warn }}>
                              {t("reportSafe.summary")}
                            </Text>
                          </If>
                          <Each
                            of={(s.go.compareDesign(draft()?.source || "", source()) || []).filter(
                              (line) => line.kind !== "same",
                            )}
                            key="index"
                          >
                            {(line) => (
                              <Text
                                style={{
                                  padding: 10,
                                  fontSize: 14,
                                  lineHeight: 21,
                                  color: line().kind === "add" ? c().accent : c().warn,
                                  backgroundColor: line().kind === "add" ? c().tint : c().amberTint,
                                }}
                              >
                                {(line().kind === "add" ? "+ " : "− ") + line().text}
                              </Text>
                            )}
                          </Each>
                        </View>
                      </Scroll>
                    </If>
                  </View>
                }
              >
                <View class="flex-1 min-h-0" style={{ padding: short() ? 4 : padding() }}>
                  <Input
                    testID="report-preview-input"
                    multiline
                    scrollbar
                    accessibilityLabel={t("reportPreview.title")}
                    placeholder={t("reportPreview.empty")}
                    value={text()}
                    style={{ flexGrow: 1, flexBasis: 0 }}
                    onChange={({ value }) =>
                      save({ text: value, source: draft()?.source ?? source(), snapshot: snapshot() })
                    }
                  />
                </View>
              </If>
              <View
                class="gap-2"
                style={{
                  paddingHorizontal: padding(),
                  paddingVertical: short() ? 2 : 12,
                  borderTopWidth: 1,
                  borderColor: c().line,
                  backgroundColor: c().rail,
                }}
              >
                <If
                  when={
                    !short() ||
                    state() === "failed" ||
                    state() === "unreadable" ||
                    feedback() === "report.copyError"
                  }
                >
                  <View class="flex-row items-center gap-2">
                    <Text
                      class="flex-1"
                      testID="report-preview-status"
                      style={{
                        fontSize: 13,
                        lineHeight: 18,
                        color:
                          stale() ||
                          state() === "failed" ||
                          state() === "unreadable" ||
                          feedback() === "report.copyError"
                            ? c().warn
                            : c().muted,
                      }}
                    >
                      {t(status())}
                    </Text>
                    <If when={state() === "failed"}>
                      <Button
                        style={actionStyle(s)}
                        text={t("studio.retry")}
                        variant="outline"
                        onPress={() => save(draft())}
                      />
                    </If>
                  </View>
                </If>
                <ActionFooter
                  s={s}
                  inline
                  secondary={{
                    id: "report-preview-edit",
                    disabled: state() === "unreadable",
                    variant: "outline",
                    text: t(editing() ? "reportPreview.open" : "reportPreview.edit"),
                    press: () => {
                      comparing.set(false);
                      editing.set(!editing());
                    },
                  }}
                  primary={{
                    id: "report-preview-copy",
                    text: t(feedback() === "studio.copied" ? feedback() : "reportPreview.copy"),
                    disabled: !text().trim(),
                    press: () => request("copy", () => copy()),
                  }}
                />
              </View>
            </View>
            {approvalDialog()}
            <If when={confirming()}>
              <ConfirmDialog
                s={s}
                id="report-preview-discard"
                title={t("reportPreview.reset")}
                description={t("reportPreview.confirm")}
                cancelID="report-preview-cancel"
                cancel={() => confirming.set(false)}
                confirmID="report-preview-confirm"
                confirmText={t("reportPreview.reset")}
                confirm={() => {
                  confirming.set(false);
                  editing.set(false);
                  save();
                  comparing.set(false);
                  if (!p.brief()) changeFormat("details");
                }}
              />
            </If>
          </View>
        </PageDialog>
      </If>
    </If>
  );
}

// Register inside the modal. An editor back should reveal the preview without
// dismissing the native dialog or interfering with the confirmation above it.
function ReportBack({ s, onBack }: { s: State; onBack: () => boolean }) {
  s.panelOpen.set(true);
  cleanup(() => s.panelOpen.set(false));
  keymap.bind("escape", onBack);
  cleanup(BackHandler.onBackPress(onBack, { ignoreEscape: true }));
  return <View />;
}

// Keep one text node per paragraph, even in large annual reports. The plain
// string remains the single source for editing, clipboard and local drafts.
function ReportPaper(p: { s: State; text: () => string; header: () => string; inline?: boolean }) {
  const id = (name: string) => (p.inline ? "inline-" : "") + name;
  const s = p.s,
    c = s.colors;
  const heading = computed(() => p.header().split("\n"));
  const paragraphs = computed(() => {
    const blocks = (p.text() || t("reportPreview.empty")).split("\n\n");
    if (blocks[0] === p.header()) blocks.shift();
    return blocks;
  });
  const section = signal("");
  const contents = computed(() =>
    paragraphs().flatMap((block, index) =>
      block.endsWith("：") && !block.includes("\n")
        ? [{ value: String(index), label: block.slice(0, -1) }]
        : [],
    ),
  );
  const visible = computed(() => {
    const index = contents().findIndex((x) => x.value === section());
    if (index < 0) return paragraphs();
    return paragraphs().slice(Number(section()), Number(contents()[index + 1]?.value ?? paragraphs().length));
  });
  let body: import("nsgo").YNode | undefined;
  return (
    <View class="flex-1">
      <If when={contents().length > 1}>
        <View class="px-4 pt-2">
          <Select
            testID={id("report-contents")}
            searchable
            style={{ width: "100%", minHeight: 44 }}
            accessibilityLabel={t("reportNext.sections")}
            value={section() || "all"}
            options={[{ value: "all", label: t("reportNext.all") }, ...contents()]}
            onChange={({ value }) => {
              section.set(value === "all" ? "" : value);
              body?.scrollTo({ y: 0, animated: false });
            }}
          />
        </View>
      </If>
      <Scroll
        class="flex-1"
        ref={(node) => {
          body = node;
        }}
      >
        <View testID={id("report-preview-text")} style={{ padding: s.phone() ? 16 : 26 }}>
          <If when={p.text() === p.header() || p.text().startsWith(p.header() + "\n\n")}>
            <View class="gap-1 pb-4" style={{ borderBottomWidth: 1, borderColor: c().line }}>
              <Text
                role="header"
                testID={id("report-paper-title")}
                style={{
                  color: c().text,
                  fontSize: s.phone() ? 20 : 24,
                  fontWeight: 700,
                  lineHeight: s.phone() ? 27 : 32,
                }}
              >
                {heading()[0]}
              </Text>
              <Text
                testID={id("report-paper-stats")}
                style={{ color: c().muted, fontSize: 13, lineHeight: 20, fontWeight: 500 }}
              >
                {heading()[1]}
              </Text>
            </View>
          </If>
          <Each of={visible()} key="index">
            {(paragraph, i) => (
              <If
                when={paragraph().endsWith("：") && !paragraph().includes("\n")}
                else={
                  <Text
                    style={{
                      color: c().text,
                      fontSize: 15,
                      lineHeight: 24,
                      marginTop:
                        i() === 0
                          ? p.text().startsWith(p.header() + "\n\n")
                            ? 16
                            : 0
                          : visible()[i() - 1]?.endsWith("：")
                            ? 6
                            : 14,
                    }}
                  >
                    {paragraph()}
                  </Text>
                }
              >
                <Text
                  role="header"
                  testID={id("report-paper-group-" + i())}
                  style={{ color: c().accent, fontSize: 17, lineHeight: 24, fontWeight: 600, marginTop: 18 }}
                >
                  {paragraph()}
                </Text>
              </If>
            )}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}
