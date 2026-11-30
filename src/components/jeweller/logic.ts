// Pure helpers for the test flow. No browser APIs here, so vitest covers them.
import type { Draft, LocalOperator, ScaleEntry } from "@/lib/offline/types";
import type { Declaration, Measurement, PhotoKind, Reading, RecordPayload, Valuation, Verdict } from "@/lib/types";
import { valuate } from "@/lib/valuation";
import { decide } from "@/lib/verdict/fuse";

/** The engine throws RangeError on readings it cannot use (temperature outside 0–40 °C, water ≥ air…). */
function guard<T>(fn: () => T): T | { error: string } {
  try {
    return fn();
  } catch (e) {
    if (e instanceof RangeError) return { error: e.message };
    throw e;
  }
}

export const decideSafely = (m: Measurement, d: Declaration): { verdict: Verdict } | { error: string } =>
  guard(() => ({ verdict: decide(m, d) }));

/** Valuation slip with the karat range capped at the declared karat: a shop never pays above what was declared. */
export function safeValuation(
  rate: Reading,
  netWeightG: number,
  karatRange: { low: number; high: number },
  declaredKarat: number,
  deductions: { label: string; amountINR: number }[],
): { valuation: Valuation } | { error: string } {
  const high = Math.min(karatRange.high, declaredKarat);
  return guard(() => ({ valuation: valuate(rate, netWeightG, { low: Math.min(karatRange.low, high), high }, deductions) }));
}

export const STEPS = ["consent", "photos", "air", "water", "probe", "declare", "verdict", "value", "issue"] as const;
export type StepName = (typeof STEPS)[number];

export const SHOTS: PhotoKind[] = ["angle1", "angle2", "angle3", "angle4", "closeup"];

/** "read" if the operator accepted the reader's value, "read+typed" if they typed the same, else "typed". */
export function scaleProvenance(readG: number | undefined, typedG: number | undefined): Pick<Required<ScaleEntry>, "value" | "provenance"> | null {
  if (typedG === undefined) return readG === undefined ? null : { value: readG, provenance: "read" };
  if (readG !== undefined && Math.abs(readG - typedG) < 1e-9) return { value: typedG, provenance: "read+typed" };
  return { value: typedG, provenance: "typed" };
}

/** Positive decimal from a shop keyboard ("12.34" or "12,34"); null when it is not one. */
export function parseNumber(s: string, max = Infinity): number | null {
  const t = s.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n <= max ? n : null;
}

export function buildMeasurement(d: Draft, scaleResolutionG: number): Measurement | null {
  const { air, water } = d;
  if (air.value === undefined || !air.provenance || water.value === undefined || !water.provenance) return null;
  const now = new Date().toISOString();
  const reading = (e: ScaleEntry) => ({
    value: e.value!,
    unit: "g" as const,
    provenance: e.provenance!,
    at: e.at ?? now,
    ...(e.photoId || e.read
      ? { source: { photoId: e.photoId, ...(e.read && { confidence: e.read.confidence, raw: e.read.raw, agent: "scale-reader" }) } }
      : {}),
  });
  return {
    weightAir: reading(air),
    weightWater: reading(water),
    waterTempC: {
      value: water.tempC ?? 25,
      unit: "degC",
      provenance: water.tempTyped ? "typed" : "assumed",
      at: water.at ?? now,
    },
    ...(d.probe ? { probe: d.probe } : {}),
    scaleResolutionG,
  };
}

export function stepDone(d: Draft, step: number): boolean {
  switch (STEPS[step]) {
    case "consent":
      return !!d.consent;
    case "photos":
      return SHOTS.every((k) => d.photos[k]);
    case "air":
      return d.air.value !== undefined && !!d.air.provenance;
    case "water":
      return d.water.value !== undefined && !!d.water.provenance && d.air.value !== undefined && d.water.value < d.air.value;
    case "probe":
      return d.probe !== undefined;
    case "declare": {
      const x = d.declaration;
      return !!x?.karat && !!x.pieceType && typeof x.hollowPossible === "boolean" && typeof x.hasStones === "boolean";
    }
    case "verdict":
      return !!d.verdict;
    case "value":
      return d.valuation !== undefined;
    case "issue":
      return !!d.issued;
    default:
      return false;
  }
}

export function isSimulated(m: Measurement): boolean {
  return [m.weightAir, m.weightWater, m.waterTempC].some((r) => r.provenance === "simulated") || m.probe?.provenance === "simulated";
}

export function assemblePayload(a: {
  draft: Draft;
  operator: LocalOperator;
  scaleResolutionG: number;
  recordId: string;
  now: string;
  photos: RecordPayload["photos"];
  fingerprint?: RecordPayload["fingerprint"];
}): RecordPayload {
  const { draft: d, operator: op } = a;
  const measurement = buildMeasurement(d, a.scaleResolutionG);
  if (!measurement || !d.verdict || !d.consent || !stepDone(d, STEPS.indexOf("declare"))) throw new Error("test is not complete");
  const c = d.consent;
  return {
    recordId: a.recordId,
    version: 1,
    prevHash: null,
    createdAt: a.now,
    shop: {
      orgId: op.operator?.orgId ?? `pending:${op.localId}`,
      name: op.operator?.orgName ?? op.orgName,
      operatorName: op.name,
    },
    declaration: d.declaration as Declaration,
    measurement,
    verdict: d.verdict,
    ...(d.valuation ? { valuation: d.valuation as Valuation } : {}),
    ...(a.fingerprint ? { fingerprint: a.fingerprint } : {}),
    photos: a.photos,
    consent: { at: c.at, method: c.method, locale: c.locale, registry: c.registry },
  };
}

export const shareUrl = (origin: string, recordId: string, keyB64: string) => `${origin}/r/${encodeURIComponent(recordId)}#k=${keyB64}`;
export const whatsappUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
