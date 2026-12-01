import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_PROFILES, SAMPLE_PHOTOS, SEEDED_RECORDS } from "@/app/demo/samples";
import { uiDemo } from "./ui-demo";

const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const SCREENS = [
  "app/demo/demo-view.tsx",
  "components/app-shell.tsx",
  "components/jeweller/camera.tsx",
  "components/jeweller/home.tsx",
  "components/jeweller/onboard.tsx",
  "components/lender/common.tsx",
].map((f) => join(__dirname, "../..", f));

describe("ui-demo strings", () => {
  it("hi and kn have exactly the en keys, with the same {param} slots, translated, Latin digits", () => {
    for (const loc of ["hi", "kn"] as const) {
      expect(Object.keys(uiDemo[loc]).sort()).toEqual(Object.keys(uiDemo.en).sort());
      for (const [k, v] of Object.entries(uiDemo.en)) expect([loc, k, slots(uiDemo[loc][k])]).toEqual([loc, k, slots(v)]);
      const script = loc === "hi" ? /[ऀ-ॿ]/ : /[ಀ-೿]/;
      for (const [k, v] of Object.entries(uiDemo[loc])) expect([k, script.test(v), /[०-९೦-೯]/.test(v)]).toEqual([k, true, false]);
    }
  });

  it("every d.* key the screens use exists, including the ones built from ids", () => {
    const literal = SCREENS.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/"(d\.[\w.-]+)"/g)].map((m) => m[1]));
    expect(literal.length).toBeGreaterThan(30);
    const built = [
      ...DEMO_PROFILES.map((p) => `d.profile.${p.slot}`),
      ...SEEDED_RECORDS.map((id) => `d.rec.${id}`),
      ...Object.values(SAMPLE_PHOTOS).flat().map((n) => `d.sample.${n}`),
      ...["loading", "offline-ready", "ready", "unavailable"].map((s) => `d.engine.${s}`),
      ...["join_code_required", "join_code_wrong"].map((e) => `d.join.${e}`),
      ...[1, 2, 3, 4, 5, 6].flatMap((n) => [`d.step.${n}.title`, `d.step.${n}.body`, `d.step.${n}.go`]),
    ];
    expect([...new Set([...literal, ...built])].filter((k) => !(k in uiDemo.en))).toEqual([]);
  });
});
