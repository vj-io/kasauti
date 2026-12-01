// POST /api/ai/ask { question, locale, recordId?, conversationId? } (operator token)
//   → { answer, citations[], source: "lyzr" | "guard" }.
// Calls policy-qa (BIS, RBI and Kasauti-method knowledge base). With recordId, the server loads the
// record's latest version (if this operator may see it) and sends a compact, PII-free context.
// With conversationId, the call runs in that operator's own Lyzr session, so follow-ups work.
// Number guard: the answer may quote only numbers in the question, the record context or the
// knowledge files it cites; anything else is replaced by a notice (source "guard").
// Routing: the copilot manager agent is measured in eval/lyzr (routing.jsonl); lyzr/README.md says
// why Ask still calls policy-qa directly.
import { z } from "zod";
import { agentId, callAgent, LyzrError, lyzrReady } from "@/lib/lyzr/client";
import { requireOperator } from "@/lib/server/auth";
import { handle, json, readJsonBody } from "@/lib/lyzr/http";
import { knowledge } from "@/lib/lyzr/kb";
import { latestVisibleRecord } from "@/lib/lyzr/record-access";
import { ai } from "@/lib/lyzr/strings";
import { acceptAnswer, askMessage, recordContext, sessionIdFor } from "@/lib/lyzr/tasks";

const Body = z.object({
  question: z.string().trim().min(1).max(500),
  locale: z.enum(["en", "hi", "kn"]),
  recordId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
  conversationId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
});

export const POST = handle(async (req) => {
  const op = await requireOperator(req);
  const { question, locale, recordId, conversationId } = await readJsonBody(req, Body, 4_000);
  const context = recordId ? recordContext((await latestVisibleRecord(op, recordId)).payload, locale) : undefined;
  if (!lyzrReady("policy-qa")) return json({ error: "ai_unavailable" }, 503);
  const message = askMessage(question, locale, context);
  const id = agentId("policy-qa");
  const sessionId = conversationId && id ? sessionIdFor(id, op.id, conversationId) : undefined;
  try {
    const r = acceptAnswer(await callAgent("policy-qa", message, { locale, sessionId }), message, knowledge());
    if (!r.ok) return json({ answer: ai(locale, "ask.guarded"), citations: r.citations, source: "guard" });
    return json({ answer: r.answer, citations: r.citations, source: "lyzr" });
  } catch (e) {
    if (!(e instanceof LyzrError)) throw e;
    return json({ error: e.code === "cap_reached" ? "daily_cap_reached" : "ai_unavailable" }, 503);
  }
});
