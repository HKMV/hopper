import { Scroll, View } from "nsgo";
import { Button, Radio, RadioGroup, Switch } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type preferences } from "hopper/native";
import { type State } from "../state";
import { Heading, Note } from "../shared/Typography";

export function Settings({ s }: { s: State }) {
  function choice(id: string, key: string, field: keyof preferences, value: string) {
    return (
      <Radio
        testID={id}
        checked={(s.prefs()[field] || "") === value}
        text={t("settings." + key)}
        onChange={({ checked }) => {
          if (checked) s.configure({ [field]: value });
        }}
      />
    );
  }
  return (
    <Scroll class="flex-1">
      <View class="self-center gap-4" style={{ width: "100%", maxWidth: 620 }}>
        <View class="flex-row items-center gap-3">
          <Button
            variant="secondary"
            testID="close-settings"
            text={t("common.close")}
            onPress={() => s.navigate(s.tab())}
          />
          <Heading s={s} title={t("nav.settings")} />
        </View>
        <View
          class="gap-3 p-4 rounded-xl"
          style={{ backgroundColor: s.colors().surface, borderColor: s.colors().line, borderWidth: 1 }}
        >
          <View class="flex-row items-center gap-2">
            <View class="flex-1">
              <Heading s={s} title={t("capture.title")} />
            </View>
            <If when={s.shortcut() !== "manual"}>
              <Switch
                testID="hotkey"
                accessibilityLabel={t("capture.title")}
                checked={!s.prefs().noShortcut}
                onChange={({ checked }) => s.configure({ noShortcut: !checked })}
              />
            </If>
          </View>
          <Note s={s} text={t("capture." + s.shortcut())} />
          <If when={s.shortcut() === "ready"}>
            <Note s={s} text={t("capture.browser")} />
          </If>
        </View>
        <View
          class="gap-2 p-4 rounded-xl"
          style={{ backgroundColor: s.colors().surface, borderColor: s.colors().line, borderWidth: 1 }}
        >
          <Heading s={s} title={t("settings.appearance")} />
          <RadioGroup accessibilityLabel={t("settings.appearance")}>
            {choice("theme-teal", "teal", "theme", "")}
            {choice("theme-indigo", "indigo", "theme", "indigo")}
          </RadioGroup>
        </View>
        <View
          class="gap-2 p-4 rounded-xl"
          style={{ backgroundColor: s.colors().surface, borderColor: s.colors().line, borderWidth: 1 }}
        >
          <Heading s={s} title={t("settings.mode")} />
          <RadioGroup accessibilityLabel={t("settings.mode")}>
            {choice("mode-system", "automatic", "mode", "")}
            {choice("mode-light", "light", "mode", "light")}
            {choice("mode-dark", "dark", "mode", "dark")}
          </RadioGroup>
        </View>
        <View
          class="gap-2 p-4 rounded-xl"
          style={{ backgroundColor: s.colors().surface, borderColor: s.colors().line, borderWidth: 1 }}
        >
          <Heading s={s} title={t("settings.language")} />
          <RadioGroup accessibilityLabel={t("settings.language")}>
            {choice("lang-system", "automatic", "language", "")}
            {choice("lang-zh", "chinese", "language", "zh-Hans")}
            {choice("lang-en", "english", "language", "en")}
          </RadioGroup>
        </View>
      </View>
    </Scroll>
  );
}
