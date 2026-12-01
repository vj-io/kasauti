import type { CheckEvent, MatchResult } from "@/lib/types";

export interface WeightCheck {
  ok: boolean;
  recordedG: number;
  nowG: number;
  deltaG: number;
  toleranceG: number;
}

/** Release re-weigh: within ±max(0.02 g, 0.2 %) of the recorded weight in air. */
export function weightCheck(recordedG: number, nowG: number): WeightCheck {
  const toleranceG = Math.max(0.02, recordedG * 0.002);
  const deltaG = nowG - recordedG;
  return { ok: Math.abs(deltaG) <= toleranceG + 1e-9, recordedG, nowG, deltaG, toleranceG };
}

export interface CandidateMatch {
  recordId: string;
  orgName: string;
  /** A jeweller's test record is not a pledge; only a lender's record raises a flag. */
  orgKind: "jeweller" | "lender";
  /** "pledge": another lender registered this piece at pledge (no full test record needed). */
  source?: "record" | "pledge";
  createdAt: string;
  match: MatchResult;
}

export type PledgeOutcome = { result: CheckEvent["result"] } & (
  | { kind: "flag"; hit: CandidateMatch }
  | { kind: "known"; hit: CandidateMatch }
  | { kind: "mismatch"; score: number }
  | { kind: "match"; score: number }
  | { kind: "uncertain" }
  | { kind: "new" }
);

/**
 * Pledge 1:N. Priority: a record at a lender matches (possible double pledge) > the piece is not this
 * record's piece > matches this record > a jeweller's test record matches (known piece, not a pledge) >
 * anything uncertain > new piece.
 */
export function pledgeOutcome(self: MatchResult | null, candidates: CandidateMatch[]): PledgeOutcome {
  const best = (d: MatchResult["decision"], kind?: CandidateMatch["orgKind"]) =>
    candidates
      .filter((c) => c.match.decision === d && (!kind || c.orgKind === kind))
      .sort((a, b) => b.match.score - a.match.score)[0];
  const lenderHit = best("same", "lender");
  if (lenderHit) return { kind: "flag", hit: lenderHit, result: "flag" };
  if (self?.decision === "different") return { kind: "mismatch", score: self.score, result: "flag" };
  if (self?.decision === "same") return { kind: "match", score: self.score, result: "pass" };
  const jewellerHit = best("same", "jeweller");
  if (jewellerHit) return { kind: "known", hit: jewellerHit, result: "pass" };
  if (self?.decision === "uncertain" || best("uncertain")) return { kind: "uncertain", result: "uncertain" };
  return { kind: "new", result: "pass" };
}

export type ReleaseProblem = "no_fingerprint" | "piece_different" | "piece_uncertain" | "weight_off";

/** Release 1:1. Pass only when the piece is the same AND the weight holds; anything else blocks. */
export function releaseOutcome(match: MatchResult | null, weight: WeightCheck): { pass: boolean; problems: ReleaseProblem[] } {
  const problems: ReleaseProblem[] = [];
  if (!match) problems.push("no_fingerprint");
  else if (match.decision === "different") problems.push("piece_different");
  else if (match.decision === "uncertain") problems.push("piece_uncertain");
  if (!weight.ok) problems.push("weight_off");
  return { pass: problems.length === 0, problems };
}
