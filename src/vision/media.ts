import type { Photo } from "../model";
import type { Kind } from "./protocol";
import { assess } from "./quality";

export const webCamera = {
  async open(front: boolean) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
    return navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: front ? "user" : "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1440 },
      },
      audio: false,
    });
  },
  release(stream: MediaStream | null) {
    stream?.getTracks().forEach((t) => t.stop());
  },
  torch(stream: MediaStream, value: boolean) {
    return stream
      .getVideoTracks()[0]
      .applyConstraints({
        advanced: [{ torch: value } as MediaTrackConstraintSet],
      });
  },
};

export function sample(
  source: CanvasImageSource,
  width: number,
  height: number,
  max = 1440,
) {
  if (!width || !height || width * height > 50_000_000) throw Error("size");
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, max / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d", {
    alpha: false,
    willReadFrequently: true,
  });
  if (!ctx) throw Error("unsupported");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return ctx;
}
export function inspect(ctx: CanvasRenderingContext2D) {
  return assess(ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height));
}
export const webFiles = {
  async read(file: File) {
    if (
      !/^image\/(jpeg|png|webp)$/.test(file.type) ||
      file.size > 12 * 1024 * 1024
    )
      throw Error("file");
    if (typeof createImageBitmap === "function") {
      const image = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      try {
        return sample(image, image.width, image.height);
      } finally {
        image.close();
      }
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    try {
      image.src = url;
      await image.decode();
      return sample(image, image.naturalWidth, image.naturalHeight);
    } finally {
      URL.revokeObjectURL(url);
    }
  },
  async canvas(photo: Photo) {
    if (!photo.src.startsWith("data:image/jpeg;base64,")) throw Error("file");
    const image = new Image();
    image.src = photo.src;
    await image.decode();
    return sample(image, image.naturalWidth, image.naturalHeight);
  },
  jpeg(ctx: CanvasRenderingContext2D, kind: Kind): Photo {
    // A mild lift only for moderately dim captures. Preserve channel ratios and
    // leave bright labels alone. Re-encoding strips EXIF, including geotags.
    const { mean } = inspect(ctx);
    let canvas = ctx.canvas;
    if (mean >= 45 && mean < 75 && "filter" in ctx) {
      const dst = sample(canvas, canvas.width, canvas.height);
      dst.filter = "brightness(1.08)";
      dst.drawImage(canvas, 0, 0);
      canvas = dst.canvas;
    }
    for (const quality of [0.88, 0.78, 0.65, 0.54]) {
      const src = canvas.toDataURL("image/jpeg", quality);
      if (src.length < 525_000) return { id: crypto.randomUUID(), kind, src };
    }
    const small = sample(canvas, canvas.width, canvas.height, 960);
    const src = small.canvas.toDataURL("image/jpeg", 0.65);
    if (src.length >= 525_000) throw Error("size");
    return { id: crypto.randomUUID(), kind, src };
  },
};

type Detector = new () => {
  detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>;
};
export async function readLocally(photo: Photo) {
  // Experimental browser OCR/barcode readers. Never fetch a model or submit
  // local OCR output. These hints cannot unlock a comparison.
  const browser = window as unknown as {
    TextDetector?: Detector;
    BarcodeDetector?: Detector;
  };
  const detectors = [browser.TextDetector, browser.BarcodeDetector].filter(
    (d): d is Detector => !!d,
  );
  if (!detectors.length) return "";
  const { canvas } = await webFiles.canvas(photo);
  const texts = await Promise.all(
    detectors.map(async (Detector) => {
      try {
        return (await new Detector().detect(canvas))
          .map((i) => i.rawValue)
          .join(" ");
      } catch {
        return "";
      }
    }),
  );
  return texts.join(" ").trim().slice(0, 1200);
}
