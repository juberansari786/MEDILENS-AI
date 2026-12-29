import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Crop as Trim,
  LoaderCircle,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { Comparison, Lang, Medicine, Photo } from "../model";
import { analyze, message } from "./client";
import { Capture, Crop } from "./Capture";
import { messages } from "./labels";
import {
  classify,
  isPack,
  isPill,
  kinds,
  type Kind,
  type VisionReply,
  type VisionRequest,
} from "./protocol";
import { readLocally } from "./media";
import { CompareReview, Review } from "./Review";

type Common = { lang: Lang; onClose: () => void };
type ScanProps = Common & {
  mode: "camera" | "upload" | "prescription";
  photos?: Photo[];
  onReview: (drafts: Partial<Medicine>[]) => void;
};
type CompareProps = Common & {
  medicine: Medicine;
  onResult: (result: Comparison) => void;
};

export function Scanner(props: ScanProps) {
  return <Workflow {...props} />;
}
export function Compare(props: CompareProps) {
  return <Workflow {...props} />;
}

function useRequest(lang: Lang) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reply, setReply] = useState<VisionReply>();
  const active = useRef<AbortController | null>(null);
  const cache = useRef(new Map<string, VisionReply>());
  useEffect(() => () => active.current?.abort(), []);
  async function run(
    action: VisionRequest["action"],
    images: Photo[],
    refs: Photo[],
    consent: boolean,
    review = false,
  ) {
    if (active.current || !consent) return;
    const key = JSON.stringify([
      action,
      review,
      ...images.map((p) => p.id),
      ":",
      ...refs.map((p) => p.id),
    ]);
    setError("");
    const prev = cache.current.get(key);
    if (prev) {
      setReply(prev);
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    const timeout = window.setTimeout(() => controller.abort(), 60000);
    try {
      const next = await analyze(
        action,
        images,
        refs,
        review,
        consent,
        controller.signal,
      );
      if (
        "items" in next.analysis &&
        (!next.analysis.relevant || !next.analysis.items.length)
      )
        throw Error("unreadable");
      cache.current.set(key, next);
      setReply(next);
    } catch (e) {
      setError(message(lang, e instanceof Error ? e.message : ""));
    } finally {
      window.clearTimeout(timeout);
      active.current = null;
      setBusy(false);
    }
  }
  return {
    busy,
    error,
    reply,
    run,
    reset: () => {
      setReply(undefined);
      setError("");
    },
  };
}

function Hint({ photo, lang }: { photo: Photo; lang: Lang }) {
  const [hint, set] = useState("");
  const { t } = messages(lang);
  useEffect(() => {
    let alive = true;
    void readLocally(photo)
      .then((text) => {
        if (alive) set(text);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [photo]);
  return hint ? (
    <div className="notice">
      <b>
        {t(
          "Device reading · check against label",
          "फोन से पढ़ा · लेबल से जाँचें",
          "Phone ki reading · label se milaayein",
        )}
      </b>
      <p>{hint}</p>
    </div>
  ) : null;
}

export function Gallery({ photos, lang }: { photos: Photo[]; lang: Lang }) {
  const { kind } = messages(lang);
  return (
    <div className="ml-gallery">
      {photos.map((p, i) => (
        <figure key={p.id}>
          <img loading="lazy" alt={kind[p.kind as Kind]} src={p.src} />
          <figcaption>
            {i + 1}. {kind[p.kind as Kind]}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function Workflow(props: ScanProps | CompareProps) {
  const { lang, onClose } = props;
  const { t, kind } = messages(lang);
  const compare = "medicine" in props;
  const rx = !compare && props.mode === "prescription";
  const refs = compare
    ? [
        ...props.medicine.photos.filter(isPack),
        ...props.medicine.photos.filter(isPill),
      ].slice(0, 4)
    : [];
  const current = rx || compare ? [] : (props.photos ?? []);
  const [photos, setPhotos] = useState<Photo[]>(current);
  const [slot, choose] = useState<Kind | undefined>(
    current.length ? undefined : rx ? "prescription" : "front",
  );
  const [start, setStart] = useState(
    compare || (!compare && props.mode === "camera"),
  );
  const [selected, select] = useState(0);
  const [cropping, crop] = useState(false);
  const [consent, allow] = useState(false);
  const { run, busy, error, reply, reset } = useRequest(lang);
  const action = compare ? "compare" : rx ? "prescription" : "label";
  const capture = (s: Kind) => {
    choose(s);
    setStart(compare || (!compare && props.mode === "camera"));
  };
  const photo = photos[selected];
  const neededPill = refs.some(isPill) && !photos.some(isPill);
  // Reserve space for both sides of the current pack and visible pill details.
  // Do not send any personal or unrelated images, including 'extra' references.
  const chosenRefs =
    refs.length + photos.length > 6
      ? [
          refs.find(isPack),
          refs.find(isPill),
          refs.find((p) => p.kind === "back"),
        ]
          .filter((p, i, a): p is Photo => !!p && a.indexOf(p) === i)
          .slice(0, 6 - photos.length)
      : refs;
  const add = (p: Photo) => {
    const next = photos.filter((x) => x.kind !== p.kind);
    select(next.length);
    setPhotos([...next, p]);
    choose(undefined);
    crop(false);
    reset();
    allow(false);
  };
  const remove = () => {
    const next = photos.filter((_, i) => i !== selected);
    setPhotos(next);
    select(0);
    if (!next.length) capture(rx ? "prescription" : "front");
    reset();
    allow(false);
  };
  const available = kinds.filter(
    (k) =>
      k !== "prescription" &&
      !photos.some((p) => p.kind === k) &&
      (!compare ||
        (k !== "extra" && (!isPill({ kind: k }) || refs.some(isPill)))),
  );
  const manual = () => {
    if (!compare) props.onReview([rx ? {} : { photos }]);
  };
  const retry = () => {
    reset();
    allow(false);
  };
  const scan = (review = false) =>
    void run(action, photos, chosenRefs, consent, review);
  const back = t("Back", "वापस", "Peechhe");
  const goBack = (
    <button type="button" className="btn ghost" onClick={onClose}>
      <ArrowLeft />
      {back}
    </button>
  );
  const editPhotos = (
    <button type="button" className="btn secondary" onClick={retry}>
      <RotateCcw />
      {t("Review photos", "फ़ोटो फिर देखें", "Photo phir dekhein")}
    </button>
  );
  const repeat = reply?.canReview && (
    <button type="button" className="btn secondary" onClick={() => scan(true)}>
      {t(
        "Send again for a second analysis",
        "दोबारा जाँच के लिए फिर भेजें",
        "Dobara analysis ke liye phir bhejein",
      )}
    </button>
  );
  const footer = (
    <>
      {editPhotos}
      {repeat}
    </>
  );
  if (compare && !refs.some(isPack))
    return (
      <section className="stack ml-scan">
        <p className="notice" role="alert">
          {t(
            "No saved pack photo. Edit this medicine and add a clear front or back reference.",
            "पैक की सहेजी गई फ़ोटो नहीं है। दवा बदलें और पैक की साफ़ फ़ोटो जोड़ें।",
            "Pack ki saved photo nahi hai. Dawa edit karke pack ki photo jodein.",
          )}
        </p>
        <button
          className="btn secondary"
          type="button"
          onClick={() => props.onResult("unavailable")}
        >
          {back}
        </button>
      </section>
    );
  if (busy)
    return (
      <section className="stack panel ml-scan">
        <p className="row" role="status">
          <LoaderCircle className="ml-spin" />
          {compare
            ? t(
                "Comparing photos and reading labels…",
                "फ़ोटो और लेबल का मिलान हो रहा है…",
                "Photos aur labels check ho rahe hain…",
              )
            : t(
                "Checking image quality and reading text…",
                "फ़ोटो और लिखावट की जाँच हो रही है…",
                "Photo aur text check ho rahe hain…",
              )}
        </p>
        {goBack}
      </section>
    );
  if (reply && compare && "observed" in reply.analysis) {
    const result = classify(
      reply.analysis,
      props.medicine,
      photos.some(isPack) && chosenRefs.some(isPack),
      chosenRefs.some(isPill) && photos.some(isPill),
      reply.colorConcern,
    );
    return (
      <CompareReview
        lang={lang}
        observations={reply.analysis}
        result={result}
        onResult={props.onResult}
      >
        {footer}
      </CompareReview>
    );
  }
  if (reply && !compare && "items" in reply.analysis) {
    return (
      <Review
        rx={rx}
        lang={lang}
        photos={photos}
        extraction={reply.analysis}
        onReview={props.onReview}
      >
        {footer}
      </Review>
    );
  }
  if (cropping && photo)
    return (
      <Crop
        photo={photo}
        lang={lang}
        onSave={add}
        onCancel={() => crop(false)}
      />
    );
  return (
    <section className="stack ml-scan">
      {compare && (
        <div className="stack">
          <h3>
            {props.medicine.name} · {props.medicine.strength}
          </h3>
          <small>{t("Saved references", "सहेजी गई फ़ोटो", "Saved photos")}</small>
          <Gallery lang={lang} photos={chosenRefs} />
        </div>
      )}
      {slot ? (
        <>
          <h2>{kind[slot]}</h2>
          <Capture
            key={slot}
            lang={lang}
            kind={slot}
            start={start}
            onPhoto={add}
          />
          {photos.length > 0 ? (
            <button
              type="button"
              className="btn ghost"
              onClick={() => choose(undefined)}
            >
              {back}
            </button>
          ) : (
            goBack
          )}
        </>
      ) : (
        photo && (
          <>
            <div className="ml-photo">
              <img alt={kind[photo.kind as Kind]} src={photo.src} />
              <div className="ml-tools">
                <button
                  type="button"
                  aria-label={t(
                    "Retake photo",
                    "फिर फ़ोटो लें",
                    "Phir photo lein",
                  )}
                  onClick={() => capture(photo.kind as Kind)}
                >
                  <RotateCcw />
                </button>
                <button
                  type="button"
                  aria-label={t("Crop photo", "फ़ोटो काटें", "Photo crop karein")}
                  onClick={() => crop(true)}
                >
                  <Trim />
                </button>
                <button
                  type="button"
                  aria-label={t("Remove photo", "फ़ोटो हटाएँ", "Photo hatayein")}
                  onClick={remove}
                >
                  <Trash2 />
                </button>
              </div>
            </div>
            <div className="wrap">
              {photos.map((p, i) => (
                <button
                  type="button"
                  key={p.id}
                  aria-pressed={i === selected}
                  className={"chip " + (i === selected ? "selected" : "")}
                  onClick={() => select(i)}
                >
                  <Check size={16} />
                  {kind[p.kind as Kind]}
                </button>
              ))}
            </div>
            <Hint key={photo.id} photo={photo} lang={lang} />
            {!rx && available.length > 0 && (
              <>
                <p className="muted">
                  {t(
                    "Add other visible sides. Keep sealed packs closed.",
                    "बाकी दिखने वाली तरफ़ की फ़ोटो जोड़ें। सीलबंद पैक न खोलें।",
                    "Doosri visible sides jodein. Sealed pack na kholein.",
                  )}
                </p>
                <div className="wrap">
                  {available.map((k) => (
                    <button
                      type="button"
                      className="btn secondary"
                      key={k}
                      onClick={() => capture(k)}
                    >
                      <Camera size={18} />
                      {kind[k]}
                    </button>
                  ))}
                </div>
              </>
            )}
            {compare && (!photos.some(isPack) || neededPill) ? (
              <p className="notice">
                {neededPill
                  ? t(
                      "Add a visible pill photo to compare with the saved pill. Never open a pack for a photo.",
                      "तुलना के लिए दिख रही गोली की फ़ोटो जोड़ें। फ़ोटो के लिए पैक न खोलें।",
                      "Visible goli ki photo jodein. Photo ke liye pack na kholein.",
                    )
                  : t(
                      "Add a pack photo with the name and strength.",
                      "नाम और ताकत वाले पैक की फ़ोटो जोड़ें।",
                      "Naam aur strength wali pack ki photo jodein.",
                    )}
              </p>
            ) : (
              <>
                <div className="stack notice">
                  <div className="row">
                    <ShieldCheck />
                    <strong>
                      {t("Cloud analysis", "क्लाउड जाँच", "Cloud check")}
                    </strong>
                  </div>
                  <p>
                    {t(
                      "Only these photos go to OpenAI. Cover private information first. Images may be retained for abuse monitoring.",
                      "यही फ़ोटो OpenAI को भेजी जाएँगी। पहले निजी जानकारी ढकें। दुरुपयोग की निगरानी के लिए फ़ोटो रखी जा सकती हैं।",
                      "Sirf yeh photos OpenAI ko jaayengi. Niji details pehle dhakein. Abuse monitoring ke liye photos rakhi ja sakti hain.",
                    )}
                  </p>
                  <label className="row">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => allow(e.target.checked)}
                    />
                    {t(
                      "I agree to send these photos.",
                      "मैं इन फ़ोटो को भेजने के लिए सहमत हूँ।",
                      "Main in photos ko bhejne ke liye sehmat hoon.",
                    )}
                  </label>
                </div>
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                <button
                  type="button"
                  disabled={!consent}
                  className="btn"
                  onClick={() => scan()}
                >
                  <ScanLine />
                  {compare
                    ? t("Compare photos", "फ़ोटो मिलाएँ", "Photos milaayein")
                    : t("Read text with AI", "AI से पढ़ें", "AI se padhein")}
                </button>
              </>
            )}
            {!compare && (
              <button className="btn secondary" type="button" onClick={manual}>
                {rx
                  ? t(
                      "Enter by hand without saving photo",
                      "फ़ोटो सहेजे बिना ख़ुद भरें",
                      "Bina photo save kiye khud bharein",
                    )
                  : t(
                      "Use photos and enter by hand",
                      "फ़ोटो रखें और ख़ुद भरें",
                      "Photos rakhein aur khud bharein",
                    )}
                <ArrowRight />
              </button>
            )}
            {error && compare ? (
              <button
                className="btn ghost"
                type="button"
                onClick={() => props.onResult("unavailable")}
              >
                {back}
              </button>
            ) : (
              goBack
            )}
          </>
        )
      )}
    </section>
  );
}
