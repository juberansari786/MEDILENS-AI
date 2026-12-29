import type { IncomingMessage, ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import type { Profile } from "../src/model";
import { reconcile } from "../src/engine/schedule.js";
import { admin, call, commit, Failure, reply } from "../server/common.js";
import { type Job, vapid, payload, deliver } from "../server/push.js";
type Renewal = { actor: string; profile: Profile; revision: number };
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  if (req.method !== "GET") return reply(res, 405);
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) return reply(res, 503);
  const expected = Buffer.from("Bearer " + secret);
  const actual = Buffer.from(req.headers.authorization ?? "");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
    return reply(res, 401);
  try {
    const db = admin();
    vapid();
    const jobs = await call<Job[]>(db, "ml_claim");
    const groups = new Map<string, Job[]>();
    for (const j of jobs) {
      const key = [j.profile, j.sub.id, j.at, j.stage, j.minutes].join(":");
      groups.set(key, [...(groups.get(key) ?? []), j]);
    }
    const queue = [...groups.values()];
    const reports: { job: string; sub: string; status: string }[] = [];
    await Promise.all(
      Array.from({ length: Math.min(queue.length, 16) }, async () => {
        for (let group = queue.pop(); group; group = queue.pop()) {
          const status = await deliver(group[0].sub, payload(group));
          for (const j of group)
            reports.push({ job: j.job, sub: j.sub.id, status });
        }
      }),
    );
    if (reports.length) await call(db, "ml_report", { results: reports });
    let renewed = 0;
    for (const r of await call<Renewal[]>(db, "ml_renew")) {
      try {
        await commit(db, r.actor, r.revision, reconcile(r.profile));
        renewed++;
      } catch (e) {
        if (!(e instanceof Failure && e.status === 409)) throw e;
      }
    }
    reply(res, 200, {
      claimed: jobs.length,
      notifications: groups.size,
      renewed,
      failures: reports.filter((r) => r.status === "failed").length,
    });
  } catch {
    reply(res, 503);
  }
}
