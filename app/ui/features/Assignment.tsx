import { computed, signal, Text, View } from "nsgo";
import { Button, DatePicker, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { State } from "../state";
import type { card } from "hopper/native";
import { Note } from "../shared/Typography";

type Field = "project" | "module" | "owner" | "plan";
export function Assignment(p: {
  s: State;
  tasks: card[];
  cancel: () => void;
  done: (count: number) => void;
}) {
  const s = p.s,
    c = s.colors;
  const tasks = p.tasks.slice();
  const base = tasks.length === 1 ? tasks[0] : undefined;
  const changed = signal<Partial<Record<Field, string>>>({});
  const value = (field: Field) => changed()[field] ?? base?.[field] ?? "";
  const busy = signal(false),
    error = signal("");
  function set(field: Field, text: string) {
    if (busy()) return;
    const next = { ...changed(), [field]: text };
    if (field === "project" && text.trim() !== value("project").trim()) next.module = "";
    changed.set(next);
    error.set("");
  }
  async function save() {
    if (busy()) return;
    busy.set(true);
    const patch = changed();
    try {
      const problem = await s.go.assign({
        taskIDs: tasks.map((task) => task.id),
        ...patch,
        changePlan: patch.plan !== undefined,
        changeOwner: patch.owner !== undefined,
        changeProject: patch.project !== undefined,
        changeModule: patch.module !== undefined,
      });
      if (problem) {
        error.set(problem);
        return;
      }
      p.done(tasks.length);
    } catch {
      error.set("storage.writeError");
    } finally {
      busy.set(false);
    }
  }
  const projects = s.go.suggestions("") || [];
  const modules = computed(() => (value("project").trim() ? s.go.suggestions(value("project")) || [] : []));
  function names(field: Exclude<Field, "plan">) {
    const list = () =>
      field === "owner" ? s.data().people || [] : field === "project" ? projects : modules();
    const suggestions = computed(() => {
      const names = list(),
        query = value(field).trim();
      return (
        !query || names.includes(query)
          ? names
          : names.filter((n) => n.toLowerCase().includes(query.toLowerCase()))
      ).slice(0, 5);
    });
    return (
      <View
        class="gap-2 min-w-0"
        style={{ flexGrow: field === "owner" ? 0 : 1, flexBasis: field === "owner" ? "auto" : 0 }}
      >
        <Text style={{ color: c().text, fontWeight: 600, fontSize: 13 }}>{t("editor." + field)}</Text>
        <Input
          testID={"direct-" + field}
          accessibilityLabel={t("editor." + field)}
          value={value(field)}
          disabled={busy()}
          placeholder={t(
            !base ? "inbox.mixed" : field === "owner" ? "inbox.placeOwner" : "editor." + field + "Hint",
          )}
          style={{ height: 44 }}
          onChange={({ value }) => set(field, value)}
        />
        <If when={!!suggestions().length}>
          <View class="flex-row flex-wrap gap-1">
            <Each of={suggestions()} key="index">
              {(name) => (
                <Button
                  testID={"direct-" + field + "-" + name()}
                  text={name()}
                  variant={value(field) === name() ? "tinted" : "secondary"}
                  size="small"
                  onPress={() => set(field, name())}
                />
              )}
            </Each>
          </View>
        </If>
      </View>
    );
  }
  return (
    <View class="gap-3">
      <Text style={{ color: c().text, fontSize: 17, fontWeight: 700 }}>
        {base ? base.title : t("inbox.selected", { count: tasks.length })}
      </Text>
      <If when={!base}>
        <Note s={s} text={t("inbox.unchanged")} />
      </If>
      <If when={!!base}>
        <View class="flex-row gap-2">
          {names("project")}
          {names("module")}
        </View>
      </If>
      {names("owner")}
      <View class="gap-2">
        <Text style={{ color: c().text, fontWeight: 600, fontSize: 13 }}>{t("editor.planDate")}</Text>
        <DatePicker
          testID="direct-date"
          accessibilityLabel={t("editor.planDate")}
          value={value("plan") || null}
          cleanable
          style={{ width: "100%" }}
          firstDayOfWeek={1}
          dateFormat="%Y-%m-%d"
          placeholder={t(!base && changed().plan === undefined ? "inbox.mixed" : "editor.noDate")}
          onChange={({ value }) => set("plan", typeof value === "string" ? value : "")}
        />
        <View class="flex-row flex-wrap gap-2">
          <Button
            testID="direct-week"
            size="small"
            variant="outline"
            text={t("period.currentWeek")}
            onPress={() => set("plan", s.go.monday(0))}
          />
          <Button
            testID="direct-next"
            size="small"
            variant="outline"
            text={t("period.nextWeek")}
            onPress={() => set("plan", s.go.monday(1))}
          />
          <Button
            testID="direct-no-date"
            size="small"
            variant={changed().plan === "" ? "tinted" : "outline"}
            text={t("inbox.clearPlan")}
            onPress={() => set("plan", "")}
          />
          <If when={!base || !!base.owner}>
            <Button
              testID="direct-no-owner"
              size="small"
              variant={changed().owner === "" ? "tinted" : "outline"}
              text={t("inbox.clearOwner")}
              onPress={() => set("owner", "")}
            />
          </If>
        </View>
      </View>
      <If when={!!error()}>
        <Text style={{ fontSize: 13, color: c().warn }}>{t(error())}</Text>
      </If>
      <View class="flex-row justify-end items-center gap-2 pt-2">
        <Button
          testID="direct-cancel"
          text={t("common.cancel")}
          variant="secondary"
          disabled={busy()}
          onPress={p.cancel}
        />
        <Button
          testID="direct-apply"
          text={t("inbox.apply")}
          variant="primary"
          busy={busy()}
          disabled={busy() || !Object.keys(changed()).length}
          onPress={save}
        />
      </View>
    </View>
  );
}
