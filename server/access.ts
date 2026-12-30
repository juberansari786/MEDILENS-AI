import type { Profile, StockEvent } from "../src/model";
import { createProfile, reconcile } from "../src/engine/schedule.js";
import { Failure } from "./common.js";

export type Shared = {
  profile: Profile;
  owner: boolean;
  permissions: string[];
  revision: number;
};
// All reads come through this projection, including requests with a valid JWT.
// Never serialize a raw profile to a non-owner.
export function visible(row: Shared, now = Date.now()): Profile {
  if (row.owner) return row.profile;
  const { profile: p, permissions } = row;
  const edit = permissions.includes("medicines");
  const plan = edit || permissions.includes("schedule");
  const history = permissions.includes("history");
  const base = createProfile(p.name, p.lang);
  return {
    ...base,
    id: p.id,
    relation: "Shared",
    tz: p.tz,
    format12: p.format12,
    createdAt: p.createdAt,
    ...(permissions.includes("reminders")
      ? { prefs: p.prefs }
      : { prefs: { ...base.prefs, reminders: false } }),
    ...(plan ? { routine: p.routine } : {}),
    medicines: edit
      ? p.medicines
      : plan
        ? p.medicines
            .filter((m) => !m.archived)
            .map((m) => ({
              id: m.id,
              name: m.name,
              strength: m.strength,
              quantity: m.quantity,
              unit: m.unit,
              form: m.form,
              instructions: m.instructions,
              schedules: m.schedules,
              enabled: m.enabled,
              photos: [],
              details: {},
              stock: null,
              low: 0,
              createdAt: m.createdAt,
              updatedAt: m.updatedAt,
            }))
        : [],
    doses: p.doses.filter((d) =>
      d.at <= now || d.confirmedAt ? history : plan,
    ),
    stockEvents: edit ? p.stockEvents.filter((e) => !e.doseId) : [],
    audit: [],
    meals: [],
  };
}
export function mergeGrant(row: Shared, change: Profile, now = Date.now()) {
  if (row.owner) return change;
  const { permissions, profile: old } = row;
  const next = { ...old };
  if (permissions.includes("reminders")) {
    // Sharing reminder control does not authorize exposing names on the lock screen.
    next.prefs = {
      ...change.prefs,
      showName: old.prefs.showName,
      theme: old.prefs.theme,
      fontSize: old.prefs.fontSize,
      senior: old.prefs.senior,
      reduced: old.prefs.reduced,
    };
  }
  if (permissions.includes("medicines")) {
    if (old.medicines.some((m) => !change.medicines.some((x) => x.id === m.id)))
      throw new Failure(403);
    const previous = new Set(old.stockEvents.map((e) => e.id));
    const extra = change.stockEvents.filter((e) => !previous.has(e.id));
    if (extra.some((e) => e.doseId)) throw new Failure(403);
    next.medicines = change.medicines.map((m) => ({
      ...m,
      createdAt: old.medicines.find((x) => x.id === m.id)?.createdAt ?? now,
    }));
    next.stockEvents = [...old.stockEvents, ...extra];
  }
  if (!permissions.includes("reminders") && !permissions.includes("medicines"))
    throw new Failure(403);
  return reconcile(next, now);
}
// Validate the full append-only ledger before the atomic SQL revision check.
export function checkLedger(p: Profile) {
  const balances = new Map<string, number>();
  const consumed = new Map<string, StockEvent>();
  const doses = new Map(p.doses.map((d) => [d.id, d]));
  const intake = p.audit.filter(
    (a) => a.action === "confirm" || a.action === "undo",
  );
  let position = 0;
  const equal = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  for (const event of p.stockEvents) {
    const before = balances.get(event.medicineId) ?? 0;
    const after = before + event.delta;
    if (after < -1e-6) throw new Failure(400);
    if (event.doseId) {
      const entry = intake[position++];
      if (
        !entry ||
        entry.action !== event.kind ||
        entry.at !== event.at ||
        entry.doseId !== event.doseId
      )
        throw new Failure(400);
      const d = doses.get(event.doseId);
      const debit = consumed.get(event.doseId);
      if (!d || event.medicineId !== d.medicineId) throw new Failure(400);
      if (event.kind === "confirm") {
        if (debit || !equal(event.delta, -Math.min(d.quantity, before)))
          throw new Failure(400);
        consumed.set(d.id, event);
      } else {
        if (!debit || !equal(event.delta, -debit.delta)) throw new Failure(400);
        consumed.delete(d.id);
      }
    }
    balances.set(event.medicineId, after);
  }
  if (
    position !== intake.length ||
    p.doses.some((d) => d.confirmedAt !== consumed.get(d.id)?.at)
  )
    throw new Failure(400);
  if (p.medicines.some((m) => !equal(balances.get(m.id) ?? 0, m.stock ?? 0)))
    throw new Failure(400);
}
