// Capture-frame quality gate (plain TS, no OpenCV, cheap enough for every frame).
//
// 1. Grey = Rec.601 luma (0.299 R + 0.587 G + 0.114 B), 0..255.
// 2. Downscale by an integer box filter so the long side is at most 320 px; sharpness is then
//    comparable across camera resolutions and sensor noise is averaged out.
// 3. sharpness = variance of the 4-neighbour Laplacian over interior pixels (grey-level² units).
//    brightness = mean grey of the downscaled image.
//
// Thresholds (QUALITY_THRESHOLDS) were set on SYNTHETIC 640×480 textures (quality.test.ts), not
// on phone photos: a sharp synthetic view scores 190–250, Gaussian-like blur σ≈1.4 px 30–37,
// σ≈2.4 px about 10. minSharpness = 60 sits between sharp and σ≈1.4 px, on the permissive side
// because polished gold is low-texture and a strict gate would block real captures. A dark scene also lowers
// sharpness (contrast shrinks), so a dark frame may carry both "dark" and "blurry"; ask for
// light first. Recalibrate minSharpness on ~20 real close-ups per phone before trusting it.

export type QualityIssue = "blurry" | "dark" | "bright";

export interface Quality {
  ok: boolean;
  sharpness: number;
  brightness: number;
  issues: QualityIssue[];
}

export const QUALITY_THRESHOLDS = {
  minSharpness: 60, // variance of Laplacian on the ≤320 px grey image
  maxDark: 45, // mean grey below this → "dark"
  minBright: 215, // mean grey above this → "bright" (washed out / glare)
  maxSide: 320,
};

export function assessQuality(img: Pick<ImageData, "width" | "height" | "data">): Quality {
  const f = Math.max(1, Math.ceil(Math.max(img.width, img.height) / QUALITY_THRESHOLDS.maxSide));
  const w = Math.floor(img.width / f), h = Math.floor(img.height / f);
  const grey = new Float32Array(w * h);
  const d = img.data;
  for (let y = 0; y < h * f; y++)
    for (let x = 0; x < w * f; x++) {
      const i = (y * img.width + x) * 4;
      grey[Math.floor(y / f) * w + Math.floor(x / f)] += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    }
  let sum = 0;
  for (let i = 0; i < grey.length; i++) sum += grey[i] /= f * f;
  const brightness = sum / grey.length;

  let n = 0, s = 0, s2 = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = grey[i - 1] + grey[i + 1] + grey[i - w] + grey[i + w] - 4 * grey[i];
      n++;
      s += lap;
      s2 += lap * lap;
    }
  const sharpness = n ? Math.max(0, s2 / n - (s / n) ** 2) : 0;

  const issues: QualityIssue[] = [];
  if (sharpness < QUALITY_THRESHOLDS.minSharpness) issues.push("blurry");
  if (brightness < QUALITY_THRESHOLDS.maxDark) issues.push("dark");
  if (brightness > QUALITY_THRESHOLDS.minBright) issues.push("bright");
  return { ok: issues.length === 0, sharpness, brightness, issues };
}
