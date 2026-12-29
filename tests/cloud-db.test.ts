import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { createProfile, reconcile } from "../src/engine/schedule";
import { clock, dateKey } from "../src/engine/dates";
import { confirmDose, undoDose } from "../src/engine/records";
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
});
