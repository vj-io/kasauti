import { describe, expect, it } from "vitest";
import { equalErrorRate, tmrAtFmr } from "./metrics";

// Hand-worked: genuine 10,20,30,40; impostor 1,2,3,25 (higher = more alike, accept when ≥ t).
const gen = [10, 20, 30, 40], imp = [1, 2, 3, 25];

describe("tmrAtFmr", () => {
  it("picks the lowest threshold whose false-match rate fits the budget", () => {
    // FMR ≤ 25 %: t = 10 lets one impostor (25) through → 1/4; every genuine passes.
    expect(tmrAtFmr(gen, imp, 0.25)).toEqual({ tmr: 1, threshold: 10, fmr: 0.25 });
    // FMR ≤ 1 % with 4 impostors means none may pass: t = 30 → genuine 30, 40 pass.
    expect(tmrAtFmr(gen, imp, 0.01)).toEqual({ tmr: 0.5, threshold: 30, fmr: 0 });
  });
  it("returns null without both populations", () => {
    expect(tmrAtFmr([], imp, 0.01)).toBeNull();
    expect(tmrAtFmr(gen, [], 0.01)).toBeNull();
  });
});

describe("equalErrorRate", () => {
  it("finds where false-match and false-non-match rates cross", () => {
    // t = 20: FNMR = 1/4 (10), FMR = 1/4 (25).
    expect(equalErrorRate(gen, imp)).toEqual({ eer: 0.25, threshold: 20 });
  });
  it("is zero for separated populations", () => {
    expect(equalErrorRate([10, 20], [1, 2])).toEqual({ eer: 0, threshold: 10 });
  });
});
