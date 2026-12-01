import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __resetLyzr } from "@/lib/lyzr/client";
import { parseScaleReading } from "@/lib/lyzr/tasks";
import { t } from "@/lib/i18n";
import type { Verdict } from "@/lib/types";
import { POST as ask } from "./ask/route";
import { POST as explain } from "./explain/route";
import { POST as readScale } from "./read-scale/route";
import { POST as riskBrief } from "./risk-brief/route";

// Auth itself is tested in src/lib/server/auth.test.ts; here any well-formed bearer is an appraiser.
vi.mock("@/lib/server/auth", async () => {
  const { HttpError } = await import("@/lib/server/http");
  return {
    requireOperator: async (req: Request) => {
      if (!/^Bearer [A-Za-z0-9_-]{43}$/.test(req.headers.get("authorization") ?? "")) throw new HttpError(401, "unauthorised");
      return { id: "op_test", orgId: "org_demo_lender_a", orgName: "Lender A", orgKind: "lender", name: "T", role: "appraiser", devicePubKey: "00" };
    },
  };
});

const TOKEN = "Bearer " + "a".repeat(43);
const post = (body: unknown, auth = true) =>
  new Request("http://x/api", {
    method: "POST",
    headers: { "content-type": "application/json", ...(auth ? { authorization: TOKEN } : {}) },
    body: JSON.stringify(body),
  });
const lyzrReply = (response: unknown) =>
  new Response(JSON.stringify({ response: typeof response === "string" ? response : JSON.stringify(response) }), { status: 200 });

const verdict = {
  outcome: "plated",
  confidence: 0.95,
  reasons: [
    { code: "density_base_metal", weight: 0.8, params: { densityGcm3: 8.52, baseLowGcm3: 6.5, baseHighGcm3: 11 } },
    { code: "weight_typed", weight: 0.1 },
  ],
} as unknown as Verdict;

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  __resetLyzr();
  vi.stubEnv("LYZR_MOCK", "");
  vi.stubEnv("LYZR_API_KEY", "");
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const configure = (...keys: string[]) => {
  vi.stubEnv("LYZR_API_KEY", "k");
  for (const k of keys) vi.stubEnv(`LYZR_AGENT_ID_${k}`, `id-${k}`);
};

describe("POST /api/ai/explain", () => {
  it("returns the template when Lyzr is not configured", async () => {
    const r = await (await explain(post({ verdict, locale: "hi" }, false))).json();
    expect(r.source).toBe("template");
    expect(r.headline).toBe(t("hi", "outcome.plated"));
    expect(r.explanation).toContain("8.52");
    expect(r.nextStep).toBe(t("hi", "next.plated"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the agent's wording when it adds no number", async () => {
    configure("EXPLAINER");
    fetchMock.mockResolvedValue(lyzrReply({ headline: "Gold outside only", explanation: "It weighs like brass: 8.52.", next_step: "Send it for XRF." }));
    const r = await (await explain(post({ verdict, locale: "en" }, false))).json();
    expect(r).toEqual({ headline: "Gold outside only", explanation: "It weighs like brass: 8.52.", nextStep: "Send it for XRF.", source: "lyzr" });
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body).message;
    expect(sent).toContain("8.52");
  });

  it("falls back to the template when the agent introduces a number or breaks the JSON", async () => {
    configure("EXPLAINER");
    fetchMock.mockResolvedValueOnce(lyzrReply({ headline: "This is 22 karat", explanation: "x", next_step: "y" }));
    expect((await (await explain(post({ verdict, locale: "en" }))).json()).source).toBe("template");
    fetchMock.mockResolvedValueOnce(lyzrReply("Sure! Here is the explanation."));
    expect((await (await explain(post({ verdict, locale: "kn" }))).json()).source).toBe("template");
    fetchMock.mockResolvedValueOnce(new Response("down", { status: 503 }));
    fetchMock.mockResolvedValueOnce(new Response("down", { status: 503 }));
    expect((await (await explain(post({ verdict, locale: "hi" }))).json()).source).toBe("template");
  });

  it("limits each client IP to 30 explanations a minute (the route has no auth)", async () => {
    const from = (ip: string) =>
      new Request("http://x/api", {
        method: "POST",
        // Render's proxy appends the client's address last; anything before it is client-sent.
        headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.1, ${ip}` },
        body: JSON.stringify({ verdict, locale: "en" }),
      });
    const statuses = [];
    for (let i = 0; i < 31; i++) statuses.push((await explain(from("203.0.113.7"))).status);
    expect(statuses.slice(0, 30).every((s) => s === 200)).toBe(true);
    expect(statuses[30]).toBe(429);
    expect((await explain(from("198.51.100.9"))).status).toBe(200); // another client is unaffected
  });

  it("rejects a malformed body with 400", async () => {
    const res = await explain(post({ verdict: { outcome: "gold" }, locale: "en" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/invalid body/);
  });
});

describe("POST /api/ai/read-scale", () => {
  const form = (auth = true) => {
    const fd = new FormData();
    fd.append("image", new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" }), "scale.jpg");
    return new Request("http://x/api", { method: "POST", headers: auth ? { authorization: TOKEN } : {}, body: fd });
  };

  it("needs an operator token", async () => {
    expect((await readScale(form(false))).status).toBe(401);
  });

  it("says reader_unavailable when the agent is not configured, so the UI asks to type", async () => {
    const res = await readScale(form());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "reader_unavailable" });
  });

  it("uploads the photo, asks the reader, validates the value", async () => {
    configure("SCALE_READER");
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ asset_id: "as-9" })))
      .mockResolvedValueOnce(lyzrReply({ value_g: 12.34, stable: true, unit: "g", confidence: 0.92 }));
    const r = await (await readScale(form())).json();
    expect(r).toMatchObject({ valueG: 12.34, confidence: 0.92, stable: true });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).assets).toEqual(["as-9"]);
  });

  it("works offline-demo style under LYZR_MOCK", async () => {
    vi.stubEnv("LYZR_MOCK", "1");
    const r = await (await readScale(form())).json();
    expect(r.valueG).toBe(12.34);
    expect(r.raw).toContain("[mock]");
  });
});

describe("parseScaleReading", () => {
  it("accepts a plausible gram reading and caps confidence when unstable", () => {
    expect(parseScaleReading('{"value_g": 8.4, "stable": false, "unit": "g", "confidence": 0.9}')).toMatchObject({ valueG: 8.4, confidence: 0.3 });
    expect(parseScaleReading('{"value_g": "15.07", "stable": true, "unit": "g", "confidence": 1}')?.valueG).toBe(15.07);
  });
  it("rejects nulls, other units, out-of-range and over-precise values", () => {
    for (const bad of [
      '{"value_g": null, "stable": false, "unit": "g", "confidence": 0}',
      '{"value_g": 12.3, "stable": true, "unit": "ct", "confidence": 0.9}',
      '{"value_g": 2500, "stable": true, "unit": "g", "confidence": 0.9}',
      '{"value_g": 0, "stable": true, "unit": "g", "confidence": 0.9}',
      '{"value_g": 12.34567, "stable": true, "unit": "g", "confidence": 0.9}',
      "I think it says twelve grams",
    ])
      expect(parseScaleReading(bad)).toBeNull();
  });
});

describe("POST /api/ai/ask", () => {
  it("needs a token, then answers through the grounded policy-qa agent with citations", async () => {
    expect((await ask(post({ question: "What is HUID?", locale: "en" }, false))).status).toBe(401);
    vi.stubEnv("LYZR_MOCK", "1");
    const r = await (await ask(post({ question: "What is HUID?", locale: "en" }))).json();
    expect(r.answer).toContain("[mock]");
    expect(r.citations).toEqual(["kasauti-method.md"]);
  });
  it("returns ai_unavailable when not configured", async () => {
    const res = await ask(post({ question: "What is HUID?", locale: "hi" }));
    expect(res.status).toBe(503);
  });
  it("keeps a plain-text answer and pulls URLs out as citations", async () => {
    configure("POLICY_QA");
    fetchMock.mockResolvedValue(lyzrReply("LTV is capped. See https://rbi.org.in/x for details."));
    expect(await (await ask(post({ question: "LTV?", locale: "en" }))).json()).toEqual({
      answer: "LTV is capped. See https://rbi.org.in/x for details.",
      citations: ["https://rbi.org.in/x"],
      source: "lyzr",
    });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).agent_id).toBe("id-POLICY_QA");
  });
});

describe("POST /api/ai/risk-brief", () => {
  const aggregates = { branches: [{ branch: "Hubli", tests: 40, abstentions: 6, pledgeFlags: 2, operatorName: "Ravi", phone: "98450" }] };
  it("drops personal fields before sending and keeps a clean brief", async () => {
    configure("RISK_ANALYST");
    fetchMock.mockResolvedValue(lyzrReply({ brief: "Hubli: 6 of 40 tests abstained.", flags: ["2 pledge flags at Hubli"] }));
    const r = await (await riskBrief(post({ aggregates, locale: "en" }))).json();
    expect(r).toEqual({ brief: "Hubli: 6 of 40 tests abstained.", flags: ["2 pledge flags at Hubli"], source: "lyzr" });
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body).message;
    expect(sent).not.toContain("Ravi");
    expect(sent).not.toContain("98450");
  });
  it("falls back when the brief invents a number", async () => {
    configure("RISK_ANALYST");
    fetchMock.mockResolvedValue(lyzrReply({ brief: "Abstention rate is 15%.", flags: [] }));
    const r = await (await riskBrief(post({ aggregates, locale: "kn" }))).json();
    expect(r).toEqual({ brief: t("kn", "risk.fallback"), flags: [], source: "template" });
  });
});
