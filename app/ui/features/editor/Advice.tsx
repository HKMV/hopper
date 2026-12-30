import { HelpNote } from "../../shared/Typography";
import { Scroll, Text, View } from "nsgo";
import { Button, Icon } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { draft } from "hopper/native";
import { type State } from "../../state/workspace";
import { ActionFooter } from "../../shared/ActionFooter";
import { PanelHeader } from "../../shared/PanelHeader";
import { actionStyle } from "../../shared/controls";

// The panel owns one preview. Close returns to the same draft, apply only
// replaces its three scheduling fields and leaves persistence to the editor.
export function Advice(p: {
  s: State;
  task: () => draft;
  apply: (owner: string, days: string, plan: string) => void;
  close: () => void;
}) {
  const s = p.s,
    c = s.colors;
  const result = s.go.recommend(p.task());
  const options = result.options || [],
    refs = result.history || [];
  const basis = result.basis || "default";
  const message =
    result.error === "blocked"
      ? t("advice.blocked", { id: result.blocked })
      : t("advice." + (result.error || "error"));
  const muted = (value: string) => (
    <Text style={{ color: c().muted, fontSize: 13, lineHeight: 19 }}>{value}</Text>
  );
  const label = (value: string) => (
    <Text style={{ color: c().text, fontSize: 16, fontWeight: 700 }}>{value}</Text>
  );
  return (
    <View class="flex-1" style={{ backgroundColor: c().canvas }}>
      <PanelHeader
        schedule
        s={s}
        backID={s.phone() ? "advice-back" : undefined}
        title={t("advice.title")}
        onClose={p.close}
      />
      <Scroll class="flex-1">
        <View class="gap-4" style={{ padding: s.phone() ? 12 : 22 }}>
          <View class="gap-2">
            <Text
              style={{ color: c().text, fontSize: s.phone() ? 17 : 21, fontWeight: 700, numberOfLines: 2 }}
            >
              {p.task().headline || p.task().text?.split("\n")[0] || t("editor.new")}
            </Text>
            <HelpNote
              s={s}
              id="advice"
              summary={t("advice.summary")}
              detail={t("advice.local") + (s.phone() ? " " + t("advice.manualHint") : "")}
            />
          </View>
          <View class="gap-4" style={{ flexDirection: s.phone() ? "column" : "row" }}>
            <View class="gap-3 min-w-0" style={{ flexGrow: 1, flexBasis: s.phone() ? "auto" : 0 }}>
              <If when={!!result.error}>
                <View class="gap-2 rounded-xl p-4" style={{ backgroundColor: c().amberTint }}>
                  <Text testID="advice-error" style={{ fontSize: 14, lineHeight: 21, color: c().warn }}>
                    {message}
                  </Text>
                  <If when={!s.phone()}>
                    <Button
                      style={actionStyle(s)}
                      testID="advice-fix"
                      variant="secondary"
                      text={t("common.close")}
                      onPress={p.close}
                    />
                  </If>
                </View>
              </If>
              <Each of={options} key="index">
                {(opt, i) => (
                  <View
                    class="gap-3 rounded-xl p-4"
                    style={{
                      backgroundColor: c().surface,
                      borderWidth: 1,
                      borderColor: i() === 0 ? c().accent : c().line,
                    }}
                  >
                    <View class="flex-row items-center gap-2">
                      <View
                        class="items-center justify-center rounded-full"
                        style={{ width: 34, height: 34, backgroundColor: c().tint }}
                      >
                        <Icon name="users" size={17} color={c().accent} />
                      </View>
                      <View class="flex-1 min-w-0 gap-1">
                        <Text style={{ color: c().text, fontSize: 16, fontWeight: 700, numberOfLines: 2 }}>
                          {opt().owner}
                        </Text>
                        <Text style={{ color: c().accent, fontSize: 12 }}>
                          {t("advice." + (opt().reason || "available"))}
                        </Text>
                      </View>
                      <If when={!s.phone()}>
                        <Button
                          style={actionStyle(s)}
                          testID={"apply-advice-" + i()}
                          variant={i() === 0 ? "primary" : "outline"}
                          text={t("advice.apply")}
                          onPress={() => p.apply(opt().owner || "", result.days || "", opt().plan || "")}
                        />
                      </If>
                    </View>
                    <Text style={{ color: c().text, fontWeight: 600, fontSize: 14 }}>
                      {t("advice.span", { start: opt().plan, end: opt().finish })}
                    </Text>
                    <View class="gap-2">
                      <View class="flex-row flex-wrap gap-2">
                        <Text style={{ fontSize: 12, color: c().muted }}>
                          {t("advice.used", { used: opt().used, cap: opt().capacity })}
                        </Text>
                        <Text
                          style={{ color: opt().over ? c().warn : c().accent, fontSize: 12, fontWeight: 600 }}
                        >
                          {t("advice.remaining", { days: opt().balance })}
                        </Text>
                      </View>
                      <View
                        class="rounded-full"
                        style={{ height: 6, backgroundColor: c().track, flexDirection: "row" }}
                      >
                        <View
                          class="rounded-full"
                          style={{
                            height: 6,
                            width: `${Math.min(100, (100 * Number(opt().used || 0)) / Math.max(1, opt().capacity || 0))}%`,
                            backgroundColor: c().accent,
                          }}
                        />
                        <View
                          class="rounded-full"
                          style={{
                            height: 6,
                            width: `${Math.min(100, (100 * Number(result.days || 0)) / Math.max(1, opt().capacity || 0))}%`,
                            backgroundColor: c().amber,
                          }}
                        />
                      </View>
                    </View>
                    <If when={s.phone()}>
                      <ActionFooter
                        s={s}
                        inline
                        primary={{
                          id: "apply-advice-" + i(),
                          text: t("advice.apply"),
                          variant: i() === 0 ? "primary" : "outline",
                          press: () => p.apply(opt().owner || "", result.days || "", opt().plan || ""),
                        }}
                      />
                    </If>
                  </View>
                )}
              </Each>
            </View>
            <View class="gap-3 min-w-0" style={{ width: s.phone() ? "100%" : "39%" }}>
              <If when={!!result.days}>
                <View class="rounded-xl gap-2 p-4" style={{ backgroundColor: c().tint }}>
                  <Text style={{ fontSize: 13, color: c().accent }}>{t("advice." + basis)}</Text>
                  <Text testID="advice-estimate" style={{ fontSize: 21, fontWeight: 700, color: c().text }}>
                    {t("advice.estimate", { days: result.days })}
                  </Text>
                  <If when={!!result.earliest}>{muted(t("advice.limit", { date: result.earliest }))}</If>
                </View>
              </If>
              <If when={!!refs.length}>
                {label(t("advice.evidence") + " · " + refs.length)}
                <Each of={refs} key="index">
                  {(example) => (
                    <View class="gap-2 py-3" style={{ borderTopWidth: 1, borderColor: c().line }}>
                      <Text
                        testID={"evidence-" + example().id}
                        style={{ color: c().text, fontSize: 14, fontWeight: 600, numberOfLines: 3 }}
                      >
                        {"#" + example().id + "  " + example().title}
                      </Text>
                      {muted(
                        [example().owner, example().done, t("common.days", { days: example().days })]
                          .filter(Boolean)
                          .join(" · "),
                      )}
                      <Text style={{ fontSize: 12, color: c().accent }}>
                        {t("advice.match", { score: example().score })}
                      </Text>
                    </View>
                  )}
                </Each>
              </If>
            </View>
          </View>
        </View>
      </Scroll>
      <If when={!s.phone()}>
        <View
          class="flex-row items-center gap-2 p-3"
          style={{ backgroundColor: c().surface, borderTopWidth: 1, borderColor: c().line }}
        >
          <Text class="flex-1" style={{ fontSize: 13, color: c().muted }}>
            {t("advice.manualHint")}
          </Text>
          <Button
            style={actionStyle(s)}
            testID="advice-back"
            text={t("common.close")}
            variant="outline"
            onPress={p.close}
          />
        </View>
      </If>
    </View>
  );
}
