import { createMotion, effect, LayoutAnimation } from "nsgo";
import type { State } from "../state/workspace";

// Keep native fields, selection and scroll positions intact during a transition.
export function fadeOnChange(s: State, source: () => unknown, feedback = false) {
  const fade = createMotion();
  let previous = source();
  effect(() => {
    const next = source();
    if (s.reduced()) fade.reset();
    else if (next !== previous && (!feedback || next)) {
      fade.play({
        duration: feedback ? 175 : 140,
        easing: "easeOut",
        keyframes: { opacity: [feedback ? 0.25 : 0.72, 1] },
      });
    }
    previous = next;
  });
  return fade.opacity;
}

// Only opt into layout animation for explicit disclosure actions, never typing.
export function animateDisclosure(s: State) {
  if (!s.reduced()) LayoutAnimation.configureNext(LayoutAnimation.create(150, "easeOut", "opacity"));
}
