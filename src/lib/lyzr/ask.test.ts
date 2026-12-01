import { describe, expect, it } from "vitest";
import { samplePayload } from "@/lib/records/test-fixtures";
import { acceptAnswer, askMessage, recordContext, sessionIdFor } from "./tasks";
import { citedFiles, knowledge } from "./kb";

describe("recordContext", () => {
  const p = samplePayload({
    shop: { orgId: "org_x", name: "Sona Jewellers", operatorName: "Asha Rao" },
    note: "Customer Ravi Kumar, 98450 12345",
    huid: { value: "K7P2M9", provenance: "read+typed" },
  });
  const ctx = recordContext(p, "en");
  const text = JSON.stringify(ctx);

  it("carries the piece's facts from the record", () => {
    expect(ctx).toMatchObject({
      recordId: "rec_test_0001",
      version: 1,
      declaredKarat: 22,
      pieceType: "bangle",
      verdict: { outcome: "consistent" },
      densityGcm3: { value: 17.85, low: 17.5, high: 18.2 },
      karatRange: { low: 21, high: 22.5 },
      weightAirG: 12.34,
      weightWaterG: 11.65,
      huid: "K7P2M9",
      valuation: null,
      engineVersion: "test",
    });
    expect(ctx.verdict.reasons[0]).toContain("17.85");
  });

  it("leaves out every personal or free-text field", () => {
    for (const s of ["Asha", "Sona", "Ravi", "98450", "org_x", "ph_test_0001", "AAAA"]) expect(text).not.toContain(s);
  });

  it("marks simulated and typed readings", () => {
    const sim = recordContext(
      samplePayload({ measurement: { ...p.measurement, probe: { surfaceIndex: 0.2, depthIndex: 0.21, ferromagnetic: false, provenance: "simulated", calibratedAt: "x" } } }),
      "en",
    );
    expect(sim.simulated).toBe(true);
    expect(sim.provenance).toMatchObject({ weightWater: "typed", probe: "simulated" });
    expect(ctx.simulated).toBe(false);
  });
});

describe("askMessage", () => {
  it("adds the record context only when there is one", () => {
    expect(JSON.parse(askMessage("LTV?", "hi"))).toEqual({ locale: "hi", question: "LTV?" });
    const ctx = recordContext(samplePayload(), "en");
    expect(JSON.parse(askMessage("Can we lend?", "en", ctx)).record_context.recordId).toBe("rec_test_0001");
  });
});

describe("acceptAnswer (number guard for Ask)", () => {
  const kb = knowledge();
  const rbi = "https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12859";
  const ctx = recordContext(samplePayload(), "en");
  const msg = askMessage("What LTV applies to a Rs 2 lakh loan on this piece?", "en", ctx);

  it("allows numbers from the question, the record context and the cited knowledge file", () => {
    const raw = JSON.stringify({ answer: "Density 17.85 fits 22K; for Rs 2 lakh the LTV is up to 85% (up to Rs 2.5 lakh).", citations: [rbi] });
    expect(acceptAnswer(raw, msg, kb)).toMatchObject({ ok: true, introduced: [], citations: [rbi] });
  });

  it("rejects a number from a knowledge file the answer does not cite", () => {
    const raw = JSON.stringify({ answer: "LTV is up to 85%.", citations: ["kasauti-method.md"] });
    expect(acceptAnswer(raw, msg, kb)).toMatchObject({ ok: false, introduced: ["85"] });
  });

  it("rejects a computed number (the model must not do the appraisal arithmetic)", () => {
    const raw = JSON.stringify({ answer: "You can lend up to Rs 1,70,000.", citations: [rbi] });
    expect(acceptAnswer(raw, msg, kb)).toMatchObject({ ok: false, introduced: ["170000"] });
  });

  it("maps citations to knowledge files by Source URL or file name", () => {
    expect([...citedFiles([rbi, "kasauti-method.md", "https://example.com"], kb)].sort()).toEqual(["kasauti-method.md", "rbi-gold-lending-2025.md"]);
  });
});

describe("sessionIdFor", () => {
  it("is stable per operator and conversation, and differs across operators with the same conversation id", () => {
    const a = sessionIdFor("agent1", "op_a", "conv-1");
    expect(sessionIdFor("agent1", "op_a", "conv-1")).toBe(a);
    expect(sessionIdFor("agent1", "op_b", "conv-1")).not.toBe(a);
    expect(sessionIdFor("agent1", "op_a", "conv-2")).not.toBe(a);
    expect(a.startsWith("agent1-")).toBe(true);
  });
});
