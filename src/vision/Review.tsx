import { useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, ChevronRight } from "lucide-react";
import type { Comparison, Lang, Medicine, Photo } from "../model";
import { messages, title } from "./labels";
import {
  draft,
  prescriptionFields,
  reviewItem,
  type Extraction,
  type Kind,
  type Observation,
} from "./protocol";

type ReviewProps = {
  rx: boolean;
  photos: Photo[];
  lang: Lang;
  extraction: Extraction;
  onReview: (drafts: Partial<Medicine>[]) => void;
  children: ReactNode;
};
export function Review({
  rx,
  photos,
  lang,
  extraction,
  onReview,
  children,
}: ReviewProps) {
  const { t, kind } = messages(lang);
  const [chosen, choose] = useState<number[]>([]);
  const [edits, edit] = useState<Record<number, Record<string, string>>>({});
  const [index, select] = useState(0);
  const revised = extraction.items.map((item) =>
    reviewItem(item, rx, photos.length),
  );
  const doctor = extraction.doctor?.trim().slice(0, 180);
  const date = extraction.date?.trim().slice(0, 80);
  const [keep, retain] = useState(false);
  const send = () => {
    if (!chosen.length) return;
    onReview(
      chosen.map((i) => {
        const record = draft(revised[i], edits[i] ?? {}, photos, rx);
        if (rx && keep)
          record.details = {
            ...record.details,
            ...(doctor ? { doctor } : {}),
            ...(date ? { prescriptionDate: date } : {}),
          };
        return record;
      }),
    );
  };
  return (
    <section className="ml-scan stack">
      <h2>{t("Check the original", "मूल से मिलाएँ", "Original se milaayein")}</h2>
      <p className="notice">
        {t(
          "AI may misread names or numbers. Only use clear details you can confirm. Ask a pharmacist about unclear instructions.",
          "AI नाम या अंक ग़लत पढ़ सकता है। केवल जाँची हुई जानकारी इस्तेमाल करें। अस्पष्ट निर्देशों के लिए फ़ार्मासिस्ट से पूछें।",
          "AI naam ya numbers galat padh sakta hai. Sirf checked details use karein. Unclear instructions ke liye pharmacist se poochhein.",
        )}
      </p>
      <div className="ml-source stack">
        <img src={photos[index].src} alt={kind[photos[index].kind as Kind]} />
        {photos.length > 1 && (
          <div className="wrap">
            {photos.map((p, i) => (
              <button
                key={p.id}
                className={"chip " + (i === index ? "selected" : "")}
                type="button"
                aria-pressed={i === index}
                onClick={() => select(i)}
              >
                {i + 1}. {kind[p.kind as Kind]}
              </button>
            ))}
          </div>
        )}
      </div>
      {rx && (
        <div className="stack">
          <p>
            {t(
              "The prescription photo will not be saved. Select only entries you have checked. No alarm is created here.",
              "पर्चे की फ़ोटो सहेजी नहीं जाएगी। केवल जाँची दवाएँ चुनें। यहाँ अलार्म नहीं बनेगा।",
              "Parchi ki photo save nahi hogi. Sirf checked dawa chunein. Yahaan alarm nahi banega.",
            )}
          </p>
          {(doctor || date) && (
            <label className="row">
              <input
                type="checkbox"
                checked={keep}
                onChange={(e) => retain(e.target.checked)}
              />
              <span>
                {t(
                  "Save these details too",
                  "ये विवरण भी रखें",
                  "Yeh details bhi rakhein",
                )}{" "}
                · {[doctor, date].filter(Boolean).join(" · ")}
              </span>
            </label>
          )}
        </div>
      )}
      {revised.map((item, i) => {
        const fields = rx
          ? [...prescriptionFields]
          : Array.from(
              new Set([
                "brandName",
                "strength",
                "strengthUnit",
                "dosageForm",
                "expiryDate",
                ...item.fields.map((f) => f.field),
              ]),
            );
        const value = (k: string) => edits[i]?.[k] ?? item.values[k] ?? "";
        const missing = rx
          ? [
              "medicineName",
              "strength",
              "writtenDosage",
              "writtenFrequency",
            ].filter((k) => !value(k).trim())
          : [];
        return (
          <div className="stack panel ml-item" key={i}>
            <h3>
              {t("Medicine", "दवा", "Dawa")} {i + 1} / {revised.length}
            </h3>
            {item.conflicts.length > 0 && (
              <p className="error">
                {t("Conflicting evidence", "अलग-अलग जानकारी", "Alag details")} ·{" "}
                {item.conflicts.map((s) => title(s, lang)).join(", ")}
              </p>
            )}
            {item.unreadable.length > 0 && (
              <p className="notice">
                {t("Unclear", "अस्पष्ट", "Saaf nahi")} ·{" "}
                {item.unreadable.map((k) => title(k, lang)).join(", ")}
              </p>
            )}
            {missing.length > 0 && (
              <p className="error">
                {t(
                  "Missing · check the original",
                  "अधूरा · मूल जाँचें",
                  "Missing · original dekhein",
                )}{" "}
                · {missing.map((k) => title(k, lang)).join(", ")}
              </p>
            )}
            {fields.map((k) => {
              const f = item.fields.find((field) => field.field === k);
              return (
                <label className="field" key={k}>
                  <span>{title(k, lang)}</span>
                  <input
                    maxLength={650}
                    value={value(k)}
                    onChange={(e) => {
                      edit({
                        ...edits,
                        [i]: { ...edits[i], [k]: e.target.value },
                      });
                      choose(chosen.filter((id) => id !== i));
                    }}
                  />
                  {f?.evidence && (
                    <small>
                      {t("Photo", "फ़ोटो", "Photo")} {f.photo} · {f.evidence}
                    </small>
                  )}
                </label>
              );
            })}
            <label className="notice row">
              <input
                type="checkbox"
                checked={chosen.includes(i)}
                disabled={missing.length > 0}
                onChange={(e) =>
                  choose(
                    e.target.checked
                      ? [...chosen, i]
                      : chosen.filter((id) => id !== i),
                  )
                }
              />
              {t(
                "I checked this entry against the original. Include it for final review.",
                "मूल से मिलान किया है। अंतिम जाँच के लिए इसे जोड़ें।",
                "Original se check kiya. Final review mein jodein.",
              )}
            </label>
          </div>
        );
      })}
      <button
        className="btn"
        type="button"
        disabled={!chosen.length}
        onClick={send}
      >
        {t(
          "Review dose and timing",
          "खुराक और समय जाँचें",
          "Dose aur samay check karein",
        )}{" "}
        ({chosen.length})<ChevronRight />
      </button>
      {children}
    </section>
  );
}

type CompareProps = {
  lang: Lang;
  observations: Observation;
  result: Comparison;
  onResult: (status: Comparison) => void;
  children: ReactNode;
};

export function CompareReview({
  lang,
  observations,
  result,
  onResult,
  children,
}: CompareProps) {
  const { t } = messages(lang);
  const good = result === "consistent";
  const detail = {
    consistent: t(
      "Visual details are consistent. Check the name and strength on the pack too.",
      "फ़ोटो की जानकारी मिलती है। पैक पर नाम और ताकत भी जाँचें।",
      "Photo ki details saved medicine se milti hain. Packet par naam aur strength bhi check karein.",
    ),
    mismatch: t(
      "Details look different. Check the original pack or ask a pharmacist.",
      "जानकारी अलग है। मूल पैक जाँचें या फ़ार्मासिस्ट से पूछें।",
      "Dawa alag dikh rahi hai. Original pack check karein ya pharmacist se poochhein.",
    ),
    strength: t(
      "Different strength detected. Recheck the printed label with a pharmacist.",
      "ताकत अलग है। फ़ार्मासिस्ट से लेबल की दोबारा जाँच कराएँ।",
      "Strength alag hai. Pharmacist se label phir check karein.",
    ),
    poor: t(
      "The image is unclear. Retake it in even light.",
      "फ़ोटो साफ़ नहीं है। अच्छी रोशनी में फिर लें।",
      "Photo saaf nahi hai. Achhi roshni mein dobara scan karein.",
    ),
    uncertain: t(
      "Not enough clear evidence. Scan the original pack and any visible markings again.",
      "पर्याप्त जानकारी नहीं मिली। मूल पैक और दिख रहे निशान फिर स्कैन करें।",
      "Dawa ki pehchaan confirm nahi ho paayi. Original strip aur nishaan dobara scan karein.",
    ),
    unavailable: t(
      "Comparison unavailable.",
      "मिलान उपलब्ध नहीं है।",
      "Comparison nahi hua.",
    ),
  };
  return (
    <section className="stack ml-scan">
      <div
        role="status"
        className={good ? "notice stack ml-match" : "error stack ml-warning"}
      >
        {good ? <CheckCircle2 size={38} /> : <AlertTriangle size={38} />}
        <h3>{detail[result]}</h3>
      </div>
      <p>
        {t(
          "Medicines can look alike. A photo cannot establish identity or show that you took a dose.",
          "अलग दवाएँ एक जैसी दिख सकती हैं। फ़ोटो से दवा की पहचान या उसे लेने का प्रमाण नहीं मिलता।",
          "Do alag dawa ek jaisi dikh sakti hain. Photo se pehchaan ya dawa lena prove nahi hota.",
        )}
      </p>
      <div className="ml-gallery">
        {[observations.reference, observations.observed].map((p, i) => (
          <div key={i} className="ml-reading">
            <strong>
              {i
                ? t("New photo", "नई फ़ोटो", "Nayi photo")
                : t("Saved photo", "सहेजी फ़ोटो", "Saved photo")}
            </strong>
            <p>{p.name ?? "—"}</p>
            <p>{p.strength ?? "—"}</p>
            <p>{p.form ?? "—"}</p>
            <small>
              {title("imprint", lang)} · {p.imprint ?? "—"}
            </small>
          </div>
        ))}
      </div>
      {good && (
        <button type="button" className="btn" onClick={() => onResult(result)}>
          {t(
            "I checked the label · continue",
            "मैंने लेबल जाँचा · आगे बढ़ें",
            "Label check kiya · aage badhein",
          )}
        </button>
      )}
      {children}
      {!good && (
        <button
          type="button"
          className="btn ghost"
          onClick={() => onResult(result)}
        >
          {t(
            "Return without confirming",
            "बिना पुष्टि वापस",
            "Bina confirm kiye wapas",
          )}
        </button>
      )}
    </section>
  );
}
