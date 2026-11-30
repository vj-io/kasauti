import { describe, expect, it } from "vitest";
import { parsePacket, summarise } from "./ble";
import { MATERIALS, PROBE_PROFILES, simulatedProbe, type ProbeProfile } from "./index";

async function readN(profile: ProbeProfile, n = 20, seed = 7) {
  const p = simulatedProbe(profile, seed);
  const out = [];
  for (let i = 0; i < n; i++) out.push(await p.read());
  return out;
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe("simulated probe", () => {
  it("is deterministic for a seed and differs across seeds", async () => {
    const a = await readN("genuine22", 5, 42);
    const b = await readN("genuine22", 5, 42);
    const c = await readN("genuine22", 5, 43);
    const strip = (rs: typeof a) => rs.map(({ surfaceIndex, depthIndex, ferromagnetic }) => [surfaceIndex, depthIndex, ferromagnetic]);
    expect(strip(a)).toEqual(strip(b));
    expect(strip(a)).not.toEqual(strip(c));
  });

  it("labels every reading simulated", async () => {
    for (const profile of PROBE_PROFILES) {
      const p = simulatedProbe(profile);
      expect(p.kind).toBe("simulated");
      const r = await p.read();
      expect(r.provenance).toBe("simulated");
      expect(new Date(r.calibratedAt).toISOString()).toBe(r.calibratedAt);
    }
  });

  it("material table follows handbook conductivity relative to copper", () => {
    expect(MATERIALS.gold.index).toBeGreaterThanOrEqual(0.7);
    expect(MATERIALS.gold.index).toBeLessThanOrEqual(0.75);
    expect(MATERIALS.brass.index).toBeGreaterThanOrEqual(0.26);
    expect(MATERIALS.brass.index).toBeLessThanOrEqual(0.28);
    expect(MATERIALS.silver.index).toBeCloseTo(1.05, 2);
  });

  it("genuine gold reads 0.70–0.75 of copper on surface and depth, not magnetic", async () => {
    for (const profile of ["genuine22", "genuine18"] as const) {
      for (const r of await readN(profile)) {
        expect(r.surfaceIndex).toBeGreaterThanOrEqual(0.7);
        expect(r.surfaceIndex).toBeLessThanOrEqual(0.75);
        expect(Math.abs(r.depthIndex - r.surfaceIndex)).toBeLessThan(0.05);
        expect(r.ferromagnetic).toBe(false);
      }
    }
  });

  it("plated brass: gold-like surface, depth pulled to brass", async () => {
    const rs = await readN("plated_brass");
    const s = mean(rs.map((r) => r.surfaceIndex));
    const d = mean(rs.map((r) => r.depthIndex));
    expect(s).toBeGreaterThan(0.7);
    expect(Math.abs(d - MATERIALS.brass.index)).toBeLessThan(Math.abs(d - MATERIALS.gold.index));
    expect(s - d).toBeGreaterThan(0.15);
  });

  it("silver core reads deeper than the surface (silver conducts better than gold)", async () => {
    const rs = await readN("silver_core");
    expect(mean(rs.map((r) => r.depthIndex)) - mean(rs.map((r) => r.surfaceIndex))).toBeGreaterThan(0.15);
    expect(rs.every((r) => !r.ferromagnetic)).toBe(true);
  });

  it("tungsten core (W-Ni-Fe binder) is ferromagnetic; no other profile is", async () => {
    expect(MATERIALS.tungstenNiFe.ferromagnetic).toBe(true);
    for (const profile of PROBE_PROFILES) {
      const rs = await readN(profile, 3);
      expect([profile, rs.every((r) => r.ferromagnetic === (profile === "tungsten_core"))]).toEqual([profile, true]);
    }
  });

  it("hollow: same surface as genuine, lower depth index", async () => {
    const g = await readN("genuine22");
    const h = await readN("hollow22");
    expect(Math.abs(mean(h.map((r) => r.surfaceIndex)) - mean(g.map((r) => r.surfaceIndex)))).toBeLessThan(0.01);
    expect(mean(g.map((r) => r.depthIndex)) - mean(h.map((r) => r.depthIndex))).toBeGreaterThan(0.15);
  });
});

describe("BLE packets", () => {
  it("parses readings and calibration status, rejects junk", () => {
    expect(parsePacket('{"s":0.731,"d":0.402,"f":0,"t":1200,"c":200}')).toEqual({ kind: "reading", s: 0.731, d: 0.402, f: false, t: 1200, c: 200 });
    expect(parsePacket('{"cal":"place_cu"}')).toEqual({ kind: "cal", status: "place_cu" });
    expect(parsePacket('{"cal":"fail","why":"no coupon"}')).toEqual({ kind: "cal", status: "fail", why: "no coupon" });
    expect(parsePacket("garbage")).toBeNull();
    expect(parsePacket('{"s":"x","d":1,"f":0,"t":1}')).toBeNull();
  });

  it("summarises a burst by median, majority for ferromagnetic, and dates calibration from c", () => {
    const now = Date.parse("2026-12-01T10:00:10.000Z");
    const burst = [0.7, 0.71, 0.9, 0.72, 0.69].map((s, i) => ({ kind: "reading" as const, s, d: s - 0.3, f: i < 3, t: 10_000, c: 4_000 }));
    const r = summarise(burst, now, "probe-1");
    expect(r).toEqual({
      surfaceIndex: 0.71,
      depthIndex: 0.41,
      ferromagnetic: true,
      provenance: "measured",
      calibratedAt: "2026-12-01T10:00:04.000Z",
      deviceId: "probe-1",
    });
  });
});
