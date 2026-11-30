// Alloy mixture model: 1/ρ_alloy = Σ wᵢ/ρᵢ (mass fractions wᵢ). Karat golds are Au plus a balance of
// Ag and Cu (Zn is optional and lighter). For a given karat the silver-rich balance gives the
// highest density and the copper-rich balance the lowest, so a measured density maps to a karat
// range, never a single karat.

export const METAL_DENSITY = { Au: 19.32, Ag: 10.49, Cu: 8.96, Zn: 7.13 } as const; // g/cm³
export type Metal = keyof typeof METAL_DENSITY;

export function alloyDensity(fractions: Partial<Record<Metal, number>>): number {
  let sum = 0;
  let inv = 0;
  for (const [metal, w] of Object.entries(fractions) as [Metal, number][]) {
    sum += w;
    inv += w / METAL_DENSITY[metal];
  }
  if (Math.abs(sum - 1) > 1e-6) throw new RangeError(`mass fractions sum to ${sum}, not 1`);
  return 1 / inv;
}

/** Density range of a karat gold over balances from all-copper (low) to all-silver (high), g/cm³. */
export function expectedDensityRange(karat: number): { low: number; high: number } {
  const au = karat / 24;
  return { low: alloyDensity({ Au: au, Cu: 1 - au }), high: alloyDensity({ Au: au, Ag: 1 - au }) };
}

// Gold mass fraction of a binary Au–X alloy with density d.
const goldFraction = (d: number, x: number) => (1 / d - 1 / x) / (1 / METAL_DENSITY.Au - 1 / x);
const clipKarat = (k: number) => Math.min(24, Math.max(0, k));

/**
 * Karat range consistent with a density (or a density interval low..high): the low end assumes a
 * silver-rich balance at the low density, the high end a copper-rich balance at the high density.
 * Fractional karat, clipped to 0–24. null when the whole interval lies outside every Au-Ag-Cu
 * alloy: below copper (8.96) or above pure gold (19.32).
 */
export function karatRangeFromDensity(low: number, high: number = low): { low: number; high: number } | null {
  if (high < METAL_DENSITY.Cu || low > METAL_DENSITY.Au) return null;
  return {
    low: clipKarat(24 * goldFraction(low, METAL_DENSITY.Ag)),
    high: clipKarat(24 * goldFraction(high, METAL_DENSITY.Cu)),
  };
}
