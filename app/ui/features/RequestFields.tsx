import { touchAction } from "../shared/ActionFooter";
import { computed, signal, Scroll, Text, View } from "nsgo";
import { Button as Row } from "nsgo/base";
import { Button, Icon, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { State } from "../state";
import type { draft } from "hopper/native";

export type NameField = "project" | "module" | "owner";

export function RequestFields(p: { s: State; task: draft; choose: (field: NameField) => void }) {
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
      {row("owner", "task.pending")}
    </View>
  );
}

// Searching never mutates the draft. Commit only the chosen or explicitly
// entered name, using the editor's project-change rule to clear stale modules.
export function NameOptions(p: {
  s: State;
  field: NameField;
  names: string[];
  selected: string;
  choose: (value: string) => void;
}) {
  const c = p.s.colors,
    query = signal("");
  const term = () => query().trim();
  const results = computed(() => p.names.filter((v) => v.toLowerCase().includes(term().toLowerCase())));
  return (
    <View class="flex-1 px-4 pt-3 gap-2">
      <Input
        testID="option-search"
        accessibilityLabel={t("directory.search")}
        placeholder={t("editor." + p.field + "Hint")}
        value={query()}
        onChange={({ value }) => query.set(value)}
        style={{ height: 44 }}
      />
      <Scroll class="flex-1" keyboardShouldPersistTaps="handled">
        <View class="gap-2 pb-4">
          <If when={term() !== "" && !p.names.includes(term())}>
            <Button
              testID="option-add"
              style={p.s.phone() ? touchAction : {}}
              text={t("nav.useName")}
              variant="primary"
              onPress={() => p.choose(term())}
            />
            <Text style={{ fontSize: 13, color: c().muted }}>{t("uxedit.addName")}</Text>
          </If>
          <If when={!!p.selected && !term()}>
            <Button
              testID="option-clear"
              style={p.s.phone() ? touchAction : {}}
              variant="secondary"
              text={t("uxedit.clear", { field: t("editor." + p.field) })}
              onPress={() => p.choose("")}
            />
          </If>
          <Each of={results()}>
            {(name) => (
              <Row
                testID={"option-" + name()}
                class="flex-row items-center rounded-lg px-3 active:opacity-75"
                style={{ minHeight: 46, backgroundColor: p.selected === name() ? c().tint : c().rail }}
                selected={p.selected === name()}
                accessibilityLabel={name()}
                onPress={() => p.choose(name())}
              >
                <Text
                  class="flex-1"
                  style={{ fontSize: 15, color: p.selected === name() ? c().accent : c().text }}
                >
                  {name()}
                </Text>
              </Row>
            )}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}
