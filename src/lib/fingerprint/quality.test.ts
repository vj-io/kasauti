import { describe, expect, it } from "vitest";
import { assessQuality, QUALITY_THRESHOLDS } from "./quality";
import { blur, makeTexture, renderView, solid } from "./synthetic";

const world = makeTexture(7);
const sharp = renderView(world, { noise: 2 });

describe("assessQuality", () => {
  it("passes a sharp, normally lit view", () => {
    const q = assessQuality(sharp);
    expect(q.issues).toEqual([]);
    expect(q.ok).toBe(true);
    expect(q.sharpness).toBeGreaterThan(QUALITY_THRESHOLDS.minSharpness * 2);
  });

  it("flags a blurred view as blurry, and sharpness falls as blur grows", () => {
    const s = [0, 2, 4].map((r) => assessQuality(r ? blur(sharp, r) : sharp).sharpness);
    expect(s[1]).toBeLessThan(s[0]);
    expect(s[2]).toBeLessThan(s[1]);
    const q = assessQuality(blur(sharp, 4));
    expect(q.issues).toContain("blurry");
    expect(q.ok).toBe(false);
  });

  it("flags dark and bright views", () => {
    const dark = assessQuality(renderView(world, { brightness: 0.3 }));
    expect(dark.issues).toContain("dark");
    expect(dark.ok).toBe(false);
    const bright = assessQuality(renderView(world, { brightness: 3 }));
    expect(bright.issues).toContain("bright");
    expect(bright.ok).toBe(false);
  });

  it("reports mean grey as brightness and zero sharpness on a flat image", () => {
    const q = assessQuality(solid(1280, 960, 100));
    expect(q.brightness).toBeCloseTo(100, 5);
    expect(q.sharpness).toBe(0);
    expect(q.issues).toEqual(["blurry"]);
  });
});
