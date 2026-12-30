import { computed, signal, Scroll, Text, View } from "nsgo";
import { Button, Input, Tabs } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { card } from "hopper/native";
import { stages, type State } from "../../state/workspace";
import { ActionPanel } from "../../shared/dialogs/ActionPanel";
import { ActionFooter } from "../../shared/ActionFooter";
import { Note } from "../../shared/Typography";
import { touchTab } from "../../shared/viewPreference";
import { actionStyle } from "../../shared/controls";

export function BoardBatch(p: {
  s: State;
  rows: card[];
  close: () => void;
  moved: (target: number, count: number) => void;
}) {
  const s = p.s,
    c = s.colors,
    rows = p.rows;
  const from = (item: card) => (item.done ? 2 : item.owner ? 1 : 0);
  const target = signal((from(rows[0]) + 1) % 3),
    owner = signal(""),
    busy = signal(false),
    error = signal("");
  const changed = computed(() => rows.filter((row) => from(row) !== target()));
  const unassigned = () => (target() === 0 ? 0 : changed().filter((row) => !row.owner).length);
  const close = () => {
    if (!busy()) p.close();
  };
  async function move() {
    if (busy() || !changed().length) return;
    busy.set(true);
    error.set("");
    try {
      const key = await s.go.moveBoard({ cards: changed(), stage: target(), owner: owner() });
      if (key) error.set(key);
      else p.moved(target(), changed().length);
    } catch {
      error.set("storage.writeError");
    } finally {
      busy.set(false);
    }
  }
  return (
    <ActionPanel
      s={s}
      id="board-batch-panel"
      title={t("inbox.selected", { count: rows.length })}
      height={550}
      width={500}
      close={close}
      footer={
        <View class="gap-2">
          <If when={!!error()}>
            <Text
              role="alert"
              testID="board-batch-error"
              class="px-4"
              style={{ fontSize: 14, color: c().warn }}
            >
              {t(error())}
            </Text>
          </If>
          <ActionFooter
            s={s}
            secondary={{ id: "board-batch-cancel", text: t("common.cancel"), press: close }}
            primary={{
              id: "board-batch-save",
              text: t("boardNext.move", { count: changed().length }),
              press: move,
              disabled: !changed().length || (!!unassigned() && !owner().trim()),
              busy: busy(),
            }}
          />
        </View>
      }
    >
      <Scroll class="flex-1" keyboardShouldPersistTaps="handled">
        <View class="gap-3 p-4">
          <Tabs
            variant="segmented"
            equal
            tabStyle={touchTab}
            size="small"
            accessibilityLabel={t("actions.status")}
            options={stages.map((stage, i) => ({
              value: String(i),
              label: t(stage),
              testID: `board-batch-stage-${i}`,
            }))}
            value={String(target())}
            onChange={({ value }) => {
              if (!busy()) {
                target.set(Number(value));
                error.set("");
              }
            }}
          />
          <If
            when={!!unassigned()}
            else={<Note s={s} text={t(target() === 0 ? "uxboard.release" : "boardNext.unchanged")} />}
          >
            <Note s={s} text={t("boardNext.fallback", { count: unassigned() })} />
            <Input
              testID="board-batch-owner"
              style={{ height: 44 }}
              disabled={busy()}
              accessibilityLabel={t("editor.owner")}
              placeholder={t("inbox.placeOwner")}
              value={owner()}
              onChange={({ value }) => owner.set(value)}
            />
            <View class="flex-row flex-wrap gap-2">
              <Each of={(s.data().people || []).slice(0, 5)}>
                {(name) => (
                  <Button
                    style={actionStyle(s)}
                    text={name()}
                    variant={owner() === name() ? "tinted" : "secondary"}
                    disabled={busy()}
                    onPress={() => owner.set(name())}
                  />
                )}
              </Each>
            </View>
          </If>
          <If when={changed().some((row) => !!row.done)}>
            <Text style={{ color: c().warn, fontSize: 14 }}>{t("boardNext.reopened")}</Text>
          </If>
          <Each of={changed()} key={(row) => row.id}>
            {(item) => (
              <View class="pt-2 gap-1" style={{ borderTopWidth: 1, borderColor: c().line }}>
                <Text style={{ fontWeight: 600, color: c().text, fontSize: 14 }}>
                  {"#" + item().id + "  " + item().title}
                </Text>
                <Note
                  s={s}
                  text={[
                    t(stages[from(item())]) + " → " + t(stages[target()]),
                    target() === 0 ? item().owner : item().owner || owner().trim(),
                    item().plan || t("task.unscheduled"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />
              </View>
            )}
          </Each>
        </View>
      </Scroll>
    </ActionPanel>
  );
}
