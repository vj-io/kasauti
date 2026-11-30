import { describe, expect, it } from "vitest";
import { uiLender } from "@/lib/i18n/ui-lender";

const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("ui-lender dictionary", () => {
  const en = uiLender.en;
  it("every key is namespaced lender.*", () => {
    expect(Object.keys(en).filter((k) => !k.startsWith("lender."))).toEqual([]);
  });
  for (const loc of ["hi", "kn"] as const) {
    it(`${loc} covers every English key`, () => {
      expect(Object.keys(en).filter((k) => !uiLender[loc][k])).toEqual([]);
    });
    it(`${loc} keeps the same {placeholders}`, () => {
      expect(Object.keys(en).filter((k) => uiLender[loc][k] && slots(uiLender[loc][k]).join() !== slots(en[k]).join())).toEqual([]);
    });
  }
});
