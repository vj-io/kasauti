import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Fingerprint } from "@/lib/types";
import { extractFingerprint, matchFingerprints, packFingerprint, unpackFingerprint, setOpenCv, type CV } from "./orb";
import { loadOpenCvNode } from "./opencv-node";
import { addWear, makeTexture, mulberry32, renderView, solid } from "./synthetic";

let cv: CV;
beforeAll(async () => {
  cv = await loadOpenCvNode();
  setOpenCv(cv);
});

const worldA = makeTexture(101);
const worldB = makeTexture(202);
const worldC = makeTexture(303);
const fpOf = (w: ReturnType<typeof makeTexture>, o = {}) => extractFingerprint(renderView(w, { noise: 3, ...o }));

describe("extractFingerprint", () => {
  it("normalises the long side to 640 px and packs per the Fingerprint contract", () => {
    const fp = extractFingerprint(renderView(worldA, { width: 1280, height: 960, scale: 2, noise: 3 }));
    expect(fp.algo).toBe("orb-v1");
    expect([fp.width, fp.height]).toEqual([640, 480]);
    expect(fp.keypoints).toBeGreaterThan(300);
    expect(fp.keypoints).toBeLessThanOrEqual(800);
    expect(Buffer.from(fp.data, "base64").length).toBe(fp.keypoints * 40);
  });

  it("round-trips the packed data through base64", () => {
    const fp = fpOf(worldA);
    const { coords, descriptors } = unpackFingerprint(fp);
    expect(coords.length).toBe(fp.keypoints * 2);
    expect(descriptors.length).toBe(fp.keypoints * 32);
    for (let i = 0; i < coords.length; i += 2) {
      expect(coords[i]).toBeGreaterThanOrEqual(0);
      expect(coords[i]).toBeLessThan(fp.width);
      expect(coords[i + 1]).toBeLessThan(fp.height);
    }
    expect(packFingerprint(coords, descriptors)).toBe(fp.data);
  });

  it("reports mean colour in CIE Lab (sRGB grey 128 → L* 53.6, a* b* 0) and survives zero keypoints", () => {
    const fp = extractFingerprint(solid(400, 300, 128));
    expect(fp.keypoints).toBe(0);
    expect(fp.data).toBe("");
    expect(fp.meanLab[0]).toBeCloseTo(53.6, 0);
    expect(Math.abs(fp.meanLab[1])).toBeLessThan(0.5);
    expect(Math.abs(fp.meanLab[2])).toBeLessThan(0.5);
    expect(matchFingerprints(fp, fpOf(worldA)).decision).toBe("uncertain");
  });
});

describe("guards", () => {
  it("refuses to run before OpenCV is set", async () => {
    vi.resetModules();
    const fresh = await import("./orb");
    expect(() => fresh.extractFingerprint(solid(10, 10, 0))).toThrow(/OpenCV not loaded/);
  });

  it("rejects data whose length does not match the keypoint count", () => {
    const fp = fpOf(worldA);
    expect(() => unpackFingerprint({ ...fp, keypoints: fp.keypoints - 1 })).toThrow(/bytes, expected/);
  });

  it("returns 'different' when too few descriptors pass the ratio test for a homography", () => {
    // Random 256-bit descriptors: nearest and second-nearest are about equally far, so almost
    // nothing passes Lowe's ratio and RANSAC has fewer than 4 pairs.
    const rand = mulberry32(5);
    const fake = (): Fingerprint => {
      const coords = Float32Array.from({ length: 40 }, () => rand() * 400);
      const desc = Uint8Array.from({ length: 20 * 32 }, () => rand() * 256);
      return { algo: "orb-v1", width: 640, height: 480, keypoints: 20, data: packFingerprint(coords, desc), meanLab: [50, 0, 0] };
    };
    expect(matchFingerprints(fake(), fake())).toEqual({ score: 0, inliers: 0, decision: "different" });
  });
});

describe("matchFingerprints (synthetic textures)", () => {
  const base = () => fpOf(worldA, { seed: 1 });

  it.each([
    ["rotate -20°", { angleDeg: -20 }],
    ["rotate +20°", { angleDeg: 20 }],
    ["scale 0.8", { scale: 0.8 }],
    ["scale 1.2", { scale: 1.2 }],
    ["brightness -20%", { brightness: 0.8 }],
    ["brightness +20%", { brightness: 1.2 }],
    ["all at once", { angleDeg: 15, scale: 0.85, brightness: 1.2, shiftX: 30, shiftY: -20 }],
  ])("same piece, %s → same", (_, o) => {
    const r = matchFingerprints(base(), fpOf(worldA, { seed: 2, ...o }));
    expect(r.decision).toBe("same");
    expect(r.score).toBeGreaterThanOrEqual(0.6);
  });

  it.each([
    ["A vs B", worldA, worldB],
    ["A vs C", worldA, worldC],
    ["B vs C", worldB, worldC],
  ])("different textures %s → different", (_, w1, w2) => {
    const r = matchFingerprints(fpOf(w1, { seed: 1 }), fpOf(w2, { seed: 2, angleDeg: 10 }));
    expect(r.decision).toBe("different");
    expect(r.score).toBeLessThan(0.3);
  });

  it("is symmetric enough: match(a,b) and match(b,a) agree on the decision", () => {
    const a = base(), b = fpOf(worldA, { seed: 2, angleDeg: 12 });
    expect(matchFingerprints(a, b).decision).toBe(matchFingerprints(b, a).decision);
  });

  // Hard case: two pieces from one die (same base texture) that differ only by small wear marks.
  // ORB matches the shared design, so the impostor pair scores like a true pair. This test pins
  // the honest current behaviour; the fingerprint alone does NOT separate identical designs.
  it("identical design, different wear: scores as 'same' (known limitation)", () => {
    const pieceA = addWear(worldA, 11), pieceB = addWear(worldA, 22);
    const a1 = fpOf(pieceA, { seed: 1 });
    const a2 = fpOf(pieceA, { seed: 2, angleDeg: 8, scale: 1.1 });
    const b2 = fpOf(pieceB, { seed: 2, angleDeg: 8, scale: 1.1 });
    const genuine = matchFingerprints(a1, a2), impostor = matchFingerprints(a1, b2);
    console.info(`identical-design: genuine score ${genuine.score.toFixed(3)} (${genuine.inliers} inliers), impostor ${impostor.score.toFixed(3)} (${impostor.inliers} inliers)`);
    expect(genuine.decision).toBe("same");
    expect(impostor.decision).toBe("same");
  });
});

describe("wasm memory", () => {
  // The build exports only _malloc/_free, so measure the heap from outside: a huge block always
  // lands at the start of dlmalloc's top chunk (= end of the used heap); then count the 4 KB
  // blocks that still fit below it. inUse = top - free space below top. A leak either fills a
  // hole below top or pushes top up; both raise inUse. The first test is the positive control.
  const BLOCK = 4096;
  const inUse = () => {
    const { _malloc, _free } = cv as unknown as { _malloc(n: number): number; _free(p: number): void };
    const top = _malloc(256 << 20);
    _free(top);
    const ptrs: number[] = [];
    let p = _malloc(BLOCK);
    for (; p < top; p = _malloc(BLOCK)) ptrs.push(p);
    [p, ...ptrs].forEach((q) => _free(q));
    return top - ptrs.length * BLOCK;
  };

  it("detects a deliberate leak (positive control)", () => {
    const leaked: InstanceType<CV["Mat"]>[] = [];
    const before = inUse();
    for (let i = 0; i < 50; i++) leaked.push(new cv.Mat(120, 120, cv.CV_8UC4)); // 57.6 KB each
    const grown = inUse() - before;
    leaked.forEach((m) => m.delete());
    expect(grown).toBeGreaterThan(2 << 20);
  });

  it("50 extractions and 50 matches do not grow the heap", () => {
    const img = renderView(worldB, { noise: 3 });
    const ref = extractFingerprint(img);
    for (let i = 0; i < 3; i++) matchFingerprints(ref, extractFingerprint(img)); // warm-up
    const before = inUse();
    let last: Fingerprint = ref;
    for (let i = 0; i < 50; i++) {
      last = extractFingerprint(img);
      matchFingerprints(ref, last);
    }
    const grown = inUse() - before;
    console.info(`heap in use after 50 extract+match: ${grown >= 0 ? "+" : ""}${grown} bytes`);
    expect(grown).toBeLessThan(256 << 10);
    expect(last.keypoints).toBeGreaterThan(0);
  });
});
