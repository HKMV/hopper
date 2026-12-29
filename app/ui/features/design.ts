import { t } from "nsgo/i18n";
import type { draft, proposal, suggestedField } from "hopper/native";

export const sections = ["requirements", "technical", "ux", "ui"] as const;
export type Section = (typeof sections)[number];
export type Part = {
  body: string;
  spec: string;
  approved: string;
  approvedSpec: string;
  basis: string;
  version: number;
  candidate?: proposal;
  instruction: string;
};
export type Book = Record<Section, Part> & {
  original: string;
  context: string;
  answers: string;
  questions: string[];
  fields: suggestedField[];
};

export function readBook(d: draft): Book {
  function blank(): Part {
    return { body: "", spec: "", approved: "", approvedSpec: "", basis: "", version: 0, instruction: "" };
  }
  if (d.design) {
    try {
      const saved = JSON.parse(d.design) as Book;
      if (saved && sections.every((key) => typeof saved[key]?.body === "string")) return saved;
    } catch { /* An unreadable document must not block access to the task. */ }
  }
  return {
    original: d.text || "", context: "", answers: "", questions: [], fields: [],
    requirements: blank(), technical: blank(), ux: blank(), ui: blank(),
  };
}

// Confirmation is tied to the exact inputs that were reviewed. A downstream
// document stays readable but needs review if its requirements change.
export function baseline(b: Book, d: draft, kind: Section) {
  return JSON.stringify([d.text, d.project || "", d.module || "", d.owner || "", d.plan || "", d.days || "", b.context, b.answers,
    kind === "requirements" ? "" : b.requirements.approved]);
}
export function confirmed(b: Book, d: draft, kind: Section) {
  if (kind !== "requirements" && !confirmed(b,d,"requirements")) return false;
  const p = b[kind];
  return !!p.approved && p.approved === p.body && p.spec === p.approvedSpec && p.basis === baseline(b,d,kind);
}
export function delivery(b: Book, d: draft) {
  const lines = ["# " + (d.headline || d.text?.split("\n")[0] || t("studio.title")), "", "## " + t("studio.source"), b.original];
  if (d.source) lines.push("", t("editor.sourceApp") + " · " + d.source);
  if (b.original !== d.text) lines.push("", "## " + t("editor.requirement"), d.text || "");
  if (b.answers || b.questions.length) lines.push("", "## " + t("studio.questions"), ...b.questions.map((q) => "- " + q), b.answers);
  for (const key of sections) {
    const p = b[key];
    if (!p.approved) continue;
    const review = confirmed(b,d,key) ? "" : " · " + t("studio.review");
    lines.push("", "## " + t("studio." + key) + " · v" + p.version + review, "", p.approved);
    if (p.approvedSpec) lines.push("", "```json", p.approvedSpec, "```");
  }
  return lines.join("\n");
}

// The final element holds the approved requirements at the time of review.
export function reviewedRules(part: Part): string {
  if (!part.basis) return "";
  const inputs = JSON.parse(part.basis) as string[];
  return inputs[inputs.length - 1] || "";
}
