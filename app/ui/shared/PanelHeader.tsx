import { Text, View } from "nsgo";
import { Button, Icon, IconButton } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";

export function PanelHeader(p: {
  s: State;
  title: string;
  schedule?: boolean;
  directory?: "project" | "person";
  onClose: () => void;
  saveText?: string;
  onSave?: () => void;
}) {
  const s = p.s,
    c = s.colors;
  return (
    <View style={{ borderBottomWidth: 1, borderColor: c().line, backgroundColor: c().surface }}>
      <View
        class="flex-row items-center gap-2"
        style={{ minHeight: s.phone() ? 58 : 66, paddingHorizontal: s.phone() ? 12 : 22 }}
      >
        <If when={!s.phone()}>
          <View class="items-center justify-center rounded-lg" style={{ width: 34, height: 34, backgroundColor: c().tint }}>
            <Icon name={p.schedule ? "calendar-days" : p.directory === "project" ? "inbox" : p.directory ? "users" : p.onSave ? "file-text" : "settings"} size={17} color={c().accent} />
          </View>
        </If>
        <Text role="header" class="flex-1" style={{ fontSize: s.phone() ? 16 : 19, fontWeight: 700, numberOfLines: 1, color: c().text }}>
          {p.title}
        </Text>
        <If when={!!p.onSave} else={
          <IconButton
            testID={p.schedule ? "close-advice" : p.directory ? "close-directory" : "close-settings"}
            icon="x"
            accessibilityLabel={t("common.close")}
            size={s.phone() ? 40 : 32}
            iconSize={18}
            onPress={p.onClose}
          />
        }>
          <Button variant="secondary" testID="cancel" text={t("common.cancel")} onPress={p.onClose} />
          <Button testID="save" text={p.saveText} variant="primary" onPress={p.onSave} />
        </If>
      </View>
      <If when={s.notice()}>
        <Text class="px-4 pb-2" style={{ color: c().warn, fontSize: 13 }}>{t(s.notice())}</Text>
      </If>
    </View>
  );
}
