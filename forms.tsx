import { computed, keyboardFrame, signal, Scroll, Text, View } from "nsgo";
import { Input, DatePicker } from "nsgo/base";
import { t } from "nsgo/i18n";
import { Action, Heading, Note } from "./controls";
import type { State } from "./state";
import type { preferences } from "hopper/native";

export function Editor({ s }: { s: State }) {
  const c = s.colors,
    draft = signal(s.go.edit(s.selected()));
  const load = computed(() => s.go.preview(draft().owner || "", draft().plan || "", draft().id));
  function field(id: "text" | "project" | "module" | "owner" | "days", name: string, hint: string) {
    return (
      <View
        class="gap-2"
        style={{
          flexGrow: id === "project" || id === "module" ? 1 : 0,
          flexBasis: id === "project" || id === "module" ? 0 : "auto",
        }}
      >
        <Note s={s} text={t("editor." + name)} />
        <Input
          testID={id}
          accessibilityLabel={t("editor." + name)}
          multiline={id === "text"}
          value={draft()[id] || ""}
          placeholder={t("editor." + hint)}
          onChange={(e) => draft.set({ ...draft(), [id]: e.value })}
          style={{
            height: id === "text" ? 90 : 44,
            backgroundColor: c().canvas,
            borderColor: c().line,
            color: c().text,
            placeholderColor: c().muted,
            fontSize: 16,
            borderRadius: 9,
            padding: 10,
          }}
        />
      </View>
    );
  }
  function save(finished: boolean) {
    const r = s.go.save({ ...draft(), finished }, s.tab());
    if (r.error) {
      s.notice.set(r.error);
      return;
    }
    s.revision.update((n) => n + 1);
    if (r.anchor) s.anchor.set(r.anchor);
    s.lane.set(r.lane);
    s.navigate(r.tab);
  }
  function plan(day: string) {
    draft.set({ ...draft(), plan: day });
  }
  return (
    <View class="flex-1" style={{ paddingBottom: s.phone() ? keyboardFrame().height : 0 }}>
      <View class="flex-row items-center gap-2 pb-3">
        <Action
          s={s}
          id="cancel"
          label={t("common.cancel")}
          press={() => {
            s.page.set("home");
            s.notice.set("");
          }}
        />
        <View class="flex-1">
          <Heading s={s} title={t(draft().id ? "editor.edit" : "editor.new")} />
        </View>
        <Action
          s={s}
          id="save"
          label={t(draft().id || s.phone() ? "common.save" : "editor.saveNew")}
          primary
          press={() => save(!!draft().finished)}
        />
      </View>
      <Scroll class="flex-1">
        <View
          class="gap-4 rounded-2xl self-center mb-4"
          style={{ width: "100%", maxWidth: 720, padding: s.phone() ? 14 : 24, backgroundColor: c().surface }}
        >
          {field("text", "requirement", "sourceHint")}
          <View class="flex-row gap-3">
            {field("project", "project", "projectHint")}
            {field("module", "module", "moduleHint")}
          </View>
          {field("owner", "owner", "ownerHint")}
          <If when={s.data().people?.length}>
            <View class="flex-row flex-wrap gap-2">
              <Each of={s.data().people || []}>
                {(name) => (
                  <Action
                    s={s}
                    id={"pick-" + name()}
                    small
                    label={name()}
                    active={draft().owner === name()}
                    press={() => draft.set({ ...draft(), owner: name() })}
                  />
                )}
              </Each>
            </View>
          </If>
          <View class="gap-2">
            <Note s={s} text={t("editor.planDate")} />
            <DatePicker
              testID="date"
              accessibilityLabel={t("editor.planDate")}
              class="rounded-lg px-3"
              style={{ minHeight: 44, justifyContent: "center", backgroundColor: c().canvas }}
              trigger={
                <View class="flex-row items-center gap-2">
                  <Text class="flex-1" style={{ fontSize: 15, color: draft().plan ? c().text : c().muted }}>
                    {draft().plan || t("editor.noDate")}
                  </Text>
                  <Text style={{ fontSize: 16, color: c().accent }}>⌄</Text>
                </View>
              }
              value={draft().plan || null}
              firstDayOfWeek={1}
              dateFormat="%Y-%m-%d"
              onChange={(e) => plan(typeof e.value === "string" ? e.value : "")}
            />
            <View class="flex-row flex-wrap gap-1">
              <Action
                s={s}
                id="this-week"
                small
                active={draft().plan === s.go.monday(0)}
                label={t("period.currentWeek")}
                press={() => plan(s.go.monday(0))}
              />
              <Action
                s={s}
                id="next-week"
                small
                active={draft().plan === s.go.monday(1)}
                label={t("period.nextWeek")}
                press={() => plan(s.go.monday(1))}
              />
              <Action
                s={s}
                id="clear-week"
                small
                active={!draft().plan}
                label={t("task.unscheduled")}
                press={() => plan("")}
              />
            </View>
          </View>
          {field("days", "effort", "estimate")}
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
            <Action
              s={s}
              id="toggle"
              active
              label={t(draft().finished ? "editor.reopen" : "editor.complete")}
              press={() => save(!draft().finished)}
            />
          </If>
        </View>
      </Scroll>
    </View>
  );
}

export function Settings({ s }: { s: State }) {
  function choice(id: string, key: string, field: keyof preferences, value: string) {
    return (
      <Action
        s={s}
        id={id}
        active={(s.prefs()[field] || "") === value}
        label={t("settings." + key)}
        press={() => s.configure({ [field]: value })}
      />
    );
  }
  return (
    <Scroll class="flex-1">
      <View class="self-center gap-4" style={{ width: "100%", maxWidth: 620 }}>
        <View class="flex-row items-center gap-3">
          <Action s={s} id="close-settings" label={t("common.close")} press={() => s.navigate(s.tab())} />
          <Heading s={s} title={t("nav.settings")} />
        </View>
        <Heading s={s} title={t("settings.appearance")} />
        <View class="flex-row gap-2 flex-wrap">
          {choice("theme-teal", "teal", "theme", "")}
          {choice("theme-indigo", "indigo", "theme", "indigo")}
        </View>
        <Heading s={s} title={t("settings.mode")} />
        <View class="flex-row gap-2 flex-wrap">
          {choice("mode-system", "automatic", "mode", "")}
          {choice("mode-light", "light", "mode", "light")}
          {choice("mode-dark", "dark", "mode", "dark")}
        </View>
        <Heading s={s} title={t("settings.language")} />
        <View class="flex-row gap-2 flex-wrap">
          {choice("lang-system", "automatic", "language", "")}
          {choice("lang-zh", "chinese", "language", "zh-Hans")}
          {choice("lang-en", "english", "language", "en")}
        </View>
      </View>
    </Scroll>
  );
}
