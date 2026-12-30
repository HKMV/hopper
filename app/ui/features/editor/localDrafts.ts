import { Storage } from "nsgo";
import type { draft, splitRow } from "hopper/native";

// One key per draft. A later capture must not replace an unrelated new request.
const prefix = "hopper.editor.v1.";
export type LocalDraft = { original: draft; task: draft; rows: splitRow[] };

export async function loadLocalDraft(id: number): Promise<LocalDraft> {
  const raw = await Storage.getItem(prefix + id);
  const entry = JSON.parse(raw || "null") as LocalDraft | null;
  if (!entry?.task || !entry.original || !Array.isArray(entry.rows) || entry.task.id !== entry.original.id) {
    throw new Error("uxedit.unavailable");
  }
  return entry;
}

export async function keepLocalDraft(id: number, value: LocalDraft) {
  if (id < 0) {
    id = Date.now();
    while ((await Storage.getItem(prefix + id)) != null) id++;
  }
  await Storage.setItem(prefix + id, JSON.stringify(value));
}

export async function removeLocalDraft(id: number) {
  if (id >= 0) await Storage.removeItem(prefix + id);
}

export async function localDraftIDs() {
  return (await Storage.keys())
    .filter((key) => key.startsWith(prefix))
    .map((key) => Number(key.slice(prefix.length)))
    .filter((id) => Number.isSafeInteger(id) && id >= 0)
    .sort((a, b) => b - a);
}
