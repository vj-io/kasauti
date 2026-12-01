// Lender appraisal memo: every number is computed here, deterministically, from the signed record,
// the day's rate the appraiser typed and the loan amount asked for. A language model only writes
// the narrative around these numbers (src/app/api/ai/memo), and the number guard holds it to them.
// Pure and browser-safe: the pledge screen runs it offline too.
import { valuate } from "@/lib/valuation";
import type { Locale, RecordPayload } from "@/lib/types";
import { ai } from "./strings";

/** RBI LTV ceilings for consumption loans against gold, by loan amount (boundaries inclusive). */
export const RBI_LTV = {
  source: "RBI (Lending Against Gold and Silver Collateral) Directions, 2025, para 19",
  url: "https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12859",
  bands: [
    { upToINR: 250_000, ltv: 0.85 },
    { upToINR: 500_000, ltv: 0.8 },
    { upToINR: Infinity, ltv: 0.75 },
  ],
} as const;

export function ltvFor(loanINR: number) {
  if (!(loanINR > 0)) throw new RangeError(`loan amount must be > 0 INR (got ${loanINR})`);
  const band = RBI_LTV.bands.find((b) => loanINR <= b.upToINR)!;
  return { ltv: band.ltv, upToINR: Number.isFinite(band.upToINR) ? band.upToINR : null };
}

export interface MemoInput {
  payload: RecordPayload;
  rateINRPerG24k: number; // typed by the appraiser: the day's 24K rate per gram
  loanINR: number; // loan amount asked for
  deductionsG: number; // stones, fastenings, solder the appraiser deducts from the weight in air
}

const r2 = (x: number) => Math.round(x * 100) / 100;

export function computeMemo({ payload, rateINRPerG24k, loanINR, deductionsG }: MemoInput) {
  if (!(rateINRPerG24k > 0)) throw new RangeError(`rate must be > 0 INR/g (got ${rateINRPerG24k})`);
  if (!(deductionsG >= 0)) throw new RangeError("deductions must be ≥ 0 g");
  const netWeightG = r2(payload.measurement.weightAir.value - deductionsG);
  if (!(netWeightG > 0)) throw new RangeError("deductions leave no metal to value");
  const { ltv, upToINR } = ltvFor(loanINR);
  const v = payload.verdict;
  // Only a consistent verdict is valued; the high end is capped at the declared karat (as on the slip).
  const karatRange = v.outcome === "consistent" && v.karatRange ? { low: v.karatRange.low, high: Math.min(v.karatRange.high, payload.declaration.karat) } : null;
  const value = karatRange ? valuate({ value: rateINRPerG24k, unit: "INR/g", provenance: "typed", at: new Date(0).toISOString() }, netWeightG, karatRange) : null;
  const maxLoanINR = value ? { low: Math.floor(value.valueLowINR * ltv), high: Math.floor(value.valueHighINR * ltv) } : null;
  return {
    netWeightG,
    deductionsG,
    rateINRPerG24k,
    loanINR,
    karatRange,
    purityPct: value ? { low: r2(value.purityLow * 100), high: r2(value.purityHigh * 100) } : null,
    valueINR: value ? { low: value.valueLowINR, high: value.valueHighINR } : null,
    ltvPct: Math.round(ltv * 100),
    ltvBandUpToINR: upToINR,
    maxLoanINR,
    loanVsMax: !maxLoanINR ? ("no_value" as const) : loanINR <= maxLoanINR.low ? ("within" as const) : loanINR <= maxLoanINR.high ? ("partly" as const) : ("exceeds" as const),
  };
}
export type MemoNumbers = ReturnType<typeof computeMemo>;

export type MemoCheck = "assay_at_sanction" | "xrf" | "huid_bis_care" | "no_huid" | "release_recheck";
export type MemoFlag = "tampered" | "registry_match" | "verdict_not_consistent" | "simulated";

/** Which checks and red flags apply: decided here from the data, never by the model. */
export function memoFindings(p: RecordPayload, ctx: { registryMatch: boolean; tampered: boolean }) {
  const m = p.measurement;
  const checks: MemoCheck[] = ["assay_at_sanction"];
  if (p.verdict.outcome !== "consistent") checks.push("xrf");
  checks.push(p.huid ? "huid_bis_care" : "no_huid", "release_recheck");
  const simulated = [m.weightAir, m.weightWater, m.waterTempC].some((r) => r.provenance === "simulated") || m.probe?.provenance === "simulated";
  const redFlags: MemoFlag[] = [];
  if (ctx.tampered) redFlags.push("tampered");
  if (ctx.registryMatch) redFlags.push("registry_match");
  if (p.verdict.outcome !== "consistent") redFlags.push("verdict_not_consistent");
  if (simulated) redFlags.push("simulated");
  return { checks, redFlags };
}

export interface MemoNarrative {
  summary: string;
  rules: { text: string; citation: string }[];
  checks: string[];
  redFlags: string[];
}

/** The memo's standard wording (offline, or when the agent's wording is refused). */
export function templateMemo(locale: Locale, n: MemoNumbers, f: { checks: MemoCheck[]; redFlags: MemoFlag[] }): MemoNarrative {
  return {
    summary: ai(locale, `memo.summary.${n.loanVsMax}`),
    rules: ["ltv", "value", "assay", "release"].map((r) => ({ text: ai(locale, `memo.rule.${r}`, { ltv: n.ltvPct }), citation: RBI_LTV.url })),
    checks: f.checks.map((c) => ai(locale, `memo.check.${c}`)),
    redFlags: f.redFlags.map((c) => ai(locale, `memo.flag.${c}`)),
  };
}
