import { ConfirmDialog } from "./ConfirmDialog";
import { t } from "nsgo/i18n";
import type { State } from "../../state/workspace";

export function DiscardChanges(p: { s: State; keep: () => void; discard: () => void }) {
  return (
    <ConfirmDialog
      s={p.s}
      id="action-discard"
      title={t("actions.discard")}
      cancelID="action-keep"
      cancelText={t("work.continue")}
      cancel={p.keep}
      confirmID="action-discard-confirm"
      confirmText={t("uxedit.discard")}
      confirm={p.discard}
    />
  );
}
