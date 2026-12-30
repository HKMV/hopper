import type { State } from "../state/workspace";

// Explicit heights keep nsgo's phone, tablet and narrow-window forms aligned.
const desktop = { height: 36, minWidth: 40, borderRadius: 9 };
// Actions beside 44-point tabs, list rows and selectors share their height.
export const rowAction = { height: 44, minWidth: 44, borderRadius: 12 };

export function actionStyle(s: State) {
  return s.touch() ? rowAction : desktop;
}
