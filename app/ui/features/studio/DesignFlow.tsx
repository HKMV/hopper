import { computed, Text, View } from "nsgo";
import { Button as Row } from "nsgo/base";
import { Button, Meter } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { draft } from "hopper/native";
import type { State } from "../../state/workspace";
import { nextStage, readBook, sections, stageStatus, type Section } from "./design";
import { actionStyle } from "../../shared/controls";

export function DesignFlow(p: {
  s: State;
  task: draft;
  staged: number;
  disabled: boolean;
  open: (section: Section) => void;
  split: () => void;
  plan: () => void;
}) {
  const c = p.s.colors;
  const book = computed(() => readBook(p.task));
  const status = (key: Section) => stageStatus(book(), p.task, key);
  const approved = computed(() => sections.filter((key) => status(key) === "confirmed").length);
  const next = computed(() => nextStage(book(), p.task));
  const split = () => !p.task.parentID && !p.task.finished && !p.task.container;
  const plan = () => !p.task.container && !p.task.finished && !p.staged;
  const action = () =>
    next()
      ? t("studioFlow.next", { stage: t("studio." + next()) })
      : split()
        ? t("studioFlow.split")
        : t("studioFlow.plan");
  function proceed() {
    const stage = next();
    if (stage) p.open(stage);
    else if (split()) p.split();
    else if (plan()) p.plan();
  }
  return (
    <View class="gap-2 rounded-xl p-3" style={{ backgroundColor: c().canvas }}>
      <If
        when={!book().unreadable}
        else={<Text style={{ fontSize: 13, color: c().warn }}>{t("studioFlow.unreadable")}</Text>}
      >
        <View class="flex-row items-center gap-2">
          <Text testID="flow-progress" style={{ fontSize: 14, fontWeight: 600, color: c().text }}>
            {t("flowAI.progress", { count: approved() })}
          </Text>
          <View class="flex-1">
            <Meter value={approved() / 4} />
          </View>
        </View>
        <View class="flex-row flex-wrap gap-2">
          <Each of={sections.slice()} key="index">
            {(section) => (
              <Row
                testID={"edit-design-" + section()}
                class="flex-row items-center rounded-lg px-2 gap-1 active:opacity-70"
                disabled={p.disabled}
                onPress={() => p.open(section())}
                style={{
                  minHeight: actionStyle(p.s).height,
                  flexBasis: "46%",
                  flexGrow: 1,
                  backgroundColor: c().surface,
                }}
              >
                <Text style={{ fontSize: 13, color: c().text }}>{t("studio." + section())}</Text>
                <Text
                  class="flex-1"
                  style={{
                    fontSize: 12,
                    textAlign: "right",
                    color:
                      status(section()) === "review"
                        ? c().warn
                        : status(section()) === "empty"
                          ? c().muted
                          : c().accent,
                  }}
                >
                  {t(
                    status(section()) === "proposal"
                      ? "flowAI.proposal"
                      : status(section()) === "review"
                        ? "studioFlow.recheck"
                        : "studio." + status(section()),
                  )}
                </Text>
              </Row>
            )}
          </Each>
        </View>
        <If when={split() || plan()}>
          <Text style={{ color: c().muted, fontSize: 13 }}>
            {[
              split() ? (p.staged ? t("studioFlow.staged", { count: p.staged }) : t("flowAI.tasks")) : "",
              plan() ? t(p.task.plan && p.task.owner ? "flowAI.planned" : "flowAI.unscheduled") : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </If>
        <If when={!!next() || split() || plan()}>
          <Button
            testID="flow-next"
            variant="tinted"
            style={actionStyle(p.s)}
            text={action()}
            disabled={p.disabled}
            onPress={proceed}
          />
        </If>
      </If>
    </View>
  );
}
