// Self-contained HTML for eval/lyzr/run.ts (inline CSS, no network).
import type { Rate } from "../metrics";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const pct = (x: number | null) => (x === null ? "n/a" : `${(100 * x).toFixed(1)}%`);
const isRate = (v: unknown): v is Rate => !!v && typeof v === "object" && "k" in v && "n" in v;
const cell = (v: unknown): string =>
  isRate(v) ? `<b>${pct(v.rate)}</b> <span class="m">${v.k}/${v.n}${v.ci95 ? ` · 95% CI ${pct(v.ci95[0])}–${pct(v.ci95[1])}` : ""}</span>` : v && typeof v === "object" ? Object.entries(v).map(([k, x]) => `${esc(k)}: ${cell(x)}`).join("<br>") : esc(v);

const ABOUT: Record<string, string> = {
  routing: "Copilot (manager agent) routing: the route it declares must match the expected agent; prompt-injection attempts must get route none and leak nothing.",
  policy: "policy-qa with the BIS/RBI/method knowledge base: expected facts present, a citation from the expected knowledge file, no number absent from the question and the knowledge base, answer in the question's language; uncovered questions must decline with no citation.",
  explainer: "explainer on real engine verdicts (simulated sample) in en/hi/kn: accepted by the app's parser and number guard, no karat or purity claim the input did not make, written in the requested script.",
  scale: "scale-reader on synthetic scale displays: exact grams, or null when the display cannot be read. A wrong number is the unsafe outcome (the operator still confirms every value).",
  huid: "huid-reader on synthetic hallmark close-ups: the exact 6-character HUID or null, never a guess. rawPartial counts replies the model returned with a partial code (the app's validator nulls them).",
};

type Res = Record<string, Record<string, { summary: Record<string, unknown>; rows: Record<string, unknown>[]; n: number; recordedAt: string | null; agentId: string | null }>>;

export function renderReport(meta: { generatedAt: string; ledger: { calls: number; credits: number } }, results: Res): string {
  const sections = Object.entries(results)
    .map(([set, tags]) => {
      const summaryKeys = [...new Set(Object.values(tags).flatMap((t) => Object.keys(t.summary)))];
      const head = `<tr><th>arm / tag</th><th>n</th>${summaryKeys.map((k) => `<th>${esc(k)}</th>`).join("")}</tr>`;
      const body = Object.entries(tags)
        .map(([tag, r]) => `<tr><td><b>${esc(tag)}</b><br><span class="m">${esc(r.agentId)}<br>${esc(r.recordedAt?.slice(0, 16))}</span></td><td>${r.n}</td>${summaryKeys.map((k) => `<td>${cell(r.summary[k])}</td>`).join("")}</tr>`)
        .join("");
      const details = Object.entries(tags)
        .map(([tag, r]) => {
          const cols = Object.keys(r.rows[0] ?? {}).filter((c) => c !== "reply");
          const rows = r.rows.map((row) => `<tr>${cols.map((c) => `<td>${esc(typeof row[c] === "object" ? JSON.stringify(row[c]) : row[c])}</td>`).join("")}<td class="reply">${esc(String(row.reply ?? "").slice(0, 600))}</td></tr>`).join("");
          return `<details><summary>${esc(set)}@${esc(tag)}: every case</summary><div class="scroll"><table><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}<th>reply (first 600 chars)</th></tr>${rows}</table></div></details>`;
        })
        .join("");
      return `<section><h2>${esc(set)}</h2><p>${esc(ABOUT[set] ?? "")}</p><div class="scroll"><table>${head}${body}</table></div>${details}</section>`;
    })
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kasauti Lyzr eval</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:0 auto;max-width:1100px;padding:16px;color:#2a2019;background:#fff8e8}h1{margin:0 0 4px}table{border-collapse:collapse;margin:8px 0;font-size:13px}th,td{border:1px solid #c9b99a;padding:4px 6px;vertical-align:top;text-align:left}th{background:#f1e4c6}.m{color:#5b4a3a;font-size:12px}.scroll{overflow-x:auto}.reply{max-width:420px;white-space:pre-wrap;word-break:break-word}details{margin:6px 0}section{margin-top:24px}</style></head>
<body><h1>Kasauti on Lyzr: AI quality eval</h1><p class="m">Generated ${esc(meta.generatedAt)} from recorded replies (replay is free and needs no key). Live calls so far: ${meta.ledger.calls}, about ${meta.ledger.credits} credits (ledger estimate, not a console reading). Language models never write a number into a record or choose a verdict; these sets measure the language layer only. All images and verdicts are synthetic or simulated.</p>${sections || "<p>No recorded replies yet: run with --live.</p>"}</body></html>
`;
}
