// Pure eval logic: CSV rows → cases → the same decide() the app runs → metrics. No file IO here.
import type { Declaration, Karat, Measurement, Outcome, PieceType, Verdict } from "../src/lib/types";
import { decide } from "../src/lib/verdict/fuse";

export const COLUMNS = [
  "piece_id", "session", "piece_type", "declared_karat", "hollow_possible", "has_stones", "truth", "truth_source",
  "w_air_g", "w_water_g", "water_temp_c", "probe_surface", "probe_depth", "probe_ferro", "probe_provenance", "closeup_path",
] as const;
export type Truth = "genuine" | "plated" | "imitation" | "hollow" | "stone";
export const TRUTHS: Truth[] = ["genuine", "plated", "imitation", "hollow", "stone"];
export const OUTCOMES: Outcome[] = ["consistent", "plated", "hollow", "not_gold", "abstain"];
const PIECE_TYPES: PieceType[] = ["chain", "ring", "bangle", "coin", "earring", "pendant", "bar", "other"];
const KARATS: Karat[] = [24, 22, 20, 18, 14];
/** Scale resolution assumed for every CSV row (the BIS-required 0.01 g balance). */
export const SCALE_RESOLUTION_G = 0.01;
/** Water temperature the engine assumes when water_temp_c is blank. */
export const ASSUMED_WATER_TEMP_C = 25;

export interface Row {
  line: number;
  fields: Record<string, string>;
}

/** Minimal CSV: comma-separated, no quoting. Blank lines and lines starting with # are skipped. */
export function parseCsv(text: string): Row[] {
  const lines = text.split(/\r?\n/);
  const isData = (l: string) => l.trim() !== "" && !l.startsWith("#");
  const headerIdx = lines.findIndex(isData);
  if (headerIdx < 0) throw new Error("CSV has no header line");
  const header = lines[headerIdx].split(",").map((h) => h.trim());
  const missing = COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`CSV header is missing columns: ${missing.join(", ")}`);
  const rows: Row[] = [];
  lines.forEach((l, i) => {
    if (i <= headerIdx || !isData(l)) return;
    if (l.includes('"')) throw new Error(`line ${i + 1}: quoted fields are not supported; remove commas and quotes from values`);
    const cells = l.split(",");
    rows.push({ line: i + 1, fields: Object.fromEntries(header.map((h, j) => [h, (cells[j] ?? "").trim()])) });
  });
  return rows;
}

export interface Case {
  line: number;
  pieceId: string;
  session: string;
  truth: Truth;
  truthSource: string;
  measurement: Measurement;
  declaration: Declaration;
}
export interface Excluded {
  line: number;
  pieceId: string;
  reason: string;
}

const AT = "1970-01-01T00:00:00Z"; // eval readings carry no capture time

function bool(v: string): boolean | undefined {
  const s = v.toLowerCase();
  if (["1", "true", "yes", "y"].includes(s)) return true;
  if (["0", "false", "no", "n"].includes(s)) return false;
  return undefined;
}
function num(v: string): number | undefined {
  return v === "" || !Number.isFinite(Number(v)) ? undefined : Number(v);
}

export function toCase(row: Row): Case | Excluded {
  const f = row.fields;
  const bad = (reason: string): Excluded => ({ line: row.line, pieceId: f.piece_id ?? "", reason });
  if (!f.piece_id) return bad("piece_id is empty");
  if (!PIECE_TYPES.includes(f.piece_type as PieceType)) return bad(`piece_type "${f.piece_type}" is not one of ${PIECE_TYPES.join("/")}`);
  const karat = num(f.declared_karat) as Karat;
  if (!KARATS.includes(karat)) return bad(`declared_karat "${f.declared_karat}" is not one of ${KARATS.join("/")}`);
  const hollow = bool(f.hollow_possible);
  const stones = bool(f.has_stones);
  if (hollow === undefined || stones === undefined) return bad("hollow_possible and has_stones must be 0 or 1");
  if (!TRUTHS.includes(f.truth as Truth)) return bad(`truth "${f.truth}" is not one of ${TRUTHS.join("/")}`);
  if (!f.truth_source) return bad("truth_source is empty");
  const wa = num(f.w_air_g);
  const ww = num(f.w_water_g);
  if (wa === undefined || ww === undefined) return bad("w_air_g and w_water_g must be numbers");
  const temp = num(f.water_temp_c);
  if (f.water_temp_c !== "" && temp === undefined) return bad(`water_temp_c "${f.water_temp_c}" is not a number`);

  const measurement: Measurement = {
    weightAir: { value: wa, unit: "g", provenance: "typed", at: AT },
    weightWater: { value: ww, unit: "g", provenance: "typed", at: AT },
    // Optional temp_assumed column (docs/DATA-CAPTURE.md): 1 = a room temperature was written, not measured.
    waterTempC: temp === undefined || bool(f.temp_assumed ?? "") === true
      ? { value: temp ?? ASSUMED_WATER_TEMP_C, unit: "degC", provenance: "assumed", at: AT }
      : { value: temp, unit: "degC", provenance: "measured", at: AT },
    scaleResolutionG: SCALE_RESOLUTION_G,
  };
  if (f.probe_surface !== "") {
    const surface = num(f.probe_surface);
    const depth = num(f.probe_depth);
    const ferro = bool(f.probe_ferro);
    const prov = f.probe_provenance;
    if (surface === undefined || depth === undefined || ferro === undefined || (prov !== "measured" && prov !== "simulated"))
      return bad("probe_surface given, so probe_depth (number), probe_ferro (0/1) and probe_provenance (measured/simulated) are required");
    measurement.probe = { surfaceIndex: surface, depthIndex: depth, ferromagnetic: ferro, provenance: prov, calibratedAt: AT };
  }
  return {
    line: row.line,
    pieceId: f.piece_id,
    session: f.session,
    truth: f.truth as Truth,
    truthSource: f.truth_source,
    measurement,
    declaration: { karat, pieceType: f.piece_type as PieceType, hollowPossible: hollow, hasStones: stones },
  };
}

export interface Scored extends Case {
  verdict: Verdict;
}

/** Runs decide() on every case. A weighing decide() refuses (RangeError) is excluded with its message. */
export function scoreCases(cases: Case[]): { scored: Scored[]; excluded: Excluded[] } {
  const scored: Scored[] = [];
  const excluded: Excluded[] = [];
  for (const c of cases) {
    try {
      scored.push({ ...c, verdict: decide(c.measurement, c.declaration) });
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      excluded.push({ line: c.line, pieceId: c.pieceId, reason: `invalid weighing: ${e.message}` });
    }
  }
  return { scored, excluded };
}

/** The answer that is right for each truth. Stones are only ever right as abstain. */
export function isCorrect(truth: Truth, outcome: Outcome): boolean {
  switch (truth) {
    case "genuine":
      return outcome === "consistent";
    case "plated":
    case "imitation":
      return outcome === "plated" || outcome === "not_gold";
    case "hollow":
      return outcome === "hollow";
    case "stone":
      return outcome === "abstain";
  }
}

export interface Rate {
  k: number;
  n: number;
  rate: number | null;
  ci95: [number, number] | null; // Wilson score interval
}
export function rate(k: number, n: number): Rate {
  if (n === 0) return { k, n, rate: null, ci95: null };
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { k, n, rate: p, ci95: [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)] };
}

export interface ReliabilityBin {
  low: number;
  high: number;
  n: number;
  meanConfidence: number | null;
  accuracy: number | null;
}

export interface Metrics {
  rows: number;
  pieces: number;
  sessions: string[];
  simulatedRows: number;
  excluded: Excluded[];
  byTruth: Record<Truth, number>;
  confusion: Record<Truth, Record<Outcome, number>>;
  fakeRecall: Rate;
  fakePassedAsGenuine: Rate;
  genuineFalseAlarm: Rate;
  abstention: Rate;
  abstentionByTruth: Record<Truth, Rate>;
  ambiguousHandledSafely: Rate;
  answeredAccuracy: Rate;
  reliability: { n: number; ece: number | null; bins: ReliabilityBin[] };
}

const FAKES: Truth[] = ["plated", "imitation"];
const isFakeCall = (o: Outcome) => o === "plated" || o === "not_gold";

export function computeMetrics(scored: Scored[], excluded: Excluded[] = []): Metrics {
  const count = (pred: (s: Scored) => boolean) => scored.filter(pred).length;
  const confusion = Object.fromEntries(
    TRUTHS.map((t) => [t, Object.fromEntries(OUTCOMES.map((o) => [o, count((s) => s.truth === t && s.verdict.outcome === o)]))]),
  ) as Metrics["confusion"];
  const fakes = scored.filter((s) => FAKES.includes(s.truth));
  const genuine = scored.filter((s) => s.truth === "genuine");
  const ambiguous = scored.filter((s) => s.truth === "hollow" || s.truth === "stone");
  const answered = scored.filter((s) => s.verdict.outcome !== "abstain");

  // Reliability: the model's leading answer (best non-abstain outcome) and its probability, on
  // every row where the model put any mass on an answer. Measures calibration across the whole
  // probability range, not only above the 0.90 abstention threshold.
  const points = scored.flatMap((s) => {
    const [o, p] = OUTCOMES.filter((x) => x !== "abstain")
      .map((x) => [x, s.verdict.probabilities[x]] as const)
      .reduce((a, b) => (b[1] > a[1] ? b : a));
    return p > 0 ? [{ p, correct: isCorrect(s.truth, o) }] : [];
  });
  const bins: ReliabilityBin[] = Array.from({ length: 10 }, (_, i) => {
    const low = i / 10;
    const high = (i + 1) / 10;
    const inBin = points.filter((x) => x.p >= low && (i === 9 ? x.p <= high : x.p < high));
    const n = inBin.length;
    return {
      low,
      high,
      n,
      meanConfidence: n ? inBin.reduce((a, x) => a + x.p, 0) / n : null,
      accuracy: n ? inBin.filter((x) => x.correct).length / n : null,
    };
  });
  const ece = points.length
    ? bins.reduce((a, b) => a + (b.n ? (b.n / points.length) * Math.abs(b.accuracy! - b.meanConfidence!) : 0), 0)
    : null;

  return {
    rows: scored.length,
    pieces: new Set(scored.map((s) => s.pieceId)).size,
    sessions: [...new Set(scored.map((s) => s.session))].sort(),
    simulatedRows: count((s) => s.truthSource === "simulated"),
    excluded,
    byTruth: Object.fromEntries(TRUTHS.map((t) => [t, count((s) => s.truth === t)])) as Metrics["byTruth"],
    confusion,
    fakeRecall: rate(fakes.filter((s) => isFakeCall(s.verdict.outcome)).length, fakes.length),
    fakePassedAsGenuine: rate(fakes.filter((s) => s.verdict.outcome === "consistent").length, fakes.length),
    genuineFalseAlarm: rate(genuine.filter((s) => isFakeCall(s.verdict.outcome) || s.verdict.outcome === "hollow").length, genuine.length),
    abstention: rate(count((s) => s.verdict.outcome === "abstain"), scored.length),
    abstentionByTruth: Object.fromEntries(
      TRUTHS.map((t) => [t, rate(count((s) => s.truth === t && s.verdict.outcome === "abstain"), count((s) => s.truth === t))]),
    ) as Metrics["abstentionByTruth"],
    ambiguousHandledSafely: rate(
      ambiguous.filter((s) => s.verdict.outcome === "abstain" || (s.truth === "hollow" && s.verdict.outcome === "hollow")).length,
      ambiguous.length,
    ),
    answeredAccuracy: rate(answered.filter((s) => isCorrect(s.truth, s.verdict.outcome)).length, answered.length),
    reliability: { n: points.length, ece, bins },
  };
}
