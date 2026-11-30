// Sample record payloads for tests (not imported by app code).
import type { RecordPayload } from "@/lib/types";

const at = "2026-12-01T10:00:00.000Z";

export function samplePayload(over: Partial<RecordPayload> = {}): RecordPayload {
  return {
    recordId: "rec_test_0001",
    version: 1,
    prevHash: null,
    createdAt: at,
    shop: { orgId: "org_demo_kundanvi", name: "Kundanvi Jewels (demo)", operatorName: "Asha" },
    declaration: { karat: 22, pieceType: "bangle", hollowPossible: false, hasStones: false },
    measurement: {
      weightAir: { value: 12.34, unit: "g", provenance: "read+typed", at },
      weightWater: { value: 11.65, unit: "g", provenance: "typed", at },
      waterTempC: { value: 25, unit: "degC", provenance: "assumed", at },
      scaleResolutionG: 0.01,
    },
    verdict: {
      outcome: "consistent",
      confidence: 0.95,
      probabilities: { consistent: 0.95, plated: 0.02, hollow: 0.01, not_gold: 0.01, abstain: 0.01 },
      reasons: [{ code: "density_in_range", params: { densityGcm3: 17.85 }, weight: 0.9 }],
      density: { value: 17.85, low: 17.5, high: 18.2, sigma: 0.17, waterDensity: 0.99705 },
      karatRange: { low: 21, high: 22.5 },
      declared: { karat: 22, pieceType: "bangle", hollowPossible: false, hasStones: false },
      engineVersion: "test",
    },
    fingerprint: { algo: "orb-v1", width: 640, height: 480, keypoints: 2, data: "AAAA", meanLab: [70, 5, 30] },
    photos: [{ id: "ph_test_0001", kind: "closeup", sha256: "0".repeat(64) }],
    consent: { at, method: "tap", locale: "hi", registry: true },
    ...over,
  };
}
