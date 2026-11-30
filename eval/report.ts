// Self-contained HTML report (inline CSS and SVG, no network) for eval/run.ts.
import { OUTCOMES, TRUTHS, type Metrics, type Rate } from "./metrics";

interface ReportInput {
  meta: {
    engineVersion: string;
    dataFile: string;
    dataSha256: string;
    fellBackToSample: boolean;
    generatedAt: string;
    model: Record<string, unknown>;
  };
  metrics: Metrics;
  fingerprint: unknown;
  rows: { line: number; pieceId: string; truth: string; truthSource: string; outcome: string; confidence: number; densityGcm3: number; sigmaGcm3: number; reasons: string[] }[];
}

const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const pct = (x: number | null) => (x === null ? "n/a" : `${(100 * x).toFixed(1)}%`);
const ci = (r: Rate) => (r.ci95 ? `${pct(r.ci95[0])} – ${pct(r.ci95[1])}` : "n/a");

function confusionSvg(m: Metrics): string {
  const cw = 92, ch = 40, left = 96, top = 56;
  const w = left + cw * OUTCOMES.length + 8, h = top + ch * TRUTHS.length + 8;
  let s = `<svg viewBox="0 0 ${w} ${h}" width="${w}" role="img" aria-label="Confusion matrix: rows are truth, columns are engine outcome" font-family="system-ui,sans-serif" font-size="13">`;
  s += `<text x="${left}" y="16" fill="#555">engine outcome →</text><text x="4" y="${top - 8}" fill="#555">truth ↓</text>`;
  OUTCOMES.forEach((o, j) => (s += `<text x="${left + j * cw + cw / 2}" y="${top - 8}" text-anchor="middle" font-weight="600">${o}</text>`));
  TRUTHS.forEach((t, i) => {
    const rowTotal = OUTCOMES.reduce((a, o) => a + m.confusion[t][o], 0);
    s += `<text x="${left - 8}" y="${top + i * ch + ch / 2 + 4}" text-anchor="end" font-weight="600">${t} (${rowTotal})</text>`;
    OUTCOMES.forEach((o, j) => {
      const n = m.confusion[t][o];
      const frac = rowTotal ? n / rowTotal : 0;
      const light = Math.round(97 - 55 * frac);
      s += `<rect x="${left + j * cw}" y="${top + i * ch}" width="${cw - 2}" height="${ch - 2}" fill="hsl(210 45% ${light}%)"/>`;
      s += `<text x="${left + j * cw + cw / 2}" y="${top + i * ch + ch / 2 + 4}" text-anchor="middle" fill="${light < 60 ? "#fff" : "#111"}">${n}</text>`;
    });
  });
  return s + "</svg>";
}

function reliabilitySvg(m: Metrics): string {
  const size = 300, pad = 40;
  const X = (p: number) => pad + p * size;
  const Y = (p: number) => pad + (1 - p) * size;
  let s = `<svg viewBox="0 0 ${size + 2 * pad} ${size + 2 * pad}" width="${size + 2 * pad}" role="img" aria-label="Reliability diagram: accuracy per confidence bin against the diagonal" font-family="system-ui,sans-serif" font-size="11">`;
  s += `<rect x="${pad}" y="${pad}" width="${size}" height="${size}" fill="#fafafa" stroke="#999"/>`;
  for (const b of m.reliability.bins) {
    if (!b.n) continue;
    s += `<rect x="${X(b.low) + 1}" y="${Y(b.accuracy!)}" width="${size / 10 - 2}" height="${Y(0) - Y(b.accuracy!)}" fill="#3b6ea8" opacity="0.8"/>`;
    s += `<text x="${X(b.low) + size / 20}" y="${Y(b.accuracy!) - 4}" text-anchor="middle">n=${b.n}</text>`;
  }
  s += `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(1)}" y2="${Y(1)}" stroke="#c0392b" stroke-dasharray="4 3"/>`;
  for (const t of [0, 0.5, 1]) {
    s += `<text x="${X(t)}" y="${Y(0) + 16}" text-anchor="middle">${t}</text><text x="${X(0) - 6}" y="${Y(t) + 4}" text-anchor="end">${t}</text>`;
  }
  s += `<text x="${X(0.5)}" y="${size + 2 * pad - 4}" text-anchor="middle">leading answer's probability</text>`;
  s += `<text transform="translate(12 ${Y(0.5)}) rotate(-90)" text-anchor="middle">fraction correct</text>`;
  return s + "</svg>";
}

function flatten(obj: unknown, prefix = ""): [string, string][] {
  if (obj === null || typeof obj !== "object") return [[prefix || "value", String(obj)]];
  if (Array.isArray(obj))
    return [[prefix, obj.length <= 10 && obj.every((x) => typeof x !== "object") ? obj.join(", ") : `array of ${obj.length}`]];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k));
}

export function renderReport({ meta, metrics: m, fingerprint, rows }: ReportInput): string {
  const simulated = m.simulatedRows > 0;
  const headline: [string, Rate, string][] = [
    ["Fake recall (plated + imitation called plated or not_gold)", m.fakeRecall, "≥ 95%"],
    ["Fakes passed as genuine (called consistent)", m.fakePassedAsGenuine, "0"],
    ["Genuine false alarm (called plated, not_gold or hollow)", m.genuineFalseAlarm, "≤ 5%"],
    ["Ambiguous handled safely (hollow → hollow/abstain, stone → abstain)", m.ambiguousHandledSafely, "100%"],
    ["Abstention, all rows", m.abstention, "—"],
    ["Accuracy on answered rows", m.answeredAccuracy, "—"],
  ];
  const fp = fingerprint ? flatten(fingerprint) : [];
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kasauti engine evaluation</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;color:#111;background:#fff;max-width:960px;margin:0 auto;padding:16px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:19px;margin:28px 0 8px}
.banner{background:#b00020;color:#fff;padding:12px 16px;font-weight:700;border-radius:6px;margin:12px 0}
.note{background:#fff4e5;border:1px solid #e0a040;padding:10px 14px;border-radius:6px}
table{border-collapse:collapse;width:100%;font-size:14px;display:block;overflow-x:auto}td,th{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:top}
th{background:#f3f3f3}.num{font-variant-numeric:tabular-nums;white-space:nowrap}code{font-size:13px}
.meta{color:#333;font-size:14px;overflow-wrap:anywhere}svg{max-width:100%;height:auto}
</style></head><body>
<h1>Kasauti engine evaluation</h1>
<div class="meta">Engine <code>${esc(meta.engineVersion)}</code> · data <code>${esc(meta.dataFile)}</code> · sha256 <code>${esc(meta.dataSha256)}</code><br>
Generated ${esc(meta.generatedAt)} · ${m.rows} rows evaluated · ${m.pieces} distinct pieces · sessions: ${esc(m.sessions.join(", ") || "none")} · ${m.excluded.length} rows excluded</div>
${simulated ? `<div class="banner">SIMULATED DATA: ${m.simulatedRows} of ${m.rows} rows are simulated from the engine's own physics with added noise. These numbers show how the model behaves under its assumptions. They are not measurements and must not be quoted as accuracy.</div>` : ""}
${meta.fellBackToSample ? `<p class="note">eval/data/pieces.csv has no rows yet, so this report uses the bundled simulated sample.</p>` : ""}
<h2>Headline metrics</h2>
<table><tr><th>Metric</th><th>Value</th><th>k / n</th><th>95% CI (Wilson)</th><th>PRD target</th></tr>
${headline.map(([label, r, target]) => `<tr><td>${label}</td><td class="num">${pct(r.rate)}</td><td class="num">${r.k} / ${r.n}</td><td class="num">${ci(r)}</td><td>${target}</td></tr>`).join("\n")}
</table>
<h2>Confusion matrix</h2>${confusionSvg(m)}
<h2>Abstention by truth</h2>
<table><tr><th>Truth</th><th>Rows</th><th>Abstained</th><th>95% CI</th></tr>
${TRUTHS.map((t) => `<tr><td>${t}</td><td class="num">${m.byTruth[t]}</td><td class="num">${pct(m.abstentionByTruth[t].rate)} (${m.abstentionByTruth[t].k})</td><td class="num">${ci(m.abstentionByTruth[t])}</td></tr>`).join("\n")}
</table>
<h2>Calibration</h2>
<p>For every row, the engine's leading answer (most probable outcome other than abstain) and its probability, binned by probability. Bars on the dashed diagonal mean the probabilities are calibrated. Rows: ${m.reliability.n}. Expected calibration error: ${m.reliability.ece === null ? "n/a" : m.reliability.ece.toFixed(3)}.</p>
${reliabilitySvg(m)}
<table><tr><th>Bin</th><th>n</th><th>Mean probability</th><th>Fraction correct</th></tr>
${m.reliability.bins.map((b) => `<tr><td class="num">${b.low.toFixed(1)}–${b.high.toFixed(1)}</td><td class="num">${b.n}</td><td class="num">${pct(b.meanConfidence)}</td><td class="num">${pct(b.accuracy)}</td></tr>`).join("\n")}
</table>
<h2>Excluded rows</h2>
${m.excluded.length ? `<table><tr><th>Line</th><th>Piece</th><th>Reason</th></tr>${m.excluded.map((e) => `<tr><td class="num">${e.line}</td><td>${esc(e.pieceId)}</td><td>${esc(e.reason)}</td></tr>`).join("")}</table>` : "<p>None.</p>"}
<h2>Fingerprint (eval/out/fingerprint.json)</h2>
${fp.length ? `<table>${fp.map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td class="num">${esc(v)}</td></tr>`).join("")}</table>` : "<p>Not present. Run <code>scripts/eval-fingerprint.ts</code> to add it.</p>"}
<h2>Model parameters (${esc(meta.engineVersion)})</h2>
<table>${flatten(meta.model).map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td class="num">${esc(v)}</td></tr>`).join("")}</table>
<h2>Every row</h2>
<details><summary>${rows.length} rows</summary>
<table><tr><th>Line</th><th>Piece</th><th>Truth</th><th>Outcome</th><th>Confidence (answered rows)</th><th>Density ± σ (g/cm³)</th><th>Reasons</th></tr>
${rows.map((r) => `<tr><td class="num">${r.line}</td><td>${esc(r.pieceId)}</td><td>${esc(r.truth)}${r.truthSource === "simulated" ? " (sim)" : ""}</td><td>${esc(r.outcome)}</td><td class="num">${r.outcome === "abstain" ? "—" : r.confidence.toFixed(3)}</td><td class="num">${r.densityGcm3.toFixed(2)} ± ${r.sigmaGcm3.toFixed(2)}</td><td><code>${esc(r.reasons.join(" "))}</code></td></tr>`).join("\n")}
</table></details>
</body></html>
`;
}
