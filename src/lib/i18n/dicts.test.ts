import { describe, expect, it } from "vitest";
import type { Locale } from "@/lib/types";
import { common, NEXT_STEP_KEYS, OUTCOMES, PROVENANCES } from "./common";
import { t } from "./index";
import { REASON_CODES, REASON_PARAMS, reasons, reasonText } from "./reasons";

const LOCALES: Locale[] = ["en", "hi", "kn"];
const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("W4 dictionaries", () => {
  const required = [
    ...REASON_CODES.map((c) => `reason.${c}`),
    ...OUTCOMES.flatMap((o) => [`outcome.${o}`, `outcome.${o}.meaning`]),
    ...NEXT_STEP_KEYS,
    ...PROVENANCES.map((p) => `prov.${p}`),
  ];

  it.each(LOCALES)("%s has every Reason, Outcome, next-step and provenance key", (loc) => {
    const dict = { ...common[loc], ...reasons[loc] };
    const missing = required.filter((k) => !dict[k]?.trim());
    expect(missing).toEqual([]);
  });

  it("hi and kn have exactly the en keys, with identical {param} slots", () => {
    for (const src of [common, reasons]) {
      for (const loc of ["hi", "kn"] as const) {
        expect(Object.keys(src[loc]).sort()).toEqual(Object.keys(src.en).sort());
        for (const [k, en] of Object.entries(src.en)) expect([k, slots(src[loc][k])]).toEqual([k, slots(en)]);
      }
    }
  });

  it("reason templates use only the params the verdict engine sends", () => {
    for (const code of REASON_CODES) {
      const extra = slots(reasons.en[`reason.${code}`]).filter((s) => !REASON_PARAMS[code].includes(s));
      expect([code, extra]).toEqual([code, []]);
    }
  });

  it("digits stay Latin, and hi/kn are actually translated", () => {
    for (const src of [common, reasons]) {
      for (const loc of LOCALES) for (const s of Object.values(src[loc])) expect(s).not.toMatch(/[०-९೦-೯]/);
      for (const [k, s] of Object.entries(src.hi)) expect([k, /[ऀ-ॿ]/.test(s)]).toEqual([k, true]);
      for (const [k, s] of Object.entries(src.kn)) expect([k, /[ಀ-೿]/.test(s)]).toEqual([k, true]);
    }
  });

  it("t() fills params through the shared index", () => {
    expect(t("en", "reason.density_in_range", { densityGcm3: 17.82, rangeLowGcm3: 17.52, rangeHighGcm3: 18.15, declaredKarat: 22 })).not.toMatch(/\{/);
    expect(t("hi", "outcome.abstain")).not.toBe("outcome.abstain");
  });

  it("reasonText() localises Outcome-code params", () => {
    const params = { twoSigmaGcm3: 0.4, gapGcm3: 6.5, leadingOutcome: "plated", leadingProbability: 0.6, runnerUpOutcome: "consistent", runnerUpProbability: 0.3, thresholdProbability: 0.9 };
    const s = reasonText("hi", { code: "uncertainty_wide", params });
    expect(s).toContain(t("hi", "outcome.plated"));
    expect(s).toContain(t("hi", "outcome.consistent"));
    expect(s).not.toMatch(/plated|\{/);
  });
});
