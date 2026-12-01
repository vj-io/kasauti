import { describe, expect, it } from "vitest";
import { samplePayload } from "@/lib/records/test-fixtures";
import type { RecordPayload, SignedRecord } from "@/lib/types";
import { checkVersions, parseRecordLink, versionChanges } from "./verify";

function rec(version: number, hash: string, prevHash: string | null, extra: Partial<SignedRecord> = {}): SignedRecord {
  return {
    payload: { recordId: "r1", version, prevHash } as SignedRecord["payload"],
    payloadHash: hash,
    deviceSig: "d",
    devicePubKey: "p",
    serverSig: "s",
    ...extra,
  };
}

const allGood = async (r: SignedRecord) => ({ device: true, server: r.serverSig ? true : null });

describe("checkVersions", () => {
  it("valid chain, all countersigned → valid, newest first", async () => {
    const out = await checkVersions("r1", [rec(1, "h1", null), rec(2, "h2", "h1")], "srv", allGood);
    expect(out.seal).toBe("valid");
    expect(out.versions.map((v) => v.record.payload.version)).toEqual([2, 1]);
    expect(out.versions.every((v) => v.chain)).toBe(true);
  });

  it("broken prevHash → tampered", async () => {
    const out = await checkVersions("r1", [rec(1, "h1", null), rec(2, "h2", "hX")], "srv", allGood);
    expect(out.seal).toBe("tampered");
    expect(out.versions[0].chain).toBe(false);
  });

  it("version 1 with a prevHash → tampered", async () => {
    const out = await checkVersions("r1", [rec(1, "h1", "h0")], "srv", allGood);
    expect(out.seal).toBe("tampered");
  });

  it("gap in versions → tampered", async () => {
    const out = await checkVersions("r1", [rec(1, "h1", null), rec(3, "h3", "h1")], "srv", allGood);
    expect(out.seal).toBe("tampered");
  });

  it("device signature fails on any version → tampered", async () => {
    const verify = async (r: SignedRecord) => ({ device: r.payload.version !== 1, server: true });
    const out = await checkVersions("r1", [rec(1, "h1", null), rec(2, "h2", "h1")], "srv", verify);
    expect(out.seal).toBe("tampered");
  });

  it("server countersignature invalid → tampered", async () => {
    const verify = async () => ({ device: true, server: false });
    expect((await checkVersions("r1", [rec(1, "h1", null)], "srv", verify)).seal).toBe("tampered");
  });

  it("record id differs from the link → tampered", async () => {
    const other = rec(1, "h1", null);
    other.payload = { ...other.payload, recordId: "r2" };
    expect((await checkVersions("r1", [other], "srv", allGood)).seal).toBe("tampered");
  });

  it("latest not countersigned yet → pending", async () => {
    const out = await checkVersions("r1", [rec(1, "h1", null), rec(2, "h2", "h1", { serverSig: undefined })], "srv", allGood);
    expect(out.seal).toBe("pending");
  });

  it("no versions → tampered (nothing to rely on)", async () => {
    expect((await checkVersions("r1", [], "srv", allGood)).seal).toBe("tampered");
  });

  it("a verifier that throws counts as a failed signature", async () => {
    const verify = async () => {
      throw new Error("bad hex");
    };
    expect((await checkVersions("r1", [rec(1, "h1", null)], "srv", verify)).seal).toBe("tampered");
  });
});

describe("parseRecordLink", () => {
  it("full share link with key", () => {
    expect(parseRecordLink("https://kasauti.example/r/abc-123#k=KEY_x-9")).toEqual({ id: "abc-123", key: "KEY_x-9" });
  });
  it("relative path, no key", () => {
    expect(parseRecordLink(" /r/abc123 ")).toEqual({ id: "abc123", key: undefined });
  });
  it("bare id", () => {
    expect(parseRecordLink("abc123")).toEqual({ id: "abc123", key: undefined });
  });
  it("link with query and other fragment params", () => {
    expect(parseRecordLink("https://x.in/r/abc?utm=1#v=2&k=K1")).toEqual({ id: "abc", key: "K1" });
  });
  it("rejects junk", () => {
    expect(parseRecordLink("")).toBeNull();
    expect(parseRecordLink("https://x.in/other/abc")).toBeNull();
    expect(parseRecordLink("has spaces in it")).toBeNull();
  });
});

describe("versionChanges: what a correction changed", () => {
  const v1 = samplePayload();
  it("lists karat, weights, verdict, HUID and a dropped valuation slip; nothing when only the note changed", () => {
    const v2 = samplePayload({
      version: 2,
      declaration: { ...v1.declaration, karat: 18 },
      measurement: { ...v1.measurement, weightAir: { ...v1.measurement.weightAir, value: 12.3 } },
      verdict: { ...v1.verdict, outcome: "plated" },
      huid: { value: "AB12CD", provenance: "typed" },
      note: "Customer declared 18K",
    });
    expect(versionChanges({ ...v1, valuation: {} as RecordPayload["valuation"] }, v2)).toEqual([
      { field: "karat", from: 22, to: 18 },
      { field: "weightAir", from: 12.34, to: 12.3 },
      { field: "outcome", from: "consistent", to: "plated" },
      { field: "huid", from: null, to: "AB12CD" },
      { field: "valuation", from: true, to: false },
    ]);
    expect(versionChanges(v1, { ...v1, version: 2, note: "typo" })).toEqual([]);
  });
});
