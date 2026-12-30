import type { IncomingMessage, ServerResponse } from "node:http";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "../src/model";
import {
  admin,
  call,
  commit,
  digest,
  Failure,
  reply,
} from "../server/common.js";
import { body, id } from "../server/schemas.js";
import {
  checkLedger,
  mergeGrant,
  type Shared,
  visible,
} from "../server/access.js";
import { vapid, deliver, type Subscription } from "../server/push.js";

const bucket = (db: SupabaseClient) => db.storage.from("medilens-private");
function medicineRefs(p: Profile) {
  return new Set(p.medicines.flatMap((m) => m.photos.map((f) => f.src)));
}
function refs(p: Profile) {
  const result = medicineRefs(p);
  if (p.photo) result.add(p.photo);
  return result;
}
async function fileNames(db: SupabaseClient, profile: string) {
  let offset = 0;
  const names: string[] = [];
  for (;;) {
    const { data, error } = await bucket(db).list(profile, {
      offset,
      limit: 500,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Failure(503);
    names.push(...data.map((f) => f.name));
    if (data.length < 500) return names;
    offset += 500;
  }
}
async function remove(db: SupabaseClient, paths: string[]) {
  for (let i = 0; i < paths.length; i += 500) {
    const { error } = await bucket(db).remove(paths.slice(i, i + 500));
    if (error) throw new Failure(503);
  }
}
async function download(db: SupabaseClient, row: Shared) {
  const profile = visible(row);
  const hashes = Array.from(refs(profile));
  const links: Record<string, string> = {};
  if (hashes.length) {
    const { data, error } = await bucket(db).createSignedUrls(
      hashes.map((h) => profile.id + "/" + h),
      120,
    );
    if (error || data.some((v) => !v.signedUrl)) throw new Failure(503);
    data.forEach((v, i) => {
      links[hashes[i]] = v.signedUrl!;
    });
  }
  return { ...row, profile, links };
}
export function photoBytes(src: string, hash: string) {
  const bytes = Buffer.from(src.split(",")[1], "base64");
  const mime = src.slice(5, src.indexOf(";"));
  const jpeg =
    bytes.subarray(0, 3).toString("hex") === "ffd8ff" &&
    bytes.subarray(-2).toString("hex") === "ffd9";
  const png = bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  const webp =
    bytes.subarray(0, 4).toString() === "RIFF" &&
    bytes.subarray(8, 12).toString() === "WEBP";
  if (
    bytes.length > 2097152 ||
    bytes.length < 30 ||
    digest(bytes) !== hash ||
    (mime === "image/jpeg"
      ? !jpeg
      : mime === "image/png"
        ? !png
        : mime === "image/webp"
          ? !webp
          : true)
  )
    throw new Failure(400);
  return { bytes, mime };
}
async function execute(
  db: SupabaseClient,
  actor: string,
  email: string | null,
  input: ReturnType<typeof body.parse>,
) {
  const action = (op: string, args: object = {}) =>
    call(db, "ml_action", { actor, op, args });
  const read = (pid?: string) =>
    call<Shared[]>(db, "ml_read", { actor, pid: pid ?? null });
  switch (input.action) {
    case "list":
      return Promise.all((await read()).map((row) => download(db, row)));
    case "save": {
      const { profile, revision } = input;
      const [row] = await read(profile.id);
      if (!row && revision !== 0) throw new Failure(409);
      const next = row ? mergeGrant(row, profile) : profile;
      // A medicine grant cannot turn a private avatar into a signed pack image.
      if (
        row &&
        !row.owner &&
        row.profile.photo &&
        !medicineRefs(row.profile).has(row.profile.photo) &&
        medicineRefs(next).has(row.profile.photo)
      )
        throw new Failure(403);
      checkLedger(next);
      const old = row ? refs(row.profile) : new Set<string>(),
        current = refs(next);
      if (!row && current.size) throw new Failure(403);
      if ([...current].some((h) => !old.has(h))) {
        const files = new Set(await fileNames(db, profile.id));
        if ([...current].some((h) => !files.has(h))) throw new Failure(400);
      }
      const result = await commit(
        db,
        actor,
        revision,
        next,
        digest(JSON.stringify(profile)),
      );
      const removed = [...old]
        .filter((h) => !current.has(h))
        .map((h) => profile.id + "/" + h);
      if (removed.length) await remove(db, removed);
      return result;
    }
    case "images": {
      await action("images", { profileId: input.profileId });
      const [row] = await read(input.profileId);
      if (!row || (!row.owner && !row.permissions.includes("medicines")))
        throw new Failure(403);
      const names = await fileNames(db, input.profileId);
      if (row.owner) return names;
      const allowed = medicineRefs(row.profile);
      return names.filter((h) => allowed.has(h));
    }
    case "upload": {
      const { profileId, src, hash } = input;
      await action("images", { profileId });
      const { bytes, mime } = photoBytes(src, hash);
      const { error } = await bucket(db).upload(profileId + "/" + hash, bytes, {
        contentType: mime,
        upsert: false,
        cacheControl: "0",
      });
      // Upload paths are content-addressed. A retry after a lost response may
      // encounter an existing object even before the profile references it.
      if (error && !(await fileNames(db, profileId)).includes(hash))
        throw new Failure(503);
      return hash;
    }
    case "deleteProfile":
    case "deleteAccount": {
      const owned = (await action("owned")) as string[];
      if (input.action === "deleteProfile" && !owned.includes(input.profileId))
        throw new Failure(403);
      const profiles =
        input.action === "deleteAccount" ? owned : [input.profileId];
      for (const pid of profiles)
        await remove(
          db,
          (await fileNames(db, pid)).map((h) => pid + "/" + h),
        );
      if (input.action === "deleteProfile")
        return action("deleteProfile", { profileId: input.profileId });
      const { error } = await db.auth.admin.deleteUser(actor);
      if (error) throw new Failure(503);
      return null;
    }
    case "accept":
      if (!email) throw new Failure(403);
      return action("accept", { code: input.code, email });
    case "invite":
      if (input.email === email) throw new Failure(400);
      return action("invite", input);
    case "testPush": {
      vapid();
      const subscriptions = (await action("testPush")) as Subscription[];
      const status = await Promise.all(
        subscriptions.map(async (sub) => {
          const result = await deliver(sub, {
            title: "MediLens AI",
            body: "Push test · सूचना परीक्षण",
            expiresAt: Date.now() + 60000,
            tag: "ml-test",
            url: "/",
          });
          if (result === "expired")
            await action("unsubscribe", { endpoint: sub.endpoint });
          return result;
        }),
      );
      if (!status.includes("accepted")) throw new Failure(503);
      return { accepted: status.filter((s) => s === "accepted").length };
    }
    default:
      return action(input.action, input);
  }
}
export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  if (req.method !== "POST") return reply(res, 405);
  const token = req.headers.authorization?.match(
    /^Bearer ([^\s]{1,8192})$/i,
  )?.[1];
  if (!token) return reply(res, 401);
  const origin = process.env.VITE_APP_URL;
  if (
    req.headers.origin &&
    (!origin || req.headers.origin !== origin.replace(/\/$/, ""))
  )
    return reply(res, 403);
  if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] || ""))
    return reply(res, 415);
  if (Number(req.headers["content-length"]) > 4000000) return reply(res, 413);
  try {
    const db = admin();
    const {
      data: { user },
      error,
    } = await db.auth.getUser(token);
    if (error || !user) return reply(res, 401);
    const sid = id.safeParse(
      JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString())
        .session_id,
    );
    if (!sid.success) return reply(res, 401);
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return reply(res, 400);
    const principal = await call<{
      id: string;
      email: string | null;
      limited?: true;
    } | null>(db, "ml_session", {
      actor: user.id,
      sid: sid.data,
      category_name: parsed.data.action,
    });
    if (principal?.limited) return reply(res, 429);
    if (principal?.id !== user.id) return reply(res, 401);
    const result = await execute(db, user.id, principal.email, parsed.data);
    reply(res, 200, result);
  } catch (e) {
    reply(res, e instanceof Failure ? e.status : 503);
  }
}
