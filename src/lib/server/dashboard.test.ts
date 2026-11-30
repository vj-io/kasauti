import { describe, expect, it } from "vitest";
import { foldCounts } from "./dashboard";

describe("foldCounts", () => {
  it("folds (branch, kind, result, n) rows into per-branch aggregates, branches sorted", () => {
    const out = foldCounts([
      { branch: "Hubli", kind: "test", result: "consistent", n: 3 },
      { branch: "Hubli", kind: "test", result: "abstain", n: 2 },
      { branch: "Hubli", kind: "pledge", result: "flag", n: 1 },
      { branch: "Hubli", kind: "pledge", result: "pass", n: 4 },
      { branch: "Hubli", kind: "release", result: "fail", n: 1 },
      { branch: "Hubli", kind: "release", result: "pass", n: 2 },
      { branch: null, kind: "test", result: "plated", n: 1 },
      { branch: "Dharwad", kind: "release", result: "uncertain", n: 1 },
    ]);
    const zero = { consistent: 0, plated: 0, hollow: 0, not_gold: 0, abstain: 0 };
    expect(out).toEqual([
      { branch: null, tests: 1, outcomes: { ...zero, plated: 1 }, abstentions: 0, pledges: 0, pledgeFlags: 0, releases: 0, releaseFailures: 0 },
      { branch: "Dharwad", tests: 0, outcomes: zero, abstentions: 0, pledges: 0, pledgeFlags: 0, releases: 1, releaseFailures: 0 },
      {
        branch: "Hubli", tests: 5, outcomes: { ...zero, consistent: 3, abstain: 2 }, abstentions: 2,
        pledges: 5, pledgeFlags: 1, releases: 3, releaseFailures: 1,
      },
    ]);
  });

  it("is empty for no events", () => {
    expect(foldCounts([])).toEqual([]);
  });
});
