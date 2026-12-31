import { Text, View } from "nsgo";
import { Button, Tabs } from "nsgo/ui";
import { IconButton } from "../Tooltip";
import { t } from "nsgo/i18n";
import { type State } from "../../state/workspace";
import { rowAction } from "../controls";
import { touchTab } from "../viewPreference";
import { ScheduleCalendar } from "./ScheduleCalendar";

export function Timeline({ s }: { s: State }) {
  const c = s.colors;
  const inline = () => s.availableWidth() >= 640;
  return (
    <View
      class="gap-3"
      testID="timeline"
      panActivation={{ activeOffsetX: 16, failOffsetY: 12 }}
      onPanEnd={({ cancelled, translation, velocity }) => {
        const { x, y } = translation;
        if (
          cancelled ||
          Math.abs(x) < 2 * Math.abs(y) ||
          (Math.abs(x) < 48 && (Math.abs(x) < 20 || Math.abs(velocity.x) < 550))
        )
          return;
        s.period(s.span(), (x < 0 ? s.data().next : s.data().previous) || "");
      }}
    >
      <View
        class="items-center gap-2 rounded-xl"
        style={{
          borderWidth: 1,
          borderColor: c().line,
          padding: s.phone() ? 4 : 8,
          backgroundColor: c().surface,
          flexDirection: inline() ? "row" : "column",
        }}
      >
        <View class="flex-row items-center gap-1">
          <IconButton
            s={s}
            testID="previous"
            icon="chevron-left"
            size={rowAction.height}
            iconSize={16}
            accessibilityLabel={t("period.previous")}
            onPress={() => s.period(s.span(), s.data().previous || "")}
          />
          <Text
            testID="period-label"
            style={{ fontSize: s.phone() ? 15 : 18, color: c().text, fontWeight: 600 }}
          >
            {s.data().label}
          </Text>
          <IconButton
            s={s}
            testID="next"
            icon="chevron-right"
            size={rowAction.height}
            iconSize={16}
            accessibilityLabel={t("period.next")}
            onPress={() => s.period(s.span(), s.data().next || "")}
          />
        </View>
        <If when={inline()}>
          <View class="flex-1" />
        </If>
        <View class="flex-row items-center gap-1 p-1 rounded-lg" style={{ backgroundColor: c().canvas }}>
          <Button
            variant="secondary"
            testID="today"
            style={rowAction}
            text={t("common.today")}
            onPress={() => s.period(s.span(), "")}
          />
          <View class="justify-center">
            <Tabs
              variant="segmented"
              tabStyle={touchTab}
              size="small"
              accessibilityLabel={s.data().label}
              options={["period.week", "period.month", "period.year"].map((key, i) => ({
                value: String(i),
                label: t(key),
                testID: `span-${i}`,
              }))}
              value={String(s.span())}
              onChange={({ value }) => s.period(Number(value), s.anchor())}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

export function PeriodOverview({ s }: { s: State }) {
  return (
    <If when={s.span() > 0}>
      <ScheduleCalendar s={s} />
    </If>
  );
}
