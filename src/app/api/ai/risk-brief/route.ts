// POST /api/ai/risk-brief { aggregates, locale? } (risk or appraiser token) → { brief, flags[], source }.
// Personal fields are dropped before sending; a brief that adds any number not in the aggregates,
// or any Lyzr failure, returns the template notice (source "template").
import { z } from "zod";
import { t } from "@/lib/i18n";
import { callAgent, LyzrError, lyzrReady } from "@/lib/lyzr/client";
import { requireOperator } from "@/lib/lyzr/auth-stub"; // integration: "@/lib/server/auth"
import { handle, httpError, json, readJsonBody } from "@/lib/lyzr/http";
import { acceptBrief, stripPersonal } from "@/lib/lyzr/tasks";

const Body = z.object({
  aggregates: z.record(z.string(), z.unknown()),
  locale: z.enum(["en", "hi", "kn"]).default("en"),
});

export const POST = handle(async (req) => {
  await requireOperator(req, ["risk", "appraiser"]);
  const { aggregates, locale } = await readJsonBody(req, Body, 64_000);
  if (lyzrReady("risk-analyst")) {
    const message = JSON.stringify({ locale, aggregates: stripPersonal(aggregates) });
    if (message.length > 20_000) throw httpError(413, "aggregates too large for a brief");
    try {
      const ok = acceptBrief(await callAgent("risk-analyst", message, { locale }), message);
      if (ok) return json({ ...ok, source: "lyzr" });
    } catch (e) {
      if (!(e instanceof LyzrError)) throw e;
    }
  }
  return json({ brief: t(locale, "risk.fallback"), flags: [], source: "template" });
});
