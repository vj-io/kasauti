import { describe, expect, it } from "vitest";
import { samplePayload } from "@/lib/records/test-fixtures";
import { computeMemo, ltvFor, memoFindings, RBI_LTV } from "./memo";

describe("ltvFor (RBI 2025 directions, para 19)", () => {
  it("uses the band of the requested loan amount, boundaries inclusive", () => {
    expect(ltvFor(200_000).ltv).toBe(0.85);
    expect(ltvFor(250_000).ltv).toBe(0.85);
    expect(ltvFor(250_001).ltv).toBe(0.8);
    expect(ltvFor(500_000).ltv).toBe(0.8);
    expect(ltvFor(600_000).ltv).toBe(0.75);
    expect(RBI_LTV.url).toBe("https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12859");
  });
  it("refuses a non-positive amount", () => expect(() => ltvFor(0)).toThrow(RangeError));
});

describe("computeMemo", () => {
  const p = samplePayload(); // consistent, 22K declared, karat range 21–22.5, 12.34 g in air
  it("computes net weight, purity, value and the maximum loan as ranges from code", () => {
    const m = computeMemo({ payload: p, rateINRPerG24k: 7500, loanINR: 200_000, deductionsG: 0.34 });
    expect(m.netWeightG).toBe(12);
    // high karat capped at the declared 22K, as on the valuation slip
    expect(m.karatRange).toEqual({ low: 21, high: 22 });
    expect(m.purityPct).toEqual({ low: 87.5, high: 91.67 });
    expect(m.valueINR).toEqual({ low: 78750, high: 82500 });
    expect(m.ltvPct).toBe(85);
    expect(m.maxLoanINR).toEqual({ low: 66937, high: 70125 });
    expect(m.loanVsMax).toBe("exceeds");
  });
  it("says within or partly against the maximum-loan range", () => {
    expect(computeMemo({ payload: p, rateINRPerG24k: 7500, loanINR: 60_000, deductionsG: 0 }).loanVsMax).toBe("within");
    expect(computeMemo({ payload: p, rateINRPerG24k: 7500, loanINR: 70_000, deductionsG: 0.34 }).loanVsMax).toBe("partly");
  });
  it("gives no value or loan for a verdict other than consistent", () => {
    const plated = samplePayload({ verdict: { ...p.verdict, outcome: "plated", karatRange: null } });
    const m = computeMemo({ payload: plated, rateINRPerG24k: 7500, loanINR: 100_000, deductionsG: 0 });
    expect([m.valueINR, m.maxLoanINR, m.loanVsMax]).toEqual([null, null, "no_value"]);
    expect(m.ltvPct).toBe(85);
  });
  it("rejects deductions that leave no metal, and a bad rate", () => {
    expect(() => computeMemo({ payload: p, rateINRPerG24k: 7500, loanINR: 1, deductionsG: 12.34 })).toThrow(RangeError);
    expect(() => computeMemo({ payload: p, rateINRPerG24k: 0, loanINR: 1, deductionsG: 0 })).toThrow(RangeError);
  });
});

describe("memoFindings", () => {
  const p = samplePayload();
  it("always asks for assaying at sanction and a release re-check; HUID check when there is one", () => {
    const f = memoFindings(samplePayload({ huid: { value: "K7P2M9", provenance: "typed" } }), { registryMatch: false, tampered: false });
    expect(f.checks).toEqual(["assay_at_sanction", "huid_bis_care", "release_recheck"]);
    expect(f.redFlags).toEqual([]);
  });
  it("asks for XRF on can't judge and raises the red flags from the data", () => {
    const abstain = samplePayload({
      verdict: { ...p.verdict, outcome: "abstain" },
      measurement: { ...p.measurement, probe: { surfaceIndex: 0.2, depthIndex: 0.2, ferromagnetic: false, provenance: "simulated", calibratedAt: "x" } },
    });
    const f = memoFindings(abstain, { registryMatch: true, tampered: true });
    expect(f.checks).toEqual(["assay_at_sanction", "xrf", "no_huid", "release_recheck"]);
    expect(f.redFlags).toEqual(["tampered", "registry_match", "verdict_not_consistent", "simulated"]);
  });
});
