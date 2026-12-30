import { HelpNote } from "../../shared/Typography";
import { Button as SelectRow } from "nsgo/base";
import { computed, cleanup, Keyboard, signal, Scroll, Text, View } from "nsgo";
import { Button, DatePicker, Input, Switch } from "nsgo/ui";
import { t } from "nsgo/i18n";
import type { draft, splitRow, splitSource, splitPlan } from "hopper/native";
import type { State } from "../../state/workspace";
import { AISettings } from "../settings/AISettings";
import { ConfirmDialog } from "../../shared/dialogs/ConfirmDialog";
import { ActionFooter } from "../../shared/ActionFooter";
import { PanelHeader } from "../../shared/PanelHeader";
import { confirmed, readBook, sections, type Section } from "../studio/design";

import type { Generation } from "../studio/generation";
import { actionStyle } from "../../shared/controls";

type ReviewProps = {
  job: Generation;
  s: State;
  draft: () => draft;
  rows: () => splitRow[];
  setRows: (rows: splitRow[]) => void;
  close: () => void;
  back: { request: (() => void) | undefined };
  commit: () => Promise<string>;
};

export function Split(p: ReviewProps) {
  const s = p.s,
    c = s.colors;
  const doc = readBook(p.draft());
  const config = computed(() => {
    s.aiSetup();
    return s.go.aiSettings();
  });
  const active = signal(p.rows()[0]?.code || "");
  const fromLines = s.splitPage() === "lines";
  const source = signal(fromLines ? "raw" : s.splitPage() || "raw");
  const pending = signal(false),
    busy = p.job.busy,
    saving = signal(false),
    error = signal("");

  const editing = signal(false),
    clearing = signal(false);
  const inDetail = () => s.phone() && editing();
  let listY = 0;
  function back() {
    if (saving()) return;
    if (clearing()) clearing.set(false);
    else if (pending()) stop();
    else if (inDetail()) editing.set(false);
    else {
      stop();
      p.close();
    }
  }
  p.back.request = back;
  cleanup(() => {
    p.back.request = undefined;
  });
  function select(code: string) {
    active.set(code);
    clearing.set(false);
    editing.set(s.phone());
  }
  function clear() {
    p.setRows([]);
    active.set("");
    error.set("");
    clearing.set(false);
    editing.set(false);
  }
  const matches = s.go.similarRequests(p.draft()) || [];
  const linked = s.go.linkedWork(p.draft().id) || [];
  const choices = ["raw", ...sections.filter((k) => confirmed(doc, p.draft(), k))];
  const review = computed(() => s.go.reviewSplit(p.draft(), p.rows()));
  const focus = () => p.rows().findIndex((r) => r.code === active());
  const row = () => p.rows()[focus()] || ({} as splitRow);
  const hint = (i: number) => review().rows?.[i];
  const frozen = () => busy() || saving();

  function patch(change: Partial<splitRow>) {
    p.setRows(p.rows().map((r) => (r.code === active() ? { ...r, ...change } : r)));
    error.set("");
  }
  function input(): splitSource {
    if (source() === "raw")
      return { kind: "raw", requirements: p.draft().text || "", language: t("studio.language"), version: 0 };
    const section = source() as Section;
    const part = doc[section];
    return {
      kind: section,
      version: part.version,
      language: t("studio.language"),
      requirements: doc.requirements.approved,
      design:
        section === "requirements" ? "" : part.approved + (part.approvedSpec ? "\n" + part.approvedSpec : ""),
    };
  }
  const material = computed(() => input());
  const preview = computed(() => s.go.splitPayload(material()));
  const label = (key: string) => (
    <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("split." + key)}</Text>
  );
  const note = (value: string) => (
    <Text style={{ color: c().muted, fontSize: 12, lineHeight: 18 }}>{value}</Text>
  );
  function append(plan: splitPlan, minimized = false): string {
    if (plan.error || !plan.rows?.length) {
      return plan.error || "ai.invalid";
    }
    const rows = p.rows();
    if (rows.length + plan.rows.length > 40) {
      return "split.limit";
    }
    const ids = plan.rows.map((r) => r.code);
    if (ids.some((id, i) => !id || ids.indexOf(id) !== i)) {
      return "split.badCode";
    }
    const remap = (id: string) => {
      const i = ids.indexOf(id);
      return i < 0 ? "?" + id : "T" + (rows.length + i + 1);
    };
    const added = plan.rows.map((r) => ({
      ...r,
      code: remap(r.code || ""),
      needs: (r.needs || []).map(remap),
    }));
    p.setRows([...rows, ...added]);
    if (!minimized) {
      clearing.set(false);
      active.set(added[0].code);
      pending.set(false);
      error.set("");
    }
    return "";
  }
  function splitLines() {
    error.set(append(s.go.splitLines(material())));
  }
  if (fromLines && !p.rows().length) splitLines();
  function stop() {
    p.job.stop();
    pending.set(false);
  }
  async function generate() {
    if (frozen()) return;
    const input = material(),
      original = p.draft();
    error.set("");
    await p.job.run(
      () => s.go.proposeSplit(input),
      (result, minimized) => {
        if (
          minimized &&
          (p.draft().text !== original.text ||
            (input.kind !== "raw" && !confirmed(doc, p.draft(), input.kind as Section)))
        )
          return "split.sourceChanged";
        return append(result, minimized);
      },
      (key) => error.set(key),
    );
  }
  async function commit() {
    if (frozen() || review().error || !review().count || pending()) return;
    saving.set(true);
    try {
      error.set(await p.commit());
    } catch {
      error.set("storage.writeError");
    } finally {
      saving.set(false);
    }
  }
  function toggle(code: string) {
    const needs = row().needs || [];
    patch({ needs: needs.includes(code) ? needs.filter((n) => n !== code) : [...needs, code] });
  }
  function field(name: "title" | "body" | "acceptance" | "days" | "owner" | "reference", height = 0) {
    return (
      <View class="gap-1 min-w-0" style={{ flexGrow: 1, flexBasis: "auto" }}>
        {label(name === "title" ? "taskTitle" : name)}
        <Input
          testID={"split-" + name}
          accessibilityLabel={t("split." + (name === "title" ? "taskTitle" : name))}
          multiline={height > 0}
          style={{ height: height || actionStyle(s).height }}
          value={row()[name] || ""}
          placeholder={t("split." + name + "Hint")}
          disabled={frozen()}
          onChange={({ value }) => patch({ [name]: value })}
        />
      </View>
    );
  }
  const expanded = signal(false);
  const sourceText = () => material().design || material().requirements || "";
  const excerpt = computed(() =>
    Array.from(sourceText().split("\n").slice(0, 4).join("\n")).slice(0, 100).join(""),
  );
  const localAction = () => ({
    id: "split-local",
    text: t("split.local"),
    disabled: frozen(),
    press: splitLines,
  });
  const aiAction = () => ({
    id: "split-prepare",
    text: t("split.generate"),
    disabled: frozen(),
    variant: "tinted" as const,
    press: () => {
      Keyboard.dismiss();
      error.set("");
      pending.set(true);
    },
  });
  function disclosure() {
    return (
      <View class="gap-2 rounded-xl p-3" style={{ backgroundColor: c().tint }}>
        {note((config().endpoint || "") + " · " + (config().model || ""))}
        {note(t("split.disclosure"))}
        <If when={busy()}>{note(t("studio.generating"))}</If>
        <Text style={{ color: c().text, fontSize: 12 }}>{preview()}</Text>
      </View>
    );
  }
  function sources() {
    return (
      <View class="gap-3" style={{ padding: s.phone() ? 12 : 16 }}>
        <View class="flex-row items-center gap-2">
          <View class="flex-1">{label("source")}</View>
          <If when={sourceText().length > excerpt().length}>
            <Button
              style={actionStyle(s)}
              variant="secondary"
              text={t(expanded() ? "studio.back" : "aiSettings.more")}
              onPress={() => expanded.set(!expanded())}
            />
          </If>
        </View>
        <View class="flex-row flex-wrap gap-2">
          <Each of={choices} key="index">
            {(id) => (
              <Button
                style={actionStyle(s)}
                testID={"split-source-" + id()}
                variant={source() === id() ? "tinted" : "outline"}
                disabled={frozen()}
                text={t(id() === "raw" ? "split.raw" : "studio." + id())}
                onPress={() => {
                  source.set(id());
                  expanded.set(false);
                  pending.set(false);
                  error.set("");
                }}
              />
            )}
          </Each>
        </View>
        <Text style={{ color: c().text, fontSize: 14, lineHeight: 20 }}>
          {expanded() || excerpt().length === sourceText().length ? sourceText() : excerpt() + "…"}
        </Text>
        <If when={matches.length > 0}>
          {label("similar")}
          <Each of={matches} key="index">
            {(v) => <Text style={{ color: c().warn, fontSize: 13 }}>{v()}</Text>}
          </Each>
        </If>
        <If when={linked.length > 0}>
          {label("linked")}
          <Each of={linked} key="index">
            {(v) => note(v())}
          </Each>
        </If>
        <HelpNote s={s} id="split-local" summary={t("split.localSummary")} detail={t("split.localHint")} />
        <If when={!s.phone() || !!p.rows().length}>
          <ActionFooter
            s={s}
            inline
            equal
            secondary={s.phone() ? aiAction() : localAction()}
            primary={s.phone() ? { ...localAction(), variant: "outline" } : aiAction()}
          />
        </If>
        <If when={pending() && !s.phone()}>
          <If when={!!config().enabled}>{disclosure()}</If>
          {sendBar()}
        </If>
      </View>
    );
  }
  function candidates() {
    return (
      <View class="gap-2" style={{ padding: s.phone() ? 12 : 16 }}>
        <View class="flex-row flex-wrap items-center gap-2">
          <Text style={{ color: c().text, fontWeight: 600, fontSize: 16 }}>
            {t("split.list") + " · " + p.rows().length}
          </Text>
          <View class="flex-1" />
          <If when={!!p.rows().length}>
            <Button
              style={actionStyle(s)}
              testID="split-clear"
              variant="secondary"
              text={t("split.remove")}
              disabled={frozen()}
              onPress={() => clearing.set(true)}
            />
          </If>
          <Button
            style={actionStyle(s)}
            testID="split-add"
            variant="outline"
            text={t("split.add")}
            disabled={frozen()}
            onPress={() => {
              error.set(append({ rows: [{ code: "new", selected: true }] }));
              if (!error()) select(active());
            }}
          />
        </View>
        <Each of={p.rows()} key="index">
          {(item, i) => (
            <View
              class="gap-2 rounded-lg p-3"
              style={{
                borderWidth: 1,
                borderColor: active() === item().code ? c().accent : c().line,
                backgroundColor: active() === item().code ? c().tint : c().surface,
              }}
            >
              <View class="flex-row items-center gap-2">
                <SelectRow
                  class="flex-1 min-w-0 gap-1 active:opacity-70"
                  testID={"split-edit-" + item().code}
                  accessibilityLabel={
                    t("split.edit") + " " + item().code + " " + (item().title || t("split.untitled"))
                  }
                  selected={active() === item().code}
                  disabled={frozen()}
                  onPress={() => select(item().code || "")}
                >
                  <Text style={{ fontSize: 14, fontWeight: 600, color: c().text }}>
                    {item().code + "  " + (item().title || t("split.untitled"))}
                  </Text>
                  {note(
                    (item().days || "—") +
                      " " +
                      t("split.days") +
                      " · " +
                      (item().owner || t("split.unassigned")) +
                      (item().needs?.length ? " ← " + item().needs?.join(", ") : ""),
                  )}
                </SelectRow>
                <If when={!hint(i())?.existing}>
                  <Switch
                    testID={"split-select-" + item().code}
                    checked={!!item().selected}
                    disabled={frozen()}
                    accessibilityLabel={t("split.include") + " " + item().code}
                    onChange={({ checked }) => {
                      active.set(item().code || "");
                      patch({ selected: checked });
                    }}
                  />
                </If>
              </View>
              <If when={!!hint(i())?.similar}>
                <Text style={{ fontSize: 13, color: c().warn }}>
                  {(hint(i())?.existing ? t("split.exists") + " #" + hint(i())?.existing : t("split.match")) +
                    " · " +
                    hint(i())?.similar}
                </Text>
              </If>
            </View>
          )}
        </Each>
      </View>
    );
  }
  function details() {
    return (
      <View class="gap-3" style={{ padding: s.phone() ? 12 : 20 }}>
        <If
          when={!!active() && focus() >= 0}
          else={<Text style={{ color: c().muted, fontSize: 14, lineHeight: 22 }}>{t("split.empty")}</Text>}
        >
          <View class="gap-3">
            <View class="flex-row items-center gap-2">
              <Text
                class="rounded-lg px-2 py-1"
                style={{ fontSize: 13, fontWeight: 600, backgroundColor: c().tint, color: c().accent }}
              >
                {active()}
              </Text>
              <Text class="flex-1" style={{ fontSize: 16, fontWeight: 600, color: c().text }}>
                {t("split.edit")}
              </Text>
            </View>
            {note(t("split.editHint"))}
            {field("title")}
            {field("body", 86)}
            {field("acceptance", 72)}
            {field("reference")}
            <View class="flex-row gap-2" style={{ borderTopWidth: 1, borderColor: c().line, paddingTop: 14 }}>
              <View class="flex-1 min-w-0">{field("owner")}</View>
              <View style={{ width: s.phone() ? 88 : 104 }}>{field("days")}</View>
            </View>
            <View class="gap-1">
              {label("plan")}
              <DatePicker
                style={{ width: "100%" }}
                testID="split-plan"
                disabled={frozen()}
                accessibilityLabel={t("split.plan")}
                placeholder={t("editor.noDate")}
                cleanable
                value={row().plan || null}
                firstDayOfWeek={1}
                dateFormat="%Y-%m-%d"
                onChange={({ value }) => patch({ plan: typeof value === "string" ? value : "" })}
              />
            </View>
            {label("needs")}
            <HelpNote s={s} id="split-dep" summary={t("split.depSummary")} detail={t("split.depHint")} />
            <View class="flex-row flex-wrap gap-2">
              <Each
                of={p
                  .rows()
                  .filter((r) => r.code !== active())
                  .map((r) => r.code || "")}
                key="index"
              >
                {(code) => (
                  <Button
                    style={actionStyle(s)}
                    testID={(row().needs?.includes(code()) ? "split-linked-" : "split-need-") + code()}
                    variant={row().needs?.includes(code()) ? "primary" : "outline"}
                    text={(row().needs?.includes(code()) ? "✓ " : "") + code()}
                    disabled={frozen()}
                    onPress={() => toggle(code())}
                  />
                )}
              </Each>
            </View>
            <Each of={(row().needs || []).filter((n) => !p.rows().some((r) => r.code === n))} key="index">
              {(id) => (
                <Button
                  style={actionStyle(s)}
                  variant="secondary"
                  text={t("split.removeNeed") + " " + id()}
                  onPress={() => toggle(id())}
                />
              )}
            </Each>
          </View>
        </If>
      </View>
    );
  }
  function step(offset: number) {
    const next = p.rows()[focus() + offset];
    if (next?.code) select(next.code);
  }
  function sendBar() {
    return (
      <ActionFooter
        s={s}
        inline
        secondary={{ id: "split-cancel", text: t("common.cancel"), press: stop }}
        primary={
          busy()
            ? { id: "split-minimize", text: t("flowAI.minimize"), press: () => p.job.minimize("split") }
            : config().enabled
              ? {
                  id: "split-send",
                  text: t(busy() ? "studio.generating" : "studio.send"),
                  disabled: !preview() || busy(),
                  press: generate,
                }
              : { id: "split-config", text: t("studio.configureAI"), press: () => s.aiSetup.set(true) }
        }
      />
    );
  }
  const createAction = () => ({
    id: "split-save",
    text: t("split.confirm"),
    busy: saving(),
    disabled: !!review().error || !review().count || pending() || clearing() || frozen(),
    press: commit,
  });
  const screen = () => (
    <View class="flex-1">
      <PanelHeader
        s={s}
        title={inDetail() ? active() + " · " + (focus() + 1) + " / " + p.rows().length : t("split.title")}
        backID={s.phone() ? (inDetail() ? "split-list" : "split-back") : undefined}
        onClose={back}
      />
      <If
        when={s.phone()}
        else={
          <View class="flex-1 flex-row">
            <Scroll
              style={{
                width: "40%",
                backgroundColor: c().canvas,
                borderRightWidth: 1,
                borderColor: c().line,
              }}
            >
              {sources()}
              {candidates()}
            </Scroll>
            <Scroll class="flex-1">{details()}</Scroll>
          </View>
        }
      >
        <If
          when={pending()}
          else={
            <If
              when={editing()}
              else={
                <Scroll
                  class="flex-1"
                  testID="split-scroll"
                  contentOffset={{ y: listY }}
                  onScroll={({ offset }) => {
                    if (!editing()) listY = Math.max(0, offset.y);
                  }}
                >
                  <View style={{ backgroundColor: c().canvas }}>
                    {sources()}
                    {candidates()}
                  </View>
                </Scroll>
              }
            >
              <Each of={[active()]} key={(code) => code}>
                {() => (
                  <Scroll class="flex-1" testID="split-detail" keyboardShouldPersistTaps="handled">
                    {details()}
                  </Scroll>
                )}
              </Each>
            </If>
          }
        >
          <Scroll class="flex-1" keyboardShouldPersistTaps="handled">
            <View class="gap-3 p-4">
              {label("generate")}
              <If when={!!config().enabled} else={note(t("ai.disabled"))}>
                {disclosure()}
              </If>
            </View>
          </Scroll>
        </If>
      </If>
      <View
        class="gap-2"
        style={{
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderTopWidth: 1,
          borderColor: c().line,
          backgroundColor: c().surface,
        }}
      >
        <If when={error() || (!pending() && p.rows().length && review().error)}>
          <Text testID="split-error" style={{ color: c().warn, fontSize: 13 }}>
            {t(error() || review().error || "split.nothing")}
          </Text>
        </If>
        <If
          when={pending() && s.phone()}
          else={
            <If
              when={inDetail()}
              else={
                <If
                  when={s.phone() && !p.rows().length}
                  else={
                    <View class="gap-2">
                      <HelpNote
                        s={s}
                        id="split-scope"
                        summary={t("split.scopeSummary")}
                        detail={t("split.scope")}
                      />
                      <View class={s.phone() ? "gap-2" : "flex-row items-center gap-2"}>
                        <Text
                          testID={review().error ? "split-problem" : "split-ready"}
                          style={{ fontSize: 13, color: c().text, flexGrow: s.phone() ? 0 : 1 }}
                        >
                          {String(review().count || 0) +
                            " " +
                            t("split.count") +
                            " · " +
                            (review().total || "0") +
                            " " +
                            t("split.days")}
                        </Text>
                        <ActionFooter
                          s={s}
                          inline
                          primary={createAction()}
                          secondary={
                            s.phone()
                              ? undefined
                              : { id: "split-back", text: t("studio.back"), disabled: saving(), press: back }
                          }
                        />
                      </View>
                    </View>
                  }
                >
                  <ActionFooter s={s} inline equal primary={localAction()} secondary={aiAction()} />
                </If>
              }
            >
              <ActionFooter
                s={s}
                inline
                equal
                secondary={{
                  id: "split-prev",
                  variant: "outline",
                  text: t("uxedit.prev"),
                  disabled: focus() <= 0,
                  press: () => step(-1),
                }}
                primary={{
                  id: "split-next",
                  variant: "tinted",
                  text: t("uxedit.next"),
                  disabled: focus() >= p.rows().length - 1,
                  press: () => step(1),
                }}
              />
            </If>
          }
        >
          {sendBar()}
        </If>
      </View>
      <If when={clearing()}>
        <ConfirmDialog
          s={s}
          id="split-clear-dialog"
          title={t("uxedit.clearTitle")}
          description={t("split.removeHint")}
          cancelID="split-clear-cancel"
          cancel={() => clearing.set(false)}
          confirmID="split-clear-confirm"
          confirmText={t("uxedit.clearConfirm")}
          confirm={clear}
          busy={frozen()}
        />
      </If>
    </View>
  );
  return (
    <If when={s.aiSetup()} else={screen()}>
      <AISettings s={s} close={() => s.aiSetup.set(false)} />
    </If>
  );
}
