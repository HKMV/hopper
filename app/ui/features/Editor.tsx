import { computed, keyboardFrame, signal, Scroll, Text, View } from "nsgo";
import { Button, DatePicker, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";
import { Heading, Note } from "../shared/Typography";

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
          style={{ height: id === "text" ? 90 : 44 }}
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
        <Button
          variant="secondary"
          testID="cancel"
          text={t("common.cancel")}
          onPress={() => {
            s.page.set("home");
            s.notice.set("");
          }}
        />
        <View class="flex-1">
          <Heading s={s} title={t(draft().id ? "editor.edit" : "editor.new")} />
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
          <View class="gap-2">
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
                testID="clear-week"
                size="small"
                variant={!draft().plan ? "tinted" : "outline"}
                text={t("task.unscheduled")}
                onPress={() => plan("")}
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
