import { Keyboard, Scroll, Text, View } from "nsgo";
import { t } from "nsgo/i18n";
import type { State } from "../../state/workspace";
import { PageDialog } from "./PageDialog";
import { ActionFooter } from "../ActionFooter";

// ui.Dialog and AlertDialog switch to sheets in compact mode. A destructive
// decision must stay separate from the editable sheet behind it.
export function ConfirmDialog(p: {
  s: State;
  id: string;
  title: string;
  description?: string;
  cancelID: string;
  cancelText?: string;
  cancel: () => void;
  confirmID: string;
  confirmText: string;
  confirm: () => void;
  busy?: boolean;
}) {
  const c = p.s.colors;
  Keyboard.dismiss();
  function cancel() {
    if (!p.busy) p.cancel();
  }
  return (
    <PageDialog
      s={p.s}
      id={p.id}
      title={p.title}
      confirm
      width={420}
      height={p.description ? 216 : 164}
      close={cancel}
    >
      <View role="alertdialog" class="flex-1 p-4 gap-3" accessibilityLabel={p.title}>
        <Scroll class="flex-1" contentStyle={{ flexGrow: 1, justifyContent: "center" }}>
          <View class="gap-2">
            <Text
              role="header"
              style={{
                color: c().text,
                fontSize: 18,
                fontWeight: 600,
                textAlign: p.s.phone() ? "center" : "left",
              }}
            >
              {p.title}
            </Text>
            <If when={!!p.description}>
              <Text
                style={{
                  color: c().muted,
                  fontSize: 14,
                  lineHeight: 20,
                  textAlign: p.s.phone() ? "center" : "left",
                }}
              >
                {p.description}
              </Text>
            </If>
          </View>
        </Scroll>
        <ActionFooter
          s={p.s}
          inline
          equal
          secondary={{
            id: p.cancelID,
            text: p.cancelText || t("common.cancel"),
            variant: "outline",
            press: cancel,
          }}
          primary={{
            id: p.confirmID,
            text: p.confirmText,
            variant: "danger",
            busy: p.busy,
            press: p.confirm,
          }}
        />
      </View>
    </PageDialog>
  );
}
