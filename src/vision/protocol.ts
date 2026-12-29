import { z } from "zod";
import type { Comparison, Medicine, Photo } from "../model";

export const labelFields = [
  "brandName",
  "genericName",
  "ingredients",
  "composition",
  "strength",
  "strengthUnit",
  "dosageForm",
  "manufacturer",
  "marketingCompany",
  "manufacturingDate",
  "expiryDate",
  "batchNumber",
  "mrp",
  "packSize",
  "storage",
  "warnings",
  "prescriptionInstructions",
  "barcode",
  "shape",
  "primaryColor",
  "secondaryColor",
  "capsuleColors",
  "imprint",
  "engravedLetters",
  "engravedNumbers",
  "scoreLine",
  "texture",
  "coating",
  "packaging",
  "markings",
] as const;
export const prescriptionFields = [
  "medicineName",
  "strength",
  "dosageForm",
  "writtenDosage",
  "writtenFrequency",
  "writtenDuration",
  "foodInstructions",
  "notes",
] as const;
export const kinds = [
  "front",
  "back",
  "pillFront",
  "pillBack",
  "extra",
  "prescription",
] as const;
export type Kind = (typeof kinds)[number];
const image = z.strictObject({
  kind: z.enum(kinds),
  src: z
    .string()
    .min(30)
    .max(530_000)
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/),
});
export const requestSchema = z
  .strictObject({
    action: z.enum(["label", "prescription", "compare"]),
    images: z.array(image).min(1).max(5),
    references: z.array(image).max(5),
    consent: z.literal(true),
    review: z.boolean(),
  })
  .superRefine((r, ctx) => {
    const addError = () =>
      ctx.addIssue({ code: "custom", message: "Unexpected photos" });
    if ((r.action === "compare") !== r.references.length > 0) addError();
    if (
      [...r.images, ...r.references].some(
        (i) => (i.kind === "prescription") !== (r.action === "prescription"),
      )
    )
      addError();
    if (r.images.length + r.references.length > 6) addError();
    if (
      r.action === "compare" &&
      (!r.images.some(isPack) || !r.references.some(isPack))
    )
      addError();
  });
export type VisionRequest = z.infer<typeof requestSchema>;

// Keep the model's JSON schema to the strict Structured Outputs subset.
const text = z.string().nullable();
const observation = z.strictObject({
  field: z.enum([
    ...labelFields,
    ...prescriptionFields.filter(
      (k) => !["strength", "dosageForm"].includes(k),
    ),
  ]),
  value: text,
  evidence: text,
  photo: z.number().int().nullable(),
});
const item = z.strictObject({
  fields: z.array(observation),
  unreadable: z.array(z.string()),
  conflicts: z.array(z.string()),
});
export const extraction = z.strictObject({
  relevant: z.boolean(),
  doctor: text,
  date: text,
  items: z.array(item),
});
export type Extraction = z.infer<typeof extraction>;
export type Item = Extraction["items"][number];
const packet = z.strictObject({
  name: text,
  strength: text,
  form: text,
  imprint: text,
  printedText: text,
});
const status = z.enum(["similar", "different", "unreadable", "absent"]);
export const comparison = z.strictObject({
  reference: packet,
  observed: packet,
  relevant: z.boolean(),
  clear: z.boolean(),
  conflicting: z.boolean(),
  packaging: status,
  shape: status,
  color: status,
  capsuleColors: status,
  marking: status,
  scoreLine: status,
  surface: status,
});
export type Observation = z.infer<typeof comparison>;
export type Analysis = Extraction | Observation;
export interface VisionReply {
  analysis: Analysis;
  canReview: boolean;
  colorConcern: boolean;
}

// Do not compare fuzzy strings or convert medical units. A missing or partial
// label can never unlock the intake control.
const clean = (s: string | null) =>
  (s ?? "").trim().normalize("NFC").replace(/\s+/g, " ");
const word = (s: string | null) => clean(s).toLowerCase();
const unit = (s: string | null) =>
  clean(s).replace(/(\d)\s+(?=[a-zA-Zµμ%])/g, "$1");
function grounded(p: Observation["reference"]) {
  const quote = unit(p.printedText);
  const whole = (text: string, value: string, measure = false) => {
    const literal = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const boundary = measure ? "[^\\p{L}\\p{N}.,/+%]" : "[^\\p{L}\\p{N}-]";
    return new RegExp(
      "(?:^|" +
        boundary +
        ")" +
        literal +
        (measure ? "(?!\\s*[/+])" : "") +
        "(?=$|" +
        boundary +
        ")",
      "u",
    ).test(text);
  };
  return !!(
    clean(p.name) &&
    clean(p.strength) &&
    clean(p.form) &&
    /\d/.test(unit(p.strength)) &&
    /[a-zA-Zµμ%]/.test(unit(p.strength)) &&
    whole(word(quote), word(p.name)) &&
    whole(quote, unit(p.strength), true) &&
    whole(word(quote), word(p.form))
  );
}
export function classify(
  evidence: Observation,
  medicine: Pick<Medicine, "name" | "strength" | "form">,
  hasPackaging: boolean,
  hasPillPair = false,
  colorConcern = false,
): Comparison {
  const { observed: o, reference: r } = evidence;
  if (!evidence.clear) return "poor";
  if (!evidence.relevant) return "uncertain";
  if (
    !hasPackaging ||
    !word(medicine.name) ||
    !unit(medicine.strength) ||
    !word(medicine.form)
  )
    return "uncertain";
  if (word(o.name) && word(o.name) !== word(medicine.name)) return "mismatch";
  if (word(r.name) && word(r.name) !== word(medicine.name)) return "mismatch";
  if (
    (unit(o.strength) && unit(o.strength) !== unit(medicine.strength)) ||
    (unit(r.strength) && unit(r.strength) !== unit(medicine.strength))
  )
    return "strength";
  if (
    (word(r.form) && word(r.form) !== word(medicine.form)) ||
    (word(o.form) && word(o.form) !== word(medicine.form))
  )
    return "mismatch";
  const features = [
    evidence.packaging,
    evidence.shape,
    evidence.color,
    evidence.capsuleColors,
    evidence.marking,
    evidence.scoreLine,
    evidence.surface,
  ];
  if (evidence.conflicting || features.includes("different")) return "mismatch";
  if (
    clean(r.imprint) &&
    clean(o.imprint) &&
    clean(r.imprint) !== clean(o.imprint)
  )
    return "mismatch";
  if (
    !grounded(r) ||
    !grounded(o) ||
    evidence.packaging !== "similar" ||
    colorConcern
  )
    return "uncertain";
  if (clean(r.imprint) !== clean(o.imprint)) return "uncertain";
  if (
    hasPillPair &&
    (evidence.shape !== "similar" ||
      evidence.color !== "similar" ||
      (clean(r.imprint) && evidence.marking !== "similar"))
  )
    return "uncertain";
  return "consistent";
}

export const isPack = (p: Pick<Photo, "kind">) =>
  p.kind === "front" || p.kind === "back";
export const isPill = (p: Pick<Photo, "kind">) => p.kind.startsWith("pill");
export function reviewItem(item: Item, prescription: boolean, count: number) {
  const allowed: readonly string[] = prescription
    ? prescriptionFields
    : labelFields;
  const seen = new Set<string>();
  const conflicts = new Set(item.conflicts);
  const unreadable = new Set(item.unreadable);
  const fields = item.fields.filter((f) => {
    if (!allowed.includes(f.field)) return false;
    if (seen.has(f.field)) {
      conflicts.add(f.field);
      return false;
    }
    seen.add(f.field);
    if (
      !clean(f.value) ||
      !clean(f.evidence) ||
      !f.photo ||
      f.photo < 1 ||
      f.photo > count
    ) {
      unreadable.add(f.field);
      return false;
    }
    return true;
  });
  const values = Object.fromEntries(
    allowed.map((field) => [field, null]),
  ) as Record<string, string | null>;
  for (const f of fields) {
    if (!conflicts.has(f.field) && !unreadable.has(f.field))
      values[f.field] = f.value;
  }
  return {
    values,
    fields,
    conflicts: [...conflicts],
    unreadable: [...unreadable],
    requiresHumanReview: true,
  };
}
export type Review = ReturnType<typeof reviewItem>;
export function draft(
  review: Review,
  edits: Record<string, string>,
  photos: Photo[],
  prescription: boolean,
): Partial<Medicine> {
  const { values } = review;
  const edited = { ...values, ...edits };
  const value = (k: string) => clean(edited[k]);
  const details: Record<string, string> = {};
  for (const key of Object.keys(edited))
    if (value(key)) details[key] = value(key);
  const strength = value("strength");
  const suffix = value("strengthUnit");
  const expiry = value("expiryDate");
  const iso =
    /^\d{4}-\d{2}-\d{2}$/.test(expiry) &&
    Number.isFinite(Date.parse(expiry)) &&
    new Date(expiry).toISOString().slice(0, 10) === expiry;
  return {
    name: value("medicineName") || value("brandName") || value("genericName"),
    strength: [strength, strength && !strength.endsWith(suffix) && suffix]
      .filter(Boolean)
      .join(" "),
    form: value("dosageForm"),
    details,
    photos: prescription ? [] : photos,
    batch: value("batchNumber"),
    ...(iso ? { expiry } : {}),
    evidence: {
      ...review,
      reviewedAt: Date.now(),
      source: prescription ? "prescription" : "packaging",
      fields: review.fields.map((f) => ({
        ...f,
        reviewStatus: f.field in edits ? "edited" : "reviewed",
      })),
    },
  };
}
