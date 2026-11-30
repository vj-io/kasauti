import { describe, expect, it } from "vitest";
import type { Outcome, Verdict } from "../src/lib/types";
import { COLUMNS, computeMetrics, isCorrect, parseCsv, rate, scoreCases, toCase, type Case, type Scored, type Truth } from "./metrics";

const HEADER = COLUMNS.join(",");
const row = (over: Record<string, string> = {}) => {
  const base: Record<string, string> = {
    piece_id: "P1", session: "s1", piece_type: "ring", declared_karat: "22", hollow_possible: "0", has_stones: "0",
    truth: "genuine", truth_source: "hallmark", w_air_g: "10.00", w_water_g: "9.44", water_temp_c: "",
    probe_surface: "", probe_depth: "", probe_ferro: "", probe_provenance: "", closeup_path: "",
  };
  const f = { ...base, ...over };
  return COLUMNS.map((c) => f[c]).join(",");
};

describe("parseCsv", () => {
  it("skips comments and blank lines and keeps file line numbers", () => {
    const rows = parseCsv(`# generated\n${HEADER}\n\n${row()}\n${row({ piece_id: "P2" })}\n`);
    expect(rows.map((r) => [r.line, r.fields.piece_id])).toEqual([[4, "P1"], [5, "P2"]]);
  });
  it("header only → no rows", () => expect(parseCsv(`${HEADER}\n`)).toEqual([]));
  it("refuses a header missing a column", () => expect(() => parseCsv("piece_id,truth\nP1,genuine")).toThrow(/missing columns/));
  it("refuses quoted fields instead of mis-splitting them", () => expect(() => parseCsv(`${HEADER}\n"P,1",x`)).toThrow(/quoted/));
});

describe("toCase", () => {
  const one = (over: Record<string, string>) => toCase(parseCsv(`${HEADER}\n${row(over)}`)[0]);
  it("blank water temperature → 25 °C assumed; given → measured", () => {
    expect((one({}) as Case).measurement.waterTempC).toMatchObject({ value: 25, provenance: "assumed" });
    expect((one({ water_temp_c: "28.5" }) as Case).measurement.waterTempC).toMatchObject({ value: 28.5, provenance: "measured" });
  });
  it("temp_assumed = 1 (DATA-CAPTURE.md) marks a written room temperature as assumed", () => {
    const tempRow = (over: Record<string, string>) => toCase(parseCsv(`${HEADER},temp_assumed,consent,notes\n${row(over)},${over.temp_assumed ?? ""},tap,HUID ABC123`)[0]) as Case;
    expect(tempRow({ water_temp_c: "29", temp_assumed: "1" }).measurement.waterTempC).toMatchObject({ value: 29, provenance: "assumed" });
    expect(tempRow({ water_temp_c: "29", temp_assumed: "0" }).measurement.waterTempC).toMatchObject({ value: 29, provenance: "measured" });
    expect(tempRow({ water_temp_c: "", temp_assumed: "1" }).measurement.waterTempC).toMatchObject({ value: 25, provenance: "assumed" });
  });
  it("parses a probe reading", () => {
    const c = one({ probe_surface: "0.22", probe_depth: "0.2", probe_ferro: "1", probe_provenance: "simulated" }) as Case;
    expect(c.measurement.probe).toMatchObject({ surfaceIndex: 0.22, depthIndex: 0.2, ferromagnetic: true, provenance: "simulated" });
  });
  it.each([
    [{ piece_id: "" }, /piece_id/],
    [{ declared_karat: "21" }, /declared_karat/],
    [{ piece_type: "anklet" }, /piece_type/],
    [{ truth: "fake" }, /truth/],
    [{ truth_source: "" }, /truth_source/],
    [{ has_stones: "" }, /has_stones/],
    [{ w_water_g: "abc" }, /w_water_g/],
    [{ water_temp_c: "warm" }, /water_temp_c/],
    [{ probe_surface: "0.2" }, /probe_depth/],
  ])("excludes %o with a reason", (over, reason) => {
    expect(one(over)).toMatchObject({ line: 2, reason: expect.stringMatching(reason) });
  });
});

describe("scoreCases", () => {
  it("runs decide() and excludes weighings it refuses, with the reason", () => {
    const cases = parseCsv(`${HEADER}\n${row()}\n${row({ piece_id: "BAD", w_water_g: "10.00" })}`).map(toCase) as Case[];
    const { scored, excluded } = scoreCases(cases);
    expect(scored.map((s) => [s.pieceId, s.verdict.outcome])).toEqual([["P1", "consistent"]]);
    expect(excluded).toEqual([{ line: 3, pieceId: "BAD", reason: expect.stringMatching(/^invalid weighing/) }]);
  });
  it("a bug (anything but a refused weighing) is thrown, not hidden as an exclusion", () => {
    const broken = { ...(toCase(parseCsv(`${HEADER}\n${row()}`)[0]) as Case), measurement: {} as Case["measurement"] };
    expect(() => scoreCases([broken])).toThrow(TypeError);
  });
});

describe("isCorrect", () => {
  it.each([
    ["genuine", "consistent", true], ["genuine", "hollow", false], ["plated", "not_gold", true], ["imitation", "plated", true],
    ["imitation", "consistent", false], ["hollow", "hollow", true], ["hollow", "abstain", false], ["stone", "abstain", true],
    ["stone", "consistent", false], ["stone", "plated", false],
  ] as [Truth, Outcome, boolean][])("%s → %s is %s", (t, o, ok) => expect(isCorrect(t, o)).toBe(ok));
});

describe("rate (Wilson 95%)", () => {
  it("0 of 10 → 0 to 0.2775", () => {
    const r = rate(0, 10);
    expect(r.rate).toBe(0);
    expect(r.ci95![0]).toBe(0);
    expect(r.ci95![1]).toBeCloseTo(0.27753, 4);
  });
  it("10 of 10 → 0.7225 to 1", () => expect(rate(10, 10).ci95![0]).toBeCloseTo(0.72247, 4));
  it("empty denominator → null, not 0", () => expect(rate(0, 0)).toEqual({ k: 0, n: 0, rate: null, ci95: null }));
});

describe("computeMetrics", () => {
  const p = (over: Partial<Record<Outcome, number>>) => ({ consistent: 0, plated: 0, hollow: 0, not_gold: 0, abstain: 0, ...over });
  const s = (pieceId: string, truth: Truth, outcome: Outcome, probabilities: Record<Outcome, number>, truthSource = "simulated") =>
    ({ pieceId, truth, truthSource, session: "s1", verdict: { outcome, probabilities } as Verdict }) as Scored;
  const scored = [
    s("g1", "genuine", "consistent", p({ consistent: 0.95, hollow: 0.03, abstain: 0.02 })),
    s("g2", "genuine", "abstain", p({ consistent: 0.85, abstain: 0.15 })),
    s("g3", "genuine", "hollow", p({ hollow: 0.92, consistent: 0.08 })),
    s("f1", "plated", "plated", p({ plated: 0.99, abstain: 0.01 })),
    s("f2", "imitation", "consistent", p({ consistent: 0.91, plated: 0.09 }), "receipt"),
    s("h1", "hollow", "abstain", p({ hollow: 0.6, abstain: 0.4 })),
    s("h1", "stone", "abstain", p({ abstain: 1 })),
  ];
  const m = computeMetrics(scored, [{ line: 9, pieceId: "x", reason: "r" }]);

  it("counts rows, distinct pieces, simulated rows and exclusions", () => {
    expect([m.rows, m.pieces, m.simulatedRows, m.excluded.length]).toEqual([7, 6, 6, 1]);
  });
  it("confusion matrix is truth × outcome", () => {
    expect(m.confusion.genuine).toEqual({ consistent: 1, plated: 0, hollow: 1, not_gold: 0, abstain: 1 });
    expect(m.confusion.imitation.consistent).toBe(1);
  });
  it("fake recall counts plated + not_gold calls on plated + imitation truth", () => {
    expect([m.fakeRecall.k, m.fakeRecall.n]).toEqual([1, 2]);
    expect([m.fakePassedAsGenuine.k, m.fakePassedAsGenuine.n]).toEqual([1, 2]);
  });
  it("genuine false alarm counts plated, not_gold and hollow calls on genuine pieces", () => {
    expect([m.genuineFalseAlarm.k, m.genuineFalseAlarm.n]).toEqual([1, 3]);
  });
  it("abstention, ambiguous handling and accuracy on answered rows", () => {
    expect([m.abstention.k, m.abstention.n]).toEqual([3, 7]);
    expect([m.ambiguousHandledSafely.k, m.ambiguousHandledSafely.n]).toEqual([2, 2]);
    expect([m.answeredAccuracy.k, m.answeredAccuracy.n]).toEqual([2, 4]);
  });
  it("reliability bins the leading answer's probability; ECE by hand = 0.38667", () => {
    expect(m.reliability.n).toBe(6);
    expect(m.reliability.bins[9]).toMatchObject({ n: 4, accuracy: 0.5 });
    expect(m.reliability.bins[9].meanConfidence).toBeCloseTo(0.9425, 9);
    expect(m.reliability.bins[8]).toMatchObject({ n: 1, accuracy: 1 });
    expect(m.reliability.bins[6]).toMatchObject({ n: 1, accuracy: 1 });
    expect(m.reliability.ece).toBeCloseTo(0.386667, 5);
  });
  it("a probability of exactly 1 lands in the top bin", () => {
    expect(computeMetrics([s("f9", "plated", "plated", p({ plated: 1 }))]).reliability.bins[9].n).toBe(1);
  });
});
