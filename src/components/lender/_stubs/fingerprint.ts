// STUB for W2 (@/lib/fingerprint/client → fingerprintClient, @/lib/fingerprint/quality → assessQuality).
// Not ORB: the "fingerprint" is a SHA-256 of the image bytes, so only the identical photo matches.
// Enough to drive the lender screens; delete at integration.
import type { Fingerprint, MatchResult } from "@/lib/types";

export const fingerprintClient = {
  async extract(input: Blob | ImageData): Promise<Fingerprint> {
    const bytes = input instanceof Blob ? await input.arrayBuffer() : (input.data.buffer as ArrayBuffer);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const data = btoa(String.fromCharCode(...new Uint8Array(digest)));
    return { algo: "orb-v1", width: 640, height: 480, keypoints: 800, data, meanLab: [60, 5, 30] };
  },
  async match(a: Fingerprint, b: Fingerprint): Promise<MatchResult> {
    return a.data === b.data ? { score: 0.91, inliers: 212, decision: "same" } : { score: 0.04, inliers: 3, decision: "different" };
  },
};

export function assessQuality(img: ImageData): { ok: boolean; sharpness: number; brightness: number; issues: ("blurry" | "dark" | "bright")[] } {
  let sum = 0;
  for (let i = 0; i < img.data.length; i += 4) sum += (img.data[i] + img.data[i + 1] + img.data[i + 2]) / 3;
  const brightness = sum / (img.data.length / 4) / 255;
  const issues: ("dark" | "bright")[] = brightness < 0.12 ? ["dark"] : brightness > 0.95 ? ["bright"] : [];
  return { ok: issues.length === 0, sharpness: 1, brightness, issues };
}
