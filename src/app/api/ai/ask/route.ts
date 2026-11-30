// POST /api/ai/ask { question, locale, recordId? } (operator token) → { answer, citations[] }.
// The copilot routes policy questions to policy-qa (BIS, RBI, Kasauti method knowledge base).
import { z } from "zod";
import { callAgent, LyzrError, lyzrReady } from "@/lib/lyzr/client";
import { requireOperator } from "@/lib/lyzr/auth-stub"; // integration: "@/lib/server/auth"
import { handle, json, readJsonBody } from "@/lib/lyzr/http";
import { askMessage, parseAnswer } from "@/lib/lyzr/tasks";

const Body = z.object({
  question: z.string().trim().min(1).max(500),
  locale: z.enum(["en", "hi", "kn"]),
  recordId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
});

export const POST = handle(async (req) => {
  await requireOperator(req);
  const { question, locale, recordId } = await readJsonBody(req, Body, 4_000);
  if (!lyzrReady("copilot")) return json({ error: "ai_unavailable" }, 503);
  try {
    return json(parseAnswer(await callAgent("copilot", askMessage(question, locale, recordId), { locale })));
  } catch (e) {
    if (!(e instanceof LyzrError)) throw e;
    return json({ error: e.code === "cap_reached" ? "daily_cap_reached" : "ai_unavailable" }, 503);
  }
});
