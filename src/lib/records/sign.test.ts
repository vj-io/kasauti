import { describe, expect, it } from "vitest";
import { canonical, sha256Hex } from "./canonical";
import { countersign, generateDeviceKey, publicKeyFromPrivate, signRecord, verifyRecord } from "./sign";
import { samplePayload } from "./test-fixtures";

const device = generateDeviceKey();
const server = generateDeviceKey();

describe("generateDeviceKey", () => {
  it("returns 32-byte hex keys whose public half derives from the private half", () => {
    expect(device.privateKey).toMatch(/^[0-9a-f]{64}$/);
    expect(device.publicKey).toMatch(/^[0-9a-f]{64}$/);
    expect(publicKeyFromPrivate(device.privateKey)).toBe(device.publicKey);
    expect(generateDeviceKey().privateKey).not.toBe(device.privateKey);
  });
});

describe("signRecord / verifyRecord", () => {
  const rec = signRecord(samplePayload(), device.privateKey);

  it("hashes the canonical payload and signs with the device key", () => {
    expect(rec.payloadHash).toBe(sha256Hex(canonical(rec.payload)));
    expect(rec.devicePubKey).toBe(device.publicKey);
    expect(verifyRecord(rec)).toEqual({ device: true, server: null });
  });

  it("survives a JSON round trip", () => {
    expect(verifyRecord(JSON.parse(JSON.stringify(rec))).device).toBe(true);
  });

  it("fails when any payload byte is tampered", () => {
    const json = canonical(rec.payload);
    let checked = 0;
    // Flip each digit of every number in turn; each must break the device signature.
    for (let i = 0; i < json.length; i++) {
      if (!/[0-9]/.test(json[i])) continue;
      const tampered = json.slice(0, i) + ((Number(json[i]) + 1) % 10) + json.slice(i + 1);
      let payload: unknown;
      try {
        payload = JSON.parse(tampered);
      } catch {
        continue;
      }
      if (canonical(payload) === json) continue; // e.g. "1.0" vs "1"; not a real change
      expect(verifyRecord({ ...rec, payload: payload as typeof rec.payload }).device).toBe(false);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it("fails on a swapped key, a forged hash or junk hex", () => {
    const other = generateDeviceKey();
    expect(verifyRecord({ ...rec, devicePubKey: other.publicKey }).device).toBe(false);
    const p2 = samplePayload({ note: "edited" });
    expect(verifyRecord({ ...rec, payload: p2, payloadHash: sha256Hex(canonical(p2)) }).device).toBe(false);
    expect(verifyRecord({ ...rec, deviceSig: "zz" }).device).toBe(false);
  });
});

describe("countersign", () => {
  const rec = countersign(signRecord(samplePayload(), device.privateKey), server.privateKey, "2026-12-01T10:05:00.000Z");

  it("adds a server signature that verifies with the server public key", () => {
    expect(rec.serverSignedAt).toBe("2026-12-01T10:05:00.000Z");
    expect(verifyRecord(rec, server.publicKey)).toEqual({ device: true, server: true });
  });

  it("server check fails for another key, a moved timestamp or a swapped device signature", () => {
    expect(verifyRecord(rec, device.publicKey).server).toBe(false);
    expect(verifyRecord({ ...rec, serverSignedAt: "2026-12-02T10:05:00.000Z" }, server.publicKey).server).toBe(false);
    const resigned = signRecord(samplePayload({ note: "x" }), device.privateKey);
    expect(verifyRecord({ ...rec, deviceSig: resigned.deviceSig }, server.publicKey).server).toBe(false);
  });

  it("server is null when there is no countersignature or no key to check it with", () => {
    expect(verifyRecord(signRecord(samplePayload(), device.privateKey), server.publicKey).server).toBeNull();
    expect(verifyRecord(rec).server).toBeNull();
  });
});

describe("hash chain", () => {
  const v1 = signRecord(samplePayload(), device.privateKey);
  const v2 = signRecord(samplePayload({ version: 2, prevHash: v1.payloadHash, note: "re-weighed" }), device.privateKey);

  it("version 1 chains to nothing; version n to version n-1's hash", () => {
    expect(verifyRecord(v1, undefined, null).chain).toBe(true);
    expect(verifyRecord(v2, undefined, v1).chain).toBe(true);
  });

  it("breaks on a wrong prevHash, a skipped version, another record or a v1 with a prevHash", () => {
    const bad = signRecord(samplePayload({ version: 2, prevHash: "ab".repeat(32) }), device.privateKey);
    expect(verifyRecord(bad, undefined, v1).chain).toBe(false);
    const v3 = signRecord(samplePayload({ version: 3, prevHash: v1.payloadHash }), device.privateKey);
    expect(verifyRecord(v3, undefined, v1).chain).toBe(false);
    const otherV1 = signRecord(samplePayload({ recordId: "rec_other_01" }), device.privateKey);
    const v2other = signRecord(samplePayload({ version: 2, prevHash: otherV1.payloadHash }), device.privateKey);
    expect(verifyRecord(v2other, undefined, otherV1).chain).toBe(false);
    expect(verifyRecord(v2, undefined, null).chain).toBe(false);
    const v1WithPrev = signRecord(samplePayload({ prevHash: v1.payloadHash }), device.privateKey);
    expect(verifyRecord(v1WithPrev, undefined, null).chain).toBe(false);
  });

  it("omits chain when no predecessor argument is given", () => {
    expect(verifyRecord(v2)).not.toHaveProperty("chain");
  });
});
