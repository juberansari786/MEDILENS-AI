export type Quality = "small" | "dark" | "glare" | "blur" | "clear";
export type Pixels = { width: number; height: number; data: ArrayLike<number> };
// Relative color is a veto only. A similar swatch cannot prove a pill's identity.
export function assess({ width: w, height: h, data }: Pixels) {
  const step = Math.max(1, Math.floor(Math.min(w, h) / 280));
  let total = 0,
    n = 0,
    edges = 0,
    dark = 0,
    glare = 0,
    r = 0,
    g = 0,
    b = 0,
    center = 0;
  const luminance = (i: number) =>
    0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  for (let y = step; y < h - step; y += step)
    for (let x = step; x < w - step; x += step) {
      const i = (y * w + x) * 4;
      const l = luminance(i);
      const dx = 4 * step,
        dy = dx * w;
      total += l;
      if (l < 20) dark++;
      if (l > 252) glare++;
      edges +=
        (4 * l -
          luminance(i - dx) -
          luminance(i + dx) -
          luminance(i - dy) -
          luminance(i + dy)) **
        2;
      if (Math.abs(x / w - 0.5) < 0.17 && Math.abs(y / h - 0.5) < 0.17) {
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
        center++;
      }
      n++;
    }
  const mean = total / (n || 1);
  const quality: Quality =
    Math.min(w, h) < 180
      ? "small"
      : mean < 39 || dark / n > 0.8
        ? "dark"
        : (glare / n > 0.76 && edges / n < 550) || mean > 250
          ? "glare"
          : edges / n < 65
            ? "blur"
            : "clear";
  const base = r + g + b || 1;
  return {
    quality,
    mean,
    color: [r / base, g / base, b / base],
    sampled: center,
  };
}
export function strongColorChange(a: Pixels, b: Pixels) {
  const x = assess(a),
    y = assess(b);
  if (!x.sampled || !y.sampled) return false;
  return Math.hypot(...x.color.map((v, i) => v - y.color[i])) > 0.21;
}
