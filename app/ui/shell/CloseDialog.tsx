import { Scroll, signal, Text, View } from "nsgo";
import { t } from "nsgo/i18n";
import { Button, Checkbox, Icon } from "nsgo/ui";
import { actionStyle } from "../shared/controls";
import { PageDialog } from "../shared/dialogs/PageDialog";
import type { State } from "../state/workspace";

export function CloseDialog({ s }: { s: State }) {
  const remember = signal(false),
    saving = signal(false),
    failed = signal(false),
    c = s.colors;
  function cancel() {
    if (!saving()) s.go.resolveClose("cancel");
  }
  async function choose(action: "tray" | "quit") {
    if (saving()) return;
    if (remember()) {
      saving.set(true);
      const saved = await s.go.saveCloseAction(action);
      saving.set(false);
      failed.set(!saved);
      if (!saved) return;
    }
    s.go.resolveClose(action);
  }
  const title = t("windowClose.title");
  return (
    <PageDialog
      s={s}
      id="close-dialog"
      title={title}
      confirm
      width={432}
      height={(s.phone() ? 272 : 230) + (failed() ? 32 : 0)}
      close={cancel}
    >
      <View role="alertdialog" accessibilityLabel={title} class="flex-1 p-5 gap-3">
        <Scroll class="flex-1">
          <View class="gap-3">
            <View class="flex-row items-center gap-2">
              <Icon name={s.logo()} size={24} />
              <Text role="header" style={{ color: c().text, fontSize: 18, fontWeight: 600 }}>
                {title}
              </Text>
            </View>
            <Text style={{ color: c().muted, fontSize: 14, lineHeight: 20 }}>
              {t(s.go.trayVisible() ? "windowClose.hint" : "windowClose.unavailable")}
            </Text>
            <Checkbox
              testID="close-remember"
              text={t("windowClose.remember")}
              checked={remember()}
              disabled={saving()}
              onChange={({ checked }) => remember.set(checked)}
            />
            <If when={failed()}>
              <Text style={{ color: c().warn, fontSize: 14 }}>{t("settings.error")}</Text>
            </If>
          </View>
        </Scroll>
        <View class="flex-row items-center justify-end gap-2">
          <Button
            testID="close-cancel"
            text={t("common.cancel")}
            variant="ghost"
            style={actionStyle(s)}
            disabled={saving()}
            onPress={cancel}
          />
          <View class="flex-1" />
          <Button
            testID="close-quit"
            text={t("windowClose.quit")}
            variant="outline"
            style={actionStyle(s)}
            disabled={saving()}
            onPress={() => choose("quit")}
          />
          <If when={s.go.trayVisible()}>
            <Button
              testID="close-tray"
              text={t("windowClose.tray")}
              style={actionStyle(s)}
              disabled={saving()}
              onPress={() => choose("tray")}
            />
          </If>
        </View>
      </View>
    </PageDialog>
  );
}
