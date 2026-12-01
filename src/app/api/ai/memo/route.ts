// POST /api/ai/memo { recordId, rateINRPerG24k, loanINR, deductionsG?, pledgeEventId?, locale } (appraiser or risk token)
//   → { numbers, findings, narrative, source: "lyzr" | "template", saved, ltvSource }.
// Lender appraisal memo. Every number comes from src/lib/lyzr/memo.ts (code, from the signed record,
// the typed rate and loan amount, and the RBI LTV table). Checks and red flags are decided in code:
// tampered = the stored payload no longer matches its signed hash; registry match = the pledge
// check this memo belongs to was a flag. policy-qa writes the wording (rules with citations, checks,
// red flags); any added number, dropped line or unknown citation returns the template wording.
// With pledgeEventId (this org's pledge CheckEvent), the memo is saved into that event's detail.
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { events } from "@/db/schema";
import { callAgent, LyzrError, lyzrReady } from "@/lib/lyzr/client";
import { handle, httpError, json, readJsonBody } from "@/lib/lyzr/http";
import { knowledge } from "@/lib/lyzr/kb";
import { computeMemo, memoFindings, RBI_LTV, templateMemo } from "@/lib/lyzr/memo";
import { latestVisibleRecord } from "@/lib/lyzr/record-access";
import { acceptMemo, memoMessage, recordContext } from "@/lib/lyzr/tasks";
import { requireOperator } from "@/lib/server/auth";

const Body = z.object({
  recordId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  rateINRPerG24k: z.number().positive().max(1_000_000),
  loanINR: z.number().positive().max(1_000_000_000),
  deductionsG: z.number().min(0).max(10_000).default(0),
  pledgeEventId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
  locale: z.enum(["en", "hi", "kn"]),
});

export const POST = handle(async (req) => {
  const op = await requireOperator(req, ["appraiser", "risk"]);
  const b = await readJsonBody(req, Body, 4_000);
  const { payload, tampered } = await latestVisibleRecord(op, b.recordId);
  const db = await getDb();
  const [event] = b.pledgeEventId
    ? await db.select().from(events).where(and(eq(events.id, b.pledgeEventId), eq(events.orgId, op.orgId)))
    : [];
  let numbers;
  try {
    numbers = computeMemo({ payload, rateINRPerG24k: b.rateINRPerG24k, loanINR: b.loanINR, deductionsG: b.deductionsG });
  } catch (e) {
    if (e instanceof RangeError) throw httpError(400, e.message);
    throw e;
  }
  const findings = memoFindings(payload, { tampered, registryMatch: event?.result === "flag" });
  let narrative = null;
  if (lyzrReady("policy-qa")) {
    const message = memoMessage(b.locale, recordContext(payload, b.locale), numbers, findings);
    try {
      narrative = acceptMemo(await callAgent("policy-qa", message, { locale: b.locale }), message, findings, knowledge());
    } catch (e) {
      if (!(e instanceof LyzrError)) throw e;
    }
  }
  const source = narrative ? "lyzr" : "template";
  narrative ??= templateMemo(b.locale, numbers, findings);
  const memo = { numbers, findings, narrative, source, ltvSource: { source: RBI_LTV.source, url: RBI_LTV.url }, at: new Date().toISOString() };
  let saved = false;
  if (event) {
    await db
      .update(events)
      .set({ detail: sql`coalesce(${events.detail}, '{}'::jsonb) || jsonb_build_object('memo', ${JSON.stringify(memo)}::jsonb)` })
      .where(eq(events.id, event.id));
    saved = true;
  }
  return json({ ...memo, saved });
});
