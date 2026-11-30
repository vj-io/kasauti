// The one seam between the jeweller UI and other workers' modules.
// Integration: point each import below at the real path (shown on the right), delete _stubs/,
// and check the three adapters at the bottom against the real return shapes.
import { t as baseT } from "@/lib/i18n";
import type { Locale, RecordPayload, SignedRecord } from "@/lib/types";
import { fallbackEn } from "./_stubs/i18n"; // integration: delete with the wrapper below
import { generateDeviceKey, signRecord } from "./_stubs/sign"; // @/lib/records/sign
import { encryptPhoto } from "./_stubs/crypto"; // @/lib/records/crypto

export { decide, ENGINE_VERSION } from "./_stubs/verdict"; // @/lib/verdict/fuse
export { valuate } from "./_stubs/valuation"; // @/lib/valuation
export { assessQuality } from "./_stubs/quality"; // @/lib/fingerprint/quality
export { fingerprintClient } from "./_stubs/fingerprint"; // @/lib/fingerprint/client
export { newRecordKey, keyToB64url } from "./_stubs/crypto"; // @/lib/records/crypto
export { sha256Hex } from "./_stubs/canonical"; // @/lib/records/canonical
export { speak } from "./_stubs/voice"; // @/lib/voice
export { connectBleProbe, simulatedProbe, PROBE_PROFILES, type ProbeProfile, type ProbeSource } from "./_stubs/probe"; // @/lib/probe

/** i18n `t` with an English fallback while W4's dictionaries are empty. Integration: `export { t } from "@/lib/i18n"`. */
export function t(locale: Locale, key: string, params?: Record<string, string | number>): string {
  const s = baseT(locale, key, params);
  if (s !== key || !(key in fallbackEn)) return s;
  let f = fallbackEn[key];
  if (params) for (const [k, v] of Object.entries(params)) f = f.replaceAll(`{${k}}`, String(v));
  return f;
}

// Adapters: the contract names these functions but not every return shape.

/** New device key: what to keep in IndexedDB, and the public key (hex) for POST /api/operators. */
export async function newDeviceKey(): Promise<{ stored: unknown; publicKeyHex: string }> {
  const k = await generateDeviceKey();
  return { stored: k, publicKeyHex: k.publicKey };
}

export async function signWithStoredKey(payload: RecordPayload, stored: unknown): Promise<SignedRecord> {
  return signRecord(payload, (stored as { privateKey: string }).privateKey);
}

/** Encrypts one photo; iv as base64url, which is what the x-iv header carries. */
export async function encryptForUpload(key: CryptoKey, bytes: Uint8Array): Promise<{ iv: string; ciphertext: Uint8Array }> {
  const { iv, ciphertext } = await encryptPhoto(key, bytes);
  return { iv: btoa(String.fromCharCode(...iv)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), ciphertext };
}
