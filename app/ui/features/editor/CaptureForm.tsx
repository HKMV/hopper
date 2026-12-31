import { cleanup, Clipboard, computed, effect, Scroll, signal, Text, View } from "nsgo";
import { t } from "nsgo/i18n";
import { Button, Icon, Input } from "nsgo/ui";
import { CapturePanel } from "hopper/panel";
import type { draft } from "hopper/native";
import type { State } from "../../state/workspace";
import { IconButton } from "../../shared/Tooltip";
import { keepLocalDraft } from "./localDrafts";

type Field = "text" | "headline" | "source" | "sourcePerson" | "project" | "module" | "owner" | "plan" | "days";

// This form has its own draft even when the main window is editing a task.
export function CaptureForm({ s }: { s: State }) {
  const c = s.colors;
  const original = s.go.edit(0);
  let mounted = true;
  cleanup(() => { mounted = false; });
  const task = signal<draft>(original);
  const busy = signal(false), confirming = signal(false), more = signal(false), error = signal("");
  const touched = signal(false);
  const disabled = computed(() => busy() || s.dataBusy() || !!s.data().failed);
  effect(() => {
    const r = s.go.captureRequest();
    if (r.active && !touched()) {
      task.set({ ...original, text: r.text || "", source: r.source || "" });
      error.set("");
    }
  });
  function change(key: Field, value: string) {
    if (busy()) return;
    if (!touched()) {
      s.go.protectCapture();
      touched.set(true);
    }
    task.set({ ...task(), [key]: value });
    error.set("");
  }
  async function paste() {
    try {
      const value = (await Clipboard.readText()).trim();
      if (!mounted || busy() || task().text || confirming()) return;
      if (value) change("text", value);
      else error.set("capture.empty");
    } catch {
      if (mounted) error.set("capture.denied");
    }
  }
  function cancel() {
    if (busy()) return;
    if (confirming()) confirming.set(false);
    else if (touched()) confirming.set(true);
    else s.go.finishCapture();
  }
  async function save(local = false) {
    if (busy() || (!local && (disabled() || confirming()))) return;
    if (!local && !task().text?.trim()) {
      error.set("editor.emptyText");
      return;
    }
    busy.set(true);
    try {
      if (local) await keepLocalDraft(-1, { original, task: task(), rows: [] });
      else {
        const result = await s.go.save(task(), 0);
        if (result.error) {
          if (result.error === "editor.invalidDays" || result.error === "editor.invalidDate") more.set(true);
          error.set(result.error);
          return;
        }
      }
      s.revision.update((n) => n + 1);
      s.go.finishCapture();
    } catch {
      error.set(local ? "uxedit.localError" : "storage.writeError");
    } finally {
      busy.set(false);
    }
  }
  function field(key: Field, label: string, hint: string) {
    return (
      <View class="flex-1 min-w-0 gap-1">
        <Text style={{ fontWeight: 600, color: c().muted, fontSize: 13 }}>{t("editor." + label)}</Text>
        <Input
          testID={key}
          accessibilityLabel={t("editor." + label)}
          value={task()[key] || ""}
          readonly={busy()}
          placeholder={t(hint)}
          style={{ height: 36 }}
          onChange={({ value }) => change(key, value)}
        />
      </View>
    );
  }
  return (
    <CapturePanel onCancel={cancel} onSave={() => save()}>
      <View
        class="flex-1"
        style={{
          backgroundColor: c().surface,
          borderColor: c().dark ? "#52636D" : "#AABDC1",
          borderWidth: 1,
          borderRadius: 16,
          overflow: "hidden",
        }}
      >
        <View class="flex-row items-center px-4" style={{ height: 48, borderBottomWidth: 1, borderColor: c().line }}>
          <View class="flex-1 flex-row items-center gap-2" desktop={{ windowDrag: true }} style={{ height: 46 }}>
            <Icon name={s.logo()} size={22} />
            <Text role="header" style={{ fontSize: 16, fontWeight: 700, color: c().text }}>{t("capture.title")}</Text>
          </View>
          <IconButton s={s} testID="cancel" icon="x" size={32} accessibilityLabel={t("common.cancel")} onPress={cancel} />
        </View>
        <If when={confirming()} else={
          <Scroll class="flex-1" contentStyle={{ paddingHorizontal: 20, paddingVertical: 12, gap: 12 }}>
            <View class="gap-1">
              <View class="flex-row items-center gap-2" style={{ minHeight: 28 }}>
                <Text style={{ fontSize: 13, color: c().text, fontWeight: 600 }}>{t("editor.requirement")}</Text>
                <View class="flex-1" />
                <If when={!task().text}>
                  <Button testID="paste" size="small" variant="tinted" text={t("capture.paste")} onPress={paste} />
                </If>
              </View>
              <Input
                testID="text"
                multiline
                scrollbar
                autoFocus
                accessibilityLabel={t("editor.requirement")}
                style={{ height: more() ? 88 : 144 }}
                value={task().text || ""}
                placeholder={t("editor.sourceHint")}
                readonly={busy()}
                invalid={error() === "editor.emptyText"}
                onChange={({ value }) => change("text", value)}
              />
              <If when={!task().text && !touched()}>
                <Text testID="capture-status" style={{ color: c().muted, fontSize: 12 }}>{t("capture.retry")}</Text>
              </If>
            </View>
            <View class="flex-row gap-3">
              {field("headline", "headline", "compose.firstLine")}
              {field("project", "project", "editor.projectHint")}
            </View>
            <View class="flex-row gap-3">
              {field("source", "sourceApp", "editor.appHint")}
              {field("sourcePerson", "sourcePerson", "editor.personHint")}
            </View>
            <If when={more()}>
              <View class="flex-row gap-3">
                {field("module", "module", "editor.moduleHint")}
                {field("owner", "owner", "editor.ownerHint")}
                {field("plan", "planDate", "capture.date")}
                {field("days", "effort", "editor.estimate")}
              </View>
            </If>
          </Scroll>
        }>
          <View class="flex-1 justify-center gap-3 px-5">
            <Text role="header" style={{ fontSize: 20, fontWeight: 700, color: c().text }}>{t("uxedit.unsaved")}</Text>
            <Text style={{ color: c().muted, fontSize: 14 }}>{t("capture.draftHint")}</Text>
          </View>
        </If>
        <If when={!!error() || s.data().failed}>
          <Text role="alert" class="px-5 pb-2" style={{ color: c().warn, fontSize: 13 }}>{t(error() || "storage.error")}</Text>
        </If>
        <View class="flex-row items-center px-4 gap-2" style={{ height: 62, backgroundColor: c().rail, borderTopWidth: 1, borderColor: c().line }}>
          <If when={confirming()} else={
            <>
              <Button testID="capture-more" variant="ghost" icon={more() ? "chevron-up" : "chevron-down"}
                text={t(more() ? "capture.less" : "capture.more")} onPress={() => more.set(!more())} />
              <View class="flex-1" />
              <Button testID="capture-cancel" variant="outline" text={t("common.cancel")} onPress={cancel} />
              <Button testID="save" variant="primary" text={t("capture.save")} disabled={disabled()} onPress={() => save()} />
            </>
          }>
            <Button testID="draft-discard" variant="danger" text={t("uxedit.discard")} disabled={busy()} onPress={() => { if (!busy()) s.go.finishCapture(); }} />
            <View class="flex-1" />
            <Button testID="draft-continue" variant="outline" text={t("uxedit.resume")} onPress={cancel} />
            <Button testID="draft-keep" variant="primary" text={t("uxedit.leave")} disabled={busy()} onPress={() => save(true)} />
          </If>
        </View>
      </View>
    </CapturePanel>
  );
}
