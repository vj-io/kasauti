// pnpm eval [-- --data <csv>]
// Runs the app's own decide() over a CSV of weighings and writes eval/out/metrics.json and
// eval/out/report.html. Default data is eval/data/pieces.csv; when it has no rows the bundled
// SIMULATED sample is used instead, with a warning here and a red banner in the report.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { BANDS, CONFIDENCE_THRESHOLD, ENGINE_VERSION, HOLLOW_PRONE, MIN_WEIGHT_G, PRIORS, PROBE_MODEL, declaredBand } from "../src/lib/verdict/fuse";
import { computeMetrics, parseCsv, scoreCases, toCase, type Case, type Excluded } from "./metrics";
import { renderReport } from "./report";

const DEFAULT_DATA = "eval/data/pieces.csv";
const SAMPLE_DATA = "eval/data/sample-simulated.csv";
const OUT = "eval/out";

const args = process.argv.slice(2).filter((a) => a !== "--");
const dataArg = args.indexOf("--data");
if (dataArg >= 0 && !args[dataArg + 1]) throw new Error("--data needs a file path");
let dataFile = dataArg >= 0 ? args[dataArg + 1] : DEFAULT_DATA;
let fellBackToSample = false;
if (dataArg < 0 && (!existsSync(dataFile) || parseCsv(readFileSync(dataFile, "utf8")).length === 0)) {
  console.warn(`WARNING: ${dataFile} has no rows; falling back to ${SAMPLE_DATA} (SIMULATED data, not real weighings).`);
  dataFile = SAMPLE_DATA;
  fellBackToSample = true;
}

const bytes = readFileSync(dataFile);
const rows = parseCsv(bytes.toString("utf8"));
const parsed = rows.map(toCase);
const cases = parsed.filter((c): c is Case => "measurement" in c);
const invalidRows = parsed.filter((c): c is Excluded => !("measurement" in c));
const { scored, excluded } = scoreCases(cases);
const metrics = computeMetrics(scored, [...invalidRows, ...excluded]);

const fingerprintFile = `${OUT}/fingerprint.json`;
const fingerprint: unknown = existsSync(fingerprintFile) ? JSON.parse(readFileSync(fingerprintFile, "utf8")) : null;

const meta = {
  engineVersion: ENGINE_VERSION,
  dataFile,
  dataSha256: createHash("sha256").update(bytes).digest("hex"),
  fellBackToSample,
  generatedAt: new Date().toISOString(),
  model: {
    confidenceThreshold: CONFIDENCE_THRESHOLD,
    minWeightG: MIN_WEIGHT_G,
    hollowProne: HOLLOW_PRONE,
    bandsGcm3: BANDS,
    declaredBandsGcm3: Object.fromEntries(
      [24, 22, 20, 18, 14].map((k) => {
        const b = declaredBand(k);
        return [`${k}K`, { low: Math.round(b.low * 1000) / 1000, high: Math.round(b.high * 1000) / 1000 }];
      }),
    ),
    priors: PRIORS,
    probe: PROBE_MODEL,
  },
};
const perRow = scored.map((s) => ({
  line: s.line,
  pieceId: s.pieceId,
  truth: s.truth,
  truthSource: s.truthSource,
  outcome: s.verdict.outcome,
  confidence: s.verdict.confidence,
  densityGcm3: s.verdict.density.value,
  sigmaGcm3: s.verdict.density.sigma,
  reasons: s.verdict.reasons.map((r) => r.code),
}));

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/metrics.json`, JSON.stringify({ meta, metrics, fingerprint, rows: perRow }, null, 2) + "\n");
writeFileSync(`${OUT}/report.html`, renderReport({ meta, metrics, fingerprint, rows: perRow }));

const pct = (r: { k: number; n: number; rate: number | null }) => (r.rate === null ? "n/a" : `${(100 * r.rate).toFixed(1)}% (${r.k}/${r.n})`);
console.log(`engine ${ENGINE_VERSION} · data ${dataFile} · sha256 ${meta.dataSha256.slice(0, 12)}…`);
if (metrics.simulatedRows) console.log(`SIMULATED: ${metrics.simulatedRows} of ${metrics.rows} rows are simulated; not a measurement.`);
console.log(`rows ${metrics.rows} · pieces ${metrics.pieces} · excluded ${metrics.excluded.length}`);
console.log(`fake recall ${pct(metrics.fakeRecall)} · fakes passed as genuine ${pct(metrics.fakePassedAsGenuine)}`);
console.log(`genuine false alarm ${pct(metrics.genuineFalseAlarm)} · abstention ${pct(metrics.abstention)}`);
console.log(`ambiguous handled safely ${pct(metrics.ambiguousHandledSafely)} · ECE ${metrics.reliability.ece?.toFixed(3) ?? "n/a"} (n=${metrics.reliability.n})`);
console.log(`wrote ${OUT}/metrics.json and ${OUT}/report.html`);
