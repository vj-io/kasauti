import { describe, expect, it } from "vitest";
import { canonical, sha256Hex } from "./canonical";

describe("canonical", () => {
  it("sorts keys at every depth and drops whitespace", () => {
    expect(canonical({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: "x" } })).toBe(
      '{"a":{"c":"x","d":[3,{"y":2,"z":1}]},"b":1}',
    );
  });

  it("is independent of insertion order", () => {
    expect(canonical({ x: 1, y: { p: true, q: null } })).toBe(canonical({ y: { q: null, p: true }, x: 1 }));
  });

  it("sorts by code unit, not JS integer-key order", () => {
    expect(canonical({ b: 1, "10": 2, "9": 3 })).toBe('{"10":2,"9":3,"b":1}');
  });

  it("formats numbers and strings exactly like JSON.stringify", () => {
    const v = { n: [0.1 + 0.2, 1e21, -0, 22, 10.5], s: 'हिन्दी "q" \n' };
    expect(canonical(v)).toBe(`{"n":${JSON.stringify(v.n)},"s":${JSON.stringify(v.s)}}`);
  });

  it("matches what survives a JSON round trip (undefined dropped, NaN null)", () => {
    const v = { a: undefined, b: [undefined, NaN], c: 1 };
    expect(canonical(v)).toBe('{"b":[null,null],"c":1}');
    expect(canonical(JSON.parse(JSON.stringify(v)))).toBe(canonical(v));
  });

  it("throws on values JSON cannot carry", () => {
    expect(() => canonical(undefined)).toThrow();
  });
});

describe("sha256Hex", () => {
  it("matches the FIPS 180-2 test vector", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("hashes bytes and utf-8 strings alike", () => {
    expect(sha256Hex(new TextEncoder().encode("कसौटी"))).toBe(sha256Hex("कसौटी"));
  });
});
