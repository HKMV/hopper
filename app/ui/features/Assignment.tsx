import { ActionFooter } from "../shared/ActionFooter";
import { cleanup, computed, effect, keymap, Scroll, signal, Text, View } from "nsgo";
import { Button, DatePicker, Input } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { State } from "../state";
import type { card } from "hopper/native";
import { Note } from "../shared/Typography";
import { ActionPanel } from "../shared/ActionPanel";
import { DiscardChanges } from "./DiscardChanges";

type Field = "project" | "module" | "owner" | "plan" | "days";
export function Assignment(p: {
  s: State;
  tasks: card[];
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
  async function save() {
    if (busy()) return;
    busy.set(true);
    const patch = changed();
    try {
      const problem = await s.go.assign({
        taskIDs: tasks.map((task) => task.id),
        ...patch,
        changeDays: patch.days !== undefined,
        changePlan: patch.plan !== undefined,
        changeOwner: patch.owner !== undefined,
        changeProject: patch.project !== undefined,
        changeModule: patch.module !== undefined,
      });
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
                  onPress={() => set(field, name())}
                />
              )}
            </Each>
          </View>
        </If>
      </View>
    );
  }
  function capacity(offset: number) {
    const load = s.go.preview(value("owner"), s.go.monday(offset), base?.id || 0);
    return (
      t(offset ? "period.nextWeek" : "period.currentWeek") +
      " · " +
      t(load.over ? "team.over" : "team.available", { days: load.balance })
    );
  }
  function form() {
    return (
      <View class="gap-3">
        <Text style={{ color: c().text, fontSize: 17, fontWeight: 700, numberOfLines: 2 }}>
          {base ? base.title : t("inbox.selected", { count: tasks.length })}
        </Text>
        <If when={!base}>
          <Note s={s} text={t("inbox.unchanged")} />
        </If>
        <If when={!!base}>
          <View class="flex-row gap-2">
            {names("project")}
            {names("module")}
          </View>
        </If>
        {names("owner")}
        <If when={!!base && !!value("owner").trim()}>
          <View class="flex-row gap-2">
            <Each of={[0, 1]}>
              {(offset) => (
                <Button
                  variant="tinted"
                  style={{ flexGrow: 1, flexBasis: 0, minHeight: s.touch() ? 48 : 36 }}
                  textStyle={{ flexShrink: 1 }}
                  text={capacity(offset())}
                  onPress={() => set("plan", s.go.monday(offset()))}
                />
              )}
            </Each>
          </View>
        </If>
        <View class="gap-2">
          <Text style={{ color: c().text, fontWeight: 600, fontSize: 13 }}>{t("editor.planDate")}</Text>
          <DatePicker
            testID="direct-date"
            accessibilityLabel={t("editor.planDate")}
            value={value("plan") || null}
            cleanable
            style={{ width: "100%" }}
            firstDayOfWeek={1}
            dateFormat="%Y-%m-%d"
            placeholder={t(!base && changed().plan === undefined ? "inbox.mixed" : "editor.noDate")}
            onChange={({ value }) => set("plan", typeof value === "string" ? value : "")}
          />
          <View class="flex-row flex-wrap gap-2">
            <Button
              testID="direct-week"
              size={s.touch() ? "default" : "small"}
              variant={value("plan") === s.go.monday(0) ? "tinted" : "outline"}
              text={t("period.currentWeek")}
              onPress={() => set("plan", s.go.monday(0))}
            />
            <Button
              testID="direct-next"
              size={s.touch() ? "default" : "small"}
              variant={value("plan") === s.go.monday(1) ? "tinted" : "outline"}
              text={t("period.nextWeek")}
              onPress={() => set("plan", s.go.monday(1))}
            />
            <Button
              testID="direct-no-date"
              size={s.touch() ? "default" : "small"}
              variant={changed().plan === "" ? "tinted" : "outline"}
              text={t("inbox.clearPlan")}
              onPress={() => set("plan", "")}
            />
            <If when={!base || !!base.owner}>
              <Button
                testID="direct-no-owner"
                size={s.touch() ? "default" : "small"}
                variant={changed().owner === "" ? "tinted" : "outline"}
                text={t("inbox.clearOwner")}
                onPress={() => set("owner", "")}
              />
            </If>
          </View>
          <If when={!!base}>
            <Text style={{ color: c().text, fontWeight: 600, fontSize: 13 }}>{t("studio.days")}</Text>
            <Input
              testID="direct-days"
              accessibilityLabel={t("studio.days")}
              value={value("days")}
              disabled={busy()}
              style={{ height: 44 }}
              onChange={({ value }) => set("days", value)}
            />
          </If>
        </View>
      </View>
    );
  }
  function actions() {
    return (
      <View class="gap-2">
        <If when={!!error()}>
          <Text class={s.phone() ? "px-4 pt-2" : ""} style={{ fontSize: 13, color: c().warn }}>
            {t(error())}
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
            text: t(s.phone() ? "actions.confirmAssignment" : "inbox.apply"),
            busy: busy(),
            disabled: !dirty(),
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
        height={base ? 620 : 510}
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
