import { describe, expect, it } from "vitest";
import { b64urlToBytes, bytesToB64url, decryptPhoto, encryptPhoto, keyFromB64url, keyToB64url, newRecordKey } from "./crypto";

describe("base64url", () => {
  it("round-trips every byte value without padding or +/", () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    const s = bytesToB64url(bytes);
    expect(s).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(b64urlToBytes(s)).toEqual(bytes);
    expect(bytesToB64url(new Uint8Array([0xfb, 0xff]))).toBe("-_8");
  });

  it("rejects characters outside the alphabet", () => {
    expect(() => b64urlToBytes("ab+c")).toThrow();
  });
});

describe("photo encryption", () => {
  const photo = new TextEncoder().encode("jpeg bytes go here ".repeat(100));

  it("encrypts with a fresh 12-byte iv and decrypts back", async () => {
    const key = await newRecordKey();
    const a = await encryptPhoto(key, photo);
    const b = await encryptPhoto(key, photo);
    expect(b64urlToBytes(a.iv)).toHaveLength(12);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).toHaveLength(photo.length + 16); // GCM tag
    expect(await decryptPhoto(key, a)).toEqual(photo);
  });

  it("key survives export to the #k= fragment form", async () => {
    const key = await newRecordKey();
    const k = await keyToB64url(key);
    expect(b64urlToBytes(k)).toHaveLength(32); // AES-256
    const enc = await encryptPhoto(key, photo);
    expect(await decryptPhoto(await keyFromB64url(k), enc)).toEqual(photo);
  });

  it("rejects a wrong key or a flipped ciphertext bit", async () => {
    const enc = await encryptPhoto(await newRecordKey(), photo);
    await expect(decryptPhoto(await newRecordKey(), enc)).rejects.toThrow();
    const key = await newRecordKey();
    const enc2 = await encryptPhoto(key, photo);
    const bad = enc2.ciphertext.slice();
    bad[5] ^= 1;
    await expect(decryptPhoto(key, { iv: enc2.iv, ciphertext: bad })).rejects.toThrow();
  });
});
