// Every published genuine alloy reads consistent and every published base-metal fake is caught,
// with the shipped engine (eval/data/reference-alloys.csv; sources in each row).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { judge, verdictFor } from "./reference";
import type { Karat } from "../src/lib/types";

const rows = readFileSync("eval/data/reference-alloys.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const c: string[] = [];
  let cur = "", q = false;
  for (const ch of l) { if (ch === '"') q = !q; else if (ch === "," && !q) { c.push(cur); cur = ""; } else cur += ch; }
  c.push(cur);
  return { id: c[0], karat: Number(c[3]) as Karat, density: Number(c[6]), high: c[7] ? Number(c[7]) : null, expected: c[9] as Parameters<typeof judge>[0] };
});

describe("published alloys through the shipped engine", () => {
  it("reads 49 rows with a density each", () => {
    expect(rows.length).toBe(49);
    expect(rows.every((r) => r.density > 6 && r.density < 20)).toBe(true);
  });
  it.each(rows.filter((r) => r.expected !== "known_limit").map((r) => [r.id, r] as const))("%s", (_id, r) => {
    for (const d of r.high ? [r.density, r.high] : [r.density]) expect(judge(r.expected, verdictFor(d, r.karat))).toBe(true);
  });
});
