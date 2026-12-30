import { Clipboard, Text, View } from "nsgo";
import { Button, Meter } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../state";
import { Heading, Note } from "../shared/Typography";
import { Cards } from "../shared/TaskCards";

export function People({ s }: { s: State }) {
  const c = s.colors,
    report = () => s.tab() === 3;
  async function copy() {
    try {
      await Clipboard.writeText(s.data().report || "");
      s.notice.set("report.copied");
    } catch {
      s.notice.set("report.copyError");
    }
  }
  return (
    <View class="gap-3">
      <If when={report()} else={
        <View class="flex-row items-center gap-2">
          <View class="flex-1 min-w-0">
            <Heading s={s} title={t("team.workload")} />
          </View>
          <Button
            testID="manage-people"
            icon="users"
            text={t("directory.people")} variant="tinted"
            size={s.phone() ? "default" : "small"}
            onPress={() => s.page.set("person")}
          />
        </View>
      }>
        <Heading s={s} title={t(["report.weekly", "report.monthly", "report.annual"][s.span()])} />
      </If>
      <If when={report()} else={<Note s={s} text={t("team.workDays", { days: s.data().capacity })} />}>
        <Note s={s} text={t("report.summary", { count: s.data().count, days: s.data().days })} />
        <If when={s.data().count} else={<Note s={s} text={t("report.empty")} />}>
          <Button
            testID="copy" variant="primary"
            text={t(s.notice() === "report.copied" ? "report.copied" : "report.copy")}
            onPress={copy}
          />
        </If>
      </If>
      <If when={!report() && !s.data().count}>
        <Note s={s} text={t("team.noPlans")} />
      </If>
      <Each of={s.data().groups || []} key={(g) => g.name}>
        {(g) => (
          <View class="rounded-xl min-w-0" style={{flexDirection:s.phone()?"column":"row",borderWidth:1,borderColor:c().line,backgroundColor:c().surface}}>
            <View class="gap-3 p-4 min-w-0" style={{width:s.phone()?"100%":"34%",borderColor:c().line,borderRightWidth:s.phone()?0:1,borderBottomWidth:s.phone()?1:0}}>
              <View class="flex-row items-center gap-3">
                <View class="rounded-full items-center justify-center" style={{width:32,height:32,backgroundColor:g().over?c().amberTint:c().tint}}>
                  <Text style={{fontSize:15,fontWeight:700,color:g().over?c().amber:c().accent}}>{g().name?.slice(0,1).toUpperCase()}</Text>
                </View>
                <View class="flex-1 min-w-0">
                  <Heading s={s} title={g().name || ""} />
                </View>
                <Text style={{ color: c().accent, fontWeight: 700 }}>
                  {t("common.days", { days: g().used })}
                </Text>
              </View>
              <If when={!report()}>
                <Meter value={g().ratio} variant={g().over ? "warn" : "accent"} />
                <Text style={{ color: g().over ? c().warn : c().muted, fontSize: 13 }}>
                  {t(g().over ? "team.over" : "team.available", { days: g().balance })}
                </Text>
              </If>
            </View>
            <View class="gap-2 min-w-0 p-2" style={{backgroundColor:c().rail,flexGrow:1,flexBasis:s.phone()?"auto":0}}>
              <Cards s={s} list={g().items || []} prefix={report() ? "report-" : "item-"} />
            </View>
          </View>
        )}
      </Each>
      <If when={!report() && s.data().unowned?.length}>
        <Heading s={s} title={t("team.needsOwner")} />
        <Cards s={s} list={s.data().unowned || []} />
        <Button testID="go-pool" text={t("team.goPool")} variant="tinted" onPress={() => s.navigate(0)} />
      </If>
      <If when={!report() && s.data().waiting?.length}>
        <Heading s={s} title={t("team.needsPlan")} />
        <Cards s={s} list={s.data().waiting || []} />
      </If>
    </View>
  );
}
