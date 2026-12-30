import { cleanup, computed, keyboardFrame, keymap, Scroll, signal, Text, View } from "nsgo";
import { Button, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";
import { PanelHeader } from "../shared/PanelHeader";

export function Directory({ s, kind }: { s: State; kind: "project" | "person" }) {
  const c = s.colors;
  const project = signal("");
  const scope = () => project() ? "module" : kind;
  const stacked = () => s.phone() && scope() === "project";
  const label = () => project() ? "directory.module" : kind === "project" ? "directory.project" : "directory.person";
  const name = signal("");
  const original = signal("");
  const query = signal("");
  const removing = signal("");
  const rows = computed(() => {
    s.revision();
    return s.go.directory(scope(), project()) || [];
  });
  const filtered = computed(() => {
    const term = query().trim().toLowerCase();
    return rows().filter((row) => row.name?.toLowerCase().includes(term));
  });
  function reset() {
    original.set("");
    name.set("");
    removing.set("");
    s.notice.set("");
  }
  let saving = false;
  async function save(remove: boolean) {
    if (saving) return;
    saving = true;
    const error = await s.go.changeName(scope(), project(), remove ? removing() : original(), name(), remove);
    saving = false;
    if (error) {
      s.notice.set(error);
      return;
    }
    reset();
    query.set("");
    s.revision.update((n) => n + 1);
  }
  function openProject(value: string) {
    reset();
    query.set("");
    project.set(value);
  }
  function close() {
    if (project()) openProject("");
    else s.navigate(s.tab());
  }
  keymap.bind("escape", close);
  s.go.editing(true);
  cleanup(() => s.go.editing(false));
  return (
    <View class="flex-1" style={{ paddingBottom: s.phone() ? keyboardFrame().height : 0 }}>
      <PanelHeader s={s} directory={kind} title={t(project() ? "directory.modules" : kind === "project" ? "directory.projects" : "directory.people")} onClose={close} />
      <View class="flex-1 gap-2" style={{ padding: s.phone() ? 10 : 20 }}>
        <If when={project()}>
          <View class="flex-row items-center gap-2">
            <Button testID="back-projects" size="small" variant="secondary" text={t("directory.back")} onPress={() => openProject("")} />
            <Text class="flex-1" style={{ color: c().text, fontSize: 15, fontWeight: 600 }}>{project()}</Text>
          </View>
        </If>
        <View class={s.phone() && original() ? "gap-2 rounded-xl p-2" : "flex-row items-center gap-2 rounded-xl p-2"} style={{backgroundColor:c().canvas}}>
          <Input
            testID="directory-name"
            onSubmit={() => save(false)}
            class={s.phone() && original() ? "min-w-0" : "flex-1 min-w-0"}
            value={name()}
            placeholder={t(label())}
            accessibilityLabel={t(label())}
            onChange={({ value }) => {
              name.set(value);
              s.notice.set("");
              removing.set("");
            }}
          />
          <View class="flex-row items-center justify-end gap-2">
            <If when={original()}>
              <Button text={t("common.cancel")} variant="secondary" onPress={reset} />
            </If>
            <Button testID="directory-save" variant="primary" text={t(original() ? "common.save" : "directory.add")} onPress={() => save(false)} />
          </View>
        </View>
        <Text style={{ color: c().muted, fontSize: 13 }}>{t("directory.hint")}</Text>
        <If when={rows().length > 6 || !!query()}>
          <Input testID="directory-search" value={query()} placeholder={t("directory.search")} onChange={({ value }) => query.set(value)} />
        </If>
        <Scroll class="flex-1">
          <If when={!filtered().length}>
            <Text class="py-5" style={{ color: c().muted, fontSize: 14 }}>
              {t(rows().length ? "directory.noMatch" : project() ? "directory.noModules" : kind === "project" ? "directory.empty" : "directory.noPeople")}
            </Text>
          </If>
          <Each of={filtered()} key={(row) => row.name}>
            {(row) => (
              <View class={stacked() ? "gap-2 py-3" : "flex-row items-center gap-2 py-3"} style={{ borderBottomWidth: 1, borderColor: c().line }}>
                <View class={stacked() ? "gap-1" : "flex-1 min-w-0 gap-1"}>
                  <Text style={{ color: c().text, fontWeight: 600, fontSize: 15 }}>{row().name}</Text>
                  <Text style={{ color: c().muted, fontSize: 12 }}>{t("directory.count", { count: row().count || 0 })}</Text>
                </View>
                <If when={removing() === row().name} else={
                  <View class="flex-row flex-wrap gap-2">
                    <If when={scope() === "project"}>
                      <Button testID={"modules-" + row().name} size="small" variant="tinted"
                        text={t("directory.moduleCount", { count: row().moduleCount || 0 })}
                        onPress={() => openProject(row().name || "")} />
                    </If>
                    <Button testID={"rename-" + row().name} size="small" variant="outline" text={t("directory.rename")}
                      onPress={() => {
                        reset();
                        original.set(row().name || "");
                        name.set(original());
                      }} />
                    <Button testID={"remove-" + row().name} size="small" variant="secondary" text={t("directory.remove")}
                      disabled={!!row().count || !!row().moduleCount} onPress={() => {
                        reset();
                        removing.set(row().name || "");
                      }} />
                  </View>
                }>
                  <Button size="small" variant="secondary" text={t("common.cancel")} onPress={reset} />
                  <Button testID="confirm-remove" size="small" variant="danger" text={t("directory.confirm")} onPress={() => save(true)} />
                </If>
              </View>
            )}
          </Each>
        </Scroll>
      </View>
    </View>
  );
}
