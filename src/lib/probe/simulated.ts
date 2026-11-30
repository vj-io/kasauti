// Deterministic probe simulator for demos and tests. Every reading is provenance "simulated".
//
// Model (index scale: see index.ts). A piece is an outer layer over a core:
//   surfaceIndex = outer.index
//   depthIndex   = fill × (OUTER_SHARE × outer.index + (1 − OUTER_SHARE) × core.index)
//   ferromagnetic = outer or core is ferromagnetic
// plus Gaussian noise (σ = NOISE) from a seeded PRNG.
//
// CAUTION, placeholder physics. Material indices are PURE-metal conductivities relative to copper
// (handbook %IACS / 100). Alloyed karat gold conducts far less than pure gold (alloying raises
// resistivity steeply; 22K jewellery alloys are estimated around 0.15–0.20 of copper, unverified),
// so a real 22K piece will likely read BELOW brass on a real probe. Replace MATERIALS with the
// kill-test coupon readings (firmware/README.md) before any simulated number is shown as typical.
import type { ProbeSource } from "./index";

interface Material {
  index: number;
  ferromagnetic: boolean;
}

export const MATERIALS = {
  gold: { index: 0.73, ferromagnetic: false }, // pure Au ≈ 73 % IACS
  brass: { index: 0.27, ferromagnetic: false }, // 70/30 brass ≈ 27–28 % IACS
  silver: { index: 1.05, ferromagnetic: false }, // pure Ag ≈ 105 % IACS
  // 90W-7Ni-3Fe heavy alloy: the Ni-Fe binder makes it (weakly) ferromagnetic; a W-Ni-Cu binder
  // would not be. Index is an estimate (pure W ≈ 31 % IACS; the binder lowers it).
  tungstenNiFe: { index: 0.14, ferromagnetic: true },
} as const satisfies Record<string, Material>;

/** Share of the low-frequency (depth) signal that comes from the outer layer. */
const OUTER_SHARE = 0.15;
const NOISE = 0.004;

const PROFILES = {
  genuine22: { outer: MATERIALS.gold, core: MATERIALS.gold, fill: 1 },
  genuine18: { outer: MATERIALS.gold, core: MATERIALS.gold, fill: 1 },
  plated_brass: { outer: MATERIALS.gold, core: MATERIALS.brass, fill: 1 },
  silver_core: { outer: MATERIALS.gold, core: MATERIALS.silver, fill: 1 },
  tungsten_core: { outer: MATERIALS.gold, core: MATERIALS.tungstenNiFe, fill: 1 },
  hollow22: { outer: MATERIALS.gold, core: MATERIALS.gold, fill: 0.55 }, // thin wall: less metal under the coil
} satisfies Record<string, { outer: Material; core: Material; fill: number }>;

export type ProbeProfile = keyof typeof PROFILES;
export const PROBE_PROFILES = Object.keys(PROFILES) as ProbeProfile[];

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
  const { outer, core, fill } = PROFILES[profile];
  const rand = prng(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  let calibratedAt = new Date().toISOString();
  return {
    kind: "simulated",
    async read() {
      const depth = fill * (OUTER_SHARE * outer.index + (1 - OUTER_SHARE) * core.index);
      return {
        surfaceIndex: round3(outer.index + NOISE * gauss()),
        depthIndex: round3(depth + NOISE * gauss()),
        ferromagnetic: outer.ferromagnetic || core.ferromagnetic,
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
