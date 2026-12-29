import webpush from "web-push";
import { Failure } from "./common.js";
import { pushEndpoint } from "./schemas.js";
export interface Subscription {
  id: string;
  endpoint: string;
  keys: { auth: string; p256dh: string };
}
export interface Job {
  job: string;
  profile: string;
  dose: string;
  stage: "advance" | "due" | "follow" | "care" | "stock" | "expiry" | "refill";
  minutes: number;
  at: number;
  expiresAt: number;
  lang: string;
  name?: string;
  sub: Subscription;
}
export function vapid() {
  const {
    VITE_VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
    VAPID_SUBJECT: subject,
  } = process.env;
  if (!publicKey || !privateKey || !subject) throw new Failure(503);
  webpush.setVapidDetails(subject, publicKey, privateKey);
}
export function payload(jobs: Job[]) {
  const first = jobs[0];
  const care = first.stage === "care",
    due = first.stage === "due";
  const n = Math.abs(first.minutes);
  const inventory = ["stock", "expiry", "refill"].includes(first.stage);
  const message =
    first.stage === "expiry"
      ? [
          "Check the expiry date.",
          "एक्सपायरी की तारीख जाँचें।",
          "Expiry date check karein.",
        ]
      : first.stage === "stock"
        ? [
            "Check the remaining stock.",
            "बाकी स्टॉक जाँचें।",
            "Baaki stock check karein.",
          ]
        : first.stage === "refill"
          ? ["Refill reminder.", "रीफिल का रिमाइंडर।", "Refill reminder."]
          : first.stage === "advance"
            ? [
                "Reminder in " + n + " minutes.",
                n + " मिनट में रिमाइंडर है।",
                n + " minute mein reminder hai.",
              ]
            : due
              ? [
                  "It’s time for your scheduled reminder.",
                  "रिमाइंडर का समय हो गया है।",
                  "Reminder ka samay ho gaya hai.",
                ]
              : [
                  care
                    ? "A family reminder is unconfirmed."
                    : "Your reminder is unconfirmed.",
                  care ? "परिवार के रिमाइंडर की पुष्टि बाकी है।" : "पुष्टि बाकी है।",
                  "Reminder ki pushti baaki hai.",
                ];
  const text =
    message[first.lang === "hi" ? 1 : first.lang === "hinglish" ? 2 : 0];
  const names = care
    ? ""
    : jobs
        .map((j) => j.name)
        .filter(Boolean)
        .join(", ")
        .slice(0, 200);
  return {
    title: "MediLens AI",
    body: (names ? names + " · " : "") + text,
    expiresAt: Math.min(...jobs.map((j) => j.expiresAt)),
    tag: ["ml", first.profile, first.stage, first.at].join("-"),
    url: inventory
      ? "/medicines?stock=1&profile=" + first.profile
      : care
        ? "/profile?profile=" + first.profile
        : "/dose/" + first.dose + "?profile=" + first.profile,
  };
}
export async function deliver(
  sub: Subscription,
  data: {
    title: string;
    body: string;
    expiresAt: number;
    tag: string;
    url: string;
  },
) {
  const seconds = Math.floor((data.expiresAt - Date.now()) / 1000);
  if (seconds < 1 || !pushEndpoint(sub.endpoint)) return "skipped";
  try {
    await webpush.sendNotification(sub, JSON.stringify(data), {
      TTL: seconds,
      urgency: "high",
      timeout: 5000,
    });
    return "accepted";
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    return code === 410 || code === 404 ? "expired" : "failed";
  }
}
