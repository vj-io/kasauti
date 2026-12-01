// pnpm eval:reference: run the shipped verdict engine on PUBLISHED densities (alloy datasheets, metal
// handbooks, ASTM tungsten-alloy classes) in eval/data/reference-alloys.csv, every row with its source URL.
// Each density becomes the weighing a 0.01 g scale would show for a solid 20.00 g piece in water at
// 25 °C (measured), rounded to the scale step: this tests the physics bands and the decision rule
// against real alloys. It is NOT a field measurement (no bubbles, chains, porosity or handling error):
// eval/data/pieces.csv and `pnpm eval` are for real weighings.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { decide, ENGINE_VERSION } from "../src/lib/verdict/fuse";
import { waterDensity } from "../src/lib/physics/density";
import type { Karat, Outcome } from "../src/lib/types";

type Expected = "consistent" | "fake" | "not_consistent" | "not_fake" | "known_limit";
interface Row { id: string; name: string; category: string; karat: Karat; density: number; expected: Expected; kind: string; source: string; notes: string }

const FILE = "eval/data/reference-alloys.csv";
const WEIGHT_G = 20;
const STEP_G = 0.01;

function parseCsv(text: string): Row[] {
  const lines = text.trim().split("\n");
  const head = split(lines[0]);
  const rows: Row[] = [];
  for (const line of lines.slice(1)) {
    const c = Object.fromEntries(split(line).map((v, i) => [head[i], v]));
    const base = { id: c.id, name: c.name, category: c.category, karat: Number(c.declared_karat) as Karat, expected: c.expected as Expected, kind: c.value_kind, source: c.source_url, notes: c.notes };
    rows.push({ ...base, density: Number(c.density_gcm3) });
    if (c.density_high_gcm3) rows.push({ ...base, id: `${c.id}@high`, density: Number(c.density_high_gcm3) });
  }
  return rows;
}
function split(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) {
      out.push(cur);
      cur = "";
    }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/** Verdict for a solid piece of the given density at WEIGHT_G, read on a 0.01 g scale. */
export function verdictFor(density: number, karat: Karat): Outcome {
  const at = "2026-12-01T00:00:00.000Z";
  const water = Math.round((WEIGHT_G - (WEIGHT_G / density) * waterDensity(25)) / STEP_G) * STEP_G;
  return decide(
    {
      weightAir: { value: WEIGHT_G, unit: "g", provenance: "typed", at },
      weightWater: { value: Number(water.toFixed(2)), unit: "g", provenance: "typed", at },
      waterTempC: { value: 25, unit: "degC", provenance: "measured", at },
      scaleResolutionG: STEP_G,
    },
    { karat, pieceType: "ring", hollowPossible: false, hasStones: false },
  ).outcome;
}

/** Did the engine behave as the published material says it should? null = a documented limit. */
export function judge(expected: Expected, o: Outcome): boolean | null {
  if (expected === "consistent") return o === "consistent";
  if (expected === "fake") return o === "plated" || o === "not_gold";
  if (expected === "not_consistent") return o !== "consistent";
  if (expected === "not_fake") return o === "consistent" || o === "abstain";
  return null;
}

function main() {
  const text = readFileSync(FILE, "utf8");
  const rows = parseCsv(text);
  const results = rows.map((r) => {
    const outcome = verdictFor(r.density, r.karat);
    return { ...r, outcome, ok: judge(r.expected, outcome) };
  });
  const groups: Record<string, { label: string; pass: number; n: number }> = {
    consistent: { label: "Genuine gold alloys read consistent with their karat", pass: 0, n: 0 },
    not_fake: { label: "Palladium white golds never called fake", pass: 0, n: 0 },
    not_consistent: { label: "Under-karat or dense fakes never read consistent", pass: 0, n: 0 },
    fake: { label: "Base-metal fakes called plated / not gold", pass: 0, n: 0 },
    known_limit: { label: "Tungsten-alloy fakes caught by density alone (known limit: needs the probe)", pass: 0, n: 0 },
  };
  for (const r of results) {
    const g = groups[r.expected];
    g.n++;
    if (r.ok === true || (r.ok === null && r.outcome !== "consistent")) g.pass++;
  }
  const summary = Object.values(groups);
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 12);
  mkdirSync("eval/out", { recursive: true });
  writeFileSync("eval/out/reference.json", JSON.stringify({ engineVersion: ENGINE_VERSION, data: FILE, dataSha256: hash, pieceWeightG: WEIGHT_G, scaleStepG: STEP_G, summary, results }, null, 2));
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const html = `<!doctype html><meta charset="utf-8"><title>Kasauti reference-alloy check</title>
<style>body{font:15px/1.45 system-ui;margin:24px;max-width:1100px;color:#2a2019;background:#fff8e8}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccb;padding:4px 6px;text-align:left;vertical-align:top}.ok{color:#2d736c}.bad{color:#bb3d29}.lim{color:#7a4b6e}.note{background:#f4ead5;padding:10px;border:1px solid #2a2019}</style>
<h1>Reference-alloy check: published densities through the shipped engine</h1>
<p class="note"><b>Published data, computed weighings.</b> Each density comes from the source linked in its row (alloy datasheets, metal handbooks, ASTM B777). It becomes the reading a 0.01 g scale would give for a solid ${WEIGHT_G}.00 g piece in 25 °C water. This checks the physics bands and the decision rule against real alloys; it is not a field measurement. Engine ${ENGINE_VERSION}; data ${FILE} (sha256 ${hash}).</p>
<ul>${summary.map((g) => `<li><b>${g.pass}/${g.n}</b> ${esc(g.label)}</li>`).join("")}</ul>
<table><tr><th>Material</th><th>Declared</th><th>Density g/cm³</th><th>Verdict</th><th>Expected</th><th></th><th>Source</th></tr>
${results.map((r) => `<tr><td>${esc(r.name)}${r.kind !== "stated" ? ` <i>(${esc(r.kind)})</i>` : ""}</td><td>${r.karat}K</td><td>${r.density}</td><td>${r.outcome}</td><td>${r.expected}</td><td class="${r.ok === true ? "ok" : r.ok === false ? "bad" : "lim"}">${r.ok === true ? "✓" : r.ok === false ? "✕" : "limit"}</td><td><a href="${esc(r.source)}">source</a></td></tr>`).join("\n")}
</table>`;
  writeFileSync("eval/out/reference.html", html);
  for (const g of summary) console.log(`${String(g.pass).padStart(2)}/${String(g.n).padEnd(2)} ${g.label}`);
  for (const r of results.filter((x) => x.ok === false)) console.log(`MISS ${r.id} ${r.density} → ${r.outcome} (expected ${r.expected})`);
  console.log("wrote eval/out/reference.json and eval/out/reference.html");
}

if (process.argv[1]?.endsWith("reference.ts")) main();
