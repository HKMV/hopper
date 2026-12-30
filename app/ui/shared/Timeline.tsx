import { Button as CellButton } from "nsgo/base";
import { Text, View } from "nsgo";
import { Button, IconButton, Tabs } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";
import { Note } from "./Typography";

export function Timeline({ s }: { s: State }) {
  const c = s.colors;
  return (
    <View class="gap-3">
      <View class="items-center gap-2 rounded-xl" style={{ borderWidth:1,borderColor:c().line,padding:s.phone()?6:11,backgroundColor:c().surface, flexDirection: s.phone() ? "column" : "row" }}>
        <View class="flex-row items-center gap-1">
          <IconButton
            testID="previous"
            icon="chevron-left"
            size={s.phone() ? 40 : 32}
            iconSize={16}
            accessibilityLabel={t("period.previous")}
            onPress={() => s.period(s.span(), s.data().previous || "")}
          />
          <Text style={{ fontSize: s.phone() ? 15 : 18, color: c().text, fontWeight: 600 }}>
            {s.data().label}
          </Text>
          <IconButton
            testID="next"
            icon="chevron-right"
            size={s.phone() ? 40 : 32}
            iconSize={16}
            accessibilityLabel={t("period.next")}
            onPress={() => s.period(s.span(), s.data().next || "")}
          />
        </View>
        <If when={!s.phone()}>
          <View class="flex-1" />
        </If>
        <View class="flex-row items-center gap-1 p-1 rounded-lg" style={{ backgroundColor: c().canvas }}>
          <Button
            variant="secondary"
            testID="today"
            size="small"
            text={t("common.today")}
            onPress={() => s.period(s.span(), "")}
          />
          <View class="justify-center">
            <Tabs
              variant="segmented"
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
  const c = s.colors;
  const peak = () => Math.max(1, ...(s.data().cells || []).map((it) => it.count));
  return (
    <If when={s.span() > 0}>
      <View class="flex-row flex-wrap">
        <Each of={s.data().cells || []} key={(cell) => cell.index}>
          {(cell) => (
            <View class="p-1" style={{ width: s.phone() ? "50%" : "25%" }}>
              <CellButton
                class="rounded-lg gap-1 active:opacity-70"
                testID={"period-" + cell().index}
                style={{
                  paddingHorizontal: s.phone() ? 9 : 13,
                  paddingVertical: s.phone() ? 9 : 13,
                  backgroundColor: c().surface,
                  borderColor: cell().count ? c().accent : c().line,
                  borderWidth: 1,
                }}
                onPress={() => s.period(s.span() - 1, cell().start || "")}
              >
                <View class="flex-row items-center">
                  <Text class="flex-1" style={{ color: c().text, fontSize: 15, fontWeight: 600 }}>
                    {s.span() === 2
                      ? t("period.monthName", { month: cell().first })
                      : t("period.dayRange", { first: cell().first, last: cell().last })}
                  </Text>
                  <Text style={{ fontSize: 16, color: c().accent }}>›</Text>
                </View>
                <Note s={s} text={t("period.cell", { count: cell().count, days: cell().days })} />
                <If when={!s.phone()}>
                  <View class="rounded-full h-1 mt-1" style={{ backgroundColor: c().line }}>
                    <View
                      class="rounded-full h-1"
                      style={{ width: `${(100 * cell().count) / peak()}%`, backgroundColor: c().accent }}
                    />
                  </View>
                </If>
              </CellButton>
            </View>
          )}
        </Each>
      </View>
    </If>
  );
}
