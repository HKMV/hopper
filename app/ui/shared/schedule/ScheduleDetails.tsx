import { computed, Text, View } from "nsgo";
import { Button } from "nsgo/ui";
import { IconButton } from "../Tooltip";
import { t } from "nsgo/i18n";
import type { State } from "../../state/workspace";
import { Cards } from "../tasks/TaskCards";
import { Note } from "../Typography";
import { actionStyle } from "../controls";

export function ScheduleDetails(p: {
  s: State;
  prefix: string;
  owner?: string;
  title: string;
  summary?: string;
  ids: number[];
  start: string;
  dismiss: () => void;
}) {
  const s = p.s,
    c = s.colors;
  const list = computed(() => {
    s.revision();
    return p.ids.length ? s.go.scheduleCards(p.ids) || [] : [];
  });
  return (
    <View testID={p.prefix + "-detail"} class="rounded-xl gap-2 p-2" style={{ backgroundColor: c().rail }}>
      <View class="flex-row items-center gap-1">
        <Text class="flex-1 min-w-0" style={{ color: c().text, fontWeight: 600, fontSize: 14 }}>
          {p.title}
        </Text>
        <If when={s.span() > 0}>
          <Button
            testID={p.prefix + "-drill"}
            style={actionStyle(s)}
            variant="tinted"
            text={t(s.span() === 2 ? "scheduleViews.month" : "scheduleViews.week")}
            onPress={() => s.period(s.span() - 1, p.start)}
          />
        </If>
        <IconButton
          s={s}
          testID={p.prefix + "-close"}
          icon={s.phone() ? "chevron-up" : "x"}
          size={actionStyle(s).height}
          iconSize={16}
          accessibilityLabel={t(s.phone() ? "scheduleViews.collapse" : "preferences.close")}
          onPress={p.dismiss}
        />
      </View>
      <If when={!!p.summary}>
        <Note s={s} text={p.summary || ""} />
      </If>
      <If when={!list().length}>
        <Note s={s} text={t("scheduleViews.empty")} />
      </If>
      <If when={s.tab() !== 3 && !!p.start}>
        <Button
          testID={p.prefix + "-assign"}
          style={{ ...actionStyle(s), alignSelf: "flex-start" }}
          variant="tinted"
          text={t("views.assign")}
          onPress={() => s.startFor(p.owner || "", p.start)}
        />
      </If>
      <Cards s={s} list={list()} prefix={p.prefix + "-item-"} />
    </View>
  );
}
