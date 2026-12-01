import { describe, expect, it } from "vitest";
import type { Draft, LocalOperator } from "@/lib/offline/types";
import { generateDeviceKey, signRecord, verifyRecord } from "@/lib/records/sign";
import { samplePayload } from "@/lib/records/test-fixtures";
import type { Verdict } from "@/lib/types";
import {
  assemblePayload,
  buildCorrection,
  buildMeasurement,
  huidProvenance,
  normaliseHuid,
  decideSafely,
  isSimulated,
  parseNumber,
  safeValuation,
  scaleProvenance,
  shareUrl,
  stepDone,
  STEPS,
  whatsappUrl,
} from "./logic";

const T = "2026-12-01T10:00:00.000Z";

function draft(over: Partial<Draft> = {}): Draft {
  return {
    id: "d1",
    startedAt: T,
    updatedAt: T,
    step: 0,
    shot: 0,
    photos: {},
    air: { value: 10.0, provenance: "read", at: T, photoId: "pa", read: { valueG: 10.0, confidence: 0.93, raw: "10.00" } },
    water: { value: 9.48, provenance: "typed", at: T },
    ...over,
  };
}

describe("scaleProvenance", () => {
  it("labels read, typed and agreement", () => {
    expect(scaleProvenance(12.34, undefined)).toEqual({ value: 12.34, provenance: "read" });
    expect(scaleProvenance(undefined, 12.34)).toEqual({ value: 12.34, provenance: "typed" });
    expect(scaleProvenance(12.34, 12.34)).toEqual({ value: 12.34, provenance: "read+typed" });
    expect(scaleProvenance(12.34, 12.43)).toEqual({ value: 12.43, provenance: "typed" });
    expect(scaleProvenance(undefined, undefined)).toBeNull();
  });
});

describe("parseNumber", () => {
  it("accepts dot or comma decimals and rejects junk and out-of-range values", () => {
    expect(parseNumber("12.34")).toBe(12.34);
    expect(parseNumber(" 12,34 ")).toBe(12.34);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("12.3.4")).toBeNull();
    expect(parseNumber("-1")).toBeNull();
    expect(parseNumber("0")).toBeNull();
    expect(parseNumber("2500", 2000)).toBeNull();
  });
});

describe("buildMeasurement", () => {
  it("defaults water to 25 °C assumed and keeps the reader's evidence", () => {
    const m = buildMeasurement(draft({ probe: null }), 0.01)!;
    expect(m.waterTempC).toMatchObject({ value: 25, unit: "degC", provenance: "assumed" });
    expect(m.weightAir).toMatchObject({ value: 10, unit: "g", provenance: "read", source: { photoId: "pa", confidence: 0.93, raw: "10.00" } });
    expect(m.weightWater).toMatchObject({ value: 9.48, provenance: "typed" });
    expect(m.scaleResolutionG).toBe(0.01);
    expect("probe" in m).toBe(false);
  });
  it("marks a typed water temperature as typed", () => {
    const m = buildMeasurement(draft({ water: { value: 9.48, provenance: "typed", at: T, tempC: 29, tempTyped: true } }), 0.01)!;
    expect(m.waterTempC).toMatchObject({ value: 29, provenance: "typed" });
  });
  it("returns null until both weights exist", () => {
    expect(buildMeasurement(draft({ water: {} }), 0.01)).toBeNull();
  });
});

describe("stepDone", () => {
  it("needs the water weight to be below the air weight", () => {
    const water = STEPS.indexOf("water");
    expect(stepDone(draft(), water)).toBe(true);
    expect(stepDone(draft({ water: { value: 10.5, provenance: "typed", at: T } }), water)).toBe(false);
  });
  it("needs all five photos and a full declaration", () => {
    expect(stepDone(draft({ photos: { angle1: "a", angle2: "b", angle3: "c", angle4: "d" } }), STEPS.indexOf("photos"))).toBe(false);
    expect(stepDone(draft({ declaration: { karat: 22, pieceType: "chain", hollowPossible: false } }), STEPS.indexOf("declare"))).toBe(false);
    expect(stepDone(draft({ declaration: { karat: 22, pieceType: "chain", hollowPossible: false, hasStones: false } }), STEPS.indexOf("declare"))).toBe(true);
  });
  it("counts a skipped probe or valuation as done", () => {
    expect(stepDone(draft({ probe: null }), STEPS.indexOf("probe"))).toBe(true);
    expect(stepDone(draft(), STEPS.indexOf("probe"))).toBe(false);
    expect(stepDone(draft({ valuation: null }), STEPS.indexOf("value"))).toBe(true);
  });
});

describe("isSimulated", () => {
  it("is true when any reading is simulated", () => {
    const m = buildMeasurement(draft({ probe: null }), 0.01)!;
    expect(isSimulated(m)).toBe(false);
    expect(isSimulated({ ...m, probe: { surfaceIndex: 0.1, depthIndex: 0.1, ferromagnetic: false, provenance: "simulated", calibratedAt: T } })).toBe(true);
  });
});

describe("assemblePayload", () => {
  const op: LocalOperator = { localId: "L1", name: "Asha", role: "jeweller", orgName: "Kundanvi Jewels (demo)", devicePubKey: "pub", status: "pending", createdAt: T };
  const verdict = { outcome: "abstain" } as Verdict;
  const d = draft({
    probe: null,
    declaration: { karat: 22, pieceType: "chain", hollowPossible: false, hasStones: false },
    verdict,
    valuation: null,
    consent: { at: T, method: "tap", registry: true, locale: "hi" },
  });

  it("builds version 1 with no previous hash, a pending org until registered, and no customer fields", () => {
    const p = assemblePayload({ draft: d, operator: op, scaleResolutionG: 0.01, recordId: "R1", now: T, photos: [{ id: "p1", kind: "closeup", sha256: "ab" }] });
    expect(p).toMatchObject({ recordId: "R1", version: 1, prevHash: null, createdAt: T, verdict });
    expect(p.shop).toEqual({ orgId: "pending:L1", name: "Kundanvi Jewels (demo)", operatorName: "Asha" });
    expect(p.consent).toEqual({ at: T, method: "tap", locale: "hi", registry: true });
    expect(p.photos).toEqual([{ id: "p1", kind: "closeup", sha256: "ab" }]);
    expect("valuation" in p).toBe(false);
    expect("fingerprint" in p).toBe(false);
  });
  it("uses the server org once registered", () => {
    const reg = { ...op, status: "registered" as const, operator: { id: "o", orgId: "org9", orgName: "Kundanvi", orgKind: "jeweller" as const, name: "Asha", role: "jeweller" as const, devicePubKey: "pub" } };
    const p = assemblePayload({ draft: d, operator: reg, scaleResolutionG: 0.01, recordId: "R1", now: T, photos: [] });
    expect(p.shop.orgId).toBe("org9");
  });
});

describe("share links", () => {
  it("puts the key only in the fragment", () => {
    expect(shareUrl("https://kasauti.example", "R1", "abc_-")).toBe("https://kasauti.example/r/R1#k=abc_-");
  });
  it("encodes the WhatsApp text", () => {
    expect(whatsappUrl("Gold record: https://x/r/1#k=a b")).toBe("https://wa.me/?text=Gold%20record%3A%20https%3A%2F%2Fx%2Fr%2F1%23k%3Da%20b");
  });
});

describe("engine guards", () => {
  const decl = { karat: 22, pieceType: "ring", hollowPossible: false, hasStones: false } as const;
  const rate = { value: 7000, unit: "INR/g", provenance: "typed", at: T } as const;

  it("decideSafely returns the real engine's verdict, or a message instead of a RangeError", () => {
    const ok = decideSafely(buildMeasurement(draft(), 0.01)!, decl);
    expect("verdict" in ok && ok.verdict.engineVersion).toMatch(/^kasauti-engine@/);
    const hot = buildMeasurement(draft({ water: { value: 9.48, provenance: "typed", at: T, tempC: 55, tempTyped: true } }), 0.01)!;
    const bad = decideSafely(hot, decl);
    expect(bad).toEqual({ error: expect.stringContaining("0–40") });
  });

  it("safeValuation caps the high karat at the declared karat and turns RangeError into a message", () => {
    const v = safeValuation(rate, 10, { low: 21.4, high: 23.2 }, 22, []);
    expect("valuation" in v && v.valuation.purityHigh).toBeCloseTo(22 / 24, 10);
    expect("valuation" in v && v.valuation.purityLow).toBeCloseTo(21.4 / 24, 10);
    expect("valuation" in v && v.valuation.ratePerGram24k.unit).toBe("INR/g");
    const above = safeValuation(rate, 10, { low: 23.0, high: 23.5 }, 22, []);
    expect("valuation" in above && [above.valuation.purityLow, above.valuation.purityHigh]).toEqual([22 / 24, 22 / 24]);
    expect(safeValuation({ ...rate, value: 0 }, 10, { low: 21, high: 22 }, 22, [])).toEqual({ error: expect.stringContaining("rate") });
  });
});

describe("HUID", () => {
  it("normalises to 6 letters or digits, else null", () => {
    expect(normaliseHuid(" ab 12cd ")).toBe("AB12CD");
    for (const bad of ["AB12C", "AB12CDE", "AB-12C", ""]) expect(normaliseHuid(bad)).toBeNull();
  });
  it("labels read, typed and agreement like a scale reading", () => {
    expect(huidProvenance("AB12CD", undefined)).toEqual({ value: "AB12CD", provenance: "read" });
    expect(huidProvenance(undefined, "AB12CD")).toEqual({ value: "AB12CD", provenance: "typed" });
    expect(huidProvenance("AB12CD", "AB12CD")).toEqual({ value: "AB12CD", provenance: "read+typed" });
    expect(huidProvenance("AB12CD", "AB12C0")).toEqual({ value: "AB12C0", provenance: "typed" });
    expect(huidProvenance(undefined, undefined)).toBeNull();
  });
  it("goes into the payload, pointing at the issued close-up when the reader saw it", () => {
    const op: LocalOperator = { localId: "L1", name: "Asha", role: "jeweller", orgName: "K", devicePubKey: "pub", status: "pending", createdAt: T };
    const d = { ...draft({ consent: { at: T, method: "tap", registry: false, locale: "en" }, declaration: { karat: 22, pieceType: "ring", hollowPossible: false, hasStones: false } }), verdict: {} as Verdict };
    const photos = [{ id: "enc-close", kind: "closeup" as const, sha256: "ab" }];
    const args = { operator: op, scaleResolutionG: 0.01, recordId: "R1", now: T, photos };
    expect(assemblePayload({ ...args, draft: { ...d, huid: { value: "AB12CD", provenance: "read" } } }).huid).toEqual({ value: "AB12CD", provenance: "read", photoId: "enc-close" });
    expect(assemblePayload({ ...args, draft: { ...d, huid: { value: "AB12CD", provenance: "typed" } } }).huid).toEqual({ value: "AB12CD", provenance: "typed" });
    expect("huid" in assemblePayload({ ...args, draft: d })).toBe(false);
  });
});

describe("buildCorrection: version n+1 of an issued record", () => {
  const key = generateDeviceKey();
  const v1 = signRecord(samplePayload({ recordId: "rec_fix_0001", note: "DEMO SAMPLE" }), key.privateKey);
  const later = "2026-12-02T09:00:00.000Z";

  it("chains to the previous version, keeps photos and fingerprint, and re-runs the engine on a new karat", () => {
    const r = buildCorrection(v1, { reason: "Customer declared 18K", karat: 18 }, "Ravi", later);
    if (!("payload" in r)) throw new Error(r.error);
    const p = r.payload;
    expect(p).toMatchObject({ recordId: "rec_fix_0001", version: 2, prevHash: v1.payloadHash, createdAt: later });
    expect(p.shop).toEqual({ ...v1.payload.shop, operatorName: "Ravi" });
    expect(p.declaration.karat).toBe(18);
    expect(p.verdict.declared.karat).toBe(18);
    expect(p.verdict.engineVersion).toMatch(/^kasauti-engine@/); // the real engine, not the fixture's verdict
    expect(p.photos).toEqual(v1.payload.photos);
    expect(p.fingerprint).toEqual(v1.payload.fingerprint);
    expect(p.measurement).toEqual(v1.payload.measurement);
    expect(p.note).toBe("DEMO SAMPLE · Customer declared 18K"); // a demo record stays labelled demo
    const v2 = signRecord(p, key.privateKey);
    expect(verifyRecord(v2, undefined, v1)).toMatchObject({ device: true, chain: true });
  });

  it("a re-weigh replaces both weights as typed readings and drops a valuation slip that no longer fits", () => {
    const withSlip = signRecord(
      samplePayload({ recordId: "rec_fix_0002", valuation: { ratePerGram24k: { value: 7000, unit: "INR/g", provenance: "typed", at: T }, netWeightG: 12.34, purityLow: 0.875, purityHigh: 0.9167, valueLowINR: 1, valueHighINR: 2, deductions: [] } }),
      key.privateKey,
    );
    const r = buildCorrection(withSlip, { reason: "Re-weighed", reweigh: { airG: 12.3, waterG: 11.62 } }, "Asha", later);
    if (!("payload" in r)) throw new Error(r.error);
    expect(r.payload.measurement.weightAir).toEqual({ value: 12.3, unit: "g", provenance: "typed", at: later });
    expect(r.payload.measurement.weightWater).toEqual({ value: 11.62, unit: "g", provenance: "typed", at: later });
    expect(r.payload.measurement.waterTempC).toEqual(withSlip.payload.measurement.waterTempC);
    expect("valuation" in r.payload).toBe(false);
    expect(r.payload.note).toBe("Re-weighed");
  });

  it("a note-only correction keeps the verdict and the slip; v3 chains to v2", () => {
    const r2 = buildCorrection(v1, { reason: "Customer name spelt on the bill" }, "Asha", later);
    if (!("payload" in r2)) throw new Error(r2.error);
    expect(r2.payload.verdict).toEqual(v1.payload.verdict);
    const v2 = signRecord(r2.payload, key.privateKey);
    const r3 = buildCorrection(v2, { reason: "Re-weighed", reweigh: { airG: 12.34, waterG: 11.65 } }, "Asha", later);
    if (!("payload" in r3)) throw new Error(r3.error);
    expect(r3.payload).toMatchObject({ version: 3, prevHash: v2.payloadHash });
    expect(verifyRecord(signRecord(r3.payload, key.privateKey), undefined, v2).chain).toBe(true);
  });

  it("refuses an empty reason and readings the engine cannot use", () => {
    expect(buildCorrection(v1, { reason: "  " }, "Asha", later)).toEqual({ error: "reason" });
    expect(buildCorrection(v1, { reason: "Re-weighed", reweigh: { airG: 10, waterG: 10.5 } }, "Asha", later)).toEqual({ error: expect.any(String) });
  });
});
