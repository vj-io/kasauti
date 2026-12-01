// What each /api/ai route sends to its agent, and how a reply is accepted or rejected.
// Pure functions: the routes add auth, the network and fallbacks.
import { createHash } from "node:crypto";
import { t } from "@/lib/i18n";
import { reasonText } from "@/lib/i18n/reasons";
import type { Locale, RecordPayload, Verdict } from "@/lib/types";
import { introducedNumbers, parseJsonObject } from "./guard";
import { citedFiles, type Kb } from "./kb";
import type { MemoNarrative, MemoNumbers } from "./memo";

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);

// --- explain ---
export type ExplainVerdict = Pick<Verdict, "outcome" | "reasons">;

const topReasons = (v: ExplainVerdict, locale: Locale, n: number) =>
  [...v.reasons].sort((a, b) => b.weight - a.weight).slice(0, n).map((r) => reasonText(locale, r));

/** The explainer's input: the verdict already rendered by the i18n templates, so every number
 *  the model may repeat is in this string and the guard can check against it. */
export function explainerMessage(v: ExplainVerdict, locale: Locale): string {
  return JSON.stringify({
    locale,
    outcome: v.outcome,
    outcome_label: t(locale, `outcome.${v.outcome}`),
    outcome_meaning: t(locale, `outcome.${v.outcome}.meaning`),
    reasons: topReasons(v, locale, 5),
    next_step: t(locale, `next.${v.outcome}`),
  });
}

export function templateExplanation(v: ExplainVerdict, locale: Locale) {
  return {
    headline: t(locale, `outcome.${v.outcome}`),
    explanation: [t(locale, `outcome.${v.outcome}.meaning`), ...topReasons(v, locale, 3)].join(" "),
    nextStep: t(locale, `next.${v.outcome}`),
  };
}

/** Accepts the explainer's JSON only if all three fields are present, short, and add no number. */
export function acceptExplanation(raw: string, message: string) {
  const o = parseJsonObject(raw);
  const headline = str(o?.headline, 120);
  const explanation = str(o?.explanation, 900);
  const nextStep = str(o?.next_step, 300);
  if (!headline || !explanation || !nextStep) return null;
  return introducedNumbers(`${headline}\n${explanation}\n${nextStep}`, message).length ? null : { headline, explanation, nextStep };
}

// --- read-scale ---
export const SCALE_PROMPT =
  "Read the weight on the scale display in the attached photo. Reply with the JSON object only.";

/** Validates the scale-reader's JSON: grams only, 0 < g < 2000, at most 3 decimals. The operator
 *  still confirms the value in the UI. An unstable display caps confidence at 0.3. */
export function parseScaleReading(raw: string) {
  const o = parseJsonObject(raw);
  if (!o || String(o.unit ?? "").toLowerCase() !== "g") return null;
  const text = typeof o.value_g === "number" ? String(o.value_g) : typeof o.value_g === "string" ? o.value_g.trim() : "";
  if (!/^\d{1,4}(\.\d{1,3})?$/.test(text)) return null;
  const valueG = Number(text);
  if (!(valueG > 0 && valueG < 2000)) return null;
  const stable = o.stable === true;
  const c = typeof o.confidence === "number" ? Math.min(1, Math.max(0, o.confidence)) : 0;
  return { valueG, confidence: stable ? c : Math.min(c, 0.3), stable, raw };
}

// --- read-huid ---
export const HUID_PROMPT = "Read the BIS hallmark in the attached close-up photo. Reply with the JSON object only.";

/** Validates the huid-reader's JSON. The HUID must be exactly 6 of A-Z 0-9 (spaces dropped, upper-cased),
 *  else null with zero confidence; a purity mark is kept only if it looks like one ("22K916", "916").
 *  The operator always confirms or types the HUID, and it is never treated as proof of purity. */
export function parseHuidReading(raw: string) {
  const o = parseJsonObject(raw);
  if (!o) return null;
  const text = typeof o.huid === "string" ? o.huid.replace(/\s+/g, "").toUpperCase() : "";
  const huid = /^[A-Z0-9]{6}$/.test(text) ? text : null;
  const mark = typeof o.purity_mark === "string" ? o.purity_mark.replace(/\s+/g, "").toUpperCase() : "";
  const c = typeof o.confidence === "number" ? Math.min(1, Math.max(0, o.confidence)) : 0;
  return {
    huid,
    bisLogo: o.bis_logo === true,
    purityMark: /^(\d{2}K)?\d{3}$/.test(mark) ? mark : null,
    confidence: huid ? c : 0,
    raw,
  };
}

// --- ask ---
/** What a lender may see of a record in Ask: the piece's facts only. No shop, operator, org, note,
 *  photo, fingerprint or consent field, so nothing personal or free-text reaches the model. Numbers
 *  are copied from the record (rounded for display), so the number guard can check against them. */
export function recordContext(p: RecordPayload, locale: Locale) {
  const m = p.measurement;
  const v = p.verdict;
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const provenance = {
    weightAir: m.weightAir.provenance,
    weightWater: m.weightWater.provenance,
    waterTemp: m.waterTempC.provenance,
    probe: m.probe?.provenance ?? null,
  };
  return {
    recordId: p.recordId,
    version: p.version,
    testedOn: p.createdAt.slice(0, 10),
    declaredKarat: p.declaration.karat,
    pieceType: p.declaration.pieceType,
    hollowPossible: p.declaration.hollowPossible,
    hasStones: p.declaration.hasStones,
    verdict: { outcome: v.outcome, label: t(locale, `outcome.${v.outcome}`), reasons: [...v.reasons].sort((a, b) => b.weight - a.weight).slice(0, 5).map((x) => reasonText(locale, x)) },
    densityGcm3: { value: r2(v.density.value), low: r2(v.density.low), high: r2(v.density.high) },
    karatRange: v.outcome === "hollow" || !v.karatRange ? null : { low: Math.round(v.karatRange.low * 10) / 10, high: Math.round(v.karatRange.high * 10) / 10 },
    weightAirG: m.weightAir.value,
    weightWaterG: m.weightWater.value,
    waterTempC: m.waterTempC.value,
    probe: m.probe ? { surfaceIndex: m.probe.surfaceIndex, depthIndex: m.probe.depthIndex, ferromagnetic: m.probe.ferromagnetic } : null,
    provenance,
    simulated: Object.values(provenance).includes("simulated"),
    huid: p.huid?.value ?? null,
    valuation: p.valuation
      ? { ratePerGram24kINR: p.valuation.ratePerGram24k.value, netWeightG: p.valuation.netWeightG, valueLowINR: p.valuation.valueLowINR, valueHighINR: p.valuation.valueHighINR }
      : null,
    engineVersion: v.engineVersion,
  };
}
export type RecordContext = ReturnType<typeof recordContext>;

export function askMessage(question: string, locale: Locale, context?: RecordContext): string {
  return JSON.stringify({ locale, question, ...(context ? { record_context: context } : {}) });
}

export function parseAnswer(raw: string): { answer: string; citations: string[] } {
  const o = parseJsonObject(raw);
  const answer = str(o?.answer, 4000);
  if (answer) {
    const cites = Array.isArray(o!.citations) ? o!.citations.filter((c): c is string => typeof c === "string") : [];
    return { answer, citations: cites.slice(0, 8).map((c) => c.slice(0, 300)) };
  }
  return { answer: raw.trim(), citations: [...new Set(raw.match(/https?:\/\/[^\s)\]>"']+[^\s)\]>"'.,;]/g) ?? [])].slice(0, 8) };
}

/** Ask's number guard: the answer may quote only numbers in the message sent (question and record
 *  context) or in the knowledge files it cites. Anything else (a computed loan amount, a price, a
 *  karat) rejects the answer. */
export function acceptAnswer(raw: string, message: string, kb: Kb) {
  const { answer, citations } = parseAnswer(raw);
  const allowed = [message, ...[...citedFiles(citations, kb)].map((f) => kb[f])].join("\n");
  const introduced = introducedNumbers(answer, allowed);
  return { ok: introduced.length === 0, answer, citations, introduced };
}

/** One Lyzr session per operator conversation: the operator id is hashed in on the server, so two
 *  operators can never share a session even if a client reuses a conversation id. */
export function sessionIdFor(agentId: string, operatorId: string, conversationId: string): string {
  return `${agentId}-${createHash("sha256").update(`${operatorId}\0${conversationId}`).digest("hex").slice(0, 32)}`;
}

// --- appraisal memo ---
/** What policy-qa gets for the memo: the record's facts, the numbers code computed, and the checks
 *  and red flags code decided. It writes the wording; it may not add a number. */
export function memoMessage(locale: Locale, context: RecordContext, numbers: MemoNumbers, findings: { checks: string[]; redFlags: string[] }): string {
  return JSON.stringify({ task: "appraisal_memo", locale, record_context: context, computed: numbers, checks: findings.checks, red_flags: findings.redFlags });
}

/** Accepts the agent's memo wording only if it keeps one line per check and red flag, cites at least
 *  one knowledge-base source, and quotes no number outside the message and the cited sources. */
export function acceptMemo(raw: string, message: string, findings: { checks: string[]; redFlags: string[] }, kb: Kb): MemoNarrative | null {
  const o = parseJsonObject(raw);
  const summary = str(o?.summary, 600);
  const list = (v: unknown, n: number) => (Array.isArray(v) && v.length === n && v.every((x) => str(x, 400)) ? (v as string[]).map((x) => x.trim()) : null);
  const checks = list(o?.checks, findings.checks.length);
  const redFlags = list(o?.red_flags, findings.redFlags.length);
  const rules = Array.isArray(o?.rules)
    ? o.rules
        .slice(0, 6)
        .map((r) => ({ text: str((r as { text?: unknown })?.text, 400), citation: str((r as { citation?: unknown })?.citation, 300) }))
        .filter((r): r is { text: string; citation: string } => !!r.text && !!r.citation)
    : [];
  if (!summary || !checks || !redFlags || !rules.length) return null;
  const cited = citedFiles(rules.map((r) => r.citation), kb);
  if (!cited.size) return null;
  const allowed = [message, ...[...cited].map((f) => kb[f])].join("\n");
  const text = [summary, ...rules.map((r) => r.text), ...checks, ...redFlags].join("\n");
  return introducedNumbers(text, allowed).length ? null : { summary, rules, checks, redFlags };
}

// --- risk-brief ---
const PERSONAL = /phone|mobile|email|address|customer|operatorName|^name$/i;

/** Drops personal fields at any depth (defence in depth; dashboard aggregates should carry none). */
export function stripPersonal(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stripPersonal);
  if (v && typeof v === "object")
    return Object.fromEntries(Object.entries(v).filter(([k]) => !PERSONAL.test(k)).map(([k, x]) => [k, stripPersonal(x)]));
  return v;
}

export function acceptBrief(raw: string, message: string) {
  const o = parseJsonObject(raw);
  const brief = str(o?.brief, 1500);
  const flags = Array.isArray(o?.flags) ? o.flags.filter((f): f is string => typeof f === "string" && f.length <= 300).slice(0, 10) : null;
  if (!brief || !flags) return null;
  return introducedNumbers([brief, ...flags].join("\n"), message).length ? null : { brief, flags };
}
