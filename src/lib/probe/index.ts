// Eddy-current probe sources: the real probe over Web Bluetooth (ble.ts) or a deterministic
// simulator (simulated.ts). Both return ProbeReading from src/lib/types.ts.
//
// Index scale (both sources, and the firmware in firmware/kasauti-probe): conductivity relative to
// the copper calibration coupon, ≈ %IACS / 100. Air = 0, copper = 1.0, brass ≈ 0.28, 22K ≈ 0.22,
// silver above 1. The firmware measures the LDC1614 frequency shift f − f_air on each channel and
// maps it to conductivity by piecewise-linear interpolation through the start-up coupons
// (air 0, brass 0.28, copper 1.0; linear beyond copper). The map is exact at the coupons only:
// between them, and for pieces smaller than the coil or at another lift-off, the index is
// approximate, so thresholds must come from kill-test readings (firmware/README.md).
//   surfaceIndex: high-frequency channel (thin skin depth, sees the outer layer).
//   depthIndex:   low-frequency channel (deeper skin depth, sees the core).
// A ferromagnetic target pulls f DOWN, below air, on the low-frequency channel: the firmware
// reports that as f = 1 and clamps the index at 0.
import type { ProbeReading } from "@/lib/types";

export interface ProbeSource {
  kind: "ble" | "simulated";
  /** One reading: the median of a short burst (BLE) or one simulated draw. */
  read(): Promise<ProbeReading>;
  /** Re-runs coupon calibration (air, brass, copper). */
  calibrate(): Promise<void>;
  disconnect(): void;
}

export { PROBE_PROFILES, PROFILE_VALUES, simulatedProbe, type ProbeProfile } from "./simulated";
export { connectBleProbe, isBleAvailable, PROBE_UUIDS } from "./ble";
