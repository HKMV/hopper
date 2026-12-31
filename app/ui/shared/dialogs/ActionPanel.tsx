import {
  cleanup,
  keyboardFrame,
  safeAreaInsets,
  screenReaderEnabled,
  signal,
  untracked,
  Text,
  View,
  windowSize,
} from "nsgo";
import type { JSX } from "nsgo/jsx-runtime";
import { Button as Handle, Dialog, Sheet } from "nsgo/base";
import { Button } from "nsgo/ui";
import { IconButton } from "../Tooltip";
import { t } from "nsgo/i18n";
import type { State } from "../../state/workspace";
import { actionStyle } from "../controls";

// Keep a single content tree for the lifetime of an action. The owner decides
// whether a dismissal request can be accepted (busy, dirty or nested form).
export function ActionPanel(p: {
  s: State;
  id: string;
  title: string;
  close: () => void;
  height: number;
  width?: number;
  expanded?: boolean;
  children?: JSX.Element;
  footer?: JSX.Element;
}) {
  const s = p.s,
    c = s.colors,
    safe = safeAreaInsets();
  s.panelOpen.set(true);
  cleanup(() => s.panelOpen.set(false));
  const large = signal(!!p.expanded);
  const available = () => windowSize().height - safe().top - Math.max(keyboardFrame().height, safe().bottom);
  const width = () => Math.min(p.width || 480, windowSize().width - safe().left - safe().right - 24);
  const height = () => Math.min(p.height, available() - 16);
  // Native detents position the smaller stop by translating a taller panel.
  // Use the visible height for layout too, so the hit region, scroll viewport
  // and footer all agree on desktop, web and touch targets.
  const bottom = () => Math.max(0, safe().bottom - keyboardFrame().height);
  const room = () => windowSize().height - safe().top - keyboardFrame().height;
  const compactHeight = () => Math.min(room() * 0.94, p.height + bottom());
  const visible = () => (large() || keyboardFrame().height ? room() * 0.94 : compactHeight());
  function resize(dy: number) {
    if (dy < -32) large.set(true);
    if (dy > 60) {
      if (large() && dy < visible() * 0.45) large.set(false);
      else p.close();
    }
  }
  function handle() {
    return (
      <View
        testID={p.id + "-handle"}
        panActivation={{ activeOffsetY: 8, failOffsetX: 14 }}
        onPanEnd={({ cancelled, translation }) => {
          if (!cancelled) resize(translation.y);
        }}
      >
        <Handle
          accessibilityLabel={t("nav.adjustSheet")}
          expanded={large()}
          class="items-center justify-center active:opacity-70"
          style={{ height: 24 }}
          hitSlop={{ bottom: 20 }}
          onPress={() => large.update((v) => !v)}
        >
          <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: c().line }} />
        </Handle>
      </View>
    );
  }
  function body() {
    return (
      <View class="flex-1" testID={p.id + "-body"}>
        <View
          class="flex-row items-center pl-4 pr-2 gap-2"
          style={{ minHeight: 48, borderBottomWidth: 1, borderColor: c().line }}
        >
          <Text
            role="header"
            class="flex-1"
            style={{ fontSize: 17, fontWeight: 700, color: c().text, numberOfLines: 1 }}
          >
            {p.title}
          </Text>
          <If when={!s.phone()}>
            <IconButton
              s={s}
              testID={p.id + "-close"}
              icon="x"
              accessibilityLabel={t("preferences.close")}
              size={actionStyle(s).height}
              iconSize={18}
              onPress={p.close}
            />
          </If>
          <If when={s.phone() && screenReaderEnabled()}>
            <Button
              testID={p.id + "-dismiss"}
              variant="ghost"
              text={t("common.cancel")}
              style={actionStyle(s)}
              onPress={p.close}
            />
          </If>
        </View>
        {p.children}
        {p.footer}
      </View>
    );
  }
  const dismiss = ({ open }: { open: boolean }) => {
    if (!open) p.close();
  };
  // Native Sheet follows the OS motion setting. The application can also
  // request no motion independently, so use a stationary panel in that case.
  const label = untracked(() => p.title);
  const stationary = () => s.phone() && s.reduced();
  function sheet() {
    return (
      <Sheet
        open
        side="bottom"
        testID={p.id}
        accessibilityLabel={label}
        closeOnSwipe
        closeOnBackdropPress
        closeOnEscape
        onOpenChange={dismiss}
        backdropStyle={{ backgroundColor: "#0C222D65" }}
        popupStyle={{
          backgroundColor: c().surface,
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          overflow: "hidden",
          height: visible(),
          paddingBottom: bottom(),
          paddingLeft: safe().left,
          paddingRight: safe().right,
        }}
      >
        {handle()}
        {body()}
      </Sheet>
    );
  }
  function dialog() {
    return (
      <Dialog
        open
        android={{ statusBarTranslucent: true }}
        closeOnBackdropPress
        closeOnEscape
        animation={s.reduced() ? "none" : "fade"}
        testID={p.id}
        accessibilityLabel={label}
        onOpenChange={dismiss}
        backdropStyle={{ backgroundColor: "#0C222D65" }}
        style={{
          backgroundColor: c().surface,
          overflow: "hidden",
          borderRadius: stationary() ? 0 : 16,
          borderTopLeftRadius: 18,
          borderTopRightRadius: 18,
          width: stationary() ? windowSize().width : width(),
          height: stationary() ? visible() : height(),
          paddingBottom: stationary() ? bottom() : 0,
          paddingLeft: stationary() ? safe().left : 0,
          paddingRight: stationary() ? safe().right : 0,
          marginLeft: stationary()
            ? 0
            : safe().left + (windowSize().width - safe().left - safe().right - width()) / 2,
          marginTop: safe().top + (stationary() ? room() - visible() : (available() - height()) / 2),
        }}
      >
        <If when={stationary()}>{handle()}</If>
        {body()}
      </Dialog>
    );
  }
  return (
    <If when={s.phone() && !stationary()} else={dialog()}>
      {sheet()}
    </If>
  );
}
