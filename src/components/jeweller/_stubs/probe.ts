// [stub] stands in for @/lib/probe (W4). Simulated readings are fixed per profile; Bluetooth always fails.
import type { ProbeReading } from "@/lib/types";

export const PROBE_PROFILES = ["genuine22", "genuine18", "plated_brass", "silver_core", "tungsten_core", "hollow22"] as const;
export type ProbeProfile = (typeof PROBE_PROFILES)[number];

export interface ProbeSource {
  kind: "ble" | "simulated";
  read(): Promise<ProbeReading>;
}

const FIXED: Record<ProbeProfile, [number, number, boolean]> = {
  genuine22: [0.12, 0.12, false],
  genuine18: [0.1, 0.1, false],
  plated_brass: [0.12, 0.27, false],
  silver_core: [0.12, 0.95, false],
  tungsten_core: [0.12, 0.08, true],
  hollow22: [0.12, 0.06, false],
};

export function simulatedProbe(profile: ProbeProfile): ProbeSource {
  return {
    kind: "simulated",
    async read() {
      const [surfaceIndex, depthIndex, ferromagnetic] = FIXED[profile];
      return { surfaceIndex, depthIndex, ferromagnetic, provenance: "simulated", calibratedAt: new Date().toISOString(), deviceId: "[stub]" };
    },
  };
}

export async function connectBleProbe(): Promise<ProbeSource> {
  throw new Error("[stub] Bluetooth probe client not available");
}
