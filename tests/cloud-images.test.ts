import { it, expect, beforeEach, afterEach, vi } from "vitest";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { createProfile } from "../src/engine/schedule";
import type { Profile } from "../src/model";
import cloud from "../api/cloud";
const fake = vi.hoisted(() => ({
  rpc: vi.fn(),
  list: vi.fn(),
  remove: vi.fn(),
  getUser: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: fake.rpc,
    auth: { getUser: fake.getUser },
    storage: { from: () => ({ list: fake.list, remove: fake.remove }) },
  }),
}));
const actor = crypto.randomUUID();
const avatar = "a".repeat(64);
const label = "b".repeat(64);
const profile: Profile = {
  ...createProfile("Test"),
  photo: avatar,
  medicines: [
    {
      id: crypto.randomUUID(),
      name: "Test",
      strength: "Sample",
      unit: "test",
      form: "test",
      quantity: 1,
      instructions: "",
      enabled: true,
      schedules: [],
      stock: null,
      low: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      details: {},
      photos: [{ id: crypto.randomUUID(), kind: "front", src: label }],
    },
  ],
};
let owner = true,
  revision = 2;
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://test.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "local-test-value");
  owner = true;
  revision = 2;
  fake.getUser.mockResolvedValue({ data: { user: { id: actor } } });
  fake.list.mockResolvedValue({ data: [{ name: avatar }, { name: label }] });
  fake.remove.mockResolvedValue({ error: null });
  fake.rpc.mockImplementation(async (op: string) => {
    if (op === "ml_session") return { data: { id: actor } };
    if (op === "ml_read")
      return {
        data: [{ owner, profile, revision: 1, permissions: ["medicines"] }],
      };
    if (op === "ml_save") return { data: revision };
    if (op === "ml_action") return { data: true };
    throw Error("Unexpected request");
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
async function submit(body: unknown) {
  const req = Object.assign(new IncomingMessage(new Socket()), {
    method: "POST",
    body,
  });
  const session = Buffer.from(
    JSON.stringify({ session_id: crypto.randomUUID() }),
  ).toString("base64url");
  req.headers.authorization = "Bearer test." + session + ".fixture";
  req.headers["content-type"] = "application/json";
  const res = new ServerResponse(req);
  const send = vi.spyOn(res, "end");
  await cloud(req, res);
  return {
    status: res.statusCode,
    body: JSON.parse(String(send.mock.calls[0][0])),
  };
}
it("removes a private avatar after a successful commit only, preserving other references", async () => {
  const next = structuredClone(profile);
  delete next.photo;
  const request = { action: "save", profile: next, revision: 1 };
  revision = -1;
  expect((await submit(request)).status).toBe(409);
  expect(fake.remove).not.toHaveBeenCalled();
  revision = 2;
  expect((await submit(request)).status).toBe(200);
  expect(fake.remove).toHaveBeenCalledExactlyOnceWith([
    profile.id + "/" + avatar,
  ]);
});
it("does not expose an avatar to a medicine manager through listings or a reused hash", async () => {
  owner = false;
  expect(
    (await submit({ action: "images", profileId: profile.id })).body,
  ).toEqual({ data: [label] });
  const next = structuredClone(profile);
  delete next.photo;
  next.medicines[0].photos[0].src = avatar;
  expect(
    (await submit({ action: "save", profile: next, revision: 1 })).status,
  ).toBe(403);
  expect(fake.remove).not.toHaveBeenCalled();
});
