import { describe, expect, it } from "vitest";
import { alloyDensity, expectedDensityRange, karatRangeFromDensity, METAL_DENSITY } from "./karat";

// Expected values from the independent Python oracle (binary Au-Ag and Au-Cu mixtures).
describe("alloy mixture model 1/ρ = Σ wᵢ/ρᵢ", () => {
  it("pure metals return their own density", () => {
    expect(alloyDensity({ Au: 1 })).toBeCloseTo(19.32, 6);
    expect(alloyDensity({ Zn: 1 })).toBeCloseTo(METAL_DENSITY.Zn, 6);
  });
  it("sterling silver (92.5 Ag, 7.5 Cu) ≈ 10.357", () => {
    expect(alloyDensity({ Ag: 0.925, Cu: 0.075 })).toBeCloseTo(10.357354, 4);
  });
  it("refuses fractions that do not sum to 1", () => {
    expect(() => alloyDensity({ Au: 0.9, Cu: 0.05 })).toThrow(RangeError);
  });
});

describe("expectedDensityRange", () => {
  it.each([
    [24, 19.32, 19.32],
    // low = copper balance with 15 % zinc; values from an independent Python oracle
    [22, 17.5115, 18.0536],
    [20, 16.0127, 16.943],
    [18, 14.7502, 15.9612],
    [14, 12.741, 14.3034],
  ])("%dK: copper+zinc %f to silver-rich %f g/cm3", (k, low, high) => {
    const r = expectedDensityRange(k);
    expect(r.low).toBeCloseTo(low, 3);
    expect(r.high).toBeCloseTo(high, 3);
  });
});

describe("karatRangeFromDensity", () => {
  it("17.8 g/cm3 → 21.57K (silver-rich) to 22.35K (copper + zinc)", () => {
    const r = karatRangeFromDensity(17.8);
    expect(r?.low).toBeCloseTo(21.5653, 3);
    expect(r?.high).toBeCloseTo(22.3462, 3);
  });
  it("a density interval widens the karat range: low end from the low density, high end from the high", () => {
    const r = karatRangeFromDensity(15.5, 17.8);
    expect(r?.low).toBeCloseTo(16.9732, 3);
    expect(r?.high).toBeCloseTo(22.3462, 3);
  });
  it("clips to 0–24", () => {
    expect(karatRangeFromDensity(10.0)).toEqual({ low: 0, high: expect.any(Number) });
    expect(karatRangeFromDensity(19.0, 19.5)?.high).toBe(24);
  });
  it("returns null outside every Au-Ag-Cu alloy (brass, or denser than pure gold)", () => {
    expect(karatRangeFromDensity(8.55)).toBeNull();
    expect(karatRangeFromDensity(8.4, 8.9)).toBeNull();
    expect(karatRangeFromDensity(19.5, 19.8)).toBeNull();
  });
});

describe("published alloy datasheets (eval/data/reference-alloys.csv) fall inside their karat's range ± 0.10", () => {
  it.each([
    ["United PMR 821, 18K, zinc-bearing", 18, 14.84],
    ["United PMR 384, 18K", 18, 14.79],
    ["Cooksongold 18ct WNC, nickel white", 18, 14.8],
    ["Cooksongold 14ct NW, nickel white", 14, 12.8],
    ["United PMR 821, 14K", 14, 12.86],
    ["United PMR 384, 22K", 22, 17.53],
    ["Cooksongold 22ct DS", 22, 17.8],
    ["Cooksongold 18ct HB", 18, 15.5],
  ])("%s (%dK, %f g/cm3)", (_name, k, rho) => {
    const r = expectedDensityRange(k);
    expect(rho).toBeGreaterThanOrEqual(r.low - 0.1);
    expect(rho).toBeLessThanOrEqual(r.high + 0.1);
  });
});
