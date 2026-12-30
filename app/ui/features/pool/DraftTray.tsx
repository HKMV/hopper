import { batch, effect, signal, Text, View } from "nsgo";
import { Button } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { localDraftIDs, loadLocalDraft } from "../editor/localDrafts";
import type { State } from "../../state/workspace";
import { actionStyle } from "../../shared/controls";

type DraftLink = { id: number; taskID: number; title: string };

export function DraftTray({ s }: { s: State }) {
  // Changing the dialog title after mount would rebuild the editor and drop the restored data.
  function open({ id, taskID }: DraftLink) {
    batch(() => {
      s.resume(id);
      s.selected.set(taskID);
    });
  }
  const rows = signal<DraftLink[]>([]);
  const expanded = signal(false);
  const unreadable = signal(false);
  effect(() => {
    s.revision();
    if (s.page() !== "home") return;
    let current = true;
    async function refresh() {
      try {
        const ids = await localDraftIDs();
        const next: DraftLink[] = [];
        let failed = false;
        for (const id of ids) {
          if (!current) return;
          try {
            const { task, original } = await loadLocalDraft(id);
            const taskID =
              task.id && JSON.stringify(s.go.edit(task.id)) === JSON.stringify(original) ? task.id : 0;
            next.push({ id, taskID, title: (task.headline || task.text || "").split("\n")[0] });
          } catch {
            failed = true;
          }
        }
        if (current) {
          rows.set(next);
          unreadable.set(failed);
        }
      } catch {
        if (current) unreadable.set(true);
      }
    }
    void refresh();
    return () => {
      current = false;
    };
  });
  return (
    <If when={!!rows().length || unreadable()}>
      <View class="gap-2 p-3 rounded-xl" style={{ backgroundColor: s.colors().tint }}>
        <If when={unreadable()}>
          <Text style={{ color: s.colors().warn, fontSize: 13 }}>{t("uxedit.unavailable")}</Text>
        </If>
        <If when={!!rows().length}>
          <View class="flex-row items-center gap-2">
            <Text class="flex-1" style={{ fontSize: 14, color: s.colors().accent, fontWeight: 600 }}>
              {t("uxedit.tray", { count: rows().length })}
            </Text>
            <If when={rows().length > 1}>
              <Button
                style={actionStyle(s)}
                testID="draft-more"
                variant="outline"
                text={t(expanded() ? "common.close" : "aiSettings.more")}
                onPress={() => expanded.set(!expanded())}
              />
            </If>
          </View>
          <Each of={expanded() ? rows() : rows().slice(0, 1)} key={(entry) => entry.id}>
            {(entry, i) => (
              <View class="flex-row items-center gap-2">
                <Text
                  class="flex-1 min-w-0"
                  style={{ fontSize: 14, color: s.colors().text, numberOfLines: 1 }}
                >
                  {entry().title || t("uxedit.draft")}
                </Text>
                <Button
                  style={actionStyle(s)}
                  testID={"draft-resume-" + i()}
                  variant="secondary"
                  text={t("uxedit.resume")}
                  onPress={() => open(entry())}
                />
              </View>
            )}
          </Each>
        </If>
      </View>
    </If>
  );
}
