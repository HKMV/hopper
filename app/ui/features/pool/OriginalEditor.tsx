import { cleanup, keymap, signal, View, Text } from "nsgo";
import { BackHandler } from "nsgo/mobile";
import { Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { State } from "../../state/workspace";
import { ActionFooter } from "../../shared/ActionFooter";
import { DiscardChanges } from "../../shared/dialogs/DiscardChanges";

export function OriginalEditor(p: { s: State; id: number; close: () => void }) {
  const s = p.s,
    id = p.id,
    original = s.go.edit(id).text || "";
  const value = signal(original),
    busy = signal(false),
    error = signal(""),
    discard = signal<(() => void) | null>(null);
  const changed = () => value().trim() !== original.trim();
  function leave(next?: () => void) {
    if (busy()) return;
    const finish = () => {
      s.leaveAssignment.request = undefined;
      p.close();
      next?.();
    };
    if (changed()) discard.set(finish);
    else finish();
  }
  async function save() {
    if (busy() || !changed() || !value().trim() || discard()) return;
    busy.set(true);
    try {
      const result = await s.go.updateOriginal(id, original, value());
      if (result) error.set(result);
      else {
        s.revision.update((n) => n + 1);
        p.close();
        s.feedback(t("compose.saved", { id }));
      }
    } catch {
      error.set("storage.writeError");
    } finally {
      busy.set(false);
    }
  }
  s.assigning.set(true);
  s.leaveAssignment.request = leave;
  cleanup(() => {
    s.assigning.set(false);
    s.leaveAssignment.request = undefined;
  });
  function cancel() {
    if (discard()) discard.set(null);
    else leave();
    return true;
  }
  keymap.bind("escape", cancel);
  keymap.bind("mod+enter", save);
  cleanup(BackHandler.onBackPress(cancel, { ignoreEscape: true }));
  return (
    <View class="flex-1 min-w-0 rounded-xl p-3 gap-3" style={{ backgroundColor: s.colors().surface }}>
      <Text style={{ fontSize: 15, color: s.colors().text, fontWeight: 600 }}>
        {"#" + id + " · " + t("finder.edit")}
      </Text>
      <Input
        class="flex-1"
        multiline
        autoFocus
        testID="original-input"
        accessibilityLabel={t("finder.edit")}
        value={value()}
        disabled={busy()}
        onChange={({ value: next }) => {
          value.set(next);
          error.set("");
        }}
      />
      <If when={!!error()}>
        <Text role="alert" style={{ color: s.colors().warn, fontSize: 13 }}>
          {t(error())}
        </Text>
      </If>
      <ActionFooter
        s={s}
        inline
        secondary={{ id: "original-cancel", text: t("common.cancel"), press: cancel }}
        primary={{
          id: "original-save",
          text: t("finder.save"),
          press: save,
          busy: busy(),
          disabled: !changed() || !value().trim(),
        }}
      />
      <If when={!!discard()}>
        <DiscardChanges s={s} keep={() => discard.set(null)} discard={() => discard()?.()} />
      </If>
    </View>
  );
}
