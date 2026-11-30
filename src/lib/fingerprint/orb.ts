// ORB fingerprint of one close-up photo (OpenCV.js), and a 1:1 matcher.
//
// OpenCV is injected with setOpenCv(cv): this file imports only its *types*, so bundling it into
// the web worker does not pull in the 13 MB build. Node loads it via opencv-node.ts, the worker
// from /opencv/ (see worker.ts).
//
// Pipeline (extractFingerprint): RGBA → resize so the long side is 640 px (INTER_AREA down,
// INTER_LINEAR up) → grey → CLAHE (clip 2.0, 8×8 tiles) → ORB, up to 800 keypoints.
//
// Fingerprint.data packing ("orb-v1"), n = Fingerprint.keypoints:
//   bytes [0, 8n)     float32 little-endian x0, y0, x1, y1, … in the normalised width×height image
//   bytes [8n, 40n)   uint8 ORB descriptors, 32 bytes per keypoint, same order as the coords
//   data = standard base64 (with padding) of those 40n bytes; n = 0 → "".
// Fingerprint.meanLab: mean over pixels of CIE L*a*b* (sRGB, D65) of the 640 px image; L* 0..100.
//
// Matching (matchFingerprints): brute-force Hamming kNN (k = 2), Lowe ratio 0.75, RANSAC
// homography (reprojection threshold 5 px) → inlier count → score and decision (MATCH_PARAMS).

import type { Fingerprint, MatchResult } from "@/lib/types";

export type CV = typeof import("@techstark/opencv-js");
type Pixels = Pick<ImageData, "width" | "height" | "data">;

let cv: CV | null = null;

export function setOpenCv(instance: CV) {
  cv = instance;
}

function need(): CV {
  if (!cv) throw new Error("OpenCV not loaded: call setOpenCv(cv) first");
  return cv;
}

export const ORB_PARAMS = { longSide: 640, maxKeypoints: 800, claheClip: 2.0, claheTiles: 8 };

export const MATCH_PARAMS = {
  ratio: 0.75,
  ransacPx: 5,
  // score = clamp((inliers - floor) / span, 0, 1): "different" (< 0.3) below 20 inliers,
  // "same" (≥ 0.6) from 32 inliers, "uncertain" between. Tuned on SYNTHETIC textures only
  // (6 worlds; seeded noise + shapes): different textures 0–9 inliers (median 4, n = 150);
  // same texture under ±20° rotation × 0.8–1.2 scale × ±20 % brightness 124–630 (median 213,
  // n = 180). Hard case, same base texture with different wear marks: 113–233 inliers
  // (n = 60) → "same"; the score cannot separate identical designs. Real gold close-ups
  // (specular, low texture) will give far fewer inliers: re-tune with
  // scripts/eval-fingerprint.ts on real two-session photos before trusting these lines.
  inlierFloor: 8,
  inlierSpan: 40,
  same: 0.6,
  different: 0.3,
  minKeypoints: 20, // fewer on either side → not enough evidence → "uncertain"
};

export function extractFingerprint(img: Pixels): Fingerprint {
  const cv = need();
  const scale = ORB_PARAMS.longSide / Math.max(img.width, img.height);
  const width = Math.round(img.width * scale), height = Math.round(img.height * scale);
  const src = cv.matFromImageData(img as ImageData);
  const rgba = new cv.Mat(), grey = new cv.Mat(), eq = new cv.Mat(), f32 = new cv.Mat(), rgb = new cv.Mat(), lab = new cv.Mat();
  const mask = new cv.Mat(), kps = new cv.KeyPointVector(), desc = new cv.Mat();
  const clahe = new cv.CLAHE(ORB_PARAMS.claheClip, new cv.Size(ORB_PARAMS.claheTiles, ORB_PARAMS.claheTiles));
  const orb = new cv.ORB(ORB_PARAMS.maxKeypoints);
  try {
    cv.resize(src, rgba, new cv.Size(width, height), 0, 0, scale < 1 ? cv.INTER_AREA : cv.INTER_LINEAR);
    cv.cvtColor(rgba, grey, cv.COLOR_RGBA2GRAY);
    clahe.apply(grey, eq);
    orb.detectAndCompute(eq, mask, kps, desc);

    rgba.convertTo(f32, cv.CV_32F, 1 / 255);
    cv.cvtColor(f32, rgb, cv.COLOR_RGBA2RGB);
    cv.cvtColor(rgb, lab, cv.COLOR_RGB2Lab);
    const m = cv.mean(lab);
    const r1 = (v: number) => Math.round(v * 10) / 10;

    const n = kps.size();
    const coords = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const p = kps.get(i).pt;
      coords[2 * i] = p.x;
      coords[2 * i + 1] = p.y;
    }
    const descriptors = n ? new Uint8Array(desc.data.subarray(0, n * 32)) : new Uint8Array(0);
    return { algo: "orb-v1", width, height, keypoints: n, data: packFingerprint(coords, descriptors), meanLab: [r1(m[0]), r1(m[1]), r1(m[2])] };
  } finally {
    for (const o of [src, rgba, grey, eq, f32, rgb, lab, mask, kps, desc, clahe, orb]) o.delete();
  }
}

export function packFingerprint(coords: Float32Array, descriptors: Uint8Array): string {
  const bytes = new Uint8Array(coords.length * 4 + descriptors.length);
  const view = new DataView(bytes.buffer);
  coords.forEach((v, i) => view.setFloat32(i * 4, v, true));
  bytes.set(descriptors, coords.length * 4);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function unpackFingerprint(fp: Fingerprint): { coords: Float32Array; descriptors: Uint8Array } {
  const bin = atob(fp.data);
  const n = fp.keypoints;
  if (bin.length !== n * 40) throw new Error(`fingerprint data is ${bin.length} bytes, expected ${n * 40}`);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const coords = Float32Array.from({ length: n * 2 }, (_, i) => view.getFloat32(i * 4, true));
  return { coords, descriptors: bytes.subarray(n * 8) };
}

export function matchFingerprints(a: Fingerprint, b: Fingerprint): MatchResult {
  const P = MATCH_PARAMS;
  if (a.keypoints < P.minKeypoints || b.keypoints < P.minKeypoints) return { score: 0, inliers: 0, decision: "uncertain" };
  const inliers = countInliers(unpackFingerprint(a), unpackFingerprint(b));
  const score = Math.min(1, Math.max(0, (inliers - P.inlierFloor) / P.inlierSpan));
  const decision = score >= P.same ? "same" : score < P.different ? "different" : "uncertain";
  return { score: Math.round(score * 1000) / 1000, inliers, decision };
}

type Unpacked = ReturnType<typeof unpackFingerprint>;

function countInliers(a: Unpacked, b: Unpacked): number {
  const cv = need();
  const na = a.coords.length / 2, nb = b.coords.length / 2;
  const da = cv.matFromArray(na, 32, cv.CV_8U, a.descriptors as unknown as number[]);
  const db = cv.matFromArray(nb, 32, cv.CV_8U, b.descriptors as unknown as number[]);
  const bf = new cv.BFMatcher(cv.NORM_HAMMING, false);
  const knn = new cv.DMatchVectorVector();
  const mats: { delete(): void }[] = [da, db, bf, knn];
  try {
    bf.knnMatch(da, db, knn, 2);
    const src: number[] = [], dst: number[] = [];
    for (let i = 0; i < knn.size(); i++) {
      const pair = knn.get(i);
      mats.push(pair); // always 2 neighbours: minKeypoints (≥ 2) guarantees the train set size
      const m0 = pair.get(0), m1 = pair.get(1);
      if (m0.distance >= MATCH_PARAMS.ratio * m1.distance) continue;
      src.push(a.coords[2 * m0.queryIdx], a.coords[2 * m0.queryIdx + 1]);
      dst.push(b.coords[2 * m0.trainIdx], b.coords[2 * m0.trainIdx + 1]);
    }
    if (src.length < 8) return 0; // a homography needs 4 point pairs
    const ps = cv.matFromArray(src.length / 2, 1, cv.CV_32FC2, src);
    const pd = cv.matFromArray(dst.length / 2, 1, cv.CV_32FC2, dst);
    const inlierMask = new cv.Mat();
    mats.push(ps, pd, inlierMask);
    mats.push(cv.findHomography(ps, pd, cv.RANSAC, MATCH_PARAMS.ransacPx, inlierMask));
    return cv.countNonZero(inlierMask); // a failed fit leaves an all-zero mask
  } finally {
    for (const m of mats) m.delete();
  }
}
