// Deterministic probe simulator for demos and tests. Every reading is provenance "simulated".
//
// Index scale: conductivity relative to the copper calibration coupon, ≈ %IACS / 100 (index.ts).
// Each profile is the reading a real probe should give, plus seeded Gaussian noise (σ = NOISE,
// kept small: the engine calls a surface below 0.10 not gold-like). Values are physics estimates,
// not measurements; the kill test (firmware/README.md) replaces them.
import type { ProbeSource } from "./index";

const NOISE = 0.005;

export const PROFILE_VALUES = {
  // 22K alloy: alloying cuts gold's 73 % IACS to roughly a fifth of copper.
  genuine22: { surface: 0.22, depth: 0.22, ferromagnetic: false },
  genuine18: { surface: 0.15, depth: 0.15, ferromagnetic: false },
  // Thin wall: less metal under the low-frequency field, so depth drops; surface is the same alloy.
  // depth 0.04, not the 0.08 first specified: 0.22 − 0.08 = 0.14 would never cross the engine's
  // 0.15 depth-mismatch threshold; 0.18 clears it by more than 4 noise σ.
  hollow22: { surface: 0.22, depth: 0.04, ferromagnetic: false },
  // Electroplate (≈ 1 µm) is far thinner than either skin depth, so both channels see brass
  // (≈ 28 % IACS). The probe cannot see this fake; density catches it.
  plated_brass: { surface: 0.28, depth: 0.28, ferromagnetic: false },
  // Gold-plated silver: silver conducts better than copper; the gold layer pulls the surface down.
  silver_core: { surface: 0.7, depth: 0.92, ferromagnetic: false },
  // 90W-7Ni-3Fe heavy-alloy core: low conductivity, and the Ni-Fe binder is ferromagnetic
  // (a W-Ni-Cu binder would not be).
  tungsten_core: { surface: 0.22, depth: 0.12, ferromagnetic: true },
} as const;

export type ProbeProfile = keyof typeof PROFILE_VALUES;
export const PROBE_PROFILES = Object.keys(PROFILE_VALUES) as ProbeProfile[];

/** mulberry32: tiny seeded PRNG, uniform in [0, 1). */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

export function simulatedProbe(profile: ProbeProfile, seed = 1): ProbeSource {
  const { surface, depth, ferromagnetic } = PROFILE_VALUES[profile];
  const rand = prng(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  let calibratedAt = new Date().toISOString();
  return {
    kind: "simulated",
    async read() {
      return {
        surfaceIndex: round3(surface + NOISE * gauss()),
        depthIndex: round3(depth + NOISE * gauss()),
        ferromagnetic,
        provenance: "simulated",
        calibratedAt,
        deviceId: `simulated:${profile}`,
      };
    },
    async calibrate() {
      calibratedAt = new Date().toISOString();
    },
    disconnect() {},
  };
}
