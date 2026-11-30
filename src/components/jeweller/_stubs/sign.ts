/* eslint-disable @typescript-eslint/no-unused-vars -- stub keeps the real signature */
// [stub] stands in for @/lib/records/sign (W3). Does NOT sign: deviceSig is a marker string.
import type { RecordPayload, SignedRecord } from "@/lib/types";
import { sha256Hex } from "./canonical";

const hex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");

export function generateDeviceKey(): { privateKey: string; publicKey: string } {
  return { privateKey: hex(32), publicKey: "stub" + hex(30) };
}

export function signRecord(payload: RecordPayload, _privKey: string): SignedRecord {
  return { payload, payloadHash: sha256Hex(JSON.stringify(payload)), deviceSig: "[stub] unsigned", devicePubKey: "[stub]" };
}
