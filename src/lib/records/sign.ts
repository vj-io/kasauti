// ed25519 device signatures, server countersignatures and the version hash chain. Browser-safe:
// sha512 comes from @noble/hashes, so this works without WebCrypto (plain-http LAN dev included).
import * as ed from "@noble/ed25519";
import { sha512 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import type { RecordPayload, SignedRecord } from "@/lib/types";
import { canonical, sha256Hex } from "./canonical";

ed.hashes.sha512 = sha512;

/** Hex-encoded ed25519 key pair; privateKey is the 32-byte seed. */
export interface DeviceKey {
  privateKey: string;
  publicKey: string;
}

export interface RecordCheck {
  /** payloadHash matches the canonical payload and deviceSig verifies under devicePubKey. */
  device: boolean;
  /** Countersignature valid; null when the record has none or no server key was given. */
  server: boolean | null;
  /** Present only when a predecessor (or null for version 1) was passed. */
  chain?: boolean;
}

export function generateDeviceKey(): DeviceKey {
  const { secretKey, publicKey } = ed.keygen();
  return { privateKey: bytesToHex(secretKey), publicKey: bytesToHex(publicKey) };
}

export function publicKeyFromPrivate(privateKeyHex: string): string {
  return bytesToHex(ed.getPublicKey(hexToBytes(privateKeyHex)));
}

/** Device signature is over the 32 raw bytes of payloadHash = sha256(canonical(payload)). */
export function signRecord(payload: RecordPayload, privateKeyHex: string): SignedRecord {
  const payloadHash = sha256Hex(canonical(payload));
  const priv = hexToBytes(privateKeyHex);
  return {
    payload,
    payloadHash,
    deviceSig: bytesToHex(ed.sign(hexToBytes(payloadHash), priv)),
    devicePubKey: bytesToHex(ed.getPublicKey(priv)),
  };
}

/** What the server signs: canonical {deviceSig, payloadHash, serverSignedAt} as UTF-8. */
function serverMessage(rec: SignedRecord, at: string): Uint8Array {
  return utf8ToBytes(canonical({ deviceSig: rec.deviceSig, payloadHash: rec.payloadHash, serverSignedAt: at }));
}

export function countersign(rec: SignedRecord, serverPrivateKeyHex: string, at = new Date().toISOString()): SignedRecord {
  const serverSig = bytesToHex(ed.sign(serverMessage(rec, at), hexToBytes(serverPrivateKeyHex)));
  return { ...rec, serverSig, serverSignedAt: at };
}

function safeVerify(sigHex: string, msg: Uint8Array, pubHex: string): boolean {
  try {
    return ed.verify(hexToBytes(sigHex), msg, hexToBytes(pubHex));
  } catch {
    return false; // malformed hex or key
  }
}

/**
 * Checks one version. Pass `prev` (the stored version n-1, or null for version 1) to also check the
 * hash chain; to check a whole history: versions.map((v, i) => verifyRecord(v, pk, versions[i - 1] ?? null)).
 */
export function verifyRecord(rec: SignedRecord, serverPubKey?: string, prev?: SignedRecord | null): RecordCheck {
  let device = false;
  try {
    device = rec.payloadHash === sha256Hex(canonical(rec.payload)) && safeVerify(rec.deviceSig, hexToBytes(rec.payloadHash), rec.devicePubKey);
  } catch {
    device = false;
  }
  const server =
    serverPubKey && rec.serverSig && rec.serverSignedAt
      ? safeVerify(rec.serverSig, serverMessage(rec, rec.serverSignedAt), serverPubKey)
      : null;
  if (prev === undefined) return { device, server };
  const p = rec.payload;
  const chain =
    prev === null
      ? p.version === 1 && p.prevHash === null
      : p.recordId === prev.payload.recordId && p.version === prev.payload.version + 1 && p.prevHash === prev.payloadHash;
  return { device, server, chain };
}
