import { batch, computed, effect, signal, Text, View } from "nsgo";
import { Button as Row } from "nsgo/base";
import { Button, Icon, Input, Spinner, Tabs } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../../state/workspace";
import { actionStyle } from "../../shared/controls";

type Spec = {
  template: "list" | "form" | "detail";
  title: string;
  fields: string[];
  rows: string[][];
  action: string;
};

// While a user edits the JSON, render an invalid draft as a message, never as markup.
function parseSpec(raw: string): Spec | null {
  try {
    const spec: Spec = JSON.parse(raw);
    if (!["list", "form", "detail"].includes(spec.template) || typeof spec.title !== "string" || typeof spec.action !== "string") return null;
    if (!Array.isArray(spec.fields) || !spec.fields.length || spec.fields.length > 6 || !spec.fields.every((v) => typeof v === "string")) return null;
    if (!Array.isArray(spec.rows) || !spec.rows.length || spec.rows.length > 8 || !spec.rows.every((r) =>
      Array.isArray(r) && r.length === spec.fields.length && r.every((v) => typeof v === "string"))) return null;
    return spec;
  } catch {
    return null;
  }
}

export function DesignPreview(p: { s: State; spec: string }) {
  const c = p.s.colors;
  const spec = computed(() => parseSpec(p.spec));
  const size = signal(p.s.phone() ? "phone" : "desktop"), width = signal(0);
  const state = signal("normal"), selected = signal(-1), filter = signal(""), applied = signal("");
  const inputs = signal<string[]>([]), submitted = signal(false);
  const compact = () => size() === "phone";
  const fields = () => spec()?.fields || [];
  const rows = () => spec()?.rows || [];
  const list = () => spec()?.template === "list";
  const form = () => spec()?.template === "form";
  const detail = () => !form() && (!list() || selected() >= 0);
  const blank = () => form() && !inputs().some((value) => value.trim());
  const action = () => spec()?.action || t("designPreview.run");
  const matches = computed(() => {
    const term = applied().trim().toLowerCase();
    return rows().map((row, index) => ({ row, index })).filter(({ row }) =>
      row.some((value) => value.toLowerCase().includes(term)),
    );
  });
  // Keep device choice across revisions. No preview state leaves this component.
  effect(() => {
    inputs.set(spec()?.rows[0] || []);
    state.set("normal");
    selected.set(-1);
    submitted.set(false);
    filter.set("");
    applied.set("");
  });
  function search() {
    applied.set(filter());
  }
  function resetFilter() {
    batch(() => {
      filter.set("");
      applied.set("");
    });
  }
  function show(value: string) {
    state.set(value);
    submitted.set(false);
  }
  function stateOption(value: string) {
    return (
      <Button style={actionStyle(p.s)} testID={"preview-state-" + value} text={t("designPreview." + value)} variant={state() === value ? "tinted" : "outline"} onPress={() => show(value)} />
    );
  }
  const heading = () => ({ color: c().text, fontWeight: 600 as const, fontSize: 14 });
  const caption = () => ({ color: c().muted, fontSize: 12 });
  const divider = () => ({ borderColor: c().line, borderBottomWidth: 1 });
  return (
    <If when={!!spec()} else={<Text style={{ color: c().warn }}>{t("designPreview.invalid")}</Text>}>
      <View class="gap-3 min-w-0" testID="design-preview">
        <View class="flex-row flex-wrap items-center gap-2 rounded-lg p-2" style={{backgroundColor:c().canvas}}>
          <Text style={{ color: c().muted, fontSize: 12 }}>{t("designPreview.sample")}</Text>
          <Tabs
            tabStyle={{ minWidth: 44, height: actionStyle(p.s).height }} variant="segmented" value={size()}
            accessibilityLabel={t("designPreview.device")}
            options={["desktop", "phone"].map((value) => ({ value, label: t("designPreview." + value), testID: "preview-" + value }))}
            onChange={({ value }) => size.set(value)}
          />
        </View>
        <View class="flex-row flex-wrap gap-2">
          {["normal", "loading", "empty", "error", "denied"].map(stateOption)}
        </View>
        <View class="rounded-xl self-center min-w-0" testID="preview-screen"
          onLayout={({ bounds }) => width.set(bounds.size.width)}
          style={{ width: "100%", maxWidth: compact() ? 360 : "100%", backgroundColor: c().surface, borderWidth: 1, borderColor: c().line }}>
          <View class="gap-3 p-3" style={divider()}>
            <If when={list() && detail()}>
              <Button style={actionStyle(p.s)} text={t("designPreview.back")} icon="chevron-left" testID="preview-back" variant="secondary"
                onPress={() => selected.set(-1)} />
            </If>
            <Text style={{ color: c().text, fontSize: 16, fontWeight: 700 }}>{spec()?.title}</Text>
          </View>
          <If when={state() !== "normal"}>
            <View class="items-center justify-center gap-3 p-4" style={{ minHeight: 154 }}>
              <If when={state() === "loading"}><Spinner size={20} tint={c().accent} /></If>
              <Text style={{ ...heading(), textAlign: "center" }}>{t("designPreview.message." + state())}</Text>
              <If when={state() !== "denied"}>
                <Button style={actionStyle(p.s)} testID="preview-recover" variant="secondary" text={t(state() === "error" ? "designPreview.retry" : "designPreview.restore")} onPress={() => show("normal")} />
              </If>
            </View>
          </If>
          <If when={state() === "normal" && list() && !detail()}>
            <View class="gap-2 p-3" style={{ flexDirection: compact() || width() < 420 || (spec()?.action.length || 0) > 12 ? "column" : "row" }}>
              <View class="min-w-0" style={{ flexGrow: 1, flexShrink: 1 }}>
                <Input style={{ height: actionStyle(p.s).height }} testID="preview-filter" value={filter()} placeholder={t("designPreview.search")}
                  accessibilityLabel={t("designPreview.search")} onChange={({ value }) => filter.set(value)} onSubmit={search} />
              </View>
              <Button style={actionStyle(p.s)} testID="preview-action" text={spec()?.action || t("designPreview.run")} variant="primary" onPress={search} />
            </View>
            <Text class="px-3 pb-2" style={caption()}>{t("designPreview.count", { count: matches().length })}</Text>
            <If when={!matches().length}>
              <View class="gap-2 items-center p-4">
                <Text style={caption()}>{t("designPreview.noMatch")}</Text>
                <Button style={actionStyle(p.s)} testID="preview-clear" text={t("designPreview.clear")} variant="tinted" onPress={resetFilter} />
              </View>
            </If>
            <If when={!compact() && matches().length > 0}>
              <View class="flex-row gap-2 px-3 py-2" style={{ backgroundColor: c().canvas, paddingRight: 40 }}>
                <Each of={fields().slice(0, width() < 450 ? 2 : 4)}>
                  {(field) => <Text class="flex-1 min-w-0" style={caption()}>{field()}</Text>}
                </Each>
              </View>
            </If>
            <Each of={matches()} key={(item) => item.index}>
              {(item) => (
                <Row class="flex-row items-center gap-3 px-3 py-3 active:opacity-70" testID={"preview-row-" + item().index}
                  accessibilityLabel={t("designPreview.open", { name: item().row.join(" · ") })} style={{ borderTopWidth: 1, borderColor: c().line }}
                  onPress={() => selected.set(item().index)}>
                  <View class="flex-1 min-w-0 gap-2" style={{ flexDirection: compact() ? "column" : "row" }}>
                    <Each of={item().row.slice(0, compact() ? 3 : width() < 450 ? 2 : 4)}>
                      {(value, i) => (
                        <Text class="min-w-0" style={{
                          color: i() === 0 ? c().accent : c().text, fontSize: 13,
                          fontWeight: i() === 0 ? 600 : 400, flexGrow: 1, flexBasis: compact() ? "auto" : 0,
                        }}>{(compact() && i() ? fields()[i()] + "   " : "") + (value() || "—")}</Text>
                      )}
                    </Each>
                  </View>
                  <Icon name="chevron-right" size={16} color={c().muted} />
                </Row>
              )}
            </Each>
          </If>
          <If when={state() === "normal" && (form() || detail())}>
            <View class="p-3 gap-3">
              <View class="flex-row flex-wrap">
                <Each of={fields()} key="index">
                  {(field, i) => (
                    <View class="gap-1 pb-3 min-w-0" style={{ width: compact() || width() < 390 ? "100%" : "50%", paddingHorizontal: 4 }}>
                      <Text style={caption()}>{field()}</Text>
                      <If when={form()} else={<Text style={heading()}>{rows()[Math.max(0, selected())]?.[i()] || "—"}</Text>}>
                        <Input style={{ height: actionStyle(p.s).height }} testID={"preview-input-" + i()} accessibilityLabel={field()} value={inputs()[i()] || ""}
                          onChange={({ value }) => {
                            const next = inputs().slice();
                            next[i()] = value;
                            inputs.set(next);
                            submitted.set(false);
                          }} />
                      </If>
                    </View>
                  )}
                </Each>
              </View>
              <If when={!list()}>
                <Button style={actionStyle(p.s)} testID="preview-action" variant="primary" text={action()} onPress={() => submitted.set(true)} />
                <If when={submitted()}>
                  <Text testID="preview-feedback" style={{ color: blank() ? c().warn : c().accent, fontSize: 13 }}>{t(blank() ? "designPreview.required" : "designPreview.done")}</Text>
                </If>
              </If>
            </View>
          </If>
        </View>
      </View>
    </If>
  );
}
