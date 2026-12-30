import { batch, cleanup, computed, Keyboard, keymap, signal, Scroll, Text, View } from "nsgo";
import { Button as Row } from "nsgo/base";
import { Button, Icon, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state/workspace";
import { PageDialog } from "../shared/dialogs/PageDialog";
import { PanelHeader } from "../shared/PanelHeader";
import { matchingSettings } from "../features/settings/settingsIndex";
import { actionStyle } from "../shared/controls";

// The finder owns focus until a result is opened. Leave the current pool view intact.
export function Finder({ s }: { s: State }) {
  const c = s.colors;
  const query = signal(""),
    limit = signal(20);
  const close = () => {
    Keyboard.dismiss();
    s.finder.set(false);
  };
  s.panelOpen.set(true);
  cleanup(() => s.panelOpen.set(false));
  keymap.bind("escape", close);
  type Result = { id: string; label: string; context: string; icon: string; open: () => void };
  const results = computed(() => {
    const term = query().trim().toLowerCase();
    const rows: Result[] = [];
    if (!term) return rows;
    for (const item of matchingSettings(term))
      rows.push({
        id: item.key,
        label: t("settings." + item.key),
        context: t("nav.settings"),
        icon: item.icon,
        open: () => {
          s.settingsGroup.set(item.key);
          s.settingsQuery.set(query().trim());
          s.instantSettings.set(true);
          s.page.set("settings");
        },
      });
    for (const kind of ["project", "person"] as const) {
      for (const row of s.go.directory(kind, "") || []) {
        const name = row.name || "";
        if (name.toLowerCase().includes(term))
          rows.push({
            id: kind + "-" + name,
            label: name,
            context: t(kind === "person" ? "directory.people" : "directory.projects"),
            icon: kind === "person" ? "users" : "inbox",
            open: () => {
              s.directoryQuery.set(name);
              s.page.set(kind);
            },
          });
      }
    }
    for (const hit of s.go.searchRequests(term) || [])
      rows.push({
        id: "task-" + hit.id,
        label: hit.title || "#" + hit.id,
        context: "#" + hit.id + " · " + (hit.excerpt || t("nav.pool")),
        icon: "file-text",
        open: () => s.edit(hit.id, null, true),
      });
    return rows;
  });
  function choose(row?: Result) {
    if (!row) return;
    batch(() => {
      close();
      row.open();
    });
  }
  return (
    <PageDialog s={s} id="finder" title={t("finder.title")} width={620} height={510} instant close={close}>
      <PanelHeader s={s} title={t("finder.title")} backID="finder-close" onClose={close} />
      <View class="flex-1 gap-2 p-4">
        <Input
          testID="finder-query"
          autoFocus
          accessibilityLabel={t("finder.title")}
          value={query()}
          style={{ height: 44 }}
          placeholder={t("finder.hint")}
          onChange={({ value }) => {
            limit.set(20);
            query.set(value);
          }}
          onSubmit={() => choose(results()[0])}
        />
        <Scroll class="flex-1" keyboardShouldPersistTaps="handled">
          <If when={!!query().trim() && !results().length}>
            <Text class="py-4" style={{ color: c().muted, fontSize: 14 }}>
              {t("finder.noResult")}
            </Text>
          </If>
          <Each of={results().slice(0, limit())} key={(row) => row.id}>
            {(item, index) => (
              <Row
                testID={"finder-" + item().id}
                class="flex-row items-center gap-3 rounded-lg px-3 py-2 active:opacity-75"
                style={{ minHeight: 54, backgroundColor: index() === 0 ? c().tint : c().surface }}
                onPress={() => choose(item())}
              >
                <Icon name={item().icon} size={18} color={c().accent} />
                <View class="flex-1 min-w-0 gap-1">
                  <Text style={{ fontSize: 15, fontWeight: 600, color: c().text, numberOfLines: 1 }}>
                    {item().label}
                  </Text>
                  <Text style={{ fontSize: 13, color: c().muted, numberOfLines: 2 }}>{item().context}</Text>
                </View>
              </Row>
            )}
          </Each>
          <If when={results().length > limit()}>
            <Button
              style={actionStyle(s)}
              text={t("finder.more")}
              variant="secondary"
              onPress={() => limit.update((n) => n + 20)}
            />
          </If>
        </Scroll>
      </View>
    </PageDialog>
  );
}
