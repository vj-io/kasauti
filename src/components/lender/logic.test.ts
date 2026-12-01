import { describe, expect, it } from "vitest";
import type { MatchResult } from "@/lib/types";
import { pledgeOutcome, releaseOutcome, weightCheck } from "./logic";

const same: MatchResult = { score: 0.82, inliers: 120, decision: "same" };
const diff: MatchResult = { score: 0.05, inliers: 4, decision: "different" };
const unsure: MatchResult = { score: 0.45, inliers: 30, decision: "uncertain" };
const cand = (match: MatchResult, recordId = "other", orgKind: "jeweller" | "lender" = "lender") => ({ recordId, orgName: "Lender A", orgKind, createdAt: "2026-11-30T10:00:00Z", match });

describe("weightCheck: ±max(0.02 g, 0.2 %)", () => {
  it("small piece uses the 0.02 g floor", () => {
    expect(weightCheck(5, 5.02)).toMatchObject({ ok: true, toleranceG: 0.02 });
    expect(weightCheck(5, 4.97).ok).toBe(false);
  });
  it("large piece uses 0.2 %", () => {
    const r = weightCheck(40, 40.08);
    expect(r.toleranceG).toBeCloseTo(0.08, 9);
    expect(r.ok).toBe(true);
    expect(weightCheck(40, 40.09).ok).toBe(false);
  });
  it("float noise at the edge does not fail an exact-tolerance reading", () => {
    expect(weightCheck(12.34, 12.36).ok).toBe(true);
  });
  it("reports a signed delta", () => {
    expect(weightCheck(10, 9.5).deltaG).toBeCloseTo(-0.5, 9);
  });
});

describe("pledgeOutcome", () => {
  it("another record matches → flag, even when this record also matches", () => {
    const out = pledgeOutcome(same, [cand(diff, "a"), cand(same, "b")]);
    expect(out.kind).toBe("flag");
    if (out.kind === "flag") expect(out.hit.recordId).toBe("b");
  });
  it("this record matches, no other → match with score", () => {
    expect(pledgeOutcome(same, [cand(diff)])).toEqual({ kind: "match", score: 0.82, result: "pass" });
  });
  it("this record clearly differs → mismatch", () => {
    expect(pledgeOutcome(diff, []).kind).toBe("mismatch");
  });
  it("uncertain against this record → uncertain", () => {
    expect(pledgeOutcome(unsure, [cand(diff)]).kind).toBe("uncertain");
  });
  it("uncertain against another record → uncertain, not new", () => {
    expect(pledgeOutcome(null, [cand(unsure)]).kind).toBe("uncertain");
  });
  it("no fingerprint on the record and nothing similar → new piece", () => {
    expect(pledgeOutcome(null, [cand(diff)]).kind).toBe("new");
    expect(pledgeOutcome(null, []).kind).toBe("new");
  });
  it("a jeweller's test record matching is a known piece, not a flag", () => {
    const out = pledgeOutcome(null, [cand(same, "j", "jeweller")]);
    expect(out.kind).toBe("known");
    expect(out.result).toBe("pass");
  });
  it("a lender record outranks a jeweller record and raises the flag", () => {
    const out = pledgeOutcome(null, [cand(same, "j", "jeweller"), cand(same, "l", "lender")]);
    expect(out.kind).toBe("flag");
    if (out.kind === "flag") expect(out.hit.recordId).toBe("l");
  });
  it("maps to the event result", () => {
    expect(pledgeOutcome(same, [cand(same)]).result).toBe("flag");
    expect(pledgeOutcome(diff, []).result).toBe("flag");
    expect(pledgeOutcome(same, []).result).toBe("pass");
    expect(pledgeOutcome(null, []).result).toBe("pass");
    expect(pledgeOutcome(unsure, []).result).toBe("uncertain");
  });
});

describe("releaseOutcome", () => {
  const okW = weightCheck(10, 10.01);
  const badW = weightCheck(10, 9.8);
  it("same piece, weight in tolerance → pass", () => {
    expect(releaseOutcome(same, okW)).toEqual({ pass: true, problems: [] });
  });
  it("different piece → fail", () => {
    expect(releaseOutcome(diff, okW)).toEqual({ pass: false, problems: ["piece_different"] });
  });
  it("uncertain match blocks release", () => {
    expect(releaseOutcome(unsure, okW).problems).toEqual(["piece_uncertain"]);
  });
  it("weight off → fail even when the piece matches", () => {
    expect(releaseOutcome(same, badW)).toEqual({ pass: false, problems: ["weight_off"] });
  });
  it("record has no fingerprint → fail, both problems listed", () => {
    expect(releaseOutcome(null, badW).problems).toEqual(["no_fingerprint", "weight_off"]);
  });
});
