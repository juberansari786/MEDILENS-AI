import type { Profile } from "../model";
import { request } from "./auth";

export type CloudProfile = {
  profile: Profile;
  revision: number;
  owner: boolean;
  permissions: string[];
};
type Download = CloudProfile & { links: Record<string, string> };

// No signed URL is persisted on the device. Profile state holds only local
// data URLs and is isolated by the caller's account-specific IndexedDB.
async function dataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(Error("Cannot read image."));
    r.readAsDataURL(blob);
  });
}
async function transform(
  profile: Profile,
  convert: (value: string) => Promise<string>,
) {
  const copy = structuredClone(profile);
  if (copy.photo) copy.photo = await convert(copy.photo);
  for (const m of copy.medicines)
    for (const p of m.photos) p.src = await convert(p.src);
  return copy;
}

export async function fetchProfiles(): Promise<CloudProfile[]> {
  const rows = await request<Download[]>("list");
  return Promise.all(
    rows.map(async ({ profile, owner, revision, permissions, links }) => {
      const local = await transform(profile, async (path) => {
        const signed = new URL(links[path]);
        if (signed.origin !== new URL(import.meta.env.VITE_SUPABASE_URL).origin)
          throw Error("Unexpected storage host.");
        const response = await fetch(signed, {
          cache: "no-store",
          referrerPolicy: "no-referrer",
          redirect: "error",
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok)
          throw Error("Private photo not available. Retry sync.");
        const blob = await response.blob();
        if (!/^image\/(png|webp|jpeg)$/.test(blob.type) || blob.size > 2097152)
          throw Error("Unsupported stored photo.");
        return dataUrl(blob);
      });
      return { profile: local, revision, permissions, owner };
    }),
  );
}

export async function pushProfile(profile: Profile, revision: number) {
  const sources = new Map<string, string>();
  const snapshot = await transform(profile, async (src) => {
    if (
      !/^data:image\/(jpeg|png|webp);base64,/.test(src) ||
      src.length > 2800000
    )
      throw Error("Unsupported or oversized photo.");
    const bytes = Uint8Array.from(atob(src.split(",")[1]), (c) =>
      c.charCodeAt(0),
    );
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
    sources.set(hash, src);
    return hash;
  });
  if (sources.size) {
    // Establish ownership before permitting uploads even for a profile created offline.
    if (revision === 0) {
      const initial = structuredClone(snapshot);
      delete initial.photo;
      for (const m of initial.medicines) m.photos = [];
      revision = await request<number>("save", { profile: initial, revision });
    }
    const known = await request<string[]>("images", { profileId: profile.id });
    for (const [hash, src] of sources)
      if (!known.includes(hash)) {
        await request("upload", { profileId: profile.id, hash, src });
      }
  }
  return request<number>("save", { profile: snapshot, revision });
}
export const deleteProfile = (profileId: string) =>
  request<void>("deleteProfile", { profileId });
