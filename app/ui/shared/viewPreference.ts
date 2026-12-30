import { signal, Storage } from "nsgo";
import type { State } from "../state/workspace";

// Local to this device. Avoid applying a stale read if the user picked a new
// view before storage finished loading. Serialize across navigation remounts.
let pending = Promise.resolve();
export function viewPreference(s: State, key: string, choices: string[]) {
  const current = signal(choices[0]);
  const id = "hopper.views." + key;
  let touched = false;
  pending
    .then(() => Storage.getItem(id))
    .then((value) => {
      if (!touched && value && choices.includes(value)) current.set(value);
    })
    .catch(() => {});
  function select(value: string) {
    touched = true;
    current.set(value);
    pending = pending
      .then(() => Storage.setItem(id, value))
      .catch(() => {
        s.notice.set("settings.error");
      });
  }
  return { current, select };
}

export const touchTab = { minWidth: 44, height: 44, paddingHorizontal: 4 };
