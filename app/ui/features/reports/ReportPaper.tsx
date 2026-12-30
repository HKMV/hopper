import { computed, Scroll, signal, Text, View } from "nsgo";
import { t } from "nsgo/i18n";
import { Select } from "nsgo/ui";
import type { State } from "../../state/workspace";

// Keep one text node per paragraph, even in large annual reports. The plain
// string remains the single source for editing, clipboard and local drafts.
export function ReportPaper(p: { s: State; text: () => string; header: () => string; inline?: boolean }) {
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
