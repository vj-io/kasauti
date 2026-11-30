// AES-GCM-256 photo encryption with WebCrypto (browser secure contexts and Node 20+).
// The record key never reaches the server: it travels only in the share link's #k= fragment.

export interface EncryptedPhoto {
  iv: string; // base64url, 12 bytes; sent as the x-iv header
  ciphertext: Uint8Array; // includes the 16-byte GCM tag
}

const AES = { name: "AES-GCM", length: 256 } as const;

export function bytesToB64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("not base64url");
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function newRecordKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(AES, true, ["encrypt", "decrypt"]);
}

export async function keyToB64url(key: CryptoKey): Promise<string> {
  return bytesToB64url(new Uint8Array(await crypto.subtle.exportKey("raw", key)));
}

export function keyFromB64url(s: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", b64urlToBytes(s), AES, true, ["encrypt", "decrypt"]);
}

export async function encryptPhoto(key: CryptoKey, bytes: Uint8Array): Promise<EncryptedPhoto> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, Uint8Array.from(bytes)));
  return { iv: bytesToB64url(iv), ciphertext };
}

/** Throws (OperationError) on a wrong key or tampered ciphertext. */
export async function decryptPhoto(key: CryptoKey, enc: EncryptedPhoto): Promise<Uint8Array> {
  const data = Uint8Array.from(enc.ciphertext);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64urlToBytes(enc.iv) }, key, data));
}
