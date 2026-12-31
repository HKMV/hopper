import { touchAction } from "../../shared/ActionFooter";
import { computed, signal, Scroll, Text, View } from "nsgo";
import type { JSX } from "nsgo/jsx-runtime";
import { Button as Row } from "nsgo/base";
import { Button, Icon, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { State } from "../../state/workspace";
import type { draft } from "hopper/native";
import { actionStyle } from "../../shared/controls";

export type NameField = "project" | "module" | "owner";

export type RequestField = NameField | "text" | "headline" | "source" | "sourcePerson" | "days" | "plan";

export function requestCatalog(s: State, task: () => draft) {
  const projects = computed(() => {
    s.revision();
    return s.go.suggestions("") || [];
  });
  const project = computed(() => task().project?.trim() || "");
  const modules = computed(() => {
    s.revision();
    return project() ? s.go.suggestions(project()) || [] : [];
  });
  return { projects, modules };
}

// A module belongs to one project, whether entered manually or picked from the directory.
export function updateField(task: draft, key: RequestField, value: string): draft {
  const changedProject = key === "project" && task.project?.trim() !== value.trim();
  return { ...task, [key]: value, ...(changedProject ? { module: "" } : {}) };
}

export function RequestFields(p: {
  s: State;
  task: draft;
  choose: (field: NameField) => void;
  sourceFields: JSX.Element;
}) {
  const c = p.s.colors;
  function row(field: NameField, hint: string) {
    return (
      <Row
        testID={"choose-" + field}
        class="flex-row items-center gap-2 active:opacity-70"
        style={{ minHeight: 46, borderBottomWidth: 1, borderColor: c().line }}
        accessibilityLabel={t("editor." + field) + " · " + (p.task[field] || t(hint))}
        onPress={() => p.choose(field)}
      >
        <Text style={{ fontSize: 14, color: c().text, fontWeight: 500 }}>{t("editor." + field)}</Text>
        <Text
          class="flex-1"
          style={{
            fontSize: 14,
            textAlign: "right",
            numberOfLines: 1,
            color: p.task[field] ? c().accent : c().muted,
          }}
        >
          {p.task[field] || t(hint)}
        </Text>
        <Icon name="chevron-right" size={15} color={c().muted} />
      </Row>
    );
  }
  return (
    <View>
      {row("project", "editor.projectHint")}
      {row("module", "editor.moduleHint")}
      {p.sourceFields}
      {row("owner", "task.pending")}
    </View>
  );
}

// Searching never mutates the draft. Commit only the chosen or explicitly
// entered name, using the shared project-change rule to clear stale modules.
export function NameOptions(p: {
  s: State;
  field: NameField;
  names: string[];
  selected: string;
  taskID: number;
  choose: (value: string) => void;
}) {
  const c = p.s.colors,
    query = signal("");
  // Show the same weekly availability as scheduling, excluding the task being edited.
  const weeks = [p.s.go.monday(0), p.s.go.monday(1)];
  const capacity = (name: string, offset: number) => {
    const load = p.s.go.preview(name, weeks[offset], p.taskID);
    const balance =
      load.balance === "0"
        ? t("compose.full")
        : t(load.over ? "team.over" : "team.available", { days: load.balance });
    return {
      over: !!load.over,
      text: t("compose.capacity", { week: t(offset ? "period.nextWeek" : "period.currentWeek"), balance }),
    };
  };
  const loads = computed(
    () =>
      new Map(
        p.field === "owner"
          ? p.names.map((name) => [name, [capacity(name, 0), capacity(name, 1)]] as const)
          : [],
      ),
  );
  const term = () => query().trim();
  const results = computed(() => p.names.filter((v) => v.toLowerCase().includes(term().toLowerCase())));
  return (
    <View class="flex-1 px-4 pt-3 gap-2">
      <Input
        testID="option-search"
        accessibilityLabel={t("directory.search")}
        placeholder={t("directory.search") + " · " + t("editor." + p.field)}
        value={query()}
        onChange={({ value }) => query.set(value)}
        style={{ height: 44 }}
      />
      <Scroll class="flex-1" keyboardShouldPersistTaps="handled">
        <View class="gap-2 pb-4">
          <If when={term() !== "" && !p.names.includes(term())}>
            <Button
              testID="option-add"
              style={p.s.phone() ? touchAction : actionStyle(p.s)}
              text={t("nav.useName")}
              variant="primary"
              onPress={() => p.choose(term())}
            />
            <Text style={{ fontSize: 13, color: c().muted }}>{t("uxedit.addName")}</Text>
          </If>
          <If when={!!p.selected && !term()}>
            <Button
              testID="option-clear"
              style={p.s.phone() ? touchAction : actionStyle(p.s)}
              variant="secondary"
              text={t("uxedit.clear", { field: t("editor." + p.field) })}
              onPress={() => p.choose("")}
            />
          </If>
          <Each of={results()}>
            {(name) => (
              <Row
                testID={"option-" + name()}
                class="justify-center rounded-lg px-3 py-2 gap-1 active:opacity-75"
                style={{ minHeight: 46, backgroundColor: p.selected === name() ? c().tint : c().rail }}
                selected={p.selected === name()}
                accessibilityLabel={[name(), ...(loads().get(name()) || []).map((v) => v.text)].join(" · ")}
                onPress={() => p.choose(name())}
              >
                <Text style={{ fontSize: 15, color: p.selected === name() ? c().accent : c().text }}>
                  {name()}
                </Text>
                <If when={p.field === "owner"}>
                  <View class="flex-row flex-wrap gap-2" testID={"availability-" + name()}>
                    <Each of={loads().get(name()) || []} key="index">
                      {(load) => (
                        <Text style={{ fontSize: 13, color: load().over ? c().warn : c().muted }}>
                          {load().text}
                        </Text>
                      )}
                    </Each>
                  </View>
                </If>
              </Row>
            )}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}
