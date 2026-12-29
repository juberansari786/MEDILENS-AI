import { describe, it, expect } from "vitest";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import cloud, { photoBytes } from "../api/cloud";
import cron from "../api/reminders";
import { visible, mergeGrant, checkLedger } from "../server/access";
import { body, pushEndpoint } from "../server/schemas";
import { payload, type Job } from "../server/push";
import { createProfile, reconcile } from "../src/engine/schedule";
import { clock, dateKey } from "../src/engine/dates";
import { confirmDose, undoDose } from "../src/engine/records";
import type { Medicine } from "../src/model";

describe("Cloud boundaries", () => {
  it("denies calls without a bearer token before accessing cloud resources", async () => {
    const req = new IncomingMessage(new Socket());
    req.method = "POST";
    const res = new ServerResponse(req);
    await cloud(req, res);
    expect(res.statusCode).toBe(401);
    expect(res.getHeader("cache-control")).toContain("no-store");
    req.method = "GET";
    const other = new ServerResponse(req);
    await cron(req, other);
    expect([401, 503]).toContain(other.statusCode);
  });
  it("validates credential-independent payloads, upload contents and supported push hosts", () => {
    expect(
      body.safeParse({ action: "list", actor: crypto.randomUUID() }).success,
    ).toBe(false);
    expect(
      body.safeParse({
        action: "save",
        revision: 0,
        profile: createProfile("Test"),
      }),
    ).toMatchObject({ success: true });
    expect(
      body.safeParse({
        action: "save",
        revision: 0,
        profile: { ...createProfile("Test"), tz: "Unsupported" },
      }).success,
    ).toBe(false);
    expect(pushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(pushEndpoint("https://fcm.googleapis.com.invalid/example")).toBe(
      false,
    );
    expect(pushEndpoint("https://127.0.0.1/document")).toBe(false);
    expect(() =>
      photoBytes("data:image/webp;base64,ZmFrZQ==", "abc"),
    ).toThrow();
  });
  it("keeps lock-screen text private by default and never includes names in caregiver alerts", () => {
    const job: Job = {
      job: "j",
      profile: "p",
      dose: "d",
      stage: "due",
      minutes: 0,
      at: Date.now(),
      expiresAt: Date.now() + 60000,
      lang: "en",
      sub: {
        id: "sub",
        endpoint: "https://example.org",
        keys: { auth: "", p256dh: "" },
      },
    };
    expect(payload([job]).body).not.toContain("Test");
    expect(payload([{ ...job, name: "Test" }]).body).toContain("Test");
    expect(
      payload([{ ...job, name: "Test", stage: "care" }]).body,
    ).not.toContain("Test");
    expect(payload([job]).url).toBe("/dose/d?profile=p");
  });
  it("limits caregiver fields and recomputes the complete inventory ledger", () => {
    const now = Date.now();
    const p = createProfile("Test");
    const med: Medicine = {
      id: crypto.randomUUID(),
      name: "Test only",
      strength: "Sample",
      form: "other",
      quantity: 1,
      unit: "unit",
      instructions: "",
      photos: [{ id: "image", src: "1".repeat(64), kind: "front" }],
      details: { batch: "private" },
      enabled: true,
      createdAt: now,
      updatedAt: now,
      stock: 4,
      low: 3,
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
    const first = reconcile({
      ...p,
      medicines: [med],
      stockEvents: [
        {
          id: crypto.randomUUID(),
          kind: "initial",
          medicineId: med.id,
          delta: 4,
          at: now,
        },
      ],
    });
    const profile = confirmDose(first, first.doses[0].id, "manual");
    expect(
      body.safeParse({ action: "save", revision: 1, profile }).success,
    ).toBe(true);
    expect(() => checkLedger(profile)).not.toThrow();
    expect(() =>
      checkLedger(undoDose(profile, first.doses[0].id)),
    ).not.toThrow();
    expect(() => checkLedger({ ...profile, stockEvents: [] })).toThrow();
    const row = {
      profile,
      revision: 1,
      owner: false,
      permissions: ["schedule"],
    };
    const only = visible(row);
    expect(only.medicines[0].photos).toHaveLength(0);
    expect(only.doses.some((d) => d.confirmedAt)).toBe(false);
    expect(only.stockEvents).toHaveLength(0);
    expect(() => mergeGrant(row, profile)).toThrow();
    const limited = visible({ ...row, permissions: ["alerts"] });
    expect(limited.medicines).toHaveLength(0);
    expect(limited.doses).toHaveLength(0);
    const next = mergeGrant(
      { ...row, permissions: ["reminders"] },
      {
        ...profile,
        name: "Wrong",
        medicines: [],
        prefs: { ...profile.prefs, voice: true, showName: true },
      },
    );
    expect(next.name).toBe("Test");
    expect(next.medicines).toHaveLength(1);
    expect(next.prefs.voice).toBe(true);
    expect(next.prefs.showName).toBe(false);
  });
});
