// Fingerprint evaluation over a folder of close-ups named <pieceId>_<session>.jpg or <pieceId>_<session>_close.jpg (.jpeg/.png).
//
//   pnpm tsx scripts/eval-fingerprint.ts <folder>                 → eval/out/fingerprint.json
//   pnpm tsx scripts/eval-fingerprint.ts --make-synthetic <folder> → writes a SYNTHETIC sample set
//
// Every unordered pair of images is matched with the app's own extractFingerprint +
// matchFingerprints. Genuine = same pieceId, different session; impostor = different pieceId.
// Images are decoded with sharp (Next's own dependency, resolved through next) and, like the
// app's worker, EXIF-rotated and downscaled to at most 640 px before extraction.
//
// Metrics use the RANSAC inlier count, not the 0..1 score: the score is the same ranking but
// clipped at 1.0 (48 inliers), and ties at the clip would hide the curve. The decision counts
// at the shipped thresholds (same ≥ 0.6, different < 0.3) are reported alongside.
//
// A folder holding SYNTHETIC-README.txt (written by --make-synthetic) is reported as synthetic.

import { createRequire } from "node:module";
import { mkdirSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Fingerprint, MatchResult } from "../src/lib/types";
import { extractFingerprint, matchFingerprints, setOpenCv, MATCH_PARAMS, ORB_PARAMS } from "../src/lib/fingerprint/orb";
import { loadOpenCvNode } from "../src/lib/fingerprint/opencv-node";
import { equalErrorRate, tmrAtFmr } from "../src/lib/fingerprint/metrics";
import { addWear, makeTexture, mulberry32, renderView } from "../src/lib/fingerprint/synthetic";

interface SharpChain {
  rotate(): SharpChain;
  resize(o: object): SharpChain;
  ensureAlpha(): SharpChain;
  raw(): SharpChain;
  jpeg(o: object): SharpChain;
  toFile(p: string): Promise<unknown>;
  toBuffer(o: { resolveWithObject: true }): Promise<{ data: Buffer; info: { width: number; height: number } }>;
}
const req = createRequire(import.meta.url);
const sharp = createRequire(req.resolve("next/package.json"))("sharp") as (input: string | Buffer, o?: object) => SharpChain;

const MARKER = "SYNTHETIC-README.txt";
// <pieceId>_<session>.jpg, or the capture guide's <pieceId>_<session>_close.jpg (docs/DATA-CAPTURE.md);
// the guide's angle shots (<pieceId>_<session>_a1…a4) are not close-ups and are skipped.
const NAME = /^(.+?)_([^_]+?)(?:_close)?\.(jpe?g|png)$/i;
const ANGLE = /_a\d\.(jpe?g|png)$/i;

async function makeSynthetic(dir: string) {
  mkdirSync(dir, { recursive: true });
  const rand = mulberry32(2026);
  const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
  const pieces: [string, ReturnType<typeof makeTexture>][] = [];
  for (let i = 1; i <= 8; i++) pieces.push([`synthetic-p${String(i).padStart(2, "0")}`, addWear(makeTexture(500 + i), 900 + i)]);
  const die = makeTexture(777); // identical design: one base texture, two wear patterns
  pieces.push(["synthetic-twinA", addWear(die, 1)], ["synthetic-twinB", addWear(die, 2)]);
  for (const [id, world] of pieces)
    for (const session of ["s1", "s2"]) {
      const v = session === "s1"
        ? renderView(world, { noise: 3, seed: rand() * 1e9 })
        : renderView(world, { angleDeg: between(-20, 20), scale: between(0.8, 1.2), brightness: between(0.8, 1.2), shiftX: between(-30, 30), shiftY: between(-30, 30), noise: 3, seed: rand() * 1e9 });
      await sharp(Buffer.from(v.data.buffer), { raw: { width: v.width, height: v.height, channels: 4 } }).jpeg({ quality: 90 }).toFile(join(dir, `${id}_${session}.jpg`));
    }
  writeFileSync(join(dir, MARKER), "SYNTHETIC images from scripts/eval-fingerprint.ts --make-synthetic: seeded noise and shapes, not photographs of jewellery.\n8 distinct pieces (synthetic-p01..p08) and one identical-design pair (synthetic-twinA/B: same base texture, different wear), two sessions each.\n");
  console.log(`wrote ${pieces.length * 2} SYNTHETIC images to ${dir}`);
}

async function evaluate(dir: string) {
  const files = readdirSync(dir).filter((f) => NAME.test(f) && !ANGLE.test(f)).sort();
  if (files.length < 2) throw new Error(`need at least 2 images named <pieceId>_<session>.jpg in ${dir}`);
  setOpenCv(await loadOpenCvNode());
  const fps: { file: string; piece: string; session: string; fp: Fingerprint }[] = [];
  for (const file of files) {
    const [, piece, session] = file.match(NAME)!;
    const { data, info } = await sharp(join(dir, file)).rotate().resize({ width: ORB_PARAMS.longSide, height: ORB_PARAMS.longSide, fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    fps.push({ file, piece, session, fp: extractFingerprint({ width: info.width, height: info.height, data: new Uint8ClampedArray(data) }) });
  }
  type Pair = { a: string; b: string } & MatchResult;
  const genuine: Pair[] = [], impostor: Pair[] = [];
  // ponytail: all pairs, O(n²) matches at ~30 ms each; fine to a few hundred images.
  for (let i = 0; i < fps.length; i++)
    for (let j = i + 1; j < fps.length; j++) {
      const x = fps[i], y = fps[j];
      if (x.piece === y.piece && x.session === y.session) continue;
      (x.piece === y.piece ? genuine : impostor).push({ a: x.file, b: y.file, ...matchFingerprints(x.fp, y.fp) });
    }
  const count = (ps: Pair[]) => ({ same: ps.filter((p) => p.decision === "same").length, uncertain: ps.filter((p) => p.decision === "uncertain").length, different: ps.filter((p) => p.decision === "different").length });
  const g = genuine.map((p) => p.inliers), im = impostor.map((p) => p.inliers);
  const synthetic = existsSync(join(dir, MARKER));
  const out = {
    generatedAt: new Date().toISOString(),
    dataSource: synthetic ? "synthetic" : "real",
    folder: resolve(dir),
    algo: "orb-v1",
    params: { orb: ORB_PARAMS, match: MATCH_PARAMS },
    images: fps.length,
    pieces: new Set(fps.map((f) => f.piece)).size,
    genuinePairs: genuine.length,
    impostorPairs: impostor.length,
    metricsOn: "inliers",
    tmrAtFmr1pct: tmrAtFmr(g, im, 0.01),
    eer: equalErrorRate(g, im),
    decisions: { genuine: count(genuine), impostor: count(impostor) },
    note: `${synthetic ? "SYNTHETIC data: demonstrates the pipeline only, says nothing about real jewellery. " : ""}FMR resolution is 1/${impostor.length || "∞"} (impostor pairs); with fewer than 100 impostor pairs "1% FMR" means zero false matches allowed.`,
    genuine,
    impostor,
  };
  mkdirSync("eval/out", { recursive: true });
  writeFileSync("eval/out/fingerprint.json", JSON.stringify(out, null, 2));
  console.log(`${synthetic ? "[SYNTHETIC DATA] " : ""}${out.images} images, ${out.pieces} pieces, ${genuine.length} genuine / ${impostor.length} impostor pairs`);
  console.log(`TMR @ 1% FMR: ${out.tmrAtFmr1pct ? `${(out.tmrAtFmr1pct.tmr * 100).toFixed(1)}% (inliers ≥ ${out.tmrAtFmr1pct.threshold})` : "n/a"}; EER: ${out.eer ? `${(out.eer.eer * 100).toFixed(1)}% (inliers ≥ ${out.eer.threshold})` : "n/a"}`);
  console.log("decisions:", JSON.stringify(out.decisions));
  console.log("hardest impostors:", [...impostor].sort((p, q) => q.inliers - p.inliers).slice(0, 3).map((p) => `${p.a} ~ ${p.b}: ${p.inliers} inliers (${p.decision})`).join("; "));
  console.log("wrote eval/out/fingerprint.json");
}

async function main() {
  const [first, second] = process.argv.slice(2);
  if (first === "--make-synthetic" && second) return makeSynthetic(second);
  if (first && !first.startsWith("--")) return evaluate(first);
  console.error("usage: pnpm tsx scripts/eval-fingerprint.ts <folder>\n       pnpm tsx scripts/eval-fingerprint.ts --make-synthetic <folder>");
  process.exitCode = 2;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
