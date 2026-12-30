import { createMotion, keyboardFrame, untracked, platform, safeAreaInsets, View, windowSize } from "nsgo";
import { Dialog } from "nsgo/base";
import type { JSX } from "nsgo/jsx-runtime";
import type { State } from "../../state/workspace";

const desktop = ["windows", "macos", "linux"].includes(platform.os);

// The dialog owns focus, Escape and Android back. Resize the surface in place
// so switching between split screen and landscape never replaces its form.
export function PageDialog(p: {
  s: State;
  id: string;
  title: string;
  close: () => void;
  width: number;
  height: number;
  instant?: boolean;
  confirm?: boolean;
  children?: JSX.Element;
}) {
  const s = p.s,
    safe = safeAreaInsets();
  const full = () => s.phone() && !p.confirm;
  const width = () =>
    full() ? windowSize().width : Math.min(windowSize().width - (s.phone() ? 24 : 48), p.width);
  // Reserve the keyboard once for the entire navigation stack, including AI
  // settings reached from the editor. Keep the OS dialog itself full-screen.
  const bottom = () => Math.max(safe().bottom, keyboardFrame().height);
  const room = () => windowSize().height - (p.confirm ? 0 : keyboardFrame().height);
  const height = () => (full() ? windowSize().height : Math.min(Math.max(0, room() - 64), p.height));
  // Dialog host options are structural in nsgo. Only style may follow window changes.
  const label = untracked(() => p.title);
  const animate = !p.instant && !s.reduced();
  let origin = { x: 0, y: 0 };
  const motion = createMotion();
  if (animate && full())
    motion.play({
      duration: 250,
      easing: [0.23, 1, 0.32, 1],
      keyframes: { translateX: [windowSize().width, 0] },
    });
  const animation = animate && !full() ? "fade" : "none";
  return (
    <Dialog
      open
      android={{ statusBarTranslucent: true }}
      animation={animation}
      testID={p.id}
      accessibilityLabel={label}
      closeOnSwipe={!p.confirm}
      onOpenChange={({ open, reason }) => {
        if (!open && (reason !== "backdropPress" || p.id === "settings-dialog")) p.close();
      }}
      backdropStyle={{ backgroundColor: "#0C222D65" }}
      style={{
        width: width(),
        height: height(),
        marginLeft: (windowSize().width - width()) / 2,
        marginTop: full() ? 0 : (room() - height()) / 2,
        overflow: "hidden",
        borderRadius: full() ? 0 : 20,
        backgroundColor: full() ? "transparent" : s.colors().surface,
      }}
    >
      <View
        class="flex-1"
        style={{
          backgroundColor: s.colors().surface,
          transform: motion.transform,
          paddingTop: full() ? safe().top + (desktop ? 48 : 0) : 0,
          paddingBottom: full() ? bottom() : 0,
          paddingLeft: full() ? safe().left : 0,
          paddingRight: full() ? safe().right : 0,
        }}
        onMoveShouldSetResponderCapture={(_, g) =>
          full() &&
          (!s.panelOpen() || p.id === "report-preview-dialog") &&
          g.numberActiveTouches === 1 &&
          g.x0 <= 24 &&
          g.dx > 16 &&
          g.dx > Math.abs(g.dy) * 2
        }
        onResponderGrant={(e) => {
          origin = { x: e.pageX, y: e.pageY };
        }}
        onResponderRelease={(e) => {
          const dx = e.pageX - origin.x;
          if (dx > 44 && dx > Math.abs(e.pageY - origin.y) * 2) p.close();
        }}
      >
        {p.children}
      </View>
    </Dialog>
  );
}
