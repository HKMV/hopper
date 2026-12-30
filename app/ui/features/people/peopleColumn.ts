import { signal } from "nsgo";
import { columnWidth } from "../../state/columnWidth";
import type { State } from "../../state/workspace";

export function peopleColumn(s: State, key: string) {
  const { width, resize } = columnWidth(key, () => s.notice.set("settings.error"));
  // A horizontal resizer in the workspace's vertical scroller needs the
  // natural height of its tallest visible child to avoid empty space.
  const primary = signal(0),
    secondary = signal(0);
  const height = (showDetail: boolean) => Math.max(primary(), showDetail ? secondary() : 0) || undefined;
  return { width, resize, primary, secondary, height };
}
