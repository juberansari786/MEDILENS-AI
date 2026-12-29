import { createClient } from "@supabase/supabase-js";
import { openDB } from "idb";

// PKCE returns via another tab on many phones. Keep the verifier in the same
// origin's session database so the SDK can finish that exchange.
const sessionDB = () =>
  openDB("medilens-identity", 1, {
    upgrade(db) {
      db.createObjectStore("auth");
    },
  });
const storage = {
  async getItem(key: string) {
    return (await (await sessionDB()).get("auth", key)) ?? null;
  },
  async setItem(key: string, value: string) {
    await (await sessionDB()).put("auth", value, key);
  },
  async removeItem(key: string) {
    await (await sessionDB()).delete("auth", key);
  },
};

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && key);
const account = configured
  ? createClient(url, key, {
      auth: {
        flowType: "pkce",
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
        storage,
      },
    }).auth
  : null;

function auth() {
  if (!account) throw Error("Cloud sign-in is not configured.");
  return account;
}
export type AuthUser = { id: string; email?: string };
export function startAuth(cb: (user: AuthUser | null) => void) {
  if (!account) {
    cb(null);
    return () => {};
  }
  const { data } = account.onAuthStateChange((_event, session) => {
    const user = session?.user;
    cb(user ? { id: user.id, email: user.email } : null);
  });
  return () => data.subscription.unsubscribe();
}

export async function signIn(email: string, password: string) {
  const { error } = await auth().signInWithPassword({ email, password });
  if (error) throw error;
}

const callback = () => new URL("/", window.location.origin).href;
export async function signUp(email: string, password: string) {
  const { error } = await auth().signUp({
    email,
    password,
    options: { emailRedirectTo: callback() },
  });
  if (error) throw error;
}
export async function magicLink(email: string) {
  const { error } = await auth().signInWithOtp({
    email,
    options: { emailRedirectTo: callback() },
  });
  if (error) throw error;
}
export async function phoneOtp(phone: string) {
  const { error } = await auth().signInWithOtp({ phone });
  if (error) throw error;
}
export async function verifyPhone(phone: string, token: string) {
  const { error } = await auth().verifyOtp({ phone, token, type: "sms" });
  if (error) throw error;
}
export async function google() {
  const { error } = await auth().signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback() },
  });
  if (error) throw error;
}
export async function getToken() {
  const { data, error } = await auth().getSession();
  if (error || !data.session?.access_token) throw Error("Sign in to continue.");
  return data.session.access_token;
}

export async function request<T>(
  action: string,
  data: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch("/api/cloud", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (await getToken()),
    },
    body: JSON.stringify({ action, ...data }),
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  });
  if (
    !res.ok ||
    !res.headers.get("content-type")?.includes("application/json")
  ) {
    if (res.status === 409) throw Error("conflict");
    if (res.status === 401)
      throw Error("Session expired. Please sign in again.");
    if (res.status === 403)
      throw Error("Access denied. Refresh your profile access.");
    if (res.status === 429)
      throw Error("Too many requests. Please try again later.");
    if (res.status === 400)
      throw Error("Check your details, invitation or image and try again.");
    throw Error("Cloud unavailable. Check your connection and deployment.");
  }
  const body = await res.json();
  if (!("data" in body)) throw Error("Unexpected response.");
  return body.data as T;
}
async function disconnectPush() {
  if (!("serviceWorker" in navigator)) return;
  const worker = await navigator.serviceWorker.getRegistration();
  const sub = await worker?.pushManager?.getSubscription();
  if (sub) {
    await request("unsubscribe", { endpoint: sub.endpoint }).catch(
      () => undefined,
    );
    await sub.unsubscribe();
  }
}
export async function signOut() {
  await disconnectPush();
  const { error } = await auth().signOut({ scope: "local" });
  if (error) throw error;
}
export async function deleteAccount() {
  await disconnectPush();
  await request("deleteAccount");
  await auth().signOut({ scope: "local" });
}
