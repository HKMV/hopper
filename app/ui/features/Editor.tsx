import { Clipboard, cleanup, keymap, computed, keyboardFrame, signal, Scroll, Text, View } from "nsgo";
import { Button, DatePicker, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";
import { Heading, Note } from "../shared/Typography";

export function Editor({ s }: { s: State }) {
  const c = s.colors,
    draft = signal({ ...s.go.edit(s.selected()), ...s.capture() });
  const projects = s.go.suggestions("") || [];
  const modules = computed(() =>
    draft().project?.trim() ? s.go.suggestions(draft().project || "") || [] : [],
  );
  let mounted = true;
  cleanup(() => {
    mounted = false;
    s.go.editing(false);
    s.capture.set(null);
  });
  function cancel() {
    s.notice.set("");
    s.page.set("home");
  }
  keymap.bind("mod+enter", () => save(!!draft().finished));
  keymap.bind("escape", cancel);
  async function paste() {
    try {
      const text = (await Clipboard.readText()).trim();
      if (!mounted || draft().text) return;
      if (!text) {
        s.notice.set("capture.empty");
        return;
      }
      draft.set({ ...draft(), text });
      s.notice.set("");
    } catch {
      if (mounted) s.notice.set("capture.denied");
    }
  }
  const load = computed(() => s.go.preview(draft().owner || "", draft().plan || "", draft().id));
  function field(
    id: "source" | "text" | "project" | "module" | "owner" | "days",
    name: string,
    hint: string,
  ) {
    return (
      <View class="gap-2">
        <View class="flex-row items-center">
          <View class="flex-1">
            <Note s={s} text={t("editor." + name)} />
          </View>
          <If when={id === "text" && !draft().text}>
            <Button testID="paste" size="small" variant="tinted" text={t("capture.paste")} onPress={paste} />
          </If>
        </View>
        <Input
          testID={id}
          accessibilityLabel={t("editor." + name)}
          multiline={id === "text"}
          value={draft()[id] || ""}
          placeholder={t("editor." + hint)}
          onChange={(e) => {
            draft.set({ ...draft(), [id]: e.value });
            s.notice.set("");
          }}
          style={{ height: id === "text" ? (s.phone() ? 86 : 100) : 42 }}
        />
      </View>
    );
  }
  function choices(id: "project" | "module", values: () => string[]) {
    return (
      <If when={values().length}>
        <View class="flex-row flex-wrap gap-1">
          <Each of={values()}>
            {(value) => (
              <Button
                size="small"
                testID={"suggest-" + id + "-" + value()}
                text={value()}
                variant={draft()[id] === value() ? "tinted" : "outline"}
                onPress={() =>
                  draft.set({
                    ...draft(),
                    [id]: value(),
                    ...(id === "project" && draft().project !== value() ? { module: "" } : {}),
                  })
                }
              />
            )}
          </Each>
        </View>
      </If>
    );
  }
  function save(finished: boolean) {
    if (!mounted || s.page() !== "edit") return;
    const r = s.go.save({ ...draft(), finished }, s.tab());
    if (r.error) {
      s.notice.set(r.error);
      return;
    }
    s.revision.update((n) => n + 1);
    if (r.anchor) s.anchor.set(r.anchor);
    s.lane.set(r.lane);
    if (!draft().id && !r.anchor) s.anchor.set("");
    if (!draft().id) s.span.set(0);
    s.navigate(r.tab);
  }
  function plan(day: string) {
    draft.set({ ...draft(), plan: day });
  }
  return (
    <View class="flex-1" style={{ paddingBottom: s.phone() ? keyboardFrame().height : 0 }}>
      <View class="flex-row items-center gap-2 self-center pb-3" style={{ width: "100%", maxWidth: 720 }}>
        <Button variant="secondary" testID="cancel" text={t("common.cancel")} onPress={cancel} />
        <View class="flex-1">
          <Heading
            s={s}
            title={t(draft().id ? "editor.edit" : s.capture() !== null ? "capture.title" : "editor.new")}
          />
        </View>
        <Button
          testID="save"
          text={t(draft().id || s.phone() ? "common.save" : "editor.saveNew")}
          variant="primary"
          onPress={() => save(!!draft().finished)}
        />
      </View>
      <Scroll class="flex-1">
        <View
          class="gap-3 rounded-2xl self-center mb-4"
          style={{
            width: "100%",
            maxWidth: 720,
            padding: s.phone() ? 12 : 22,
            backgroundColor: c().surface,
            borderWidth: 1,
            borderColor: c().line,
          }}
        >
          {field("text", "requirement", "sourceHint")}
          <If when={s.capture() !== null}>
            <Text testID="capture-status" style={{ color: c().accent, fontSize: 13, fontWeight: 600 }}>
              {t(
                s.capture()?.text && s.capture()?.text === draft().text
                  ? "capture.selected"
                  : draft().text?.trim()
                    ? "capture.verify"
                    : "capture.missing",
              )}
            </Text>
          </If>
          {field("source", "sourceApp", "appHint")}
          <View class="gap-3" style={{ flexDirection: s.phone() ? "column" : "row" }}>
            <View class="gap-2" style={{ flexGrow: 1, flexBasis: s.phone() ? "auto" : 0 }}>
              {field("project", "project", "projectHint")}
              {choices("project", () => projects)}
            </View>
            <View class="gap-2" style={{ flexGrow: 1, flexBasis: s.phone() ? "auto" : 0 }}>
              {field("module", "module", "moduleHint")}
              {choices("module", modules)}
            </View>
          </View>
          <View class="flex-row gap-3">
            <View class="flex-1">{field("owner", "owner", "ownerHint")}</View>
            <View style={{ width: s.phone() ? 96 : 150 }}>{field("days", "effort", "estimate")}</View>
          </View>
          <If when={s.data().people?.length}>
            <View class="flex-row flex-wrap gap-2">
              <Each of={s.data().people?.slice(0, 6) || []}>
                {(name) => (
                  <Button
                    testID={"pick-" + name()}
                    size="small"
                    text={name()}
                    variant={draft().owner === name() ? "tinted" : "outline"}
                    onPress={() => draft.set({ ...draft(), owner: name() })}
                  />
                )}
              </Each>
            </View>
          </If>
          <View class="gap-2 pt-3" style={{ borderTopWidth: 1, borderColor: c().line }}>
            <Note s={s} text={t("editor.planDate")} />
            <DatePicker
              testID="date"
              accessibilityLabel={t("editor.planDate")}
              placeholder={t("editor.noDate")}
              cleanable
              value={draft().plan || null}
              firstDayOfWeek={1}
              dateFormat="%Y-%m-%d"
              onChange={(e) => plan(typeof e.value === "string" ? e.value : "")}
            />
            <View class="flex-row flex-wrap gap-1">
              <Button
                testID="this-week"
                size="small"
                variant={draft().plan === s.go.monday(0) ? "tinted" : "outline"}
                text={t("period.currentWeek")}
                onPress={() => plan(s.go.monday(0))}
              />
              <Button
                testID="next-week"
                size="small"
                variant={draft().plan === s.go.monday(1) ? "tinted" : "outline"}
                text={t("period.nextWeek")}
                onPress={() => plan(s.go.monday(1))}
              />
              <Button
                testID="later-week"
                size="small"
                variant={draft().plan === s.go.monday(2) ? "tinted" : "outline"}
                text={t("capture.later")}
                onPress={() => plan(s.go.monday(2))}
              />
              <Button
                testID="clear-week"
                size="small"
                variant={!draft().plan ? "tinted" : "outline"}
                text={t("task.unscheduled")}
                onPress={() => plan("")}
              />
            </View>
          </View>

          <Text style={{ fontSize: 13, color: c().accent }}>
            {!draft().plan
              ? t("editor.waiting")
              : load().week +
                "   ·   " +
                (draft().owner?.trim()
                  ? t(load().over ? "team.over" : "team.available", { days: load().balance })
                  : t("task.pending"))}
          </Text>
          <If when={draft().id}>
            <Button
              testID="toggle"
              variant="tinted"
              text={t(draft().finished ? "editor.reopen" : "editor.complete")}
              onPress={() => save(!draft().finished)}
            />
          </If>
        </View>
      </Scroll>
    </View>
  );
}
