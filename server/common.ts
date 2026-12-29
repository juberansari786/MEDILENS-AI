import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ServerResponse } from "node:http";
import { createHash } from "node:crypto";
import type { Profile } from "../src/model";
export class Failure extends Error {
  constructor(public status: number) {
    super("Request could not be processed");
  }
}
export function reply(
  res: ServerResponse,
  status: number,
  data: unknown = null,
) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(
    JSON.stringify(status === 200 ? { data: data ?? null } : { error: status }),
  );
}
export function admin() {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Failure(503);
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
export async function call<T>(
  db: SupabaseClient,
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error)
    throw new Failure(
      error.message === "access denied"
        ? 403
        : error.code === "P0001" || error.code.startsWith("23")
          ? 400
          : 503,
    );
  return data;
}
export function digest(data: string | Buffer) {
  return createHash("sha256").update(data).digest("hex");
}
export async function commit(
  db: SupabaseClient,
  actor: string,
  expected: number,
  doc: Profile,
  checksum = digest(JSON.stringify(doc)),
) {
  const n = await call<number>(db, "ml_save", {
    actor,
    expected,
    doc,
    digest: checksum,
  });
  if (n < 0) throw new Failure(n === -2 ? 403 : 409);
  return n;
}
