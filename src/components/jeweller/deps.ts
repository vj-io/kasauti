// The one seam between the jeweller UI and the shared modules.
import { generateDeviceKey, signRecord, type DeviceKey } from "@/lib/records/sign";
import type { RecordPayload, SignedRecord } from "@/lib/types";

export { t } from "@/lib/i18n";
export { reasonText } from "@/lib/i18n/reasons";
export { assessQuality } from "@/lib/fingerprint/quality";
export { fingerprintClient } from "@/lib/fingerprint/client";
export { encryptPhoto, keyToB64url, newRecordKey } from "@/lib/records/crypto";
export { sha256Hex } from "@/lib/records/canonical";
export { speak } from "@/lib/voice";
export { connectBleProbe, isBleAvailable, PROBE_PROFILES, simulatedProbe, type ProbeProfile, type ProbeSource } from "@/lib/probe";

/** New device key: what to keep in IndexedDB, and the public key (hex) for POST /api/operators. */
export function newDeviceKey(): { stored: DeviceKey; publicKeyHex: string } {
  const k = generateDeviceKey();
  return { stored: k, publicKeyHex: k.publicKey };
}

export function signWithStoredKey(payload: RecordPayload, stored: unknown): SignedRecord {
  return signRecord(payload, (stored as DeviceKey).privateKey);
}
