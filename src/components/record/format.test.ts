import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { probText } from "./format";

describe("probText: a physics screen never shows certainty", () => {
  it("shows > 99 above 0.99 and < 1 below 0.01, never 100 or 0", () => {
    expect(probText(1)).toBe(">\u00a099");
    expect(probText(0.996)).toBe(">\u00a099"); // would round to 100
    expect(probText(0.0004)).toBe("<\u00a01");
    expect(probText(0)).toBe("<\u00a01");
  });
  it("rounds everything in between to a whole percent", () => {
    expect(probText(0.99)).toBe("99");
    expect(probText(0.874)).toBe("87");
    expect(probText(0.01)).toBe("1");
  });
  it("a missing number shows a dash, not NaN", () => {
    expect(probText(Number(undefined))).toBe("–");
  });
  it("reads right inside the likely-value templates in every locale", () => {
    for (const l of ["en", "hi", "kn"] as const) {
      const s = t(l, "lender.rec.likelyValue", { lead: "A", leadPct: probText(0.999), next: "B", nextPct: probText(0.001) });
      expect(s).toContain(">\u00a099%");
      expect(s).toContain("<\u00a01%");
      expect(s).not.toMatch(/\b100%|\b0%/);
    }
  });
});
