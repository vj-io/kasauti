// Record-aware Ask, conversation sessions and the appraisal memo, through the real handlers on
// in-memory PGlite. Auth is stubbed to a settable operator (auth itself: src/lib/server/auth.test.ts).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { events, operators, records } from "@/db/schema";
import { __resetLyzr } from "@/lib/lyzr/client";
import { sessionIdFor } from "@/lib/lyzr/tasks";
import { ai } from "@/lib/lyzr/strings";
import { canonical, sha256Hex } from "@/lib/records/canonical";
import { samplePayload } from "@/lib/records/test-fixtures";
import type { Operator, RecordPayload } from "@/lib/types";

const op = (o: Partial<Operator>): Operator => ({ id: "op_lender_a", orgId: "org_demo_lender_a", orgName: "Lender A", orgKind: "lender", name: "Ravi", role: "appraiser", devicePubKey: "00", ...o });
let current: Operator = op({});
vi.mock("@/lib/server/auth", async () => {
  const { HttpError } = await import("@/lib/server/http");
  return {
    requireOperator: async (_req: Request, roles?: string[]) => {
      if (roles && !roles.includes(current.role)) throw new HttpError(403, `role ${current.role} may not do this`);
      return current;
    },
  };
});

const { POST: ask } = await import("./ask/route");
const { POST: memo } = await import("./memo/route");

const post = (body: unknown) => new Request("http://x/api", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + "a".repeat(43) }, body: JSON.stringify(body) });
const reply = (o: unknown) => new Response(JSON.stringify({ response: JSON.stringify(o) }), { status: 200 });
const RBI = "https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12859";

async function putRecord(p: RecordPayload, orgId: string, opts: { badHash?: boolean } = {}) {
  const db = await getDb();
  await db.insert(records).values({
    recordId: p.recordId,
    version: p.version,
    prevHash: p.prevHash,
    payload: p,
    payloadHash: opts.badHash ? "f".repeat(64) : sha256Hex(canonical(p)),
    deviceSig: "00",
    devicePubKey: "00",
    serverSig: "00",
    serverSignedAt: "2026-12-01T10:00:00.000Z",
    orgId,
    operatorId: orgId === "org_demo_kundanvi" ? "op_shop" : "op_lender_a",
  });
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeAll(async () => {
  const db = await getDb();
  await db.insert(operators).values([
    { id: "op_shop", orgId: "org_demo_kundanvi", name: "Asha", role: "jeweller", devicePubKey: "00", tokenHash: "h1" },
    { id: "op_lender_a", orgId: "org_demo_lender_a", name: "Ravi", role: "appraiser", devicePubKey: "00", tokenHash: "h2" },
  ]);
  await putRecord(samplePayload({ recordId: "rec_ai_ok", shop: { orgId: "org_demo_kundanvi", name: "Kundanvi Jewels (demo)", operatorName: "Asha Rao" }, huid: { value: "K7P2M9", provenance: "typed" } }), "org_demo_kundanvi");
  const v1 = samplePayload({ recordId: "rec_ai_two", shop: { orgId: "org_demo_kundanvi", name: "Kundanvi Jewels (demo)", operatorName: "Asha" } });
  await putRecord(v1, "org_demo_kundanvi");
  await putRecord({ ...v1, version: 2, prevHash: sha256Hex(canonical(v1)), declaration: { ...v1.declaration, karat: 18 } }, "org_demo_kundanvi");
  await putRecord(samplePayload({ recordId: "rec_ai_tampered" }), "org_demo_kundanvi", { badHash: true });
});
beforeEach(() => {
  __resetLyzr();
  current = op({});
  vi.stubEnv("LYZR_MOCK", "");
  vi.stubEnv("LYZR_API_KEY", "k");
  vi.stubEnv("LYZR_AGENT_ID_POLICY_QA", "id-pqa");
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const sent = (i = 0) => JSON.parse(fetchMock.mock.calls[i][1].body);

describe("POST /api/ai/ask with a record", () => {
  it("sends the latest version's facts, without the shop or operator, and keeps an answer that quotes them", async () => {
    fetchMock.mockResolvedValue(reply({ answer: "Density 17.85 fits 22K; LTV up to 85% for Rs 2 lakh.", citations: [RBI] }));
    const r = await (await ask(post({ question: "What LTV applies to a Rs 2 lakh loan?", locale: "en", recordId: "rec_ai_ok" }))).json();
    expect(r).toMatchObject({ answer: "Density 17.85 fits 22K; LTV up to 85% for Rs 2 lakh.", citations: [RBI], source: "lyzr" });
    const msg = JSON.parse(sent().message);
    expect(msg.record_context).toMatchObject({ recordId: "rec_ai_ok", declaredKarat: 22, huid: "K7P2M9", densityGcm3: { value: 17.85 } });
    expect(sent().message).not.toContain("Asha");
    expect(sent().message).not.toContain("Kundanvi");
  });

  it("uses the newest version of the record", async () => {
    fetchMock.mockResolvedValue(reply({ answer: "ok", citations: [] }));
    await ask(post({ question: "Can we lend on this?", locale: "en", recordId: "rec_ai_two" }));
    expect(JSON.parse(sent().message).record_context).toMatchObject({ version: 2, declaredKarat: 18 });
  });

  it("replaces an answer that brings in a number from nowhere with the guard notice", async () => {
    fetchMock.mockResolvedValue(reply({ answer: "You can lend up to Rs 1,70,000 on it.", citations: [RBI] }));
    const r = await (await ask(post({ question: "How much can we lend?", locale: "hi", recordId: "rec_ai_ok" }))).json();
    expect(r).toEqual({ answer: ai("hi", "ask.guarded"), citations: [RBI], source: "guard" });
  });

  it("404 for an unknown record; a jeweller sees only its own org's records", async () => {
    expect((await ask(post({ question: "x", locale: "en", recordId: "rec_missing" }))).status).toBe(404);
    current = op({ id: "op_other_shop", orgId: "org_other", orgKind: "jeweller", role: "jeweller" });
    expect((await ask(post({ question: "x", locale: "en", recordId: "rec_ai_ok" }))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
    current = op({ id: "op_shop", orgId: "org_demo_kundanvi", orgKind: "jeweller", role: "jeweller" });
    fetchMock.mockResolvedValue(reply({ answer: "ok", citations: [] }));
    expect((await ask(post({ question: "x", locale: "en", recordId: "rec_ai_ok" }))).status).toBe(200);
  });
});

describe("POST /api/ai/ask conversation sessions", () => {
  it("one Lyzr session per operator conversation, never shared, never cached", async () => {
    fetchMock.mockImplementation(async () => reply({ answer: "ok", citations: [] }));
    await ask(post({ question: "and for Rs 6 lakh?", locale: "en", conversationId: "conv-12345678" }));
    await ask(post({ question: "and for Rs 6 lakh?", locale: "en", conversationId: "conv-12345678" }));
    current = op({ id: "op_lender_b", orgId: "org_demo_lender_b" });
    await ask(post({ question: "and for Rs 6 lakh?", locale: "en", conversationId: "conv-12345678" }));
    expect(fetchMock).toHaveBeenCalledTimes(3); // the cache would have answered the second call
    expect(sent(0).session_id).toBe(sessionIdFor("id-pqa", "op_lender_a", "conv-12345678"));
    expect(sent(1).session_id).toBe(sent(0).session_id);
    expect(sent(2).session_id).toBe(sessionIdFor("id-pqa", "op_lender_b", "conv-12345678"));
    expect(sent(2).session_id).not.toBe(sent(0).session_id);
  });

  it("without a conversation each call is a fresh session", async () => {
    fetchMock.mockImplementation(async () => reply({ answer: "ok", citations: [] }));
    await ask(post({ question: "q1", locale: "en" }));
    await ask(post({ question: "q2", locale: "en" }));
    expect(sent(0).session_id).not.toBe(sent(1).session_id);
  });

  it("rejects a malformed conversation id", async () => {
    expect((await ask(post({ question: "q", locale: "en", conversationId: "bad id with spaces" }))).status).toBe(400);
  });
});

describe("POST /api/ai/memo", () => {
  const body = { recordId: "rec_ai_ok", rateINRPerG24k: 7500, loanINR: 60000, deductionsG: 0.34, locale: "en" };
  const narrative = (o: Partial<{ summary: string; rules: unknown[]; checks: string[]; red_flags: string[] }> = {}) => ({
    summary: "The loan asked for is within the maximum loan at the low value of 78750.",
    rules: [{ text: "LTV up to 85% for loans up to Rs 2.5 lakh.", citation: RBI }],
    checks: ["Assay at sanction.", "Check HUID K7P2M9 in BIS Care.", "Re-check at release."],
    red_flags: [],
    ...o,
  });

  it("computes every number in code and takes the agent's wording when it adds none", async () => {
    fetchMock.mockResolvedValue(reply(narrative()));
    const r = await (await memo(post(body))).json();
    expect(r.numbers).toMatchObject({ netWeightG: 12, valueINR: { low: 78750, high: 82500 }, ltvPct: 85, maxLoanINR: { low: 66937, high: 70125 }, loanVsMax: "within" });
    expect(r.findings).toEqual({ checks: ["assay_at_sanction", "huid_bis_care", "release_recheck"], redFlags: [] });
    expect(r.source).toBe("lyzr");
    expect(r.narrative.rules[0].citation).toBe(RBI);
    const msg = JSON.parse(sent().message);
    expect(msg.task).toBe("appraisal_memo");
    expect(msg.computed.maxLoanINR).toEqual({ low: 66937, high: 70125 });
    expect(sent().message).not.toContain("Asha");
  });

  it("falls back to the template when the wording adds a number, drops a check or cites nothing known", async () => {
    for (const bad of [narrative({ summary: "Lend up to 75000." }), narrative({ checks: ["Assay."] }), narrative({ rules: [{ text: "LTV rules apply.", citation: "https://example.com" }] })]) {
      __resetLyzr();
      fetchMock.mockResolvedValueOnce(reply(bad));
      const r = await (await memo(post(body))).json();
      expect(r.source).toBe("template");
      expect(r.narrative.summary).toBe(ai("en", "memo.summary.within"));
    }
  });

  it("raises the tampered flag from the stored hash, and the registry flag from the pledge event", async () => {
    const db = await getDb();
    await db.insert(events).values({ id: "ev_pledge_flag", orgId: "org_demo_lender_a", operatorId: "op_lender_a", kind: "pledge", recordId: "rec_ai_tampered", result: "flag", detail: { outcome: "flag" }, createdAt: new Date() });
    vi.stubEnv("LYZR_API_KEY", "");
    const r = await (await memo(post({ ...body, recordId: "rec_ai_tampered", pledgeEventId: "ev_pledge_flag" }))).json();
    expect(r.findings.redFlags).toEqual(["tampered", "registry_match"]);
    expect(r.source).toBe("template");
    expect(r.saved).toBe(true);
    const [row] = await db.select().from(events).where(eq(events.id, "ev_pledge_flag"));
    expect(row.detail).toMatchObject({ outcome: "flag", memo: { numbers: { ltvPct: 85 }, source: "template" } });
  });

  it("does not save onto another org's event, and refuses a jeweller or a bad amount", async () => {
    const db = await getDb();
    await db.insert(events).values({ id: "ev_other_org", orgId: "org_demo_lender_b", operatorId: "op_lender_a", kind: "pledge", result: "pass", createdAt: new Date() });
    vi.stubEnv("LYZR_API_KEY", "");
    expect((await (await memo(post({ ...body, pledgeEventId: "ev_other_org" }))).json()).saved).toBe(false);
    expect((await memo(post({ ...body, loanINR: 0 }))).status).toBe(400);
    expect((await memo(post({ ...body, deductionsG: 20 }))).status).toBe(400);
    current = op({ role: "jeweller", orgKind: "jeweller", orgId: "org_demo_kundanvi" });
    expect((await memo(post(body))).status).toBe(403);
  });
});
