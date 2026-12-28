import { Scroll, View } from "nsgo";
import { Button, Radio, RadioGroup } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type preferences } from "hopper/native";
import { type State } from "../state";
import { Heading } from "../shared/Typography";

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
        <View class="gap-2">
          <Heading s={s} title={t("settings.appearance")} />
          <RadioGroup accessibilityLabel={t("settings.appearance")}>
            {choice("theme-teal", "teal", "theme", "")}
            {choice("theme-indigo", "indigo", "theme", "indigo")}
          </RadioGroup>
        </View>
        <View class="gap-2">
          <Heading s={s} title={t("settings.mode")} />
          <RadioGroup accessibilityLabel={t("settings.mode")}>
            {choice("mode-system", "automatic", "mode", "")}
            {choice("mode-light", "light", "mode", "light")}
            {choice("mode-dark", "dark", "mode", "dark")}
          </RadioGroup>
        </View>
        <View class="gap-2">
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
