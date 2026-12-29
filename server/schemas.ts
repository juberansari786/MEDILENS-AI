import { z } from "zod";
import type { Profile } from "../src/model";
export const id = z.uuid();
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const str = (max: number) => z.string().trim().min(1).max(max);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const date = z.iso.date();
const stamp = z.number().int().min(0).max(8640000000000000);
const qty = z.number().min(0).max(1e10);
const bool = z.boolean();
const lang = z.enum(["en", "hi", "hinglish"]);
const meal = z.enum(["wake", "breakfast", "lunch", "snack", "dinner", "sleep"]);
const frequency = z.enum([
  "daily",
  "weekdays",
  "days",
  "hours",
  "dates",
  "sos",
]);
const schedule = z
  .strictObject({
    id,
    enabled: bool,
    label: str(100),
    time: time.or(z.literal("")),
    meal: meal.optional(),
    offset: z.int().min(-1439).max(1439).optional(),
    frequency,
    weekdays: z.array(z.int().min(0).max(6)).max(7).optional(),
    every: z.int().min(1).max(10000).optional(),
    dates: z.array(date).max(1000).optional(),
    start: date,
    end: date.optional(),
  })
  .refine(
    (s) =>
      (!s.end || s.start <= s.end) &&
      (s.frequency === "sos" ||
        (s.meal && s.frequency !== "hours") ||
        s.time) &&
      (s.frequency !== "dates" || s.dates?.length) &&
      (s.frequency !== "weekdays" || s.weekdays?.length) &&
      (!["hours", "days"].includes(s.frequency) || s.every),
  );
const info = {
  name: str(120),
  strength: str(100),
  quantity: qty.positive(),
  unit: str(32),
  instructions: z.string().max(1200),
};
const med = z.strictObject({
  id,
  ...info,
  form: str(120),
  photos: z
    .array(z.strictObject({ id: str(100), kind: str(50), src: hash }))
    .max(12),
  details: z.record(str(80), z.string().max(2000)),
  evidence: z
    .record(str(100), z.json())
    .refine((e) => JSON.stringify(e).length < 64000)
    .optional(),
  enabled: bool,
  archived: bool.optional(),
  schedules: z.array(schedule).max(50),
  createdAt: stamp,
  updatedAt: stamp,
  stock: qty.nullable(),
  low: qty,
  expiry: date.optional(),
  batch: z.string().max(120).optional(),
  purchased: date.optional(),
  refill: date.optional(),
});
const dose = z
  .strictObject({
    id,
    medicineId: id,
    scheduleId: id,
    at: stamp,
    ...info,
    label: str(100),
    confirmedAt: stamp.optional(),
    method: z.enum(["visual", "manual"]).optional(),
    comparison: z
      .enum([
        "consistent",
        "mismatch",
        "uncertain",
        "poor",
        "strength",
        "unavailable",
      ])
      .optional(),
    cancelled: bool.optional(),
    missed: bool.optional(),
  })
  .refine(
    (d) =>
      !!d.confirmedAt === !!d.method &&
      (!d.confirmedAt || (!d.cancelled && !d.missed)) &&
      (d.method !== "visual" || d.comparison === "consistent"),
  );
const event = z
  .strictObject({
    id,
    medicineId: id,
    at: stamp,
    kind: z.enum(["initial", "refill", "correct", "confirm", "undo"]),
    delta: z.number().min(-1e10).max(1e10),
    batch: z.string().max(120).optional(),
    doseId: id.optional(),
  })
  .refine((e) => !!e.doseId === ["confirm", "undo"].includes(e.kind));
const prefs = z.strictObject({
  reminders: bool,
  offsets: z.array(z.int().min(1).max(1440)).max(15),
  followUp: z.int().min(0).max(1440),
  sound: bool,
  vibrate: bool,
  voice: bool,
  voiceLang: z.enum(["hi-IN", "en-IN"]),
  voiceName: z.string().max(400),
  speed: z.number().min(0.1).max(4),
  volume: z.number().min(0).max(1),
  repeat: z.int().min(0).max(10),
  showName: bool,
  senior: bool,
  theme: z.enum(["system", "light", "dark"]),
  fontSize: z.number().min(12).max(36),
  reduced: bool,
});
function unique(rows: { id: string }[]) {
  return new Set(rows.map((v) => v.id)).size === rows.length;
}
export const profile: z.ZodType<Profile> = z.strictObject({
  id,
  name: str(100),
  relation: str(80),
  photo: hash.optional(),
  age: z.int().min(0).max(130).optional(),
  lang,
  tz: str(100).refine((tz) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }),
  format12: bool,
  routine: z.record(meal, time),
  prefs,
  createdAt: stamp,
  projectedThrough: stamp.optional(),
  medicines: z.array(med).max(300).refine(unique),
  doses: z.array(dose).max(25000).refine(unique),
  stockEvents: z.array(event).max(20000).refine(unique),
  meals: z.array(z.strictObject({ date, time, meal })).max(5000),
  audit: z
    .array(z.strictObject({ id, doseId: id, at: stamp, action: str(80) }))
    .max(20000)
    .refine(unique),
});
export function pushEndpoint(value: string) {
  try {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      !u.hash &&
      u.pathname.length > 1 &&
      /^(fcm\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(
        u.hostname,
      )
    );
  } catch {
    return false;
  }
}
const endpoint = str(1800).refine(pushEndpoint);
const keys = z.strictObject({
  auth: z.string().regex(/^[\w-]{22}={0,2}$/),
  p256dh: z.string().regex(/^[\w-]{87}=?$/),
});
const code = str(120);
const profileId = id;
const plain = <T extends string>(action: T) =>
  z.strictObject({ action: z.literal(action) });
export const body = z.discriminatedUnion("action", [
  plain("list"),
  plain("deleteAccount"),
  plain("testPush"),
  z.strictObject({
    action: z.literal("save"),
    revision: z.int().min(0),
    profile,
  }),
  z.strictObject({ action: z.literal("deleteProfile"), profileId }),
  z.strictObject({
    action: z.literal("invite"),
    profileId,
    email: z.email().max(255).toLowerCase(),
    permissions: z
      .array(
        z.enum(["schedule", "history", "medicines", "reminders", "alerts"]),
      )
      .min(1)
      .max(5),
  }),
  z.strictObject({ action: z.literal("access"), profileId }),
  z.strictObject({ action: z.literal("revoke"), id }),
  z.strictObject({ action: z.literal("accept"), code: code.pipe(id) }),
  z.strictObject({ action: z.literal("images"), profileId }),
  z.strictObject({
    action: z.literal("upload"),
    profileId,
    hash,
    src: z
      .string()
      .max(2800000)
      .regex(/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/),
  }),
  z.strictObject({
    action: z.literal("subscribe"),
    sub: z.object({ keys, endpoint }),
  }),
  z.strictObject({ action: z.literal("unsubscribe"), endpoint }),
]);
