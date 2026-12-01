// What each /api/ai route sends to its agent, and how a reply is accepted or rejected.
// Pure functions: the routes add auth, the network and fallbacks.
import { t } from "@/lib/i18n";
import { reasonText } from "@/lib/i18n/reasons";
import type { Locale, Verdict } from "@/lib/types";
import { introducedNumbers, parseJsonObject } from "./guard";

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
export function askMessage(question: string, locale: Locale, recordId?: string): string {
  return JSON.stringify({ locale, question, ...(recordId ? { record_id: recordId } : {}) });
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
