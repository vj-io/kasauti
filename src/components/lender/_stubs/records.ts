// STUB for W3 (@/lib/records/sign → verifyRecord, @/lib/records/crypto → decryptPhoto, keyFromB64url).
// Same names and shapes as docs/ARCHITECTURE.md §3 W3; real crypto so the record page can be exercised.
// Assumed scheme (W3 decides the real one): payloadHash = sha256(canonical JSON); deviceSig signs the
// payloadHash hex string; serverSig signs payloadHash + deviceSig. Delete at integration.
import * as ed from "@noble/ed25519";
import type { SignedRecord } from "@/lib/types";

const enc = new TextEncoder();
const hex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (b) => parseInt(b, 16));
const toHex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v);
}

export async function verifyRecord(rec: SignedRecord, serverPubKey?: string): Promise<{ device: boolean; server: boolean | null }> {
  const hash = toHex(await crypto.subtle.digest("SHA-256", enc.encode(canonical(rec.payload))));
  const device = hash === rec.payloadHash && (await ed.verifyAsync(hex(rec.deviceSig), enc.encode(rec.payloadHash), hex(rec.devicePubKey)));
  const server =
    rec.serverSig && serverPubKey
      ? await ed.verifyAsync(hex(rec.serverSig), enc.encode(rec.payloadHash + rec.deviceSig), hex(serverPubKey))
      : null;
  return { device, server };
}

export async function keyFromB64url(s: string): Promise<CryptoKey> {
  const raw = Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
}

export async function decryptPhoto(key: CryptoKey, box: { iv: Uint8Array; ciphertext: Uint8Array }): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: box.iv as BufferSource }, key, box.ciphertext as BufferSource));
}
