import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { uiExtra } from "@/lib/i18n/ui-extra";
import { uiJeweller } from "@/lib/i18n/ui-jeweller";

const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("ui-jeweller strings", () => {
  it("hi and kn keep every placeholder of en", () => {
    for (const loc of ["hi", "kn"] as const)
      for (const [k, v] of Object.entries(uiJeweller.en)) expect([loc, k, slots(uiJeweller[loc][k] ?? "")]).toEqual([loc, k, slots(v)]);
  });

  it("every literal j.* key used by the screens exists", () => {
    const dirs = [join(__dirname), join(__dirname, "..")];
    const files = dirs.flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".tsx")).map((f) => join(d, f)));
    const used = new Set(files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/"(j\.[\w.+]+)"/g)].map((m) => m[1])));
    expect(used.size).toBeGreaterThan(100);
    expect([...used].filter((k) => !(k in uiJeweller.en))).toEqual([]);
  });
});

describe("ui-extra strings (HUID, pledge registry, corrections)", () => {
  it("hi and kn have exactly the en keys, with the same placeholders, and are translated", () => {
    for (const loc of ["hi", "kn"] as const) {
      expect(Object.keys(uiExtra[loc]).sort()).toEqual(Object.keys(uiExtra.en).sort());
      for (const [k, v] of Object.entries(uiExtra.en)) expect([loc, k, slots(uiExtra[loc][k])]).toEqual([loc, k, slots(v)]);
    }
    const script = { hi: /[ऀ-ॿ]/, kn: /[ಀ-೿]/ };
    for (const loc of ["hi", "kn"] as const)
      expect(Object.entries(uiExtra[loc]).filter(([k, v]) => k !== "x.change.huid" && !script[loc].test(v)).map(([k]) => k)).toEqual([]);
  });

  it("every literal x.* key used by the jeweller, lender and record screens exists", () => {
    const dirs = ["jeweller", "lender", "record"].map((d) => join(__dirname, "..", d));
    const files = dirs.flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".tsx")).map((f) => join(d, f)));
    const used = new Set(files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/"(x\.[\w.]+)"/g)].map((m) => m[1])));
    expect(used.size).toBeGreaterThan(40);
    expect([...used].filter((k) => !(k in uiExtra.en))).toEqual([]);
  });
});
