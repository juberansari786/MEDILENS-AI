import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { createProfile, reconcile } from "../src/engine/schedule";
import { clock, dateKey } from "../src/engine/dates";
import { adjustStock, confirmDose, undoDose } from "../src/engine/records";
import { checkLedger } from "../server/access";
import type { Job } from "../server/push";
import type { Profile, Medicine } from "../src/model";

const users = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
const [actor, care, other] = users;
const db = new PGlite();
async function value(sql: string, ...args: unknown[]) {
  return (
    await db.query<{ result: unknown }>("select " + sql + " as result", args)
  ).rows[0]?.result;
}
async function save(
  p: Profile,
  expected: number,
  digest: string,
  user = actor,
) {
  return value(
    "public.ml_save($1,$2,$3,$4)",
    user,
    expected,
    JSON.stringify(p),
    digest,
  );
}
const action = (u: string, op: string, args: object) =>
  value("public.ml_action($1,$2,$3)", u, op, JSON.stringify(args));

beforeAll(async () => {
  await db.exec(`
 create role anon;
 create role authenticated;
 create role service_role bypassrls;
 create schema auth;
 create schema storage;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create table auth.sessions(id uuid primary key,user_id uuid);
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
 create table storage.objects(bucket_id text);
 `);
  for (const user of users)
    await db.query("insert into auth.users values($1,$2,now())", [
      user,
      user + "@example.org",
    ]);
  for (const file of readdirSync("supabase/migrations")
    .filter((x) => x.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  }
  await db.exec("set role service_role");
}, 60000);
afterAll(async () => await db.close());
describe("MediLens private database with stub Supabase auth/storage schemas", () => {
  it("checks authenticated sessions, database grants and per-minute quota", async () => {
    const sid = crypto.randomUUID();
    expect(await value("ml_session($1,$2,'list')", actor, sid)).toBeNull();
    await db.exec("reset role");
    await db.query("insert into auth.sessions values($1,$2)", [sid, actor]);
    await db.exec("set role service_role");
    expect(await value("ml_session($1,$2,'list')", actor, sid)).toMatchObject({
      id: actor,
    });
    expect(await value("ml_session($1,$2,'list')", other, sid)).toBeNull();
    for (let i = 0; i < 4; i++)
      expect(await value("reserve_vision($1,'label')", actor)).toBeTruthy();
    expect(await value("reserve_vision($1,'label')", actor)).toBeNull();
    expect(
      await value(
        "has_function_privilege('authenticated','public.ml_save(uuid,integer,jsonb,text)','EXECUTE')",
      ),
    ).toBe(false);
    expect(
      await value("has_table_privilege('anon','medilens.profiles','SELECT')"),
    ).toBe(false);
    expect(
      await value(
        "(select count(*)::int from pg_tables where schemaname='medilens' and not rowsecurity)",
      ),
    ).toBe(0);
  });
  it("serializes competing versions, verifies grants and records intake & undo once", async () => {
    let p = createProfile("Test");
    const now = Date.now();
    const med: Medicine = {
      id: crypto.randomUUID(),
      name: "Test only",
      strength: "Sample",
      form: "other",
      quantity: 1,
      unit: "unit",
      instructions: "",
      photos: [],
      details: {},
      enabled: true,
      createdAt: now,
      updatedAt: now,
      stock: 4,
      low: 3,
      expiry: "2099-12-01",
      refill: "2099-11-01",
      schedules: [
        {
          id: crypto.randomUUID(),
          enabled: true,
          label: "Time",
          frequency: "daily",
          time: clock(now, p.tz, false),
          start: dateKey(now, p.tz),
        },
      ],
    };
    p = reconcile({ ...p, medicines: [med] }, now);
    expect(await save(p, 0, "first")).toBe(1);
    expect(
      await value(
        "(select count(*)::int from medilens.reminder_jobs where stage in ('expiry','refill'))",
      ),
    ).toBe(5);
    expect(await save(p, 0, "first")).toBe(1);
    expect(await save(p, 0, "different")).toBe(-1);
    expect(await save(p, 1, "reject", other)).toBe(-2);
    expect(await value("public.ml_read($1)", other)).toEqual([]);
    expect(await value("medilens.snapshot($1)", p.id)).toEqual(p);
    const code = await action(actor, "invite", {
      profileId: p.id,
      email: "care@example.org",
      permissions: ["schedule"],
    });
    await expect(
      action(other, "accept", { code, email: "other@example.org" }),
    ).rejects.toThrow();
    await action(care, "accept", { code, email: "care@example.org" });
    expect(await value("public.ml_read($1)", care)).toMatchObject([
      { owner: false, permissions: ["schedule"] },
    ]);
    expect(await save(p, 1, "reject", care)).toBe(-2);
    await expect(action(care, "images", { profileId: p.id })).rejects.toThrow();
    const access = (await action(actor, "access", { profileId: p.id })) as {
      id: string;
    }[];
    await action(actor, "revoke", { id: access[0].id });
    expect(await value("public.ml_read($1)", care)).toEqual([]);
    await action(actor, "subscribe", {
      sub: { endpoint: "https://test.invalid", keys: {} },
    });
    const jobs = (await value("ml_claim()")) as {
      job: string;
      sub: { id: string };
    }[];
    expect(jobs.length).toBe(1);
    expect(await value("ml_claim()")).toEqual([]);
    await value(
      "ml_report($1)",
      JSON.stringify([
        { job: jobs[0].job, sub: jobs[0].sub.id, status: "expired" },
      ]),
    );
    expect(await action(actor, "testPush", {})).toEqual([]);
    const confirmed = confirmDose(p, p.doses[0].id, "manual");
    await expect(
      save({ ...confirmed, stockEvents: [] }, 1, "bad"),
    ).rejects.toThrow();
    expect(await save(confirmed, 1, "taken")).toBe(2);
    expect(await save(confirmed, 1, "taken")).toBe(2);
    expect(await value("medilens.snapshot($1)", p.id)).toEqual(confirmed);
    const reversed = undoDose(confirmed, p.doses[0].id);
    expect(await save(reversed, 2, "undo")).toBe(3);
    expect(await value("medilens.snapshot($1)", p.id)).toEqual(reversed);
    p = { ...reversed, prefs: { ...p.prefs, reminders: false } };
    expect(await save(p, 3, "pause")).toBe(4);
    expect(
      await value(
        "(select count(*)::integer from medilens.reminder_jobs where claimed_at is null)",
      ),
    ).toBe(0);
    await action(actor, "deleteProfile", { profileId: p.id });
    expect(await value("public.ml_read($1)", actor)).toEqual([]);
    expect(
      await value("(select count(*)::integer from medilens.reminder_jobs)"),
    ).toBe(0);
  });
  it("round trips image references, comparison attempts, edited jobs and inventory through PostgreSQL", async () => {
    const now = Date.now();
    const pid = crypto.randomUUID();
    const p = createProfile("Test");
    const later = now + 2 * 3600_000;
    const med: Medicine = {
      id: pid,
      name: "Test item",
      strength: "Text only",
      form: "other",
      quantity: 1,
      unit: "unit",
      enabled: true,
      createdAt: now,
      updatedAt: now,
      instructions: "",
      stock: null,
      low: 2,
      details: {},
      photos: [{ id: crypto.randomUUID(), kind: "front", src: "b".repeat(64) }],
      schedules: [
        {
          id: crypto.randomUUID(),
          label: "Time",
          frequency: "daily",
          time: clock(later, p.tz, false),
          enabled: true,
          start: dateKey(later, p.tz),
        },
      ],
    };
    const plan = reconcile(
      { ...p, photo: "a".repeat(64), medicines: [med] },
      now,
    );
    const dose = plan.doses[0];
    const compared = adjustStock(
      {
        ...plan,
        doses: plan.doses.map((d) =>
          d.id === dose.id ? { ...d, comparison: "uncertain" as const } : d,
        ),
        audit: [
          {
            id: crypto.randomUUID(),
            doseId: dose.id,
            at: now,
            action: "compare:uncertain",
          },
        ],
      },
      pid,
      3,
      "refill",
    );
    checkLedger(compared);
    expect(await save(compared, 0, "comparison")).toBe(1);
    expect(await value("medilens.snapshot($1)", p.id)).toEqual(compared);
    const moved = structuredClone(compared);
    delete moved.photo;
    moved.medicines[0].photos = [];
    moved.doses[0].at += 60_000;
    delete moved.doses[0].comparison;
    expect(await save(moved, 1, "edit")).toBe(2);
    expect(await value("medilens.snapshot($1)", p.id)).toEqual(moved);
    expect(
      await value(
        "(select count(*)::int from medilens.medicine_images where profile_id=$1)",
        p.id,
      ),
    ).toBe(0);
    expect(
      await value(
        "(select count(*)::int from medilens.reminder_jobs where dose_id=$1 and stage='due' and fire_at=to_timestamp($2/1000.0))",
        dose.id,
        dose.at,
      ),
    ).toBe(0);
    const taken = confirmDose(moved, dose.id, "manual");
    checkLedger(taken);
    expect(await save(taken, 2, "confirm")).toBe(3);
    expect(
      await value(
        "(select count(*)::int from medilens.reminder_jobs where dose_id=$1 and claimed_at is null)",
        dose.id,
      ),
    ).toBe(0);
    expect(
      await value(
        "(select count(*)::int from medilens.reminder_jobs where dose_id=$1 and stage='stock')",
        pid,
      ),
    ).toBe(1);
    const tampered = structuredClone(taken);
    tampered.doses[0].name = "Changed";
    await expect(save(tampered, 3, "rename")).rejects.toThrow(
      "recorded occurrence cannot change",
    );
    const undone = undoDose(taken, dose.id);
    checkLedger(undone);
    expect(await save(undone, 3, "reverse")).toBe(4);
    expect(await value("medilens.snapshot($1)", p.id)).toEqual(undone);
    expect(
      await value(
        "(select count(*)::int from medilens.reminder_jobs where dose_id=$1 and stage='stock')",
        pid,
      ),
    ).toBe(0);
    await action(actor, "deleteProfile", { profileId: p.id });
  });
  it("delivers only consented alerts to the caregiver and excludes revoked subscriptions", async () => {
    const p = createProfile("Test");
    const now = Date.now(),
      later = now + 3600_000;
    const med: Medicine = {
      id: crypto.randomUUID(),
      name: "Private",
      strength: "Test",
      form: "other",
      quantity: 1,
      unit: "test",
      instructions: "",
      photos: [],
      details: {},
      enabled: true,
      createdAt: now,
      updatedAt: now,
      stock: null,
      low: 0,
      schedules: [
        {
          id: crypto.randomUUID(),
          label: "Time",
          frequency: "daily",
          time: clock(later, p.tz, false),
          enabled: true,
          start: dateKey(later, p.tz),
        },
      ],
    };
    const plan = reconcile(
      { ...p, prefs: { ...p.prefs, showName: true }, medicines: [med] },
      now,
    );
    await save(plan, 0, "create");
    const email = "care@example.org";
    const code = await action(actor, "invite", {
      profileId: p.id,
      email,
      permissions: ["alerts"],
    });
    await action(care, "accept", { code, email });
    for (const user of [actor, care, other])
      await action(user, "subscribe", {
        sub: { endpoint: "https://test.invalid/" + user, keys: {} },
      });
    const release = async (id: string) =>
      db.query(
        "update medilens.reminder_jobs set fire_at=now()-interval '1 second',expires_at=now()+interval '1 minute' where dose_id=$1 and stage in ('due','care')",
        [id],
      );
    await release(plan.doses[0].id);
    const first = (await value("ml_claim()")) as Job[];
    expect(first).toHaveLength(2);
    expect(first.find((j) => j.stage === "care")).toMatchObject({
      name: null,
      sub: { endpoint: "https://test.invalid/" + care },
    });
    expect(first.find((j) => j.stage === "due")).toMatchObject({
      name: "Private",
      sub: { endpoint: "https://test.invalid/" + actor },
    });
    const [grant] = (await action(actor, "access", { profileId: p.id })) as {
      id: string;
    }[];
    await action(actor, "revoke", { id: grant.id });
    await release(plan.doses[1].id);
    const second = (await value("ml_claim()")) as Job[];
    expect(second).toHaveLength(1);
    expect(second[0].stage).toBe("due");
    await action(actor, "deleteProfile", { profileId: p.id });
  });
});
