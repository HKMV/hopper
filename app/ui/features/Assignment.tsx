import { ActionFooter } from "../shared/ActionFooter";
import { cleanup, computed, effect, keymap, Scroll, signal, Text, View } from "nsgo";
import { Button, DatePicker, Input, Meter } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { State } from "../state";
import type { card } from "hopper/native";
import { animateDisclosure } from "../shared/motion";
import { Note } from "../shared/Typography";
import { ActionPanel } from "../shared/ActionPanel";
import { DiscardChanges } from "./DiscardChanges";

type Field = "project" | "module" | "owner" | "plan" | "days";
export function Assignment(p: {
  s: State;
  tasks: card[];
  visible?: number;
  cancel: () => void;
  done: (count: number) => void;
}) {
  const s = p.s,
    c = s.colors;
  s.assigning.set(true);
  cleanup(() => {
    s.assigning.set(false);
    s.leaveAssignment.request = undefined;
  });
  const tasks = p.tasks.slice();
  const base = tasks.length === 1 ? tasks[0] : undefined;
  const hidden = () => Math.max(0, tasks.length - (p.visible ?? tasks.length));
  const reviewLimit = signal(0),
    allWeeks = signal(false);
  const preset = s.pool.handoff();
  const changed = signal<Partial<Record<Field, string>>>({
    ...(preset?.owner ? { owner: preset.owner } : {}),
    ...(preset?.days ? { days: preset.days } : {}),
    ...(preset?.plan ? { plan: preset.plan } : {}),
  });
  const value = (field: Field) => changed()[field] ?? base?.[field] ?? "";
  const busy = signal(false),
    error = signal("");
  const confirming = signal(false);
  const dirty = () =>
    Object.keys(changed()).some((name) => {
      const field = name as Field;
      return !base || value(field) !== (base[field] || "");
    });
  let afterDiscard: (() => void) | undefined;
  function discard() {
    const next = afterDiscard;
    afterDiscard = undefined;
    s.leaveAssignment.request = undefined;
    p.cancel();
    next?.();
  }
  function keep() {
    afterDiscard = undefined;
    confirming.set(false);
  }
  function close(next?: () => void) {
    if (busy() || confirming()) return;
    afterDiscard = next;
    if (dirty()) confirming.set(true);
    else discard();
  }
  s.leaveAssignment.request = close;
  effect(() => {
    if (!s.phone() && !confirming()) return keymap.bind("escape", () => close());
  });
  function set(field: Field, text: string) {
    if (busy()) return;
    const next = { ...changed(), [field]: text };
    if (field === "project" && text.trim() !== value("project").trim()) next.module = "";
    changed.set(next);
    error.set("");
  }
  const changes = computed(() => {
    const patch = changed();
    return {
      taskIDs: tasks.map((task) => task.id),
      ...patch,
      changeDays: patch.days !== undefined,
      changePlan: patch.plan !== undefined,
      changeOwner: patch.owner !== undefined,
      changeProject: patch.project !== undefined,
      changeModule: patch.module !== undefined,
    };
  });
  const preview = computed(() => {
    s.revision();
    return s.go.assignmentPreview(changes());
  });
  const weeks = computed(() => preview().weeks || []);
  const over = computed(() => weeks().filter((w) => w.over || w.projectedOver));
  const problemKey = () => error() || preview().error || "";
  async function save() {
    if (busy() || preview().error) return;
    busy.set(true);
    try {
      const problem = await s.go.assign(changes());
      if (problem) {
        error.set(problem);
        return;
      }
      p.done(tasks.length);
    } catch {
      error.set("storage.writeError");
    } finally {
      busy.set(false);
    }
  }
  const projects = s.go.suggestions("") || [];
  const modules = computed(() => (value("project").trim() ? s.go.suggestions(value("project")) || [] : []));
  function names(field: Exclude<Field, "plan" | "days">) {
    const list = () =>
      field === "owner" ? s.data().people || [] : field === "project" ? projects : modules();
    const suggestions = computed(() => {
      const names = list(),
        query = value(field).trim();
      return (
        !query || names.includes(query)
          ? names
          : names.filter((n) => n.toLowerCase().includes(query.toLowerCase()))
      ).slice(0, 5);
    });
    return (
      <View
        class="gap-2 min-w-0"
        style={{ flexGrow: field === "owner" ? 0 : 1, flexBasis: field === "owner" ? "auto" : 0 }}
      >
        <Text style={{ color: c().text, fontWeight: 600, fontSize: 13 }}>{t("editor." + field)}</Text>
        <Input
          testID={"direct-" + field}
          accessibilityLabel={t("editor." + field)}
          value={value(field)}
          disabled={busy()}
          placeholder={t(
            !base ? "inbox.mixed" : field === "owner" ? "inbox.placeOwner" : "editor." + field + "Hint",
          )}
          style={{ height: 44 }}
          onChange={({ value }) => set(field, value)}
        />
        <If when={!!suggestions().length}>
          <View class="flex-row flex-wrap gap-1">
            <Each of={suggestions()} key="index">
              {(name) => (
                <Button
                  testID={"direct-" + field + "-" + name()}
                  text={name()}
                  variant={value(field) === name() ? "tinted" : "secondary"}
                  size={s.touch() ? "default" : "small"}
                  style={{ maxWidth: "100%", minHeight: s.touch() ? 44 : 32 }}
                  textStyle={{ flexShrink: 1, minWidth: 0 }}
                  onPress={() => set(field, name())}
                />
              )}
            </Each>
          </View>
        </If>
      </View>
    );
  }
  function details(row: card) {
    const change = (from: string, to: string | undefined, empty: string) => {
      if (to === undefined || from === to.trim()) return from || empty;
      return `${from || empty} → ${to.trim() || empty}`;
    };
    return [
      change(row.owner || "", changed().owner, t("task.pending")),
      change(row.plan || "", changed().plan, t("editor.noDate")),
      t("common.days", { days: row.days || "0" }),
    ].join(" · ");
  }
  function review() {
    return (
      <View class="gap-2 rounded-xl p-3" style={{ backgroundColor: c().rail }}>
        <Text testID="direct-total" style={{ fontSize: 14, fontWeight: 600, color: c().text }}>
          {t("advice.estimate", { days: preview().total || "0" })}
        </Text>
        <Note s={s} text={t("inbox.unchanged")} />
        <If when={!!preview().reassigned}>
          <Text testID="direct-reassigned" style={{ color: c().warn, fontSize: 13 }}>
            {t("capacityNext.reassigned", { count: preview().reassigned })}
          </Text>
        </If>
        <Button
          testID="direct-review"
          variant="secondary"
          style={{ minHeight: s.touch() ? 44 : 32 }}
          text={reviewLimit() ? t("capacityNext.hide") : t("capacityNext.review", { count: tasks.length })}
          onPress={() => {
            animateDisclosure(s);
            reviewLimit.set(reviewLimit() ? 0 : 20);
          }}
        />
        <Each of={tasks.slice(0, reviewLimit())} key={(task) => task.id}>
          {(row) => (
            <View class="gap-1" testID={"direct-item-" + row().id}>
              <Text style={{ fontSize: 14, fontWeight: 600, color: c().text }}>
                {"#" + row().id + "  " + row().title}
              </Text>
              <Note s={s} text={details(row())} />
            </View>
          )}
        </Each>
        <If when={!!reviewLimit() && reviewLimit() < tasks.length}>
          <Button
            testID="direct-more"
            style={{ minHeight: s.touch() ? 44 : 32 }}
            variant="outline"
            text={t("capacityNext.more")}
            onPress={() => reviewLimit.update((n) => n + 20)}
          />
        </If>
      </View>
    );
  }
  const balance = (over: boolean | undefined, days: string | undefined) =>
    t(over ? "team.over" : "team.available", { days: days || "0" });
  function capacity() {
    return (
      <View class="gap-2">
        <If when={!!preview().unestimated}>
          <Note s={s} text={t("capacityNext.unestimated", { count: preview().unestimated })} />
        </If>
        <If when={!!preview().unscheduled && !base}>
          <Note s={s} text={t("capacityNext.unscheduled", { count: preview().unscheduled })} />
        </If>
        <If when={!!weeks().length}>
          <Text style={{ fontSize: 14, fontWeight: 600, color: c().text }}>{t("capacityNext.after")}</Text>
        </If>
        <Each of={allWeeks() ? weeks() : weeks().slice(0, 3)} key="index">
          {(week, i) => (
            <View
              class="gap-2 rounded-xl p-3"
              style={{ backgroundColor: c().rail }}
              testID={"direct-load-" + i()}
            >
              <Text style={{ fontSize: 14, fontWeight: 600, color: c().text }}>
                {week().owner + " · " + week().week}
              </Text>
              <Meter value={Math.min(1, week().ratio || 0)} variant={week().over ? "warn" : "accent"} />
              <Text style={{ fontSize: 13, color: week().over ? c().warn : c().text }}>
                {t("capacityNext.booking", {
                  booked: week().booked,
                  added: week().added,
                  percent: Math.round((week().ratio || 0) * 100),
                }) +
                  " · " +
                  balance(week().over, week().balance)}
              </Text>
              <If when={week().carry}>
                <Text style={{ fontSize: 13, color: week().projectedOver ? c().warn : c().muted }}>
                  {t("capacityNext.projected", { days: week().projected }) +
                    " · " +
                    balance(week().projectedOver, week().projectedBalance)}
                </Text>
              </If>
            </View>
          )}
        </Each>
        <If when={weeks().length > 3}>
          <Button
            testID="direct-weeks"
            style={{ minHeight: s.touch() ? 44 : 32 }}
            variant="secondary"
            text={t(allWeeks() ? "capacityNext.hide" : "capacityNext.allWeeks")}
            onPress={() => {
              animateDisclosure(s);
              allWeeks.update((v) => !v);
            }}
          />
        </If>
        <If when={!!preview().options?.length}>
          <Text style={{ fontSize: 14, fontWeight: 600, color: c().text }}>{t("capacityNext.options")}</Text>
          <Each of={preview().options || []} key="index">
            {(slot, i) => (
              <Button
                testID={"direct-slot-" + i()}
                variant="outline"
                style={{ minHeight: 44 }}
                textStyle={{ flexShrink: 1 }}
                text={slot().owner + " · " + slot().plan}
                disabled={busy()}
                onPress={() => {
                  changed.set({ ...changed(), owner: slot().owner, plan: slot().plan });
                  error.set("");
                }}
              />
            )}
          </Each>
        </If>
      </View>
    );
  }
  function warning() {
    const row = over()[0];
    if (!row) return "";
    if (over().length > 1) return t("capacityNext.multiple", { count: over().length });
    return t(row.over ? "capacityNext.warning" : "capacityNext.carryWarning", {
      owner: row.owner,
      days: row.over ? row.balance : row.projectedBalance,
    });
  }
  function form() {
    return (
      <View class="gap-3">
        <Text style={{ color: c().text, fontSize: 17, fontWeight: 700, numberOfLines: 2 }}>
          {base ? base.title : t("inbox.selected", { count: tasks.length })}
        </Text>
        <If when={hidden() > 0}>
          <Text testID="direct-hidden" style={{ color: c().warn, fontSize: 13 }}>
            {t("capacityNext.hidden", { count: hidden() })}
          </Text>
        </If>
        <If when={!base}>{review()}</If>
        <If when={!!base}>
          <View class="flex-row gap-2">
            {names("project")}
            {names("module")}
          </View>
        </If>
        {names("owner")}
        <View class="gap-2">
          <Text style={{ color: c().text, fontWeight: 600, fontSize: 13 }}>{t("editor.planDate")}</Text>
          <DatePicker
            testID="direct-date"
            accessibilityLabel={t("editor.planDate")}
            value={value("plan") || null}
            cleanable
            style={{ width: "100%", minHeight: s.touch() ? 44 : 36 }}
            firstDayOfWeek={1}
            dateFormat="%Y-%m-%d"
            placeholder={t(!base && changed().plan === undefined ? "inbox.mixed" : "editor.noDate")}
            onChange={({ value }) => set("plan", typeof value === "string" ? value : "")}
          />
          <View class="flex-row flex-wrap gap-2">
            <Button
              testID="direct-week"
              size={s.touch() ? "default" : "small"}
              style={{ maxWidth: "100%", minHeight: s.touch() ? 44 : 32 }}
              textStyle={{ flexShrink: 1, minWidth: 0 }}
              variant={value("plan") === s.go.monday(0) ? "tinted" : "outline"}
              text={t("period.currentWeek")}
              onPress={() => set("plan", s.go.monday(0))}
            />
            <Button
              testID="direct-next"
              size={s.touch() ? "default" : "small"}
              style={{ maxWidth: "100%", minHeight: s.touch() ? 44 : 32 }}
              textStyle={{ flexShrink: 1, minWidth: 0 }}
              variant={value("plan") === s.go.monday(1) ? "tinted" : "outline"}
              text={t("period.nextWeek")}
              onPress={() => set("plan", s.go.monday(1))}
            />
            <Button
              testID="direct-no-date"
              size={s.touch() ? "default" : "small"}
              style={{ maxWidth: "100%", minHeight: s.touch() ? 44 : 32 }}
              textStyle={{ flexShrink: 1, minWidth: 0 }}
              variant={changed().plan === "" ? "tinted" : "outline"}
              text={t("inbox.clearPlan")}
              onPress={() => set("plan", "")}
            />
            <If when={!base || !!base.owner}>
              <Button
                testID="direct-no-owner"
                size={s.touch() ? "default" : "small"}
                style={{ maxWidth: "100%", minHeight: s.touch() ? 44 : 32 }}
                textStyle={{ flexShrink: 1, minWidth: 0 }}
                variant={changed().owner === "" ? "tinted" : "outline"}
                text={t("inbox.clearOwner")}
                onPress={() => set("owner", "")}
              />
            </If>
          </View>
          <If when={!!base}>
            <Text style={{ color: c().text, fontWeight: 600, fontSize: 13 }}>{t("studio.days")}</Text>
            <View class="flex-row items-center gap-2">
              <View class="min-w-0 flex-1">
                <Input
                  testID="direct-days"
                  accessibilityLabel={t("studio.days")}
                  value={value("days")}
                  disabled={busy()}
                  style={{ height: 44 }}
                  onChange={({ value }) => set("days", value)}
                />
              </View>
              <Each of={["0.5", "1", "2"]}>
                {(days) => (
                  <Button
                    testID={"direct-effort-" + days()}
                    accessibilityLabel={t("compose.duration", { days: days() })}
                    variant={value("days") === days() ? "tinted" : "outline"}
                    style={{ minHeight: 44, minWidth: 44 }}
                    text={days()}
                    disabled={busy()}
                    onPress={() => set("days", days())}
                  />
                )}
              </Each>
            </View>
          </If>
        </View>
        {capacity()}
      </View>
    );
  }
  function actions() {
    return (
      <View class="gap-2">
        <If when={!!problemKey() || !!over().length}>
          <Text
            testID="direct-warning"
            role="alert"
            class={s.phone() ? "px-4 pt-2" : ""}
            style={{ fontSize: 13, color: c().warn, numberOfLines: 2 }}
          >
            {problemKey() ? t(problemKey()) : warning()}
          </Text>
        </If>
        <ActionFooter
          s={s}
          inline={!s.phone()}
          secondary={
            s.phone() ? undefined : { id: "direct-cancel", text: t("common.cancel"), press: () => close() }
          }
          primary={{
            id: "direct-apply",
            text: t(
              over().length ? "capacityNext.anyway" : s.phone() ? "actions.confirmAssignment" : "inbox.apply",
            ),
            busy: busy(),
            disabled: !dirty() || !!preview().error,
            press: save,
          }}
        />
      </View>
    );
  }
  return (
    <If
      when={s.phone()}
      else={
        <View class="flex-1 min-w-0">
          <Scroll class="flex-1" keyboardShouldPersistTaps="handled">
            <View
              class="gap-3 rounded-xl p-4"
              style={{ backgroundColor: c().surface, borderWidth: 1, borderColor: c().line }}
            >
              {form()}
            </View>
          </Scroll>
          <View class="py-3 px-2">{actions()}</View>
          <If when={confirming()}>
            <DiscardChanges s={s} keep={keep} discard={discard} />
          </If>
        </View>
      }
    >
      <ActionPanel
        s={s}
        id="assignment-panel"
        title={t(base ? "inbox.quick" : "inbox.batch")}
        height={690}
        close={() => close()}
        footer={actions()}
      >
        <Scroll class="flex-1" keyboardShouldPersistTaps="handled">
          <View class="p-4">{form()}</View>
        </Scroll>
        <If when={confirming()}>
          <DiscardChanges s={s} keep={keep} discard={discard} />
        </If>
      </ActionPanel>
    </If>
  );
}
