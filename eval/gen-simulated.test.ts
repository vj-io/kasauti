import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generate } from "./gen-simulated";
import { parseCsv, toCase, type Case } from "./metrics";

describe("sample-simulated.csv", () => {
  const committed = readFileSync("eval/data/sample-simulated.csv", "utf8");
  it("is exactly what the seeded generator produces (reproducible)", () => expect(committed).toBe(generate()));
  it("has ≥ 60 valid rows, every one truth_source=simulated, covering every truth class", () => {
    const cases = parseCsv(committed).map(toCase);
    expect(cases.length).toBeGreaterThanOrEqual(60);
    expect(cases.every((c) => "measurement" in c)).toBe(true);
    expect(new Set((cases as Case[]).map((c) => c.truthSource))).toEqual(new Set(["simulated"]));
    expect(new Set((cases as Case[]).map((c) => c.truth))).toEqual(new Set(["genuine", "plated", "imitation", "hollow", "stone"]));
    expect((cases as Case[]).some((c) => c.measurement.probe?.ferromagnetic)).toBe(true);
  });
  it("pieces.csv ships as a header-only template", () => {
    expect(parseCsv(readFileSync("eval/data/pieces.csv", "utf8"))).toEqual([]);
  });
});
