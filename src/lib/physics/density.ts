// Hydrostatic density with propagated uncertainty. Pure TypeScript: runs in the browser, Node and vitest.
//
//   ρ = W_air / (W_air − W_water) · ρ_water(T)
//
// Uncertainty (GUM, first order): each scale reading is off by up to ±resolution/2, uniform, so
// σ_W = resolution/√12 for each of the two readings. When the water temperature is assumed rather
// than measured, T is uniform on ±2 °C around the assumed value (σ_T = 2/√3 °C). low/high = ρ ∓ 2σ.
import type { DensityResult, Measurement } from "@/lib/types";

/** Half-width of the uniform error on an assumed (not measured) water temperature, °C. */
export const ASSUMED_TEMP_HALF_RANGE_C = 2;

// Tanaka, Girard, Davis, Peuto, Bignell (2001), Metrologia 38:301, air-free water, 0–40 °C.
const A1 = -3.983035; // °C
const A2 = 301.797; // °C
const A3 = 522528.9; // °C²
const A4 = 69.34881; // °C
const A5 = 999.97495; // kg/m³

/** Density of air-free pure water in g/cm³, valid 0–40 °C. */
export function waterDensity(tempC: number): number {
  if (!(tempC >= 0 && tempC <= 40)) throw new RangeError(`water temperature ${tempC} °C is outside 0–40 °C`);
  return (A5 * (1 - ((tempC + A1) ** 2 * (tempC + A2)) / (A3 * (tempC + A4)))) / 1000;
}

export function computeDensity(m: Measurement): DensityResult {
  const wa = m.weightAir.value;
  const ww = m.weightWater.value;
  const t = m.waterTempC.value;
  const res = m.scaleResolutionG;
  if (!(wa > 0)) throw new RangeError(`weight in air must be > 0 g (got ${wa})`);
  if (!(ww < wa)) throw new RangeError(`weight in water (${ww} g) must be below weight in air (${wa} g)`);
  if (!(res > 0)) throw new RangeError(`scale resolution must be > 0 g (got ${res})`);

  const rw = waterDensity(t);
  const loss = wa - ww; // buoyancy in grams
  const value = (wa / loss) * rw;

  const sW = res / Math.sqrt(12);
  const dDdWa = (-ww * rw) / loss ** 2;
  const dDdWw = (wa * rw) / loss ** 2;
  let variance = (dDdWa * sW) ** 2 + (dDdWw * sW) ** 2;

  if (m.waterTempC.provenance === "assumed") {
    const t0 = Math.max(0, t - 0.5);
    const t1 = Math.min(40, t + 0.5);
    const dRwdT = (waterDensity(t1) - waterDensity(t0)) / (t1 - t0);
    const sT = ASSUMED_TEMP_HALF_RANGE_C / Math.sqrt(3);
    variance += ((wa / loss) * dRwdT * sT) ** 2;
  }

  const sigma = Math.sqrt(variance);
  return { value, low: value - 2 * sigma, high: value + 2 * sigma, sigma, waterDensity: rw };
}
