import {
  Clipboard,
  Scroll,
  Text,
  View,
  computed,
  effect,
  keyboardFrame,
  safeAreaInsets,
  signal,
  Storage,
  windowSize,
} from "nsgo";
import { Dialog } from "nsgo/base";
import { language, t } from "nsgo/i18n";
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
            if (
              entry !== undefined &&
              (typeof entry?.source !== "string" || typeof entry.text !== "string")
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
  const available = () =>
    windowSize().height - insets().top - Math.max(insets().bottom, keyboardFrame().height);
  const width = () =>
    Math.min(750, windowSize().width - insets().left - insets().right - (s.phone() ? 16 : 48));
  const height = () => Math.min(720, available() - (s.phone() ? 16 : 48));
  const padding = () => (s.phone() ? 12 : 22);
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
        variant="tinted"
        disabled={state() === "loading"}
        text={t(hasDraft() ? "reportPreview.resume" : "reportPreview.open")}
        onPress={show}
      />
      <If when={open()}>
        <Dialog
          open
          animation={s.reduced() ? "none" : "fade"}
          testID="report-preview-dialog"
          accessibilityLabel={t("reportPreview.title")}
          onOpenChange={({ open }) => {
            if (!open) {
              if (confirming()) confirming.set(false);
              else close();
            }
          }}
          backdropStyle={{ backgroundColor: "#0C222D65" }}
          style={{
            width: width(),
            height: height(),
            marginLeft: insets().left + (windowSize().width - insets().left - insets().right - width()) / 2,
            marginTop: insets().top + (available() - height()) / 2,
            borderRadius: 16,
            overflow: "hidden",
            backgroundColor: c().surface,
          }}
        >
          <View
            class="flex-row items-center gap-2"
            style={{
              paddingHorizontal: padding(),
              minHeight: s.phone() ? 54 : 64,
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
            <If when={!!draft() && !confirming()}>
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
              size={40}
              accessibilityLabel={t("common.close")}
              onPress={close}
            />
          </View>
          <If
            when={confirming()}
            else={
              <View class="flex-1">
                <If when={choices().length > 1}>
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
                  <View class="flex-1 min-h-0" style={{ padding: padding() }}>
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
                    paddingVertical: 10,
                    borderTopWidth: 1,
                    borderColor: c().line,
                    backgroundColor: c().rail,
                  }}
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
                  <View class="flex-row flex-wrap items-center gap-2">
                    <View class="flex-1" />
                    <Button
                      testID="report-preview-edit"
                      disabled={state() === "unreadable"}
                      variant="outline"
                      text={t(editing() ? "reportPreview.open" : "reportPreview.edit")}
                      onPress={() => editing.set(!editing())}
                    />
                    <Button
                      testID="report-preview-copy"
                      variant="primary"
                      text={t(feedback() === "studio.copied" ? feedback() : "reportPreview.copy")}
                      disabled={!text().trim()}
                      onPress={copy}
                    />
                  </View>
                </View>
              </View>
            }
          >
            <Scroll class="flex-1">
              <View class="gap-4" style={{ padding: padding() }}>
                <Text style={{ fontSize: 16, lineHeight: 24, color: c().text }}>
                  {t("reportPreview.confirm")}
                </Text>
                <View class="flex-row gap-2 flex-wrap">
                  <Button
                    testID="report-preview-cancel"
                    text={t("common.cancel")}
                    variant="outline"
                    onPress={() => confirming.set(false)}
                  />
                  <Button
                    testID="report-preview-confirm"
                    text={t("reportPreview.reset")}
                    variant="primary"
                    onPress={() => {
                      confirming.set(false);
                      editing.set(false);
                      save();
                      if (!p.brief()) changeFormat("details");
                    }}
                  />
                </View>
              </View>
            </Scroll>
          </If>
        </Dialog>
      </If>
    </If>
  );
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
