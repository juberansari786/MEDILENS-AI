import type { Lang } from "../model";
import type { Kind } from "./protocol";
import type { Quality } from "./quality";

export const localize =
  (lang: Lang) => (en: string, hi: string, hinglish: string) =>
    lang === "hi" ? hi : lang === "hinglish" ? hinglish : en;
export function messages(lang: Lang) {
  const t = localize(lang);
  const kind: Record<Kind, string> = {
    front: t("Pack front", "पैक का सामने का हिस्सा", "Packet ka front"),
    back: t("Pack back", "पैक का पिछला हिस्सा", "Packet ka back"),
    pillFront: t("Pill front", "गोली का सामने का हिस्सा", "Goli ka front"),
    pillBack: t("Pill back", "गोली का पिछला हिस्सा", "Goli ka back"),
    extra: t("Box or label", "डिब्बा या लेबल", "Box ya label"),
    prescription: t("Prescription", "पर्चा", "Parchi"),
  };
  const quality: Record<Quality, string> = {
    dark: t("Move to brighter light.", "रोशनी बढ़ाएँ।", "Roshni badhayein."),
    glare: t(
      "Tilt the pack to reduce glare.",
      "चमक कम करने के लिए पैक थोड़ा टेढ़ा करें।",
      "Chamak kam karne ke liye packet thoda jhukayein.",
    ),
    blur: t(
      "Hold still and focus on the text.",
      "स्थिर रहें और अक्षरों पर फ़ोकस करें।",
      "Camera ko sthir rakhein aur text par focus karein.",
    ),
    small: t(
      "Move closer and use a larger photo.",
      "पास लाएँ और बड़ी फ़ोटो लें।",
      "Paas laayein aur badi photo lein.",
    ),
    clear: t(
      "Keep the label in frame.",
      "लेबल को फ़्रेम में रखें।",
      "Label ko frame mein rakhein.",
    ),
  };
  const guide: Record<Kind, string> = {
    front: t(
      "Center the front of the pack or container. Include the name and strength.",
      "दवा का नाम और ताकत दिखाते हुए पैक का सामने का हिस्सा फ़्रेम में रखें।",
      "Dawa ka naam aur strength dikhate hue packet ko frame mein rakhein.",
    ),
    back: t(
      "Turn the pack over to show the other side.",
      "अब पैक का दूसरा हिस्सा दिखाएँ।",
      "Ab packet ka doosra hissa dikhayein.",
    ),
    pillFront: t(
      "Center the pill and any marking through clear wrapping. Keep sealed packs closed.",
      "पारदर्शी पैक से गोली और उसका निशान दिखाएँ। पैक न खोलें।",
      "Transparent pack se goli aur nishaan dikhayein. Pack na kholein.",
    ),
    pillBack: t(
      "Show the other side only if already visible. Do not remove a pill.",
      "दूसरी तरफ़ पहले से दिखे तभी फ़ोटो लें। गोली बाहर न निकालें।",
      "Doosri side dikhe tabhi photo lein. Goli bahar na nikaalein.",
    ),
    extra: t(
      "Show the box, batch code, barcode or expiry.",
      "डिब्बा, बैच नंबर, बारकोड या एक्सपायरी दिखाएँ।",
      "Box, batch number, barcode ya expiry dikhayein.",
    ),
    prescription: t(
      "Cover personal details and unrelated entries. Keep the relevant lines readable.",
      "निजी जानकारी और दूसरी दवाएँ ढकें। ज़रूरी पंक्तियाँ साफ़ दिखाएँ।",
      "Personal details aur baaki entries dhakein. Zaroori lines saaf dikhayein.",
    ),
  };
  return { t, kind, quality, guide };
}
const hindi: Record<string, string> = {
  brandName: "ब्रांड",
  genericName: "जेनेरिक नाम",
  ingredients: "सक्रिय घटक",
  composition: "संयोजन",
  strength: "ताकत",
  strengthUnit: "ताकत की इकाई",
  dosageForm: "दवा का रूप",
  manufacturer: "निर्माता",
  marketingCompany: "विक्रेता",
  manufacturingDate: "निर्माण तिथि",
  expiryDate: "एक्सपायरी",
  batchNumber: "बैच नंबर",
  mrp: "एमआरपी",
  packSize: "पैक का आकार",
  storage: "भंडारण",
  warnings: "चेतावनी",
  prescriptionInstructions: "लिखे निर्देश",
  barcode: "बारकोड",
  shape: "आकार",
  primaryColor: "रंग",
  secondaryColor: "दूसरा रंग",
  capsuleColors: "कैप्सूल के रंग",
  imprint: "निशान",
  engravedLetters: "अक्षर",
  engravedNumbers: "अंक",
  scoreLine: "विभाजन रेखा",
  texture: "बनावट",
  coating: "परत",
  packaging: "पैकेजिंग",
  markings: "चिह्न",
  medicineName: "दवा का नाम",
  writtenDosage: "लिखी हुई मात्रा",
  writtenFrequency: "कितनी बार",
  writtenDuration: "अवधि",
  foodInstructions: "भोजन संबंधी निर्देश",
  notes: "टिप्पणी",
};
export function title(key: string, lang: Lang) {
  if (lang === "hi" && Object.hasOwn(hindi, key)) return hindi[key];
  return key === "mrp"
    ? "MRP"
    : key.replace(/([A-Z])/g, " $1").replace(/^./, (m) => m.toUpperCase());
}
