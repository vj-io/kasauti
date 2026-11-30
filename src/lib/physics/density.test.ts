import { describe, expect, it } from "vitest";
import type { Measurement, Provenance } from "@/lib/types";
import { computeDensity, waterDensity } from "./density";

// Expected values come from an independent Python oracle (Tanaka 2001 formula, numeric partial
// derivatives), not from this module. See the W1 report for the script.
const at = "2026-12-01T00:00:00Z";
function m(wa: number, ww: number, t: number, tempProv: Provenance, res = 0.01): Measurement {
  return {
    weightAir: { value: wa, unit: "g", provenance: "read", at },
    weightWater: { value: ww, unit: "g", provenance: "read", at },
    waterTempC: { value: t, unit: "degC", provenance: tempProv, at },
    scaleResolutionG: res,
  };
}

describe("waterDensity (Tanaka 2001)", () => {
  it.each([
    [0, 0.999843],
    [4, 0.999975],
    [20, 0.998207],
    [25, 0.997047],
    [30, 0.995649],
    [40, 0.992215],
  ])("%d °C → %f g/cm3", (t, rho) => {
    expect(waterDensity(t)).toBeCloseTo(rho, 6);
  });

  it("refuses temperatures outside 0–40 °C", () => {
    expect(() => waterDensity(-1)).toThrow(RangeError);
    expect(() => waterDensity(41)).toThrow(RangeError);
    expect(() => waterDensity(Number.NaN)).toThrow(RangeError);
  });
});

describe("computeDensity", () => {
  it("10.00 g in air, 9.44 g in water, 25 °C measured: 17.804 ± 0.126 (σ)", () => {
    const d = computeDensity(m(10, 9.44, 25, "measured"));
    expect(d.value).toBeCloseTo(17.804411, 3);
    expect(d.sigma).toBeCloseTo(0.126215, 3);
    expect(d.low).toBeCloseTo(17.551981, 3);
    expect(d.high).toBeCloseTo(18.056841, 3);
    expect(d.waterDensity).toBeCloseTo(0.997047, 6);
  });

  it("assumed temperature adds ±2 °C (uniform) to the uncertainty", () => {
    const measured = computeDensity(m(10, 9.44, 25, "measured"));
    const assumed = computeDensity(m(10, 9.44, 25, "assumed"));
    expect(assumed.sigma).toBeCloseTo(0.126326, 4);
    expect(assumed.sigma).toBeGreaterThan(measured.sigma);
    expect(assumed.value).toBe(measured.value);
  });

  it("3.00 g / 2.83 g at 28 °C assumed: 17.581, σ 0.410 (small pieces are imprecise)", () => {
    const d = computeDensity(m(3, 2.83, 28, "assumed"));
    expect(d.value).toBeCloseTo(17.580623, 3);
    expect(d.sigma).toBeCloseTo(0.410445, 3);
    expect(d.low).toBeCloseTo(16.759733, 3);
    expect(d.high).toBeCloseTo(18.401513, 3);
  });

  it("a 0.001 g balance shrinks the uncertainty: 20.000 / 18.880 g at 20 °C", () => {
    const d = computeDensity(m(20, 18.88, 20, "measured", 0.001));
    expect(d.value).toBeCloseTo(17.82512, 3);
    expect(d.sigma).toBeCloseTo(0.006318, 4);
  });

  it("refuses physically impossible weighings", () => {
    expect(() => computeDensity(m(0, -0.1, 25, "measured"))).toThrow(RangeError);
    expect(() => computeDensity(m(5, 5, 25, "measured"))).toThrow(RangeError);
    expect(() => computeDensity(m(5, 5.2, 25, "measured"))).toThrow(RangeError);
    expect(() => computeDensity(m(5, 4.7, 25, "measured", 0))).toThrow(RangeError);
  });
});
