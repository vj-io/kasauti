// POST /api/ai/explain { verdict, locale } → { headline, explanation, nextStep, source }.
// No auth (cheap, cached), so each client IP is limited to 30 calls a minute. The explainer may
// only rephrase the template text; any added number, broken JSON or Lyzr failure returns the
// template (source "template").
import { z } from "zod";
import { OUTCOMES } from "@/lib/i18n/common";
import { REASON_CODES } from "@/lib/i18n/reasons";
import { callAgent, LyzrError, lyzrReady } from "@/lib/lyzr/client";
import { handle, httpError, json, readJsonBody } from "@/lib/lyzr/http";
import { allow, clientIp } from "@/lib/server/rate-limit";
import { acceptExplanation, explainerMessage, templateExplanation, type ExplainVerdict } from "@/lib/lyzr/tasks";
import type { Reason } from "@/lib/types";

const Body = z.object({
  locale: z.enum(["en", "hi", "kn"]),
  verdict: z.object({
    outcome: z.enum(OUTCOMES),
    reasons: z
      .array(
        z.object({
          code: z.enum(REASON_CODES as [Reason["code"], ...Reason["code"][]]),
          params: z.record(z.string(), z.union([z.number(), z.string().max(80)])).optional(),
          weight: z.number(),
        }),
      )
      .max(30),
  }),
});

export const POST = handle(async (req) => {
  if (!allow(`explain:${clientIp(req)}`)) throw httpError(429, "too many explanations from this address; try again in a minute");
  const { verdict, locale } = await readJsonBody(req, Body, 64_000);
  const v = verdict as ExplainVerdict;
  if (lyzrReady("explainer")) {
    const message = explainerMessage(v, locale);
    try {
      const ok = acceptExplanation(await callAgent("explainer", message, { locale }), message);
      if (ok) return json({ ...ok, source: "lyzr" });
    } catch (e) {
      if (!(e instanceof LyzrError)) throw e;
    }
  }
  return json({ ...templateExplanation(v, locale), source: "template" });
});
