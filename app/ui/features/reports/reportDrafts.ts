import { Storage } from "nsgo";

export const formats = ["details", "brief", "combined"] as const;
export type Format = (typeof formats)[number];
export type Drafts = Partial<Record<Format, Draft>> & { preferred?: Format };
export type Draft = { source: string; text: string; snapshot?: string };
// Serialize edits across unmounts (tab change or switching to the compact shell).
// Keep a failed write in memory so reopening the report can recover it and retry.
const pending = new Map<string, Drafts>();
let writes = Promise.resolve();
export function saveReportDrafts(key: string, value: Drafts) {
  pending.set(key, value);
  const job = writes.then(async () => {
    if (pending.get(key) !== value) return;
    if (formats.some((format) => value[format])) await Storage.setItem(key, JSON.stringify(value));
    else await Storage.removeItem(key);
    if (pending.get(key) === value) pending.delete(key);
  });
  writes = job.catch(() => {});
  return job;
}

export async function loadReportDrafts(id: string): Promise<{ drafts: Drafts; state: "ready" | "failed" }> {
  await writes;
  const unsaved = pending.get(id);
  if (unsaved) return { drafts: unsaved, state: "failed" };
  const raw = await Storage.getItem(id);
  if (raw === null) return { drafts: {}, state: "ready" };
  const saved = JSON.parse(raw) as Drafts;
  if (!saved || !formats.some((format) => saved[format])) throw new Error();
  for (const format of formats) {
    const entry = saved[format];
    if (
      entry !== undefined &&
      (typeof entry?.source !== "string" ||
        typeof entry.text !== "string" ||
        (entry.snapshot !== undefined && typeof entry.snapshot !== "string"))
    )
      throw new Error();
  }
  return { drafts: saved, state: "ready" };
}

export async function hasReportDrafts(key: string) {
  return pending.has(key) || !!(await Storage.getItem(key));
}
