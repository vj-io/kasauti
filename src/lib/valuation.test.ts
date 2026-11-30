import { describe, expect, it } from "vitest";
import type { Reading } from "@/lib/types";
import { valuate } from "./valuation";

const rate: Reading = { value: 7800, unit: "g", provenance: "typed", at: "2026-12-01T00:00:00Z" };

describe("valuate", () => {
  it("gives a low–high range from the karat range, never one number", () => {
    // 10 g × (21/24) × 7800 = 68250; 10 g × (22/24) × 7800 = 71500
    const v = valuate(rate, 10, { low: 21, high: 22 });
    expect(v.purityLow).toBeCloseTo(0.875, 9);
    expect(v.purityHigh).toBeCloseTo(22 / 24, 9);
    expect(v.valueLowINR).toBe(68250);
    expect(v.valueHighINR).toBe(71500);
    expect(v.ratePerGram24k).toBe(rate);
    expect(v.netWeightG).toBe(10);
  });

  it("subtracts every deduction from both ends and keeps them listed", () => {
    const deductions = [
      { label: "melting loss", amountINR: 1250 },
      { label: "testing fee", amountINR: 100 },
    ];
    const v = valuate(rate, 10, { low: 21, high: 22 }, deductions);
    expect(v.valueLowINR).toBe(68250 - 1350);
    expect(v.valueHighINR).toBe(71500 - 1350);
    expect(v.deductions).toEqual(deductions);
  });

  it("rounds outward to whole rupees and never goes below zero", () => {
    const v = valuate({ ...rate, value: 7777.77 }, 1.23, { low: 17.3, high: 18.1 });
    // 1.23 × 17.3/24 × 7777.77 = 6895.97…; 1.23 × 18.1/24 × 7777.77 = 7214.85…
    expect(v.valueLowINR).toBe(6895);
    expect(v.valueHighINR).toBe(7215);
    expect(valuate(rate, 1, { low: 0, high: 1 }, [{ label: "fee", amountINR: 1000 }]).valueLowINR).toBe(0);
  });

  it("float noise does not move a rupee: 1.11 g × 22/24 × 7200 = 7326 exactly", () => {
    expect(1.11 * (22 / 24) * 7200).toBeGreaterThan(7326); // positive control: the raw product is 7326.000000000001
    expect(valuate({ ...rate, value: 7200 }, 1.11, { low: 22, high: 22 }).valueHighINR).toBe(7326);
  });

  it("refuses inputs that cannot be valued", () => {
    expect(() => valuate(rate, 0, { low: 21, high: 22 })).toThrow(RangeError);
    expect(() => valuate({ ...rate, value: 0 }, 10, { low: 21, high: 22 })).toThrow(RangeError);
    expect(() => valuate(rate, 10, { low: 22, high: 21 })).toThrow(RangeError);
    expect(() => valuate(rate, 10, { low: -1, high: 21 })).toThrow(RangeError);
    expect(() => valuate(rate, 10, { low: 21, high: 25 })).toThrow(RangeError);
    expect(() => valuate(rate, 10, { low: 21, high: 22 }, [{ label: "x", amountINR: -5 }])).toThrow(RangeError);
  });
});
