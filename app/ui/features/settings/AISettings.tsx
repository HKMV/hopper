import { ActionFooter, touchAction } from "../../shared/ActionFooter";
import { PageHeader } from "../../shared/PageHeader";
import { DiscardChanges } from "../../shared/dialogs/DiscardChanges";
import { cleanup, computed, keymap, effect, type YNode, Scroll, signal, Text, View } from "nsgo";
import { BackHandler } from "nsgo/mobile";
import { Button, Checkbox, Input, Radio, Switch } from "nsgo/ui";
import { t } from "nsgo/i18n";
import { type State } from "../../state/workspace";
import { PanelHeader } from "../../shared/PanelHeader";
import { HelpNote, Note } from "../../shared/Typography";
import { actionStyle } from "../../shared/controls";

export function AISettings(p: { s: State; close: () => void; embedded?: boolean; targetField?: string }) {
  const { s, close } = p;
  let body: YNode | undefined;
  const positions = new Map<string, number>();
  function locate(field: string, y: number) {
    positions.set(field, y);
    if (p.targetField === field) body?.scrollTo({ y, animated: false });
  }
  effect(() => {
    if (p.embedded) body?.scrollTo({ y: positions.get(p.targetField || "") || 0, animated: false });
  });
  const highlight = (key: string) => (p.targetField === key ? s.colors().tint : "transparent");

  const c = s.colors;
  const saved = s.go.aiSettings();
  const enabled = signal(!!saved.enabled);
  const endpoint = signal(saved.endpoint || "");
  // nsgo exposes AutoCapitalizeNone and AutoCompleteOff as 1 on the input bridge.
  const key = signal("");
  const cleared = signal(false);
  const models = signal<string[]>(saved.models || []);
  const model = signal(saved.model || "");
  const manual = signal("");
  const available = signal<string[]>([]);
  const selection = signal<string[]>([]);
  const search = signal("");
  const limit = signal(8);
  const results = computed(() => {
    const term = search().trim().toLowerCase();
    return available().filter((id) => !models().includes(id) && id.toLowerCase().includes(term));
  });
  const pending = signal<"" | "discover" | "save">("");
  const fetching = () => pending() === "discover";
  const busy = () => !!pending();
  const error = signal(saved.credentialError ? "ai.secret" : "");
  const hasKey = () =>
    !!(saved.hasKey || saved.credentialError) && !cleared() && endpoint().trim() === saved.endpoint;
  const clearStored = () => !hasKey() && !key().trim();
  let alive = true;
  function cancel() {
    if (pending() !== "save") close();
  }
  const leaving = signal<(() => void) | null>(null);
  if (p.embedded) {
    const initial = JSON.stringify([enabled(), endpoint(), model(), models()]);
    s.settingsGuard.leave = (next) => {
      if (pending() === "save") return;
      if (
        key() ||
        manual() ||
        selection().length ||
        cleared() ||
        initial !== JSON.stringify([enabled(), endpoint(), model(), models()])
      )
        leaving.set(next);
      else next();
    };
    cleanup(() => {
      s.settingsGuard.leave = undefined;
    });
  } else {
    keymap.bind("escape", cancel);
    cleanup(
      BackHandler.onBackPress(
        () => {
          cancel();
          return true;
        },
        { ignoreEscape: true },
      ),
    );
  }
  cleanup(() => {
    alive = false;
    if (fetching()) s.go.cancelAI();
  });

  function resetList() {
    available.set([]);
    selection.set([]);
    search.set("");
    limit.set(8);
    error.set("");
  }
  function add(ids: string[]) {
    const added = ids.filter((id) => id && !models().includes(id));
    if (!added.length) return;
    models.set([...models(), ...added]);
    if (!model()) model.set(added[0]);
    if (ids.includes(manual().trim())) manual.set("");
    selection.set(selection().filter((id) => !added.includes(id)));
    error.set("");
  }
  function remove(id: string) {
    models.set(models().filter((name) => name !== id));
    if (model() === id) model.set(models()[0] || "");
    error.set("");
  }
  async function discover() {
    if (busy()) return;
    resetList();
    pending.set("discover");
    try {
      const response = await s.go.discover(endpoint().trim(), key().trim(), clearStored());
      if (!alive) return;
      if (response.error) error.set(response.error);
      else if (!response.models?.length) error.set("aiSettings.empty");
      else available.set(response.models);
    } catch {
      if (alive) error.set("aiSettings.failed");
    } finally {
      if (alive) pending.set("");
    }
  }
  async function save() {
    if (busy()) return;
    if (manual().trim()) add([manual().trim()]);
    add(selection());
    if (key().trim() && !endpoint().trim()) {
      error.set("aiSettings.keyEndpoint");
      return;
    }
    if (enabled() && (!endpoint().trim() || !model())) {
      error.set("aiSettings.required");
      return;
    }
    pending.set("save");
    if (p.embedded) s.dataBusy.set(true);
    try {
      const failure = await s.go.saveAI({
        enabled: enabled(),
        endpoint: endpoint().trim(),
        model: model(),
        models: models(),
        key: key().trim(),
        clear: clearStored(),
      });
      if (!alive) return;
      if (failure) error.set(failure);
      else close();
    } catch {
      if (alive) error.set("settings.error");
    } finally {
      if (p.embedded) s.dataBusy.set(false);
      if (alive) pending.set("");
    }
  }
  const label = (id: string) => (
    <Text style={{ color: c().text, fontSize: 14, fontWeight: 600 }}>{t("aiSettings." + id)}</Text>
  );
  return (
    <View class="flex-1">
      <If
        when={s.phone()}
        else={
          <If when={!p.embedded}>
            <PanelHeader s={s} title={t("aiSettings.title")} onClose={cancel} />
          </If>
        }
      >
        <PageHeader
          s={s}
          title={t("aiSettings.title")}
          backID="ai-back"
          back={p.embedded ? s.backSettings : cancel}
          busy={pending() === "save"}
          action={{
            id: "ai-save",
            text: t("common.save"),
            press: save,
            disabled: busy(),
            busy: pending() === "save",
          }}
        />
      </If>
      <Scroll
        testID="ai-settings-body"
        class="flex-1"
        keyboardShouldPersistTaps="handled"
        ref={(node) => {
          body = node;
        }}
      >
        <View class="gap-4" style={{ padding: s.phone() ? 16 : 22 }}>
          <View class="gap-1 rounded-xl p-3" style={{ backgroundColor: enabled() ? c().tint : c().canvas }}>
            <View class="flex-row items-center gap-2">
              <View class="flex-1">{label("enable")}</View>
              <Switch
                testID="ai-enabled"
                checked={enabled()}
                disabled={busy()}
                accessibilityLabel={t("aiSettings.enable")}
                onChange={({ checked }) => enabled.set(checked)}
              />
            </View>
            <HelpNote
              s={s}
              id="ai-privacy"
              summary={t("aiSettings.privacySummary")}
              detail={t("aiSettings.privacy")}
            />
          </View>
          <View
            class="gap-2"
            onLayout={({ bounds }) => locate("endpoint", bounds.origin.y)}
            style={{ backgroundColor: highlight("endpoint") }}
          >
            {label("endpoint")}
            <Input
              style={{ height: actionStyle(s).height }}
              testID="ai-endpoint"
              accessibilityLabel={t("aiSettings.endpoint")}
              disabled={busy()}
              placeholder={t("aiSettings.example")}
              value={endpoint()}
              autoCorrect={false}
              autoCapitalize={1}
              onChange={({ value }) => {
                endpoint.set(value);
                key.set("");
                resetList();
              }}
            />
          </View>
          <View
            class="gap-2"
            onLayout={({ bounds }) => locate("key", bounds.origin.y)}
            style={{ backgroundColor: highlight("key") }}
          >
            <View class="flex-row items-center gap-2">
              <View class="flex-1">{label("key")}</View>
              <If when={hasKey() || !!key()}>
                <Button
                  testID="ai-clear-key"
                  style={actionStyle(s)}
                  variant="secondary"
                  disabled={busy()}
                  text={t("aiSettings.clear")}
                  onPress={() => {
                    key.set("");
                    cleared.set(true);
                    resetList();
                  }}
                />
              </If>
            </View>
            <Input
              style={{ height: actionStyle(s).height }}
              masked
              autoComplete={1}
              testID="ai-key"
              accessibilityLabel={t("aiSettings.key")}
              disabled={busy()}
              autoCorrect={false}
              autoCapitalize={1}
              placeholder={t(hasKey() ? "aiSettings.replace" : "aiSettings.optional")}
              value={key()}
              onChange={({ value }) => {
                key.set(value);
                resetList();
              }}
            />
            <Note
              s={s}
              text={t(
                saved.hasKey && !hasKey() && !key()
                  ? "aiSettings.cleared"
                  : saved.persistentKey
                    ? "aiSettings.protected"
                    : "aiSettings.session",
              )}
            />
          </View>
          <View
            class="gap-2"
            onLayout={({ bounds }) => locate("models", bounds.origin.y)}
            style={{
              backgroundColor: highlight("models"),
              borderTopWidth: 1,
              borderColor: c().line,
              paddingTop: 14,
            }}
          >
            <View class="flex-row flex-wrap items-center gap-2">
              <View class="flex-1">{label("models")}</View>
              <If
                when={fetching()}
                else={
                  <Button
                    testID="ai-discover"
                    style={actionStyle(s)}
                    variant="tinted"
                    text={t("aiSettings.fetch")}
                    onPress={discover}
                    disabled={busy()}
                  />
                }
              >
                <Button
                  testID="ai-stop"
                  style={actionStyle(s)}
                  variant="secondary"
                  text={t("aiSettings.stop")}
                  onPress={() => s.go.cancelAI()}
                />
              </If>
            </View>
            <If when={!!available().length}>
              <View class="gap-2 rounded-lg p-3" style={{ backgroundColor: c().canvas }}>
                <If when={available().length > 8}>
                  <Input
                    style={{ height: actionStyle(s).height }}
                    testID="ai-search"
                    value={search()}
                    placeholder={t("aiSettings.search")}
                    autoCorrect={false}
                    autoCapitalize={1}
                    accessibilityLabel={t("aiSettings.search")}
                    onChange={({ value }) => {
                      search.set(value);
                      limit.set(8);
                    }}
                  />
                </If>
                <If when={!results().length}>
                  <Note s={s} text={t(search() ? "aiSettings.noMatch" : "aiSettings.allAdded")} />
                </If>
                <Each of={results().slice(0, limit())} key={(id) => id}>
                  {(id) => (
                    <Checkbox
                      style={{ minHeight: actionStyle(s).height }}
                      testID={"ai-found-" + id()}
                      text={id()}
                      accessibilityLabel={id()}
                      disabled={busy()}
                      checked={selection().includes(id())}
                      onChange={({ checked }) =>
                        selection.set(
                          checked ? [...selection(), id()] : selection().filter((name) => name !== id()),
                        )
                      }
                    />
                  )}
                </Each>
                <If when={results().length > limit()}>
                  <Button
                    style={actionStyle(s)}
                    variant="ghost"
                    text={t("aiSettings.more")}
                    onPress={() => limit.update((n) => n + 8)}
                  />
                </If>
                <If when={selection().length > 0}>
                  <Button
                    testID="ai-add-selected"
                    style={s.phone() ? touchAction : actionStyle(s)}
                    variant="tinted"
                    disabled={busy()}
                    text={t("aiSettings.addSelected", { count: selection().length })}
                    onPress={() => add(selection())}
                  />
                </If>
              </View>
            </If>
            <View class="flex-row items-center gap-2">
              <Input
                style={{ height: actionStyle(s).height }}
                testID="ai-model-id"
                class="flex-1 min-w-0"
                disabled={busy()}
                value={manual()}
                autoCorrect={false}
                autoCapitalize={1}
                accessibilityLabel={t("aiSettings.manual")}
                placeholder={t("aiSettings.manual")}
                onChange={({ value }) => manual.set(value)}
                onSubmit={() => add([manual().trim()])}
              />
              <Button
                testID="ai-add-model"
                style={actionStyle(s)}
                disabled={busy() || !manual().trim() || models().includes(manual().trim())}
                variant="secondary"
                text={t("aiSettings.add")}
                onPress={() => add([manual().trim()])}
              />
            </View>
            <If when={!!models().length}>
              <Note s={s} text={t("aiSettings.defaultModel")} />
            </If>
            <Each of={models()} key={(id) => id}>
              {(id) => (
                <View
                  class="flex-row items-center gap-2 rounded-lg px-2"
                  style={{ minHeight: 44, backgroundColor: model() === id() ? c().tint : c().canvas }}
                >
                  <View class="flex-1 min-w-0">
                    <Radio
                      style={{ minHeight: actionStyle(s).height }}
                      testID={"ai-model-" + id()}
                      checked={model() === id()}
                      disabled={busy()}
                      text={id()}
                      accessibilityLabel={id()}
                      onChange={() => model.set(id())}
                    />
                  </View>
                  <Button
                    style={actionStyle(s)}
                    testID={"ai-remove-" + id()}
                    variant="secondary"
                    text={t("aiSettings.remove")}
                    accessibilityLabel={t("aiSettings.removeModel", { model: id() })}
                    disabled={busy()}
                    onPress={() => remove(id())}
                  />
                </View>
              )}
            </Each>
          </View>
        </View>
      </Scroll>
      <If when={!!leaving()}>
        <DiscardChanges
          s={s}
          keep={() => leaving.set(null)}
          discard={() => {
            const next = leaving();
            leaving.set(null);
            next?.();
          }}
        />
      </If>
      <If when={!!error()}>
        <Text
          class="px-4 py-2"
          role="alert"
          testID="ai-settings-error"
          style={{ color: c().warn, fontSize: 13 }}
        >
          {t(error())}
        </Text>
      </If>
      <If when={!s.phone()}>
        <ActionFooter
          s={s}
          secondary={{ id: "ai-cancel", text: t("common.cancel"), press: cancel }}
          primary={{
            id: "ai-save",
            text: t("common.save"),
            press: save,
            disabled: busy(),
            busy: pending() === "save",
          }}
        />
      </If>
    </View>
  );
}
