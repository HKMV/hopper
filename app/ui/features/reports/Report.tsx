import { clearCopiedLabel } from "../../shared/copyFeedback";
import { viewPreference } from "../../shared/viewPreference";
import { ActionFooter } from "../../shared/ActionFooter";
import { BackHandler } from "nsgo/mobile";
import { Clipboard, Storage, keymap, cleanup, computed, effect, signal, Text, untracked, View } from "nsgo";
import { Button, Icon } from "nsgo/ui";
import { IconButton } from "../../shared/Tooltip";
import { language as locale, t } from "nsgo/i18n";
import type { Highlight, reportPreview } from "hopper/native";
import type { State } from "../../state/workspace";
import { Heading, HelpNote, Note } from "../../shared/Typography";
import { Cards } from "../../shared/tasks/TaskCards";
import { ReportPreview } from "./ReportPreview";
import { actionStyle } from "../../shared/controls";

export function Report({ s }: { s: State }) {
  const c = s.colors;
  const title = () => t(["report.weekly", "report.monthly", "report.annual"][s.span()]);
  const { current: group, select: changeGroup } = viewPreference(s, "report", ["owner", "project", "module"]);
  const grouped = computed(() => {
    s.revision();
    return s.go.groupReport(s.span(), s.data().reportStart || "", group(), t("task.other"));
  });
  const sourceID = computed(() => grouped().fingerprint);
  const summaryKey = computed(() => `hopper.summary.v1.${locale()}.${s.span()}.${s.data().reportStart}`);
  const archiveNotice = signal("");
  const totals = () => t("report.summary", { count: s.data().count, days: s.data().days });
  const preview = signal<reportPreview | null>(null);
  const items = signal<Highlight[]>([]);
  const busy = signal(false),
    inspecting = signal(false),
    batch = signal(0);
  const error = signal(""),
    copied = signal(""),
    expanded = signal(-1);
  clearCopiedLabel(
    () => copied() === "brief",
    () => copied.set(""),
  );
  const cited = computed(() => new Set(items().flatMap((h) => h.taskIDs || [])).size);
  const tasks = computed(() => (s.data().groups || []).flatMap((g) => g.items || []));
  let sequence = 0;
  function stop() {
    sequence++;
    if (busy()) s.go.cancelAI();
    busy.set(false);
    preview.set(null);
    inspecting.set(false);
    batch.set(0);
    error.set("");
  }
  cleanup(stop);
  function back() {
    if (s.page() !== "home") return false;
    if (inspecting()) inspecting.set(false);
    else if (preview() || error()) stop();
    else if (expanded() >= 0) expanded.set(-1);
    else return false;
    return true;
  }
  // A keymap binding consumes Escape even if its callback returns false.
  // Leave it to the active sheet or dialog while the report is behind it.
  effect(() => {
    if (s.page() === "home" && !s.panelOpen() && (preview() || error() || expanded() >= 0)) {
      return keymap.bind("escape", back);
    }
  });
  cleanup(BackHandler.onBackPress(back, { ignoreEscape: true }));
  // A cached summary is valid only for the exact period, language and completed
  // tasks it describes. Never send an additional request when restoring it.
  effect(() => {
    s.span();
    s.data().reportStart;
    s.revision();
    const key = summaryKey();
    const fingerprint = sourceID();
    untracked(() => {
      stop();
      items.set([]);
      archiveNotice.set("");
      const token = sequence;
      Storage.getItem(key)
        .then((raw) => {
          if (!raw || token !== sequence) return;
          const cached = JSON.parse(raw);
          if (cached.fingerprint !== fingerprint) {
            if (s.data().count) archiveNotice.set("reportNext.archived");
            return;
          }
          const ids = new Set(tasks().map((task) => task.id));
          if (
            !Array.isArray(cached.items) ||
            !cached.items.every(
              (h: Highlight) =>
                typeof h?.text === "string" &&
                Array.isArray(h.taskIDs) &&
                h.taskIDs.length &&
                h.taskIDs.every((id) => ids.has(id)),
            )
          )
            throw new Error();
          items.set(cached.items);
        })
        .catch(() => {
          if (token === sequence) archiveNotice.set("uxedit.unavailable");
        });
      expanded.set(-1);
      copied.set("");
    });
  });
  effect(() => {
    if (s.page() !== "home") untracked(stop);
  });
  function prepare() {
    stop();
    const request = s.go.previewReport(s.span(), s.data().reportStart || "", t("studio.language"));
    if (request.error) error.set(request.error);
    else preview.set(request);
  }
  async function send() {
    const request = preview();
    if (!request || busy()) return;
    const token = ++sequence;
    busy.set(true);
    error.set("");
    inspecting.set(false);
    try {
      const result = await s.go.generateReport(request);
      if (token !== sequence) return;
      if (result.error || !result.highlights?.length) {
        error.set(result.error || "report.invalid");
        if (result.error === "report.changed") preview.set(null);
        return;
      }
      items.set(result.highlights);
      archiveNotice.set("");
      const raw = JSON.stringify({ fingerprint: grouped().fingerprint, items: result.highlights });
      Storage.setItem(summaryKey(), raw).catch(() => {
        if (token === sequence) archiveNotice.set("uxedit.localError");
      });
      expanded.set(-1);
      copied.set("");
      preview.set(null);
    } catch {
      if (token === sequence) error.set("ai.connection");
    } finally {
      if (token === sequence) busy.set(false);
    }
  }
  const header = () => `${title()} · ${s.data().label}\n${totals()}`;
  function summaryText() {
    const lines = items().map(
      (h, i) => `${i + 1}. ${h.text}  ${(h.taskIDs || []).map((id) => "#" + id).join(" ")}`,
    );
    return [header(), "", ...lines].join("\n");
  }
  const briefText = computed(() => (items().length ? summaryText() : ""));
  const detailText = computed(() => (grouped().text || t("report.empty")).trimEnd());
  async function copyBrief() {
    const token = sequence;
    try {
      await Clipboard.writeText(summaryText());
      if (token === sequence) copied.set("brief");
    } catch {
      if (token === sequence) copied.set("failed");
    }
  }
  return (
    <View
      class="gap-3 rounded-xl"
      style={{
        padding: s.phone() ? 12 : 18,
        backgroundColor: c().surface,
        borderColor: c().line,
        borderWidth: 1,
      }}
    >
      <View class="gap-1 min-w-0">
        <Heading s={s} title={title()} />
        <Note s={s} text={s.data().count ? totals() : t("report.empty")} />
      </View>
      <ReportPreview
        s={s}
        header={header}
        details={detailText}
        snapshot={() => grouped().snapshot || ""}
        raw={() => grouped().text || ""}
        brief={briefText}
        group={group}
        changeGroup={changeGroup}
      />
      <If when={!!archiveNotice()}>
        <Note s={s} text={t(archiveNotice())} />
      </If>
      <If when={!!s.data().count && !preview()}>
        <Button
          testID="report-prepare"
          variant="tinted"
          style={{ ...actionStyle(s), alignSelf: s.phone() ? "stretch" : "flex-start" }}
          text={t(items().length ? "report.regenerate" : "report.brief")}
          onPress={prepare}
        />
      </If>
      <If when={!!preview()}>
        <View class="gap-3 p-3 rounded-lg" style={{ backgroundColor: c().rail }}>
          <Text style={{ fontSize: 14, fontWeight: 600, color: c().accent }}>
            {preview()?.model + " · " + preview()?.endpoint}
          </Text>
          <HelpNote
            s={s}
            id="report-privacy"
            summary={t("report.privacySummary")}
            detail={t("report.privacy")}
          />
          <If when={(preview()?.calls || 0) > 1}>
            <Note s={s} text={t("report.batches", { count: preview()?.calls })} />
          </If>
          <If when={!busy()} else={<Note s={s} text={t("studio.generating")} />}>
            <Button
              testID="report-inspect"
              style={{ ...actionStyle(s), alignSelf: s.phone() ? "stretch" : "flex-start" }}
              text={t(inspecting() ? "report.hide" : "studio.inspect")}
              variant="tinted"
              onPress={() => inspecting.set(!inspecting())}
            />
          </If>
          <ActionFooter
            s={s}
            inline
            secondary={{ id: "report-cancel", text: t("common.cancel"), variant: "outline", press: stop }}
            primary={{
              id: "report-send",
              text: t(error() ? "studio.retry" : "studio.send"),
              disabled: busy(),
              press: send,
            }}
          />
          <If when={inspecting()}>
            <If when={(preview()?.payloads?.length || 0) > 1}>
              <View class="flex-row flex-wrap items-center gap-2">
                <IconButton
                  s={s}
                  size={actionStyle(s).height}
                  icon="chevron-left"
                  accessibilityLabel={t("period.previous")}
                  disabled={!batch()}
                  onPress={() => batch.update((n) => n - 1)}
                />
                <Note
                  s={s}
                  text={t("report.batch", { index: batch() + 1, count: preview()?.payloads?.length })}
                />
                <IconButton
                  s={s}
                  size={actionStyle(s).height}
                  icon="chevron-right"
                  accessibilityLabel={t("period.next")}
                  disabled={batch() + 1 >= (preview()?.payloads?.length || 0)}
                  onPress={() => batch.update((n) => n + 1)}
                />
              </View>
            </If>
            <Text testID="report-payload" style={{ fontSize: 12, lineHeight: 18, color: c().text }}>
              {preview()?.payloads?.[batch()]}
            </Text>
          </If>
        </View>
      </If>
      <If when={!!error()}>
        <Text testID="report-error" style={{ fontSize: 14, color: c().warn }}>
          {t(error())}
        </Text>
        <If when={["ai.secret", "ai.disabled", "ai.auth", "ai.endpoint", "ai.connection"].includes(error())}>
          <Button
            style={actionStyle(s)}
            testID="report-setup"
            text={t("studio.configureAI")}
            variant="tinted"
            onPress={() => {
              s.settingsGroup.set("aiTab");
              s.openSettings();
            }}
          />
        </If>
      </If>
      <If when={copied() === "failed"}>
        <Note s={s} text={t("report.copyError")} />
      </If>
      <If when={items().length}>
        <View
          class="flex-row flex-wrap gap-2 items-center pt-3"
          style={{ borderTopWidth: 1, borderColor: c().line }}
        >
          <Icon name="file-text" size={17} color={c().accent} />
          <Text class="flex-1" style={{ color: c().accent, fontSize: 15, fontWeight: 700 }}>
            {t("report.brief")}
          </Text>
          <Button
            style={actionStyle(s)}
            testID="report-copy-brief"
            variant="tinted"
            text={t(copied() === "brief" ? "studio.copied" : "report.copyBrief")}
            onPress={copyBrief}
          />
        </View>
        <Note s={s} text={t("report.review", { used: cited(), total: s.data().count })} />
        <Each of={items()} key="index">
          {(item, i) => (
            <View class="gap-2 pt-3" style={{ borderTopWidth: 1, borderColor: c().line }}>
              <View class="flex-row flex-wrap items-center gap-2">
                <Text
                  testID={"report-point-" + i()}
                  style={{
                    flexBasis: s.phone() ? "100%" : 0,
                    flexGrow: 1,
                    color: c().text,
                    fontSize: 15,
                    lineHeight: 23,
                  }}
                >
                  {item().text}
                </Text>
                <Button
                  style={actionStyle(s)}
                  testID={"report-sources-" + i()}
                  variant="tinted"
                  text={
                    expanded() === i()
                      ? t("report.hide")
                      : t("report.sources", { count: item().taskIDs?.length })
                  }
                  onPress={() => expanded.set(expanded() === i() ? -1 : i())}
                />
              </View>
              <If when={expanded() === i()}>
                <Cards
                  s={s}
                  prefix="report-source-"
                  list={tasks().filter((task) => item().taskIDs?.includes(task.id))}
                />
              </If>
            </View>
          )}
        </Each>
      </If>
    </View>
  );
}
