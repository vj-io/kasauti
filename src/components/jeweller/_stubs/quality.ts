// [stub] stands in for @/lib/fingerprint/quality (W2). Checks brightness only; sharpness is always -1.
export function assessQuality(img: ImageData): { ok: boolean; sharpness: number; brightness: number; issues: ("blurry" | "dark" | "bright")[] } {
  const d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 16) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
  const brightness = sum / (d.length / 16);
  const issues: ("dark" | "bright")[] = brightness < 40 ? ["dark"] : brightness > 240 ? ["bright"] : [];
  return { ok: issues.length === 0, sharpness: -1, brightness, issues };
}
