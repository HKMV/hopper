import { t } from "nsgo/i18n";
import type { draft, proposal, suggestedField } from "hopper/native";

export const sections = ["requirements", "technical", "ux", "ui"] as const;
export type Section = (typeof sections)[number];
export type Revision = { version: number; body: string; spec: string; requirementsVersion?: number };
export type Part = {
  history?: Revision[];
  requirementsVersion?: number;
  restoredFrom?: number;
  undo?: { body: string; spec: string };
  body: string;
  spec: string;
  approved: string;
  approvedSpec: string;
  basis: string;
  version: number;
  candidate?: proposal;
  candidateBasis?: string;
  candidateRule?: string;
  instruction: string;
};
export type Book = Record<Section, Part> & {
  unreadable?: boolean;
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
  const book: Book = {
    original: d.text || "",
    context: "",
    answers: "",
    questions: [],
    fields: [],
    requirements: blank(),
    technical: blank(),
    ux: blank(),
    ui: blank(),
  };
  if (!d.design) return book;
  try {
    const saved = JSON.parse(d.design);
    if (!sections.some((key) => saved?.[key])) return { ...book, unreadable: true };
    const normalized = { ...book, ...saved } as Book;
    if (!Array.isArray(normalized.questions) || !Array.isArray(normalized.fields))
      return { ...book, unreadable: true };
    for (const key of sections) {
      const doc = { ...blank(), ...saved[key] };
      if (saved[key]?.body === undefined) doc.body = doc.approved;
      if (saved[key]?.spec === undefined) doc.spec = doc.approvedSpec;
      if (doc.approved && !doc.version) doc.version = 1;
      if (
        ![doc.body, doc.spec, doc.approved, doc.approvedSpec].every((v) => typeof v === "string") ||
        !Number.isSafeInteger(doc.version) ||
        doc.version < 0 ||
        (doc.history &&
          (!Array.isArray(doc.history) ||
            doc.history.some(
              (v: Revision) =>
                !v ||
                !Number.isSafeInteger(v.version) ||
                v.version <= 0 ||
                v.version >= doc.version ||
                typeof v.body !== "string" ||
                typeof v.spec !== "string",
            )))
      )
        return { ...book, unreadable: true };
      normalized[key] = doc;
    }
    return normalized;
  } catch {
    return { ...book, unreadable: true };
  }
}

// The active approval stays in its original JSON fields. Archive it just once,
// when superseded. Never retain the full part, payload, context or history tree.
export function revisionsOf(doc: Part): Revision[] {
  if (!doc.approved) return [];
  return [
    ...(doc.history || []),
    {
      version: doc.version,
      body: doc.approved,
      spec: doc.approvedSpec,
      requirementsVersion: doc.requirementsVersion,
    },
  ];
}

// Confirmation is tied to the exact inputs that were reviewed. A downstream
// document stays readable but needs review if its requirements change.
export function baseline(b: Book, d: draft, kind: Section) {
  return JSON.stringify([
    d.text,
    d.project || "",
    d.module || "",
    d.owner || "",
    d.plan || "",
    d.days || "",
    b.context,
    b.answers,
    kind === "requirements" ? "" : b.requirements.approved,
  ]);
}
export function confirmed(b: Book, d: draft, kind: Section) {
  if (kind !== "requirements" && !confirmed(b, d, "requirements")) return false;
  const p = b[kind];
  return (
    !p.restoredFrom &&
    !!p.approved &&
    p.approved === p.body &&
    p.spec === p.approvedSpec &&
    p.basis === baseline(b, d, kind)
  );
}
export function stageStatus(b: Book, d: draft, kind: Section) {
  const part = b[kind];
  if (
    kind !== "requirements" &&
    (part.approved || part.candidate || part.body) &&
    !confirmed(b, d, "requirements")
  )
    return "review";
  const basis = baseline(b, d, kind);
  if (part.candidate) return part.candidateBasis && part.candidateBasis !== basis ? "review" : "proposal";
  if (confirmed(b, d, kind)) return "confirmed";
  if (part.basis && part.basis !== basis) return "review";
  return part.body ? "draft" : "empty";
}

export function nextStage(b: Book, d: draft) {
  if (!confirmed(b, d, "requirements")) return "requirements";
  const status = (key: Section) => stageStatus(b, d, key);
  return (
    sections.find((key) => status(key) === "review" || status(key) === "proposal") ||
    sections.find((key) => status(key) !== "confirmed")
  );
}

export function delivery(b: Book, d: draft) {
  const lines = [
    "# " + (d.headline || d.text?.split("\n")[0] || t("studio.title")),
    "",
    "## " + t("studio.source"),
    b.original,
  ];
  if (d.source) lines.push("", t("editor.sourceApp") + " · " + d.source);
  if (b.original !== d.text) lines.push("", "## " + t("editor.requirement"), d.text || "");
  if (b.answers || b.questions.length)
    lines.push("", "## " + t("studio.questions"), ...b.questions.map((q) => "- " + q), b.answers);
  for (const key of sections) {
    const p = b[key];
    if (!p.approved) continue;
    const review = confirmed(b, d, key) ? "" : " · " + t("studio.review");
    lines.push("", "## " + t("studio." + key) + " · v" + p.version + review, "", p.approved);
    if (p.approvedSpec) lines.push("", "```json", p.approvedSpec, "```");
  }
  return lines.join("\n");
}

// The final element holds the approved requirements at the time of review.
export function reviewedRules(part: Part): string {
  if (!part.basis) return "";
  try {
    const inputs = JSON.parse(part.basis);
    return Array.isArray(inputs) ? inputs[inputs.length - 1] || "" : "";
  } catch {
    return "";
  }
}
