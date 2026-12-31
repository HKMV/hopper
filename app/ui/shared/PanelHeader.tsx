import { Text, View } from "nsgo";
import { Button, Icon } from "nsgo/ui";
import { IconButton } from "./Tooltip";
import { t } from "nsgo/i18n";
import type { State } from "../state/workspace";
import { PageHeader } from "./PageHeader";
import { actionStyle } from "./controls";

export function PanelHeader(p: {
  s: State;
  title: string;
  schedule?: boolean;
  directory?: "project" | "person";
  onClose: () => void;
  saveText?: string;
  onSave?: () => void;
  backID?: string;
  saveID?: string;
  busy?: boolean;
  disabled?: boolean;
}) {
  const s = p.s,
    c = s.colors;
  const backID = () =>
    p.backID ||
    (p.schedule ? "close-advice" : p.directory ? "close-directory" : p.onSave ? "cancel" : "close-settings");
  const saveID = () => p.saveID || "save";
  return (
    <View style={{ backgroundColor: c().surface }}>
      <If
        when={s.phone()}
        else={
          <View
            class="flex-row items-center gap-2"
            style={{ minHeight: 66, paddingHorizontal: 22, borderBottomWidth: 1, borderColor: c().line }}
          >
            <View
              class="items-center justify-center rounded-lg"
              style={{ width: 34, height: 34, backgroundColor: c().tint }}
            >
              <Icon
                name={
                  p.schedule
                    ? "calendar-days"
                    : p.directory === "project"
                      ? "inbox"
                      : p.directory
                        ? "users"
                        : p.onSave
                          ? "file-text"
                          : "settings"
                }
                size={17}
                color={c().accent}
              />
            </View>
            <Text
              role="header"
              class="flex-1"
              style={{ fontSize: 19, fontWeight: 700, numberOfLines: 1, color: c().text }}
            >
              {p.title}
            </Text>
            <If
              when={!!p.onSave}
              else={
                <IconButton
                  s={s}
                  testID={backID()}
                  icon="x"
                  accessibilityLabel={t("preferences.close")}
                  size={actionStyle(s).height}
                  iconSize={18}
                  disabled={p.busy}
                  onPress={p.onClose}
                />
              }
            >
              <Button
                style={actionStyle(s)}
                testID={backID()}
                variant="secondary"
                disabled={p.busy}
                text={t("common.cancel")}
                onPress={p.onClose}
              />
              <Button
                style={actionStyle(s)}
                testID={saveID()}
                text={p.saveText}
                variant="primary"
                busy={p.busy}
                disabled={p.busy || p.disabled}
                onPress={p.onSave}
              />
            </If>
          </View>
        }
      >
        <PageHeader
          s={s}
          title={p.title}
          backID={backID()}
          back={p.onClose}
          busy={p.busy}
          action={
            p.onSave
              ? {
                  id: saveID(),
                  text: p.saveText || t("common.save"),
                  press: p.onSave,
                  disabled: p.disabled,
                  busy: p.busy,
                }
              : undefined
          }
        />
      </If>
      <If when={s.notice()}>
        <Text class="px-4 py-2" style={{ color: c().warn, fontSize: 13 }}>
          {t(s.notice())}
        </Text>
      </If>
    </View>
  );
}
