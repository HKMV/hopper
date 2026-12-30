import { ActionFooter } from "../shared/ActionFooter";
import { batch, computed, Scroll, signal, Text, View } from "nsgo";
import { ActionPanel } from "../shared/ActionPanel";
import { DiscardChanges } from "./DiscardChanges";
import { Button, DatePicker, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { card } from "hopper/native";
import { stages, type State } from "../state";

// Dragging to a lane proposes a change. Until confirmation the owner, dates and
// current lane stay untouched, including when a dependency blocks the change.
export function boardDraft(s: State, item: card, target: number) {
  const before = s.go.edit(item.id);
  return {
    item,
    target,
    before,
    owner: signal(before.owner || ""),
    plan: signal(before.plan || ""),
    busy: signal(false),
    error: signal(""),
    confirming: signal(false),
  };
}

export function BoardActions(p: { s: State; draft: ReturnType<typeof boardDraft>; close: () => void }) {
  const s = p.s,
    c = s.colors;
  const { item, target, before, owner, plan, busy, error, confirming } = p.draft;
  const touchSize = () => (s.touch() ? { minHeight: 44, minWidth: 44 } : {});
  const names = computed(() => {
    const people = s.data().people || [];
    const term = owner().trim().toLowerCase();
    // An exact current choice should still offer other assignees in one tap.
    const choices =
      !term || people.includes(owner()) ? people : people.filter((name) => name.toLowerCase().includes(term));
    return choices.slice(0, 5);
  });
  function close() {
    if (busy()) return;
    if (s.phone() && (owner() !== (before.owner || "") || plan() !== (before.plan || ""))) {
      confirming.set(true);
    } else p.close();
  }
  async function save(finished: boolean) {
    if (busy()) return;
    const name = target === 0 ? "" : owner().trim();
    if (!name && (finished || target === 1)) {
      error.set(finished ? "editor.needOwner" : "uxboard.needOwner");
      return;
    }
    const latest = s.go.edit(item.id);
    if (
      latest.plan !== before.plan ||
      latest.owner !== before.owner ||
      latest.finished !== before.finished ||
      !latest.text ||
      latest.container
    ) {
      error.set("uxboard.changed");
      return;
    }
    busy.set(true);
    error.set("");
    try {
      const result = await s.go.save({ ...latest, owner: name, plan: plan(), finished }, s.tab());
      if (result.error) {
        error.set(result.error);
        return;
      }
      batch(() => {
        s.revision.update((n) => n + 1);
        if (s.tab() === 1 && s.page() === "home") {
          if (result.anchor && (plan() !== before.plan || !plan())) s.anchor.set(result.anchor);
          s.lane.set(result.lane);
        }
        p.close();
      });
    } catch {
      error.set("storage.writeError");
    } finally {
      busy.set(false);
    }
  }
  return (
    <ActionPanel
      s={s}
      id="board-actions"
      title={t("uxboard.actions") + "  #" + item.id}
      close={close}
      height={target === 0 ? 265 : 540}
      width={450}
      footer={
        <View class="gap-2">
          <If when={!!error()}>
            <Text
              class="px-4 pt-2"
              testID="board-error"
              role="alert"
              style={{ fontSize: 13, color: c().warn }}
            >
              {t(error())}
            </Text>
          </If>
          <ActionFooter
            s={s}
            secondary={s.phone() ? undefined : { id: "board-cancel", text: t("common.cancel"), press: close }}
            primary={{
              id: "board-save",
              busy: busy(),
              text: target >= 0 ? t("uxboard.move", { stage: t(stages[target]) }) : t("common.save"),
              press: () => save(target < 0 ? !!before.finished : target === 2),
            }}
          />
        </View>
      }
    >
      <Scroll class="flex-1" keyboardShouldPersistTaps="handled">
        <View style={{ padding: s.phone() ? 16 : 20 }} class="gap-3">
          <Text style={{ fontSize: 17, lineHeight: 23, fontWeight: 700, numberOfLines: 2, color: c().text }}>
            {item.title}
          </Text>
          <If
            when={target === 0}
            else={
              <View class="gap-2">
                <If when={target > 0 && !before.owner}>
                  <Text style={{ fontSize: 13, color: c().muted }}>
                    {t("uxboard.assignFirst", { stage: t(stages[target]) })}
                  </Text>
                </If>
                <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("editor.owner")}</Text>
                <View class="flex-row items-center gap-2">
                  <View class="flex-1 min-w-0">
                    <Input
                      testID="board-owner"
                      accessibilityLabel={t("editor.owner")}
                      value={owner()}
                      disabled={busy()}
                      placeholder={t("editor.ownerHint")}
                      onChange={(e) => {
                        owner.set(e.value);
                        error.set("");
                      }}
                      style={{ height: 44 }}
                    />
                  </View>
                  <If when={!!owner()}>
                    <Button
                      testID="board-clear-owner"
                      variant="secondary"
                      style={touchSize()}
                      size={s.phone() ? "default" : "small"}
                      disabled={busy()}
                      text={t("uxboard.clear")}
                      onPress={() => {
                        owner.set("");
                        error.set("");
                      }}
                    />
                  </If>
                </View>
                <If when={!!names().length}>
                  <View class="flex-row flex-wrap gap-1">
                    <Each of={names()}>
                      {(name) => (
                        <Button
                          testID={"board-pick-" + name()}
                          text={name()}
                          style={touchSize()}
                          size={s.phone() ? "default" : "small"}
                          variant={name() === owner() ? "tinted" : "outline"}
                          disabled={busy()}
                          onPress={() => {
                            owner.set(name());
                            error.set("");
                          }}
                        />
                      )}
                    </Each>
                  </View>
                </If>
                <Text class="pt-2" style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>
                  {t("editor.planDate")}
                </Text>
                <DatePicker
                  style={{ width: "100%", ...touchSize() }}
                  testID="board-date"
                  value={plan() || null}
                  disabled={busy()}
                  firstDayOfWeek={1}
                  cleanable
                  dateFormat="%Y-%m-%d"
                  accessibilityLabel={t("editor.planDate")}
                  placeholder={t("editor.noDate")}
                  onChange={(e) => plan.set(typeof e.value === "string" ? e.value : "")}
                />
                <View class="flex-row flex-wrap gap-1">
                  <Button
                    testID="board-this"
                    text={t("period.currentWeek")}
                    style={touchSize()}
                    size={s.phone() ? "default" : "small"}
                    disabled={busy()}
                    variant={plan() === s.go.monday(0) ? "tinted" : "outline"}
                    onPress={() => plan.set(s.go.monday(0))}
                  />
                  <Button
                    testID="board-next"
                    text={t("period.nextWeek")}
                    style={touchSize()}
                    size={s.phone() ? "default" : "small"}
                    disabled={busy()}
                    variant={plan() === s.go.monday(1) ? "tinted" : "outline"}
                    onPress={() => plan.set(s.go.monday(1))}
                  />
                  <Button
                    testID="board-clear-date"
                    text={t("task.unscheduled")}
                    style={touchSize()}
                    size={s.phone() ? "default" : "small"}
                    disabled={busy()}
                    variant={!plan() ? "tinted" : "outline"}
                    onPress={() => plan.set("")}
                  />
                </View>
                <If when={!!item.blocked && !before.finished}>
                  <Text style={{ color: c().warn, fontSize: 13 }}>
                    {t("uxboard.blocked", { id: item.blocked })}
                  </Text>
                </If>
                <If when={target < 0}>
                  <Button
                    testID="board-toggle"
                    style={s.phone() ? { height: 44, borderRadius: 12 } : {}}
                    text={t(before.finished ? "editor.reopen" : "editor.complete")}
                    variant="tinted"
                    disabled={busy()}
                    onPress={() => save(!before.finished)}
                  />
                </If>
              </View>
            }
          >
            <Text style={{ fontSize: 14, lineHeight: 20, color: c().warn }}>{t("uxboard.release")}</Text>
          </If>
        </View>
      </Scroll>
      <If when={confirming()}>
        <DiscardChanges s={s} keep={() => confirming.set(false)} discard={p.close} />
      </If>
    </ActionPanel>
  );
}
