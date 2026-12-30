import { signal } from "nsgo";
import type { State } from "../state";

export function viewPreference(_s: State, _key: string, choices: string[]) {
  const current = signal(choices[0]);
  return { current, select: (value: string) => current.set(value) };
}

export const touchTab = { minWidth: 44, height: 44, paddingHorizontal: 4 };
