import { clearCopiedLabel } from "../../shared/copyFeedback";
import { Clipboard, computed, signal, Scroll, Text, View, type YNode } from "nsgo";
import { Select } from "nsgo/ui";
import { IconButton } from "../../shared/Tooltip";
import { t } from "nsgo/i18n";
import type { State } from "../../state/workspace";
import { ActionFooter } from "../../shared/ActionFooter";
import { PanelHeader } from "../../shared/PanelHeader";

// Keep markdown and code fences intact when copying. Navigation only affects
// the focused section, never the candidate or the editable document.
function paragraphs(body: string) {
  const sections: string[] = [];
  let lines: string[] = [];
  let fence = "";
  function flush() {
    if (lines.length) sections.push(lines.join("\n"));
    lines = [];
  }
  for (const line of body.split(/\r?\n/)) {
    const marker = line.trim().match(/^(`{3,}|~{3,})/)?.[1];
    if (fence) {
      lines.push(line);
      if (marker && marker.startsWith(fence) && marker === line.trim()) fence = "";
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    if (/^(?:#{1,6}\s|R\d+\b)/.test(line)) flush();
    if (marker) fence = marker;
    lines.push(line);
  }
  flush();
  return sections;
}

export function StudioReader(p: { s: State; title: string; body: string; back: () => void }) {
  const s = p.s,
    c = s.colors;
  const sections = paragraphs(p.body);
  const entries = sections.map((section, index) => ({
    value: String(index),
    label: `${index + 1} · ${section
      .split("\n")[0]
      .replace(/^#+\s*/, "")
      .slice(0, 44)}`,
  }));
  const current = signal(0),
    copied = signal("");
  clearCopiedLabel(
    () => copied() === "section" || copied() === "all",
    () => copied.set(""),
  );
  const section = computed(() => sections[current()] || "");
  let page: YNode | undefined;
  let revision = 0;
  function change(index: number) {
    if (!sections[index] || current() === index) return;
    revision++;
    copied.set("");
    current.set(index);
    page?.scrollTo({ y: 0, animated: false });
  }
  async function copy(all: boolean) {
    const token = ++revision;
    try {
      await Clipboard.writeText(all ? p.body : section());
      if (token === revision) copied.set(all ? "all" : "section");
    } catch {
      if (token === revision) copied.set("failed");
    }
  }
  return (
    <View class="flex-1" style={{ backgroundColor: c().surface }}>
      <PanelHeader s={s} title={p.title} backID="studio-reader-back" onClose={p.back} />
      <View class="flex-1 self-center" style={{ width: "100%", maxWidth: 740 }}>
        <If when={sections.length > 1}>
          <View class="flex-row gap-1 items-center p-2">
            <IconButton
              s={s}
              testID="reader-prev"
              icon="chevron-left"
              iconSize={18}
              size={44}
              disabled={!current()}
              accessibilityLabel={t("uxedit.prev")}
              onPress={() => change(current() - 1)}
            />
            <View class="flex-1 min-w-0">
              <Select
                testID="reader-directory"
                searchable
                accessibilityLabel={t("compose.contents")}
                style={{ width: "100%", minHeight: 44 }}
                value={String(current())}
                options={entries}
                onChange={({ value }) => change(Number(value))}
              />
            </View>
            <IconButton
              s={s}
              testID="reader-next"
              icon="chevron-right"
              iconSize={18}
              size={44}
              disabled={current() + 1 >= sections.length}
              accessibilityLabel={t("uxedit.next")}
              onPress={() => change(current() + 1)}
            />
          </View>
        </If>
        <Scroll
          class="flex-1"
          ref={(node) => {
            page = node;
          }}
        >
          <View class="gap-3" style={{ padding: s.phone() ? 16 : 24 }}>
            <If when={sections.length > 1}>
              <Text style={{ fontSize: 13, color: c().muted }}>
                {t("compose.paragraph", { number: current() + 1 }) + " / " + sections.length}
              </Text>
            </If>
            <Text testID="reader-body" style={{ color: c().text, fontSize: 16, lineHeight: 26 }}>
              {section()}
            </Text>
          </View>
        </Scroll>
        <If when={copied() === "failed"}>
          <Text role="alert" class="px-4" style={{ color: c().warn, fontSize: 13 }}>
            {t("studio.copyFailed")}
          </Text>
        </If>
        <ActionFooter
          s={s}
          equal
          secondary={
            sections.length > 1
              ? {
                  id: "reader-copy-section",
                  text: t(copied() === "section" ? "studio.copied" : "compose.copy"),
                  variant: "tinted",
                  press: () => copy(false),
                }
              : undefined
          }
          primary={{
            id: "reader-copy-all",
            text: t(copied() === "all" ? "studio.copied" : "compose.copyAll"),
            variant: "outline",
            press: () => copy(true),
          }}
        />
      </View>
    </View>
  );
}
