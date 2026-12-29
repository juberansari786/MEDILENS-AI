import { useEffect, useRef, useState } from "react";
import {
  Camera,
  ImagePlus,
  LoaderCircle,
  SwitchCamera,
  Zap,
  ZapOff,
  X,
} from "lucide-react";
import type { Lang, Photo } from "../model";
import { inspect, sample, webCamera, webFiles } from "./media";
import { messages } from "./labels";
import type { Kind } from "./protocol";
import type { Quality } from "./quality";
import { rectify } from "./crop";

type Props = {
  lang: Lang;
  kind: Kind;
  onPhoto: (p: Photo) => void;
  start: boolean;
};
export function Capture({ lang, kind, onPhoto, start }: Props) {
  const { t, guide, quality } = messages(lang);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState(start);
  const [live, setLive] = useState(false);
  const [reading, setReading] = useState(false);
  const [front, setFront] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<Quality>("clear");
  const [torch, setTorch] = useState<boolean | null>(null);
  const [switchable, setSwitchable] = useState(false);
  const capture = t("Take photo", "फ़ोटो लें", "Photo lein");
  const close = t("Close camera", "कैमरा बंद करें", "Camera band karein");
  useEffect(() => {
    if (!opening) return;
    let current = true;
    let timer: number | undefined;
    const element = video.current;
    function stop() {
      current = false;
      window.clearInterval(timer);
      webCamera.release(stream.current);
      stream.current = null;
      if (element) element.srcObject = null;
      setLive(false);
      setOpening(false);
    }
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    const connect = async () => {
      try {
        const media = await webCamera.open(front);
        if (!current || !element || document.hidden)
          return webCamera.release(media);
        stream.current = media;
        const track = media.getVideoTracks()[0];
        const caps = track.getCapabilities?.() as
          (MediaTrackCapabilities & { torch?: boolean }) | undefined;
        setTorch(caps?.torch ? false : null);
        element.srcObject = media;
        await element.play();
        if (!current) return;
        setLive(true);
        track.onended = () => {
          if (current) stop();
        };
        timer = window.setInterval(() => {
          if (current && element.readyState >= 2 && element.videoWidth) {
            setStatus(
              inspect(
                sample(element, element.videoWidth, element.videoHeight, 500),
              ).quality,
            );
          }
        }, 750);
        const devices = await navigator.mediaDevices
          .enumerateDevices()
          .catch(() => []);
        if (current)
          setSwitchable(
            devices.filter((d) => d.kind === "videoinput").length > 1,
          );
      } catch (e) {
        if (!current) return;
        setError(
          e instanceof DOMException && e.name === "NotAllowedError"
            ? t(
                "Camera blocked. Allow camera in browser site settings or choose a photo.",
                "ब्राउज़र की साइट सेटिंग में कैमरे की अनुमति दें या फ़ोटो चुनें।",
                "Site settings mein camera allow karein ya photo chunein.",
              )
            : t(
                "Camera unavailable. Use HTTPS, close other camera apps or choose a photo.",
                "कैमरा उपलब्ध नहीं है। HTTPS इस्तेमाल करें, दूसरे कैमरे बंद करें या फ़ोटो चुनें।",
                "Camera nahi khula. HTTPS use karein, doosre camera apps band karein ya photo chunein.",
              ),
        );
        stop();
      }
    };
    void connect();
    return () => {
      current = false;
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
      window.clearInterval(timer);
      webCamera.release(stream.current);
      stream.current = null;
      if (element) element.srcObject = null;
    };
  }, [opening, front, lang]);
  async function take(file?: File) {
    setReading(true);
    setError("");
    try {
      const preview = video.current;
      const ctx = file
        ? await webFiles.read(file)
        : preview && sample(preview, preview.videoWidth, preview.videoHeight);
      if (!ctx) throw Error("capture");
      const state = inspect(ctx).quality;
      if (state !== "clear") {
        setError(
          quality[state] +
            " " +
            t("Try again.", "फिर कोशिश करें।", "Phir try karein."),
        );
        return;
      }
      const photo = webFiles.jpeg(ctx, kind);
      setOpening(false);
      setLive(false);
      onPhoto(photo);
    } catch {
      setError(
        t(
          "Choose a clear JPG, PNG or WebP up to 12 MB.",
          "12 MB तक की साफ़ JPG, PNG या WebP फ़ोटो चुनें।",
          "12 MB tak ki saaf JPG, PNG ya WebP photo chunein.",
        ),
      );
    } finally {
      setReading(false);
    }
  }
  async function light() {
    if (!stream.current) return;
    try {
      await webCamera.torch(stream.current, !torch);
      setTorch(!torch);
    } catch {
      setTorch(null);
      setError(
        t("Flash unavailable.", "फ़्लैश उपलब्ध नहीं है।", "Flash nahi chal raha."),
      );
    }
  }
  return (
    <div className="stack ml-capture">
      <p className="muted">{guide[kind]}</p>
      {opening ? (
        <div className="ml-view">
          <video
            ref={video}
            autoPlay
            muted
            playsInline
            aria-label={guide[kind]}
          />
          <div className="ml-reticle">
            <i />
          </div>
          <div className="ml-tools">
            <button
              type="button"
              aria-label={close}
              onClick={() => {
                setOpening(false);
                setLive(false);
              }}
            >
              <X />
            </button>
            {live && torch !== null && (
              <button
                type="button"
                aria-label={t("Flashlight", "फ़्लैश", "Flash")}
                aria-pressed={torch}
                onClick={light}
              >
                {torch ? <ZapOff /> : <Zap />}
              </button>
            )}
            {live && switchable && (
              <button
                type="button"
                aria-label={t("Switch camera", "कैमरा बदलें", "Camera badlein")}
                onClick={() => {
                  setLive(false);
                  setFront(!front);
                }}
              >
                <SwitchCamera />
              </button>
            )}
          </div>
          <div className="ml-shutter">
            {live ? (
              <>
                <span>{quality[status]}</span>
                <button
                  type="button"
                  aria-label={capture}
                  title={capture}
                  onClick={() => take()}
                  disabled={reading}
                >
                  <span />
                </button>
              </>
            ) : (
              <LoaderCircle className="ml-spin" />
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="btn"
          onClick={() => {
            setError("");
            setOpening(true);
          }}
          disabled={reading}
        >
          <Camera />
          {t("Open camera", "कैमरा खोलें", "Camera kholein")}
        </button>
      )}
      <input
        hidden
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void take(file);
        }}
      />
      <button
        type="button"
        className="btn secondary"
        onClick={() => {
          setOpening(false);
          setLive(false);
          input.current?.click();
        }}
        disabled={reading}
      >
        {reading ? <LoaderCircle className="ml-spin" /> : <ImagePlus />}
        {t("Choose a photo", "फ़ोटो चुनें", "Photo chunein")}
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}

type Editor = {
  photo: Photo;
  lang: Lang;
  onSave: (p: Photo) => void;
  onCancel: () => void;
};
export function Crop({ photo, lang, onSave, onCancel }: Editor) {
  const { t, kind } = messages(lang);
  const [points, setPoints] = useState([
    { x: 0.08, y: 0.08 },
    { x: 0.92, y: 0.08 },
    { x: 0.92, y: 0.92 },
    { x: 0.08, y: 0.92 },
  ]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const bounds = useRef<HTMLDivElement>(null);
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const move = (index: number, x: number, y: number) =>
    setPoints(
      points.map((pt, i) => (i === index ? { x: clamp(x), y: clamp(y) } : pt)),
    );
  async function apply() {
    setBusy(true);
    try {
      const ctx = await webFiles.canvas(photo);
      const { canvas } = ctx;
      const result = rectify(
        ctx.getImageData(0, 0, canvas.width, canvas.height),
        points,
      );
      canvas.width = result.width;
      canvas.height = result.height;
      ctx.putImageData(result, 0, 0);
      if (inspect(ctx).quality !== "clear") throw Error();
      onSave(webFiles.jpeg(ctx, photo.kind as Kind));
    } catch {
      setError(true);
      setBusy(false);
    }
  }
  return (
    <div className="stack ml-trim">
      <p>
        {t(
          "Move four corners to fit the label. Use the arrow keys for fine adjustments.",
          "चारों कोनों को लेबल पर रखें। तीर कुंजियों से भी बदल सकते हैं।",
          "Chaaron kone label par laayein. Arrow keys bhi use kar sakte hain.",
        )}
      </p>
      <div ref={bounds} className="ml-crop">
        <img src={photo.src} alt={kind[photo.kind as Kind]} />
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polygon
            points={points.map((p) => p.x * 100 + "," + p.y * 100).join(" ")}
          />
        </svg>
        {points.map((point, i) => (
          <button
            type="button"
            key={i}
            aria-label={t("Corner ", "कोना ", "Kona ") + (i + 1)}
            style={{ left: point.x * 100 + "%", top: point.y * 100 + "%" }}
            onPointerDown={(e) =>
              e.currentTarget.setPointerCapture(e.pointerId)
            }
            onPointerMove={(e) => {
              const rect = bounds.current?.getBoundingClientRect();
              if (rect && e.currentTarget.hasPointerCapture(e.pointerId))
                move(
                  i,
                  (e.clientX - rect.left) / rect.width,
                  (e.clientY - rect.top) / rect.height,
                );
            }}
            onKeyDown={(e) => {
              if (!e.key.startsWith("Arrow")) return;
              e.preventDefault();
              move(
                i,
                point.x +
                  (e.key === "ArrowLeft"
                    ? -0.01
                    : e.key === "ArrowRight"
                      ? 0.01
                      : 0),
                point.y +
                  (e.key === "ArrowUp"
                    ? -0.01
                    : e.key === "ArrowDown"
                      ? 0.01
                      : 0),
              );
            }}
          >
            <i />
          </button>
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          {t(
            "Use a larger, clear rectangle.",
            "बड़ा और साफ़ फ़्रेम चुनें।",
            "Bada aur saaf frame chunein.",
          )}
        </p>
      )}
      <button type="button" className="btn" disabled={busy} onClick={apply}>
        {t("Crop and straighten", "काटें और सीधा करें", "Crop aur seedha karein")}
      </button>
      <button type="button" className="btn ghost" onClick={onCancel}>
        {t("Cancel", "रद्द करें", "Cancel")}
      </button>
    </div>
  );
}
