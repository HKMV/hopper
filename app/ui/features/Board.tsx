import { Text, View } from "nsgo";
import { Icon, Tabs } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { stages, type State } from "../state";
import { Heading, Note } from "../shared/Typography";
import { Cards } from "../shared/TaskCards";

export function Board({ s }: { s: State }) {
  const c = s.colors,
    items = (lane: number) => s.data().lanes?.[lane] || [];
  return (
    <View class="gap-3">
      <View class="flex-row items-center gap-2">
        <Heading s={s} title={t("board.title")} />
        <View class="flex-1" />
        <Note s={s} text={t("board.scheduled", { count: s.data().count })} />
      </View>
      <If when={s.data().unplanned}>
        <Note s={s} text={t("board.unplanned", { count: s.data().unplanned })} />
      </If>
      <If when={s.phone()}>
        <Tabs
          variant="segmented"
          equal
          size="small"
          accessibilityLabel={t("board.title")}
          options={stages.map((stage, i) => ({
            label: t(stage) + "  " + items(i).length,
            value: String(i),
            testID: `lane-${i}`,
          }))}
          value={String(s.lane())}
          onChange={({ value }) => s.lane.set(Number(value))}
        />
      </If>
      <View class="flex-row gap-3 items-start">
        <Each of={stages}>
          {(stage, i) => (
            <If when={!s.phone() || i() === s.lane()}>
              <View
                class="flex-1 min-w-0 gap-3 rounded-xl"
                style={{ backgroundColor: s.phone() ? undefined : c().canvas, padding: s.phone() ? 0 : 10 }}
              >
                <If when={!s.phone()}>
                  <View class="flex-row items-center gap-2 px-1 py-1">
                    <View
                      class="rounded-full"
                      style={{
                        width: 9,
                        height: 9,
                        backgroundColor: i() === 0 ? "#D99B3A" : i() === 1 ? c().accent : "#8191AC",
                      }}
                    />
                    <Text style={{ fontSize: 15, fontWeight: 600, color: c().text }}>{t(stage())}</Text>
                    <View class="flex-1" />
                    <View class="rounded-full px-2 py-1" style={{ backgroundColor: c().surface }}>
                      <Note s={s} text={String(items(i()).length)} />
                    </View>
                  </View>
                </If>
                <Cards s={s} list={items(i())} />
                <If when={!items(i()).length}>
                  <View
                    class="items-center justify-center gap-3 rounded-lg py-6 px-3"
                    style={{ borderWidth: 1, borderColor: c().line }}
                  >
                    <Icon name="clipboard-list" size={21} color={c().muted} />
                    <Note s={s} text={t("board.emptyLane")} />
                  </View>
                </If>
              </View>
            </If>
          )}
        </Each>
      </View>
    </View>
  );
}
