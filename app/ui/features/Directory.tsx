import { cleanup, computed, keyboardFrame, keymap, Scroll, signal, Text, View } from "nsgo";
import { Button, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";
import { PanelHeader } from "../shared/PanelHeader";

export function Directory({ s, kind }: { s: State; kind: "project" | "person" }) {
  const c = s.colors;
  const name = signal("");
  const original = signal("");
  const query = signal("");
  const removing = signal("");
  const rows = computed(() => {
    s.revision();
    return s.go.directory(kind) || [];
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
  function save(remove: boolean) {
    const error = s.go.changeName(kind, remove ? removing() : original(), name(), remove);
    if (error) {
      s.notice.set(error);
      return;
    }
    reset();
    query.set("");
    s.revision.update((n) => n + 1);
  }
  const close = () => s.navigate(s.tab());
  keymap.bind("escape", close);
  s.go.editing(true);
  cleanup(() => s.go.editing(false));
  return (
    <View class="flex-1" style={{ paddingBottom: s.phone() ? keyboardFrame().height : 0 }}>
      <PanelHeader s={s} directory={kind} title={t(kind === "project" ? "directory.projects" : "directory.people")} onClose={close} />
      <View class="flex-1 gap-3" style={{ padding: s.phone() ? 12 : 22 }}>
        <View class="flex-row items-center gap-2">
          <Input
            testID="directory-name"
            class="flex-1 min-w-0"
            value={name()}
            placeholder={t(kind === "project" ? "directory.project" : "directory.person")}
            accessibilityLabel={t(kind === "project" ? "directory.project" : "directory.person")}
            onChange={({ value }) => {
              name.set(value);
              s.notice.set("");
              removing.set("");
            }}
          />
          <If when={original()}>
            <Button text={t("common.cancel")} variant="secondary" onPress={reset} />
          </If>
          <Button testID="directory-save" variant="primary" text={t(original() ? "common.save" : "directory.add")} onPress={() => save(false)} />
        </View>
        <Text style={{ color: c().muted, fontSize: 13 }}>{t("directory.hint")}</Text>
        <If when={rows().length > 6}>
          <Input testID="directory-search" value={query()} placeholder={t("directory.search")} onChange={({ value }) => query.set(value)} />
        </If>
        <Scroll class="flex-1">
          <If when={!filtered().length}>
            <Text class="py-5" style={{ color: c().muted, fontSize: 14 }}>
              {t(rows().length ? "directory.noMatch" : kind === "project" ? "directory.empty" : "directory.noPeople")}
            </Text>
          </If>
          <Each of={filtered()} key={(row) => row.name}>
            {(row) => (
              <View class="flex-row items-center gap-2 py-3" style={{ borderBottomWidth: 1, borderColor: c().line }}>
                <View class="flex-1 min-w-0 gap-1">
                  <Text style={{ color: c().text, fontWeight: 600, fontSize: 15 }}>{row().name}</Text>
                  <Text style={{ color: c().muted, fontSize: 12 }}>{t("directory.count", { count: row().count || 0 })}</Text>
                </View>
                <If when={removing() === row().name} else={
                  <View class="flex-row gap-1">
                    <Button testID={"rename-" + row().name} size="small" variant="outline" text={t("directory.rename")}
                      onPress={() => {
                        reset();
                        original.set(row().name || "");
                        name.set(original());
                      }} />
                    <Button testID={"remove-" + row().name} size="small" variant="secondary" text={t("directory.remove")}
                      disabled={!!row().count} onPress={() => {
                        reset();
                        removing.set(row().name || "");
                      }} />
                  </View>
                }>
                  <Button size="small" variant="secondary" text={t("common.cancel")} onPress={reset} />
                  <Button testID="confirm-remove" size="small" variant="primary" text={t("directory.confirm")} onPress={() => save(true)} />
                </If>
              </View>
            )}
          </Each>
        </Scroll>
      </View>
    </View>
  );
}
