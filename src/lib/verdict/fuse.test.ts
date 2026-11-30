import { describe, expect, it } from "vitest";
import type { Declaration, Measurement, Outcome, PieceType, ProbeReading, Provenance, Verdict } from "@/lib/types";
import { waterDensity } from "../physics/density";
import { CONFIDENCE_THRESHOLD, decide, ENGINE_VERSION } from "./fuse";

const at = "2026-12-01T00:00:00Z";

/** A weighing of a piece of true density rho, as a 0.01 g scale would show it, water at 25 °C. */
function weigh(
  rho: number,
  wa: number,
  opts: { probe?: ProbeReading; weightProv?: Provenance; tempProv?: Provenance } = {},
): Measurement {
  const ww = Math.round((wa - (wa / rho) * waterDensity(25)) * 100) / 100;
  const p = opts.weightProv ?? "read";
  return {
    weightAir: { value: wa, unit: "g", provenance: p, at },
    weightWater: { value: ww, unit: "g", provenance: p, at },
    waterTempC: { value: 25, unit: "degC", provenance: opts.tempProv ?? "measured", at },
    probe: opts.probe,
    scaleResolutionG: 0.01,
  };
}
const decl = (over: Partial<Declaration> = {}): Declaration => ({
  karat: 22,
  pieceType: "ring",
  hollowPossible: false,
  hasStones: false,
  ...over,
});
const probe = (surface: number, depth: number, ferro: boolean, prov: "measured" | "simulated" = "measured"): ProbeReading => ({
  surfaceIndex: surface,
  depthIndex: depth,
  ferromagnetic: ferro,
  provenance: prov,
  calibratedAt: at,
});
const codes = (v: Verdict) => v.reasons.map((r) => r.code);
const reason = (v: Verdict, code: string) => v.reasons.find((r) => r.code === code);
const FAKE: Outcome[] = ["plated", "not_gold"];

describe("decide: invariants", () => {
  const v = decide(weigh(17.8, 10), decl());
  it("stamps the engine version", () => expect(v.engineVersion).toBe(ENGINE_VERSION));
  it("probabilities cover every outcome and sum to 1", () => {
    expect(Object.keys(v.probabilities).sort()).toEqual(["abstain", "consistent", "hollow", "not_gold", "plated"]);
    expect(Object.values(v.probabilities).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  });
  it("confidence is the probability of the chosen outcome", () => expect(v.confidence).toBe(v.probabilities[v.outcome]));
  it("reasons are ordered by weight, most important first", () => {
    const w = v.reasons.map((r) => r.weight);
    expect(w).toEqual([...w].sort((a, b) => b - a));
  });
  it("every numeric reason param names its unit in the key", () => {
    const all = [
      v,
      decide(weigh(14, 10), decl({ pieceType: "bangle" })),
      decide(weigh(17.8, 2.5), decl()),
      decide(weigh(17.8, 0.9), decl()),
      decide(weigh(8.55, 6, { probe: probe(0.9, 0.9, true, "simulated"), weightProv: "typed" }), decl()),
    ];
    for (const r of all.flatMap((x) => x.reasons))
      for (const [k, val] of Object.entries(r.params ?? {}))
        if (typeof val === "number") expect(k).toMatch(/(Gcm3|G|Karat|Index|Probability)$/);
  });
});

describe("decide: required behaviour (ARCHITECTURE §3 W1)", () => {
  it("density inside the declared karat band → consistent with confidence ≥ 0.90", () => {
    const v = decide(weigh(17.8, 10), decl());
    expect(v.outcome).toBe("consistent");
    expect(v.confidence).toBeGreaterThanOrEqual(CONFIDENCE_THRESHOLD);
    expect(v.reasons[0].code).toBe("density_in_range");
    expect(v.reasons[0].params).toMatchObject({ densityGcm3: 17.8, declaredKarat: 22 });
    expect(v.karatRange).not.toBeNull();
  });

  it("18K declared, 18K density → consistent", () => {
    expect(decide(weigh(15.5, 6), decl({ karat: 18 })).outcome).toBe("consistent");
  });

  it("stones declared → abstain (stones_declared), no karat range", () => {
    const v = decide(weigh(17.8, 10), decl({ hasStones: true }));
    expect(v.outcome).toBe("abstain");
    expect(v.reasons[0].code).toBe("stones_declared");
    expect(v.karatRange).toBeNull();
    expect(v.probabilities.abstain).toBe(1);
  });

  it("weight in air below 1.00 g → abstain (too_light)", () => {
    const v = decide(weigh(17.8, 0.9), decl());
    expect(v.outcome).toBe("abstain");
    expect(v.reasons[0].code).toBe("too_light");
    expect(v.reasons[0].params).toMatchObject({ weightAirG: 0.9, minWeightG: 1 });
  });

  it("2σ wider than the gap between base-metal and declared bands → abstain (uncertainty_wide)", () => {
    const m = weigh(17.8, 1.2);
    m.weightWater.value = 1.19; // a misread: 0.01 g of buoyancy
    const v = decide(m, decl());
    expect(v.outcome).toBe("abstain");
    expect(v.reasons[0].code).toBe("uncertainty_wide");
    const p = v.reasons[0].params!;
    expect(p.twoSigmaGcm3 as number).toBeGreaterThan(p.gapGcm3 as number);
  });

  it("base-metal density, no probe → plated", () => {
    const v = decide(weigh(8.55, 6), decl());
    expect(v.outcome).toBe("plated");
    expect(v.confidence).toBeGreaterThanOrEqual(CONFIDENCE_THRESHOLD);
    expect(codes(v)).toContain("density_base_metal");
    expect(v.karatRange).toBeNull();
  });

  it("base-metal density (gold-plated silver), probe surface gold-like → plated", () => {
    const v = decide(weigh(10.36, 8, { probe: probe(0.3, 0.3, false) }), decl());
    expect(v.outcome).toBe("plated");
    expect(codes(v)).toContain("probe_surface_gold");
  });

  it("base-metal density, probe surface not gold → not_gold", () => {
    const v = decide(weigh(8.9, 8, { probe: probe(0.95, 0.95, false) }), decl());
    expect(v.outcome).toBe("not_gold");
    expect(codes(v)).toContain("probe_surface_not_gold");
  });

  it("gold density but probe surface not gold → plated/not_gold, not consistent", () => {
    const v = decide(weigh(17.8, 10, { probe: probe(0.9, 0.9, false) }), decl());
    expect(FAKE).toContain(v.outcome);
    expect(v.confidence).toBeGreaterThanOrEqual(CONFIDENCE_THRESHOLD);
    expect(codes(v)).toContain("probe_surface_not_gold");
  });

  it("gold density with a gold-like probe surface stays consistent", () => {
    expect(decide(weigh(17.8, 10, { probe: probe(0.22, 0.22, false) }), decl()).outcome).toBe("consistent");
  });

  it("between base-metal and declared band, hollow declared → hollow (hollow_declared)", () => {
    const v = decide(weigh(14, 10), decl({ hollowPossible: true }));
    expect(v.outcome).toBe("hollow");
    expect(codes(v)).toEqual(expect.arrayContaining(["density_between", "hollow_declared"]));
  });

  it.each(["bangle", "chain", "earring", "pendant"] as PieceType[])(
    "between bands, piece type %s (hollow not declared) → hollow",
    (pieceType) => {
      const v = decide(weigh(14, 20), decl({ pieceType }));
      expect(v.outcome).toBe("hollow");
      expect(codes(v)).not.toContain("hollow_declared");
    },
  );

  it.each(["ring", "coin", "bar", "other"] as PieceType[])(
    "between bands, solid piece type %s not declared hollow → abstain",
    (pieceType) => {
      const v = decide(weigh(14, 20), decl({ pieceType }));
      expect(v.outcome).toBe("abstain");
      expect(codes(v)).toContain("density_between");
    },
  );

  it("ferromagnetic probe pushes a gold-density piece to plated (tungsten-alloy core)", () => {
    const v = decide(weigh(17.9, 12, { probe: probe(0.22, 0.14, true) }), decl());
    expect(v.outcome).toBe("plated");
    expect(v.confidence).toBeGreaterThanOrEqual(CONFIDENCE_THRESHOLD);
    expect(v.reasons[0].code).toBe("probe_ferromagnetic");
  });

  it("ferromagnetic probe with a non-gold surface → not_gold", () => {
    expect(decide(weigh(17.9, 12, { probe: probe(0.03, 0.03, true) }), decl()).outcome).toBe("not_gold");
  });

  it("ferromagnetic probe overrides a hollow-looking density too", () => {
    expect(FAKE).toContain(decide(weigh(14, 20, { probe: probe(0.22, 0.1, true) }), decl({ pieceType: "bangle" })).outcome);
  });

  it("leading outcome below 0.90 → abstain, with the leading outcome and runner-up in reasons", () => {
    const v = decide(weigh(17.8, 2.5), decl());
    expect(v.outcome).toBe("abstain");
    const r = reason(v, "uncertainty_wide")!;
    expect(r.params).toMatchObject({ leadingOutcome: "consistent", thresholdProbability: 0.9 });
    expect(r.params!.leadingProbability as number).toBeLessThan(0.9);
    expect(r.params!.runnerUpOutcome).not.toBe("consistent");
    expect(typeof r.params!.runnerUpProbability).toBe("number");
  });

  it("density above the declared band → abstain (density_above_range)", () => {
    const v = decide(weigh(19.0, 10), decl());
    expect(v.outcome).toBe("abstain");
    expect(codes(v)).toContain("density_above_range");
  });

  it("depth reading unlike the surface (layered piece) lowers trust in a solid alloy", () => {
    const plain = decide(weigh(17.8, 10, { probe: probe(0.22, 0.22, false) }), decl());
    const layered = decide(weigh(17.8, 10, { probe: probe(0.22, 0.6, false) }), decl());
    expect(codes(layered)).toContain("probe_depth_mismatch");
    expect(layered.probabilities.consistent).toBeLessThan(plain.probabilities.consistent);
  });

  it("2σ just over the gap abstains even where the model alone would answer: 1.2 g brass, 14K declared, 0.05 g scale", () => {
    const m = { ...weigh(8.55, 1.2), scaleResolutionG: 0.05 };
    const v = decide(m, decl({ karat: 14 }));
    const gap = v.reasons.find((r) => r.code === "uncertainty_wide")?.params?.gapGcm3 as number;
    // positive controls: σ < gap < 2σ, and without the gate the model would say plated at ≥ 0.90
    expect(v.density.sigma).toBeLessThan(gap);
    expect(2 * v.density.sigma).toBeGreaterThan(gap);
    expect(v.probabilities.plated).toBeGreaterThanOrEqual(CONFIDENCE_THRESHOLD);
    expect(v.outcome).toBe("abstain");
    expect(v.reasons[0].code).toBe("uncertainty_wide");
  });

  it("density below every base metal → hollow (filled) for a hollow-prone piece, plated for a solid one", () => {
    expect(decide(weigh(5, 20), decl({ pieceType: "bangle" })).outcome).toBe("hollow");
    const ring = decide(weigh(5, 20), decl());
    expect(ring.outcome).toBe("plated");
    expect(codes(ring)).toContain("density_below_range");
  });

  it("an impossible density (a misread far above platinum) → abstain with all mass on abstain", () => {
    const m = weigh(30, 20);
    const v = decide(m, decl());
    expect(v.density.value).toBeGreaterThan(30);
    expect(v.outcome).toBe("abstain");
    expect(v.probabilities.abstain).toBe(1);
    expect(codes(v)).toContain("density_above_range");
  });

  it("far-tail band masses stay positive (no cancellation to zero or below)", () => {
    const platinum = decide(weigh(21.45, 10), decl()); // dense-core band ends ~14σ below the reading
    const brass = decide(weigh(8.55, 1.5), decl()); // between band ~11σ above the reading
    expect(platinum.probabilities.plated).toBeGreaterThan(0);
    expect(brass.probabilities.abstain).toBeGreaterThan(0);
    for (const v of [platinum, brass]) for (const p of Object.values(v.probabilities)) expect(p).toBeGreaterThanOrEqual(0);
  });

  it("simulated probe adds probe_simulated", () => {
    expect(codes(decide(weigh(17.8, 10, { probe: probe(0.22, 0.22, false, "simulated") }), decl()))).toContain("probe_simulated");
    expect(codes(decide(weigh(17.8, 10, { probe: probe(0.22, 0.22, false) }), decl()))).not.toContain("probe_simulated");
  });

  it("typed weights add weight_typed", () => {
    expect(codes(decide(weigh(17.8, 10, { weightProv: "typed" }), decl()))).toContain("weight_typed");
    expect(codes(decide(weigh(17.8, 10, { weightProv: "read+typed" }), decl()))).not.toContain("weight_typed");
  });
});
