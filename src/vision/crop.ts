type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
// Inverse projective mapping. User-selected corners avoid guessing a bounding
// box around a low-contrast strip and accidentally cropping its printed strength.
export function rectify(input: ImageData, corners: Point[]) {
  const { width: w, height: h, data } = input;
  const points = corners.map((p) => ({ x: p.x * (w - 1), y: p.y * (h - 1) }));
  const [a, b, c, d] = points;
  for (let i = 0; i < 4; i++) {
    const p = points[i],
      q = points[(i + 1) % 4],
      r = points[(i + 2) % 4];
    if ((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) < w * h * 0.02)
      throw Error("crop");
  }
  const width = Math.round(Math.max(distance(a, b), distance(c, d))) + 1;
  const height = Math.round(Math.max(distance(b, c), distance(a, d))) + 1;
  if (Math.min(width, height) < 180 || Math.max(width, height) > 1600)
    throw Error("crop");
  const x = b.x - c.x,
    y = b.y - c.y,
    X = d.x - c.x,
    Y = d.y - c.y;
  const sx = a.x - b.x + c.x - d.x,
    sy = a.y - b.y + c.y - d.y;
  const det = x * Y - X * y,
    u = (sx * Y - X * sy) / det,
    v = (x * sy - sx * y) / det;
  const result = new ImageData(width, height);
  for (let row = 0; row < height; row++)
    for (let col = 0; col < width; col++) {
      const s = col / (width - 1),
        t = row / (height - 1);
      const weight = 1 + u * s + v * t;
      const px =
        (a.x + s * (b.x * (1 + u) - a.x) + t * (d.x * (1 + v) - a.x)) / weight;
      const py =
        (a.y + s * (b.y * (1 + u) - a.y) + t * (d.y * (1 + v) - a.y)) / weight;
      const left = Math.max(0, Math.min(w - 2, Math.floor(px))),
        top = Math.max(0, Math.min(h - 2, Math.floor(py)));
      const dx = px - left,
        dy = py - top;
      const to = 4 * (col + row * width),
        from = 4 * (left + top * w);
      for (let k = 0; k < 3; k++) {
        const i = from + k;
        result.data[to + k] =
          (1 - dy) * ((1 - dx) * data[i] + dx * data[i + 4]) +
          dy * ((1 - dx) * data[i + 4 * w] + dx * data[i + 4 * w + 4]);
      }
      result.data[to + 3] = 255;
    }
  return result;
}
