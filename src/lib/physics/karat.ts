// Alloy mixture model: 1/ρ_alloy = Σ wᵢ/ρᵢ (mass fractions wᵢ). Karat golds are Au plus a balance of
// Ag, Cu and, in most real yellow and nickel-white alloys, some Zn (lighter than either). For a given
// karat the silver-rich balance gives the highest density and a copper balance carrying up to
// ZN_MAX_OF_BALANCE zinc the lowest, so a measured density maps to a karat range, never one karat.
// Nickel (8.91) behaves like copper here. Palladium white golds (Pd 12.0) can be denser than the
// silver-rich bound; the verdict then abstains rather than calling them fake.
// Validated against 26 published alloy datasheets in eval/data/reference-alloys.csv (pnpm eval:reference).

export const METAL_DENSITY = { Au: 19.32, Ag: 10.49, Cu: 8.96, Zn: 7.13 } as const; // g/cm³
export type Metal = keyof typeof METAL_DENSITY;

/**
 * Largest zinc share of the non-gold balance in the low (light) bound. 15 % reproduces published
 * zinc-bearing alloys, e.g. United PMR 821 (master 83.5 Cu, 4.5 Ag, 12 Zn) at 18K: 14.84 g/cm³.
 */
export const ZN_MAX_OF_BALANCE = 0.15;
/** Density of the lightest balance: copper with ZN_MAX_OF_BALANCE zinc (≈ 8.63 g/cm³). */
const LIGHT_BALANCE = alloyDensity({ Cu: 1 - ZN_MAX_OF_BALANCE, Zn: ZN_MAX_OF_BALANCE });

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

/** Density range of a karat gold over balances from copper with some zinc (low) to all-silver (high), g/cm³. */
export function expectedDensityRange(karat: number): { low: number; high: number } {
  const au = karat / 24;
  const bal = 1 - au;
  return {
    low: alloyDensity({ Au: au, Cu: bal * (1 - ZN_MAX_OF_BALANCE), Zn: bal * ZN_MAX_OF_BALANCE }),
    high: alloyDensity({ Au: au, Ag: bal }),
  };
}

// Gold mass fraction of a binary Au–X alloy with density d.
const goldFraction = (d: number, x: number) => (1 / d - 1 / x) / (1 / METAL_DENSITY.Au - 1 / x);
const clipKarat = (k: number) => Math.min(24, Math.max(0, k));

/**
 * Karat range consistent with a density (or a density interval low..high): the low end assumes a
 * silver-rich balance at the low density, the high end the lightest (copper + zinc) balance at the
 * high density.
 * Fractional karat, clipped to 0–24. null when the whole interval lies outside every Au-Ag-Cu
 * alloy: below copper (8.96) or above pure gold (19.32).
 */
export function karatRangeFromDensity(low: number, high: number = low): { low: number; high: number } | null {
  if (high < METAL_DENSITY.Cu || low > METAL_DENSITY.Au) return null;
  return {
    low: clipKarat(24 * goldFraction(low, METAL_DENSITY.Ag)),
    high: clipKarat(24 * goldFraction(high, LIGHT_BALANCE)),
  };
}
