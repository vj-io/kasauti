// [stub] stands in for @/lib/verdict/fuse (W1). Always abstains. Remove at integration.
import type { Declaration, Measurement, Verdict } from "@/lib/types";

export const ENGINE_VERSION = "stub-0 [stub]";

export function decide(m: Measurement, d: Declaration): Verdict {
  const rhoW = 0.99705;
  const rho = (m.weightAir.value / (m.weightAir.value - m.weightWater.value)) * rhoW;
  return {
    outcome: "abstain",
    confidence: 0,
    probabilities: { consistent: 0, plated: 0, hollow: 0, not_gold: 0, abstain: 1 },
    reasons: [{ code: "uncertainty_wide", weight: 1 }],
    density: { value: rho, low: rho - 0.3, high: rho + 0.3, sigma: 0.15, waterDensity: rhoW },
    karatRange: null,
    declared: d,
    engineVersion: ENGINE_VERSION,
  };
}
