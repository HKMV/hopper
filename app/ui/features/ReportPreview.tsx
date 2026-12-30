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
import { Button, IconButton, Input, Tabs } from "nsgo/ui";
import type { State } from "../state";

const formats = ["details", "brief", "combined"] as const;
type Format = (typeof formats)[number];
type Drafts = Partial<Record<Format, Draft>>;
type Draft = { source: string; text: string };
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
  brief: () => string;
}) {
  const s = p.s,
    c = s.colors;
  const key = computed(() => `hopper.report.v1.${language()}.${s.span()}.${s.data().reportStart}`);
  const drafts = signal<Drafts>({});
  const hasDraft = computed(() => formats.some((format) => !!drafts()[format]));
  const state = signal<"loading" | "ready" | "saving" | "failed" | "unreadable">("loading");
  const choices = computed(() =>
    formats.filter((format) => format === "details" || p.brief() || drafts()[format]),
  );
  const format = signal<Format>("details");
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
  const text = computed(() => draft()?.text ?? source());
  const stale = () => !!draft() && draft()?.source !== source();
  let sequence = 0;
  function close() {
    open.set(false);
    editing.set(false);
    confirming.set(false);
    feedback.set("");
  }
  effect(() => {
    const id = key();
    const token = ++sequence;
    close();
    drafts.set({});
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
            if (entry !== undefined && (typeof entry?.source !== "string" || typeof entry.text !== "string"))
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
  function changeFormat(next: Format) {
    editing.set(false);
    feedback.set("");
    format.set(next);
  }
  function show() {
    changeFormat(p.brief() || drafts().combined ? "combined" : drafts().brief ? "brief" : "details");
    open.set(true);
  }
  function save(value?: Draft) {
    const token = ++sequence;
    feedback.set("");
    drafts.set({ ...drafts(), [format()]: value });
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
  async function copy() {
    const value = text();
    try {
      await Clipboard.writeText(value);
      if (value === text() && open()) feedback.set("studio.copied");
    } catch {
      if (value === text() && open()) feedback.set("report.copyError");
    }
  }
  const insets = safeAreaInsets();
  const desktop = ["windows", "macos", "linux"].includes(platform.os);
  const top = () => insets().top + (s.phone() && desktop ? 48 : 0);
  const available = () => windowSize().height - top() - Math.max(insets().bottom, keyboardFrame().height);
  const padding = () => (s.phone() ? 16 : 22);
  const short = () => available() < 320;
  function back() {
    if (editing() && s.phone()) editing.set(false);
    else close();
    return true;
  }
  const status = () => {
    if (state() === "failed") return "uxedit.localError";
    if (state() === "unreadable") return "uxedit.unavailable";
    if (feedback() === "report.copyError") return feedback();
    if (stale()) return "reportPreview.changed";
    if (state() === "saving") return "reportPreview.saving";
    return draft() ? "reportPreview.saved" : "reportPreview.hint";
  };
  return (
    <If when={open() || !!s.data().count || hasDraft() || state() === "failed" || state() === "unreadable"}>
      <Button
        testID="report-preview"
        style={s.phone() ? { height: 44, borderRadius: 12, flexBasis: 0, flexGrow: 1 } : {}}
        variant="tinted"
        disabled={state() === "loading"}
        text={t(hasDraft() ? "reportPreview.resume" : "reportPreview.open")}
        onPress={show}
      />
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
                      testID="report-preview-reset"
                      text={t("reportPreview.reset")}
                      variant="secondary"
                      onPress={() => confirming.set(true)}
                    />
                  </If>
                  <IconButton
                    testID="report-preview-close"
                    icon="x"
                    size={s.phone() ? 44 : 40}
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
                  <Scroll class="flex-1">
                    <ReportPaper s={s} text={text} header={p.header} />
                  </Scroll>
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
                    onChange={({ value }) => save({ text: value, source: draft()?.source ?? source() })}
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
                      <Button text={t("studio.retry")} variant="outline" onPress={() => save(draft())} />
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
                    press: () => editing.set(!editing()),
                  }}
                  primary={{
                    id: "report-preview-copy",
                    text: t(feedback() === "studio.copied" ? feedback() : "reportPreview.copy"),
                    disabled: !text().trim(),
                    press: copy,
                  }}
                />
              </View>
            </View>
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
function ReportPaper(p: { s: State; text: () => string; header: () => string }) {
  const s = p.s,
    c = s.colors;
  const heading = computed(() => p.header().split("\n"));
  const paragraphs = computed(() => {
    const blocks = (p.text() || t("reportPreview.empty")).split("\n\n");
    if (blocks[0] === p.header()) blocks.shift();
    return blocks;
  });
  return (
    <View testID="report-preview-text" style={{ padding: s.phone() ? 16 : 26 }}>
      <If when={p.text() === p.header() || p.text().startsWith(p.header() + "\n\n")}>
        <View class="gap-1 pb-4" style={{ borderBottomWidth: 1, borderColor: c().line }}>
          <Text
            role="header"
            testID="report-paper-title"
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
            testID="report-paper-stats"
            style={{ color: c().muted, fontSize: 13, lineHeight: 20, fontWeight: 500 }}
          >
            {heading()[1]}
          </Text>
        </View>
      </If>
      <Each of={paragraphs()} key="index">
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
                      : paragraphs()[i() - 1]?.endsWith("：")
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
              testID={"report-paper-group-" + i()}
              style={{ color: c().accent, fontSize: 17, lineHeight: 24, fontWeight: 600, marginTop: 18 }}
            >
              {paragraph()}
            </Text>
          </If>
        )}
      </Each>
    </View>
  );
}
