import { animateDisclosure } from "../../shared/motion";
import { Clipboard, Keyboard, signal, windowSize, keyboardFrame, Text, View, type YNode } from "nsgo";
import { Button, Input } from "nsgo/ui";
import { IconButton } from "../../shared/Tooltip";
import { t } from "nsgo/i18n";
import type { State } from "../../state/workspace";
import { actionStyle, rowAction } from "../../shared/controls";

// Keep the native field mounted when the first request turns an empty pool
// into a list. SubmitBehaviorSubmit (1) keeps focus and allows Shift+Enter.
export function QuickCapture(p: { s: State; onSaved: (id: number) => void; onFocus: () => void }) {
  const s = p.s,
    c = s.colors;
  const expanded = signal(false),
    saving = signal(false);
  const short = () =>
    s.phone() && !!keyboardFrame().height && windowSize().height - keyboardFrame().height < 300;
  const empty = () => !s.data().inbox?.length;
  const full = () => empty() || expanded() || !!s.quickText();
  let input: YNode | undefined;
  async function collect() {
    const text = s.quickText();
    if (saving() || !text.trim() || s.page() !== "home" || s.tab() !== 0) return;
    saving.set(true);
    try {
      const r = await s.go.save({ id: 0, parentID: 0, text: text.trim() }, 0);
      if (r.error) {
        s.notice.set(r.error);
        return;
      }
      if (s.quickText() === text) s.quickText.set("");
      s.revision.update((n) => n + 1);
      if (s.page() === "home" && s.tab() === 0) {
        s.notice.set("");
        p.onSaved(r.id);
        if (!s.phone()) input?.focus();
        else if (!s.quickText()) Keyboard.dismiss();
      }
    } catch {
      s.notice.set("storage.writeError");
    } finally {
      saving.set(false);
    }
  }
  function open(split: boolean) {
    if (saving()) return;
    s.composing.set(true);
    s.edit(0);
    if (split && s.quickText().trim()) s.splitPage.set("lines");
  }
  async function paste() {
    try {
      const value = (await Clipboard.readText()).trim();
      if (s.page() !== "home" || s.tab() !== 0 || s.quickText()) return;
      if (value) {
        s.quickText.set(value);
        input?.focus();
      }
      s.notice.set(value ? "" : "capture.empty");
    } catch {
      s.notice.set("capture.denied");
    }
  }
  // Let each label keep its natural width before sharing the remaining space.
  const buttonStyle = () => (s.phone() ? { ...rowAction, flexGrow: 1 } : actionStyle(s));
  const buttonSize = () =>
    windowSize().width < 360 && expanded() && !empty() && !s.quickText() ? "small" : "default";
  function pasteButton() {
    return (
      <Button
        testID="quick-paste"
        size={buttonSize()}
        style={full() ? buttonStyle() : actionStyle(s)}
        text={t("capture.paste")}
        variant="outline"
        onPress={paste}
      />
    );
  }
  function toggleButton() {
    return (
      <If when={!empty() && !s.quickText()}>
        <IconButton
          s={s}
          testID="expand-quick"
          size={actionStyle(s).height}
          icon={expanded() ? (s.phone() ? "chevron-down" : "x") : "plus"}
          accessibilityLabel={t(expanded() ? "inbox.minimize" : "inbox.expand")}
          onPress={() => {
            animateDisclosure(s);
            expanded.set(!expanded());
            if (expanded()) input?.focus();
            else if (s.phone()) input?.blur();
          }}
        />
      </If>
    );
  }
  return (
    <View
      class="rounded-xl gap-2"
      style={{
        padding: full() ? 12 : 7,
        backgroundColor: c().surface,
        borderWidth: 1,
        borderColor: c().line,
      }}
    >
      <View class="flex-row items-center gap-2">
        <View class="flex-1 min-w-0">
          <Input
            testID="quick-text"
            ref={(node) => {
              input = node;
            }}
            accessibilityLabel={t("work.quick")}
            onFocus={() => p.onFocus()}
            multiline
            submitBehavior={s.phone() ? 0 : 1}
            readonly={saving()}
            value={s.quickText()}
            placeholder={t(full() ? "work.quickHint" : "work.quick")}
            style={{ height: short() ? 44 : empty() ? (s.phone() ? 96 : 110) : full() ? 72 : 44 }}
            onSubmit={collect}
            onChange={({ value }) => {
              s.quickText.set(value);
              s.notice.set("");
            }}
          />
        </View>
        <If when={!full()}>
          {pasteButton()}
          {toggleButton()}
        </If>
      </View>
      <If when={full()}>
        <View class="flex-row items-center gap-2">
          {toggleButton()}
          <If when={!s.phone()}>
            <Text class="flex-1 min-w-0" style={{ fontSize: 12, color: c().muted }}>
              {t("inbox.shortcut")}
            </Text>
          </If>
          <If when={!s.quickText()}>{pasteButton()}</If>
          <If when={s.quickText().trim().includes("\n")}>
            <Button
              testID="quick-split"
              size={buttonSize()}
              style={buttonStyle()}
              textStyle={{ flexShrink: 1, minWidth: 0 }}
              variant="outline"
              disabled={saving()}
              text={t("work.quickSplit")}
              onPress={() => open(true)}
            />
          </If>
          <Button
            testID="capture"
            size={buttonSize()}
            style={buttonStyle()}
            textStyle={{ flexShrink: 1, minWidth: 0 }}
            variant="secondary"
            disabled={saving()}
            text={t("work.continue")}
            onPress={() => open(false)}
          />
          <Button
            testID="quick-save"
            size={buttonSize()}
            style={buttonStyle()}
            textStyle={{ flexShrink: 1, minWidth: 0 }}
            variant="primary"
            text={t("inbox.collect")}
            busy={saving()}
            disabled={saving() || !s.quickText().trim()}
            onPress={collect}
          />
        </View>
      </If>
    </View>
  );
}
