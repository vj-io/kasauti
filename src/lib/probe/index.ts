// Eddy-current probe sources: the real probe over Web Bluetooth (ble.ts) or a deterministic
// simulator (simulated.ts). Both return ProbeReading from src/lib/types.ts.
//
// Index scale (both sources, and the firmware in firmware/kasauti-probe):
//   index = (f_piece − f_air) / (f_copper − f_air)
// where f is the LDC1614 sensor frequency on one channel, f_air is read with nothing near the coil
// and f_copper on the copper coupon at start-up calibration. Air = 0, copper = 1.0. A better
// conductor than copper (silver) reads above 1. A ferromagnetic target pulls f DOWN, below air, on
// the low-frequency channel; the firmware reports that as f = 1 and clamps the index at 0.
//   surfaceIndex: high-frequency channel (thin skin depth, sees the outer layer).
//   depthIndex:   low-frequency channel (deeper skin depth, sees the core).
// The index is a normalised eddy-current response, not %IACS: it is monotonic in conductivity at
// a fixed lift-off, but not linear, and it depends on piece size and shape. Thresholds must come
// from coupon and kill-test readings (firmware/README.md), never from handbook conductivities.
import type { ProbeReading } from "@/lib/types";

export interface ProbeSource {
  kind: "ble" | "simulated";
  /** One reading: the median of a short burst (BLE) or one simulated draw. */
  read(): Promise<ProbeReading>;
  /** Re-runs coupon calibration (air, then copper). */
  calibrate(): Promise<void>;
  disconnect(): void;
}

export { MATERIALS, PROBE_PROFILES, simulatedProbe, type ProbeProfile } from "./simulated";
export { connectBleProbe, isBleAvailable, PROBE_UUIDS } from "./ble";
