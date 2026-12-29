import { getToken } from "../cloud/auth";
import type { Lang, Photo } from "../model";
import {
  comparison,
  extraction,
  requestSchema,
  type VisionReply,
  type VisionRequest,
} from "./protocol";
import { localize } from "./labels";

export async function analyze(
  action: VisionRequest["action"],
  photos: Photo[],
  refs: Photo[],
  review: boolean,
  consent: boolean,
  signal: AbortSignal,
): Promise<VisionReply> {
  if (!navigator.onLine) throw Error("offline");
  const send = ({ src, kind }: Photo) => ({ src, kind });
  const input = requestSchema.safeParse({
    action,
    images: photos.map(send),
    references: refs.map(send),
    review,
    consent,
  });
  if (!input.success) throw Error("image");
  const token = await getToken().catch(() => null);
  if (!token) throw Error("auth");
  const res = await fetch("/api/vision", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(input.data),
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error("configuration");
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  const schema = action === "compare" ? comparison : extraction;
  return {
    analysis: schema.parse(data.analysis),
    colorConcern: data.colorConcern !== false,
    canReview: data.canReview === true,
  };
}
export function message(lang: Lang, code: string) {
  const t = localize(lang);
  switch (code) {
    case "image":
    case "quality":
    case "size":
      return t(
        "Retake unclear photos in even light. Check the saved reference too.",
        "समान रोशनी में फिर फ़ोटो लें और सहेजी गई फ़ोटो भी जाँचें।",
        "Achhi roshni mein phir photo lein. Saved photo bhi check karein.",
      );
    case "limit":
      return t(
        "Scan limit reached. Try later or review the label manually.",
        "स्कैन सीमा पूरी हुई। बाद में कोशिश करें या लेबल ख़ुद जाँचें।",
        "Scan limit poori hui. Baad mein try karein ya label khud dekhein.",
      );
    case "auth":
      return t(
        "Sign in to use cloud analysis.",
        "क्लाउड से जाँच के लिए साइन इन करें।",
        "Cloud check ke liye sign in karein.",
      );
    case "offline":
      return t(
        "Offline. Reconnect to use cloud analysis.",
        "इंटरनेट से जुड़कर फिर कोशिश करें।",
        "Internet connect karke phir try karein.",
      );
    case "configuration":
      return t(
        "Cloud analysis is not configured. Use manual entry or contact the app administrator.",
        "क्लाउड जाँच की सेटिंग बाकी है। ख़ुद लिखें या व्यवस्थापक से संपर्क करें।",
        "Cloud setup baaki hai. Khud details bharein ya administrator se baat karein.",
      );
    case "unreadable":
      return t(
        "No readable medicine details. Try a closer, well-lit photo.",
        "दवा का विवरण नहीं पढ़ सके। पास से साफ़ फ़ोटो लें।",
        "Details padh nahi paaye. Paas se saaf photo lein.",
      );
    default:
      return t(
        "Analysis unavailable. Check your connection and try again.",
        "जाँच उपलब्ध नहीं है। इंटरनेट जाँचें और फिर कोशिश करें।",
        "Check nahi hua. Internet dekhkar phir try karein.",
      );
  }
}
