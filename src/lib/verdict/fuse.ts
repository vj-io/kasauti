// Kasauti verdict engine: a measurement-likelihood model, not trained ML. Every number below is
// the model; eval/README.md repeats them and the eval report prints them.
//
// 1. Hypotheses. Each is a band of true density (g/cm³), uniform inside the band, with a prior
//    weight, a family (genuine gold or fake) and the outcome it maps to. D = the declared karat's
//    band: the mixture-model range of expectedDensityRange(karat) (copper balance with up to 15 %
//    zinc, to silver-rich balance) widened by ±0.10 for solder joints, porosity and non-ideal mixing.
//    22K → 17.41–18.15, 18K → 14.65–16.06, 20K → 15.91–17.04, 14K → 12.64–14.40, 24K → 19.22–19.42.
//    Checked against published alloy datasheets: pnpm eval:reference.
//
//    | hypothesis | band            | prior | family                       | outcome                        |
//    |------------|-----------------|-------|------------------------------|--------------------------------|
//    | light      | 0 – 6.5         | 1     | genuine if hollow-prone, else fake | hollow if hollow-prone, else fake label |
//    | base       | 6.5 – 11.0      | 1     | fake (brass 8.4–8.7, copper 8.96, sterling 10.36, zinc alloys 6.6–7.1) | fake label |
//    | between    | 11.0 – D.low    | 1     | genuine (hollow, filled or lower karat) | hollow if hollow-prone, else abstain |
//    | declared   | D.low – D.high  | 1     | genuine, solid               | consistent                     |
//    | above      | D.high – 22.0   | 1     | genuine, solid (higher karat; platinum 21.45 is the ceiling) | abstain |
//    | core       | 11.0 – 19.6     | 0.05  | fake: density-matched core (tungsten alloy) under gold | fake label |
//
//    hollow-prone = declaration.hollowPossible, or piece type bangle / chain / earring / pendant.
//    fake label   = not_gold when the probe surface reads non-gold, else plated (also with no probe).
//
// 2. Density likelihood. The measured density is Normal(ρ, σ) (σ from physics/density.ts). For a
//    band [a, b]: L = (Φ((b − ρ̂)/σ) − Φ((a − ρ̂)/σ)) / (b − a), the probability mass the
//    measurement's error distribution puts on the band, per g/cm³ of band width (the marginal
//    likelihood under a uniform density inside the band).
//
// 3. Probe likelihood ratios (multipliers on a hypothesis's odds; 1 when no probe or not observed).
//    Probe indices are normalised to the calibration coupons (copper = 1.0, air = 0).
//    | observation                                         | genuine family | solid genuine | fake family |
//    |-----------------------------------------------------|----------------|---------------|-------------|
//    | surface index outside gold-like window 0.10–0.80    | × 0.0002       | (as genuine)  | × 1         |
//    | ferromagnetic (Ni/Fe/W-Ni-Fe; karat gold is not)    | × 0.0002       | (as genuine)  | × 1         |
//    | |depth − surface| > 0.15 (layered: plating, hollow) | × 1            | × 0.1         | × 1         |
//    The two × 0.0002 ratios are placeholders until the probe kill-test data exist; they are set so
//    one probe reading outweighs a gold-like density, as the spec requires.
//
// 4. Posterior: P(h) ∝ prior × L × probe ratios, summed per outcome. Decision:
//    stones declared → abstain (density is meaningless; probabilities.abstain = 1);
//    weight in air < 1.00 g → abstain (too_light);
//    2σ > gap between bands (D.low − 11.0) → abstain (uncertainty_wide);
//    otherwise the most probable outcome, unless it is not abstain and its probability < 0.90 →
//    abstain with the leading outcome and the runner-up in an uncertainty_wide reason.
//    confidence = probabilities[outcome].
import type { Declaration, Measurement, Outcome, PieceType, Reason, Verdict } from "@/lib/types";
import { computeDensity } from "../physics/density";
import { expectedDensityRange, karatRangeFromDensity } from "../physics/karat";

export const ENGINE_VERSION = "kasauti-engine@1.1.0"; // 1.1.0: zinc in the light alloy bound (published datasheets)
export const CONFIDENCE_THRESHOLD = 0.9;
export const MIN_WEIGHT_G = 1.0;
export const HOLLOW_PRONE: readonly PieceType[] = ["bangle", "chain", "earring", "pendant"];
export const BANDS = {
  lightHighGcm3: 6.5,
  baseHighGcm3: 11.0,
  karatToleranceGcm3: 0.1,
  aboveHighGcm3: 22.0,
  coreLowGcm3: 11.0,
  coreHighGcm3: 19.6,
} as const;
export const PRIORS = { light: 1, base: 1, between: 1, declared: 1, above: 1, core: 0.05 } as const;
export const PROBE_MODEL = {
  goldSurfaceLowIndex: 0.1,
  goldSurfaceHighIndex: 0.8,
  depthMismatchIndex: 0.15,
  lrGenuineIfSurfaceNotGold: 0.0002,
  lrGenuineIfFerromagnetic: 0.0002,
  lrSolidIfDepthMismatch: 0.1,
} as const;

/** The declared karat's density band (g/cm³): mixture-model range ± karatToleranceGcm3. */
export function declaredBand(karat: number): { low: number; high: number } {
  const r = expectedDensityRange(karat);
  return { low: r.low - BANDS.karatToleranceGcm3, high: r.high + BANDS.karatToleranceGcm3 };
}

// Complementary error function, Numerical Recipes erfcc: fractional error < 1.2e-7 everywhere,
// so far-tail masses stay accurate relative to each other.
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 +
        t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}
const upperTail = (x: number) => 0.5 * erfc(x / Math.SQRT2); // P(Z > x)

/** P(a ≤ X ≤ b) for X ~ Normal(mu, s), computed from the nearer tail. */
function bandMass(a: number, b: number, mu: number, s: number): number {
  const za = (a - mu) / s;
  const zb = (b - mu) / s;
  if (za >= 0) return upperTail(za) - upperTail(zb);
  if (zb <= 0) return upperTail(-zb) - upperTail(-za);
  return 1 - upperTail(-za) - upperTail(zb);
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

interface Hypothesis {
  low: number;
  high: number;
  prior: number;
  family: "genuine" | "fake";
  solid: boolean;
  outcome: Outcome;
}

export function decide(m: Measurement, d: Declaration): Verdict {
  const density = computeDensity(m);
  const probe = m.probe;
  const reasons: Reason[] = [];
  const add = (code: Reason["code"], weight: number, params?: Reason["params"]) =>
    reasons.push(params ? { code, params, weight } : { code, weight });

  const surfaceGold =
    !probe ||
    (probe.surfaceIndex >= PROBE_MODEL.goldSurfaceLowIndex && probe.surfaceIndex <= PROBE_MODEL.goldSurfaceHighIndex);
  const mismatch = !!probe && Math.abs(probe.depthIndex - probe.surfaceIndex) > PROBE_MODEL.depthMismatchIndex;
  if (probe) {
    const surfaceParams = {
      surfaceIndex: r2(probe.surfaceIndex),
      goldSurfaceLowIndex: PROBE_MODEL.goldSurfaceLowIndex,
      goldSurfaceHighIndex: PROBE_MODEL.goldSurfaceHighIndex,
    };
    if (surfaceGold) add("probe_surface_gold", 0.4, surfaceParams);
    else add("probe_surface_not_gold", 0.85, surfaceParams);
    if (mismatch) add("probe_depth_mismatch", 0.6, { surfaceIndex: r2(probe.surfaceIndex), depthIndex: r2(probe.depthIndex) });
    if (probe.ferromagnetic) add("probe_ferromagnetic", 0.9);
    if (probe.provenance === "simulated") add("probe_simulated", 0.2);
  }
  if (m.weightAir.provenance === "typed" || m.weightWater.provenance === "typed") add("weight_typed", 0.1);

  const finish = (outcome: Outcome, probabilities: Record<Outcome, number>, karatRange: Verdict["karatRange"]): Verdict => ({
    outcome,
    confidence: probabilities[outcome],
    probabilities,
    reasons: reasons.sort((a, b) => b.weight - a.weight),
    density,
    karatRange,
    declared: d,
    engineVersion: ENGINE_VERSION,
  });

  if (d.hasStones) {
    add("stones_declared", 1);
    return finish("abstain", { consistent: 0, plated: 0, hollow: 0, not_gold: 0, abstain: 1 }, null);
  }

  const band = declaredBand(d.karat);
  const prone = d.hollowPossible || HOLLOW_PRONE.includes(d.pieceType);
  const fakeLabel: Outcome = surfaceGold ? "plated" : "not_gold";
  const hyps: Hypothesis[] = [
    { low: 0, high: BANDS.lightHighGcm3, prior: PRIORS.light, family: prone ? "genuine" : "fake", solid: false, outcome: prone ? "hollow" : fakeLabel },
    { low: BANDS.lightHighGcm3, high: BANDS.baseHighGcm3, prior: PRIORS.base, family: "fake", solid: false, outcome: fakeLabel },
    { low: BANDS.baseHighGcm3, high: band.low, prior: PRIORS.between, family: "genuine", solid: false, outcome: prone ? "hollow" : "abstain" },
    { low: band.low, high: band.high, prior: PRIORS.declared, family: "genuine", solid: true, outcome: "consistent" },
    { low: band.high, high: BANDS.aboveHighGcm3, prior: PRIORS.above, family: "genuine", solid: true, outcome: "abstain" },
    { low: BANDS.coreLowGcm3, high: BANDS.coreHighGcm3, prior: PRIORS.core, family: "fake", solid: false, outcome: fakeLabel },
  ];
  const probeRatio = (h: Hypothesis) => {
    let f = 1;
    if (h.family === "genuine" && !surfaceGold) f *= PROBE_MODEL.lrGenuineIfSurfaceNotGold;
    if (h.family === "genuine" && probe?.ferromagnetic) f *= PROBE_MODEL.lrGenuineIfFerromagnetic;
    if (h.solid && mismatch) f *= PROBE_MODEL.lrSolidIfDepthMismatch;
    return f;
  };
  const odds = hyps.map(
    (h) => ((h.prior * bandMass(h.low, h.high, density.value, density.sigma)) / (h.high - h.low)) * probeRatio(h),
  );
  const total = odds.reduce((a, b) => a + b, 0);
  const probabilities: Record<Outcome, number> = { consistent: 0, plated: 0, hollow: 0, not_gold: 0, abstain: 0 };
  // total underflows to 0 only when every band is ~37σ from the reading: not a physical piece.
  if (total > 0) hyps.forEach((h, i) => (probabilities[h.outcome] += odds[i] / total));
  else probabilities.abstain = 1;

  const rho = density.value;
  add(
    rho < BANDS.lightHighGcm3
      ? "density_below_range"
      : rho < BANDS.baseHighGcm3
        ? "density_base_metal"
        : rho < band.low
          ? "density_between"
          : rho <= band.high
            ? "density_in_range"
            : "density_above_range",
    0.8,
    {
      densityGcm3: r2(rho),
      densityLowGcm3: r2(density.low),
      densityHighGcm3: r2(density.high),
      rangeLowGcm3: r2(band.low),
      rangeHighGcm3: r2(band.high),
      baseLowGcm3: BANDS.lightHighGcm3,
      baseHighGcm3: BANDS.baseHighGcm3,
      declaredKarat: d.karat,
    },
  );

  const ranked = (Object.entries(probabilities) as [Outcome, number][]).sort((a, b) => b[1] - a[1]);
  const [lead, runnerUp] = ranked;
  const gap = band.low - BANDS.baseHighGcm3;
  const uncertainty = {
    twoSigmaGcm3: r2(2 * density.sigma),
    gapGcm3: r2(gap),
    leadingOutcome: lead[0],
    leadingProbability: r3(lead[1]),
    runnerUpOutcome: runnerUp[0],
    runnerUpProbability: r3(runnerUp[1]),
    thresholdProbability: CONFIDENCE_THRESHOLD,
  };

  let outcome = lead[0];
  if (m.weightAir.value < MIN_WEIGHT_G) {
    add("too_light", 1, { weightAirG: m.weightAir.value, minWeightG: MIN_WEIGHT_G });
    outcome = "abstain";
  } else if (2 * density.sigma > gap) {
    add("uncertainty_wide", 1, uncertainty);
    outcome = "abstain";
  } else if (outcome !== "abstain" && lead[1] < CONFIDENCE_THRESHOLD) {
    add("uncertainty_wide", 0.95, uncertainty);
    outcome = "abstain";
  }
  if (outcome === "hollow" && d.hollowPossible) add("hollow_declared", 0.5);

  return finish(outcome, probabilities, karatRangeFromDensity(density.low, density.high));
}
