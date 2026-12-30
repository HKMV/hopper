import { computed, openUrl, platform, signal, Text, View } from "nsgo";
import { FileDialog } from "nsgo/desktop";
import { Button } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { State } from "../../state/workspace";
import { HelpNote, Note } from "../../shared/Typography";
import { sharedRowAction } from "../../shared/ActionFooter";
import { actionStyle } from "../../shared/controls";

export function ReportExport(p: {
  s: State;
  text: () => string;
  group: () => string;
  snapshot: () => string;
  request: (write: () => void) => void;
  disabled: boolean;
}) {
  const s = p.s;
  const status = signal("");
  const busy = signal("");
  const identity = computed(() =>
    [s.span(), s.data().reportStart, p.group(), p.text(), p.snapshot()].join("/"),
  );
  let previous = "";
  async function write(extension: string) {
    if (busy() || p.disabled || !p.text().trim()) return;
    busy.set(extension);
    status.set("");
    previous = identity();
    const desktop = ["windows", "macos", "linux"].includes(platform.os);
    const span = s.span(),
      start = s.data().reportStart || "";
    const by = p.group(),
      snapshot = p.snapshot(),
      text = p.text();
    const label = (key: string) => t("reportNext." + key);
    const name = `Hopper-${["week", "month", "year"][span]}-${start}.${extension}`;
    try {
      const path = desktop
        ? await FileDialog.saveFile({
            title: label("export"),
            fileName: name,
            filters: [{ name: extension === "md" ? "Markdown" : "Excel", extensions: [extension] }],
          })
        : "";
      if (path === null || identity() !== previous) return;
      const result = await s.go.exportReport({
        span,
        start,
        text,
        snapshot,
        by,
        path,
        extension,
        missing: t("task.other"),
        summary: label("summary"),
        details: label("detail"),
        overview: label("overview"),
        final: label("final"),
        taskList: label("list"),
        week: t("reportNext.week", { number: "{n}" }),
        summaryLabels: [t("editor." + by), label("count"), label("hoursTotal"), label("daysTotal")],
        detailLabels: ["index", "task", "hours", "days", "period", "date", "note"].map(label),
      });
      if (result.error || (result.url && !(await openUrl(result.url)))) status.set("reportNext.failed");
      else status.set(desktop ? "reportNext.saved" : "reportNext.download");
    } catch {
      status.set("reportNext.failed");
    } finally {
      busy.set("");
    }
  }
  return (
    <View class="gap-2">
      <Text style={{ fontSize: 14, fontWeight: 600, color: s.colors().text }}>{t("reportNext.export")}</Text>
      <If when={!!p.snapshot()} else={<Note s={s} text={t("reportSafe.legacy")} />}>
        <HelpNote
          s={s}
          id="report-export"
          summary={t("reportNext.exportSummary")}
          detail={t("reportNext.exportHint")}
        />
      </If>
      <View class="flex-row gap-2">
        <Each of={["md", "xlsx"]} key="index">
          {(ext) => (
            <Button
              testID={"report-export-" + ext()}
              style={s.phone() ? sharedRowAction : actionStyle(s)}
              variant="outline"
              busy={busy() === ext()}
              disabled={p.disabled || !!busy() || !p.text().trim() || (ext() === "xlsx" && !p.snapshot())}
              text={ext() === "md" ? "Markdown" : "Excel"}
              onPress={() => p.request(() => write(ext()))}
            />
          )}
        </Each>
      </View>
      <If when={!!status() && previous === identity()}>
        <Text
          testID="report-export-status"
          style={{
            fontSize: 13,
            color: status() === "reportNext.failed" ? s.colors().warn : s.colors().accent,
          }}
        >
          {t(status())}
        </Text>
      </If>
    </View>
  );
}
