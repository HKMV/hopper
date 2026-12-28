import { Canvas, Path2D, mount, safeAreaInsets, Scroll, Text, View } from "nsgo";
import { t } from "nsgo/i18n";
import { createState, tabs, type State } from "./state";
import { Action, Heading, Note } from "./controls";
import { Editor, Settings } from "./forms";
import { Pool, Board, People } from "./pages";

// 20-point line icons use the current palette on every platform.
const icons = [
  "M2 12 L5 4 H15 L18 12 V16 H2 Z M2 11 H7 L8 13 H12 L13 11 H18",
  "M3 4 H17 V16 H3 Z M8 4 V16 M13 4 V16",
  "M11 7 A3 3 0 1 1 5 7 A3 3 0 1 1 11 7 M2 17 Q2 12 8 12 Q14 12 14 17 M14 5 Q18 7 14 10 M15 12 Q18 13 18 16",
  "M3 3 V17 H18 M7 13 V10 M11 13 V5 M15 13 V8",
];

function Navigation({ s }: { s: State }) {
  const c = s.colors;
  return (
    <View style={{ flexDirection: s.phone() ? "row" : "column", gap: s.phone() ? 2 : 7 }}>
      <Each of={tabs}>
        {(tab, i) => (
          <View
            role="button"
            testID={"nav-" + i()}
            onPress={() => s.navigate(i())}
            class="items-center rounded-xl active:opacity-75"
            style={{
              flexDirection: s.phone() ? "column" : "row",
              gap: s.phone() ? 4 : 12,
              paddingVertical: 10,
              paddingHorizontal: s.phone() ? 0 : 14,
              flexGrow: s.phone() ? 1 : 0,
              backgroundColor: i() === s.tab() ? c().tint : c().surface,
            }}
          >
            <Canvas
              style={{ width: 20, height: 20 }}
              draw={(ctx) => {
                ctx.strokeStyle = i() === s.tab() ? c().accent : c().muted;
                ctx.lineWidth = 1.6;
                ctx.lineJoin = "round";
                ctx.lineCap = "round";
                ctx.stroke(new Path2D(icons[i()]));
              }}
            />
            <Text
              style={{
                fontSize: s.phone() ? 12 : 15,
                fontWeight: 600,
                color: i() === s.tab() ? c().accent : c().muted,
              }}
            >
              {t(tab())}
            </Text>
          </View>
        )}
      </Each>
    </View>
  );
}

function Timeline({ s }: { s: State }) {
  const c = s.colors;
  return (
    <View class="gap-3">
      <View class="items-center gap-2" style={{ flexDirection: s.phone() ? "column" : "row" }}>
        <View class="flex-row items-center gap-1">
          <Action
            s={s}
            id="previous"
            label="‹"
            small
            press={() => s.period(s.span(), s.data().previous || "")}
          />
          <Text style={{ fontSize: s.phone() ? 14 : 17, color: c().text, fontWeight: 600 }}>
            {s.data().label}
          </Text>
          <Action s={s} id="next" label="›" small press={() => s.period(s.span(), s.data().next || "")} />
        </View>
        <If when={!s.phone()}>
          <View class="flex-1" />
        </If>
        <View class="flex-row gap-1">
          <Action s={s} id="today" small label={t("common.today")} press={() => s.period(s.span(), "")} />
          <Each of={["period.week", "period.month", "period.year"]}>
            {(key, i) => (
              <Action
                s={s}
                id={"span-" + i()}
                small
                active={s.span() === i()}
                label={t(key())}
                press={() => s.period(i(), s.anchor())}
              />
            )}
          </Each>
        </View>
      </View>
      <If when={s.span() > 0}>
        <View class="flex-row flex-wrap">
          <Each of={s.data().cells || []} key={(cell) => cell.index}>
            {(cell) => (
              <View class="p-1" style={{ width: s.phone() ? "50%" : "25%" }}>
                <View
                  role="button"
                  class="rounded-xl gap-1 p-3 active:opacity-70"
                  testID={"period-" + cell().index}
                  style={{ backgroundColor: c().surface, borderColor: c().line, borderWidth: 1 }}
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
                  <View
                    class="rounded-full h-1 mt-1"
                    style={{ backgroundColor: cell().count ? c().accent : c().canvas }}
                  />
                </View>
              </View>
            )}
          </Each>
        </View>
      </If>
    </View>
  );
}

function Home({ s }: { s: State }) {
  const c = s.colors;
  return (
    <View class="flex-1 gap-3">
      <View class="flex-row items-center gap-2">
        <Text class="flex-1" style={{ fontSize: s.phone() ? 21 : 27, fontWeight: 700, color: c().text }}>
          {t(tabs[s.tab()])}
        </Text>
        <If when={s.phone()}>
          <Action s={s} id="settings" small label={t("nav.settings")} press={() => s.page.set("settings")} />
        </If>
        <Action
          s={s}
          id="new"
          primary
          small={s.phone()}
          label={"＋ " + t("editor.new")}
          press={() => s.edit(0)}
        />
      </View>
      <Scroll class="flex-1">
        <View class="gap-5 pb-6">
          <If
            when={s.tab() === 0}
            else={
              <View class="gap-5">
                <Timeline s={s} />
                <If when={s.tab() === 1} else={<People s={s} />}>
                  <Board s={s} />
                </If>
              </View>
            }
          >
            <Pool s={s} />
          </If>
        </View>
      </Scroll>
    </View>
  );
}

function App() {
  const s = createState(),
    c = s.colors,
    inset = safeAreaInsets();
  return (
    <View
      class="flex-1"
      style={{
        backgroundColor: c().canvas,
        paddingTop: inset().top,
        paddingBottom: inset().bottom,
        paddingLeft: inset().left,
        paddingRight: inset().right,
        flexDirection: s.phone() ? "column" : "row",
      }}
    >
      <If when={!s.phone() && s.page() === "home" && !s.data().failed}>
        <View
          class="gap-6 px-4 py-6"
          style={{ width: 186, backgroundColor: c().surface, borderRightWidth: 1, borderColor: c().line }}
        >
          <View class="flex-row items-center gap-3 px-2">
            <View
              class="rounded-xl items-center justify-center"
              style={{ width: 34, height: 34, backgroundColor: c().fill }}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: 800, fontSize: 21 }}>H</Text>
            </View>
            <Heading s={s} title={t("app.name")} />
          </View>
          <Navigation s={s} />
          <View class="flex-1" />
          <Action s={s} id="settings" label={t("nav.settings")} press={() => s.page.set("settings")} />
        </View>
      </If>
      <View class="flex-1 min-w-0" style={{ padding: s.phone() ? 12 : 24 }}>
        <If when={s.data().preferenceError}>
          <Note s={s} text={t("settings.error")} />
        </If>
        <If when={s.notice() && s.notice() !== "report.copied"}>
          <Text class="pb-2" style={{ color: c().warn }}>
            {t(s.notice())}
          </Text>
        </If>
        <If
          when={s.data().failed}
          else={
            <If
              when={s.page() === "edit"}
              else={
                <If when={s.page() === "settings"} else={<Home s={s} />}>
                  <Settings s={s} />
                </If>
              }
            >
              <Editor s={s} />
            </If>
          }
        >
          <Heading s={s} title={t("storage.error")} />
          <Note s={s} text={t("storage.hint")} />
        </If>
      </View>
      <If when={s.phone() && s.page() === "home" && !s.data().failed}>
        <View class="p-1" style={{ backgroundColor: c().surface, borderTopWidth: 1, borderColor: c().line }}>
          <Navigation s={s} />
        </View>
      </If>
    </View>
  );
}

mount(App);
