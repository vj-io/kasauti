import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_CALLS, MAX_CREDITS, spend, totals } from "./ledger";

const tmp = () => join(mkdtempSync(join(tmpdir(), "ledger-")), "ledger.jsonl");
const fill = (path: string, n: number, est: number) =>
  writeFileSync(path, Array.from({ length: n }, () => JSON.stringify({ t: "x", purpose: "p", kind: "meta", est }) + "\n").join(""));

describe("ledger", () => {
  it("appends one line per call and sums estimated credits", () => {
    const p = tmp();
    spend("a", "chat:gpt-4o-mini", "explainer", p);
    spend("b", "meta", undefined, p);
    expect(totals(p)).toEqual({ calls: 2, credits: 0.03 });
  });

  it("refuses the call past the call cap", () => {
    const p = tmp();
    fill(p, MAX_CALLS, 0);
    expect(() => spend("x", "meta", undefined, p)).toThrow(/call cap/);
    expect(totals(p).calls).toBe(MAX_CALLS);
  });

  it("refuses the call that would pass the credit cap", () => {
    const p = tmp();
    fill(p, 1, MAX_CREDITS - 0.01);
    expect(() => spend("x", "chat:gpt-4o", undefined, p)).toThrow(/credit cap/);
    expect(() => spend("x", "meta", undefined, p)).not.toThrow();
  });

  it("refuses an unknown cost kind instead of counting it as free", () => {
    expect(() => spend("x", "chat:mystery", undefined, tmp())).toThrow(/unknown cost kind/);
  });
});
