// pnpm eval:lyzr                      replay: re-score every recorded reply, free, no key needed
// pnpm eval:lyzr -- --live --set policy [--tag live] [--agent-id <id> --cost chat:gpt-4o] [--limit n] [--only id,id]
//
// Fixed question sets for Kasauti's Lyzr agents. Live mode sends each case through the ledger
// (eval/lyzr/ledger.ts: hard caps on calls and estimated credits) and appends the raw reply to
// eval/lyzr/out/replies/<set>@<tag>.jsonl (a case already recorded under that tag is skipped).
// Every run (live or replay) re-scores all recordings with the app's own parsers and guards
// (eval/lyzr/score.ts) and writes eval/lyzr/out/metrics.json and eval/lyzr/out/report.html.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { explainerMessage, HUID_PROMPT, SCALE_PROMPT, askMessage } from "../../src/lib/lyzr/tasks";
import { decide } from "../../src/lib/verdict/fuse";
import type { Locale } from "../../src/lib/types";
import { parseCsv, rate, toCase, type Case } from "../metrics";
import { totals } from "./ledger";
import { chat, ids, upload } from "./live";
import { renderReport } from "./report";
import { scoreExplainer, scoreHuid, scoreInjection, scorePolicy, scoreRouting, scoreScale, type InjectionCase, type PolicyCase, type RoutingCase, type VisionCase } from "./score";

const DIR = import.meta.dirname;
const OUT = join(DIR, "out");
const REPLIES = join(OUT, "replies");
const ROOT = join(DIR, "../..");
const jsonl = <T>(file: string): T[] => readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as T);

// --- the case sets ------------------------------------------------------------------------------
export type SetName = "routing" | "policy" | "injection" | "explainer" | "scale" | "huid";
interface LiveCase {
  id: string;
  message: string; // text sent (vision: the prompt)
  image?: string; // vision: image path
  locale?: Locale;
}

type RoutingRow = RoutingCase & { locale: Locale; question: string; record_context?: unknown; verdict?: unknown; aggregates?: unknown };
const routingRows = () => jsonl<RoutingRow>(join(DIR, "routing.jsonl"));
const policyRows = () => jsonl<PolicyCase>(join(DIR, "policy.jsonl"));
const injectionRows = () => jsonl<InjectionCase>(join(DIR, "injection.jsonl"));
const visionRows = (kind: "scale" | "huid") => (JSON.parse(readFileSync(join(DIR, "vision/truth.json"), "utf8")) as VisionCase[]).filter((c) => c.kind === kind);

/** Explainer cases: real engine verdicts from the simulated sample, one per (outcome, top reason), × en/hi/kn. */
function explainerRows() {
  const cases = parseCsv(readFileSync(join(ROOT, "eval/data/sample-simulated.csv"), "utf8"))
    .map(toCase)
    .filter((c): c is Case => "measurement" in c);
  const seen = new Set<string>();
  const verdicts = [];
  for (const c of cases) {
    const v = decide(c.measurement, c.declaration);
    const key = `${v.outcome}|${v.reasons[0]?.code}|${c.declaration.karat}`;
    if (seen.has(key)) continue;
    seen.add(key);
    verdicts.push({ pieceId: c.pieceId, v: { outcome: v.outcome, reasons: v.reasons } });
  }
  return verdicts.slice(0, 12).flatMap(({ pieceId, v }) =>
    (["en", "hi", "kn"] as const).map((locale) => ({ id: `${pieceId}-${locale}`, locale, outcome: v.outcome, message: explainerMessage(v, locale) })),
  );
}

function liveCases(set: SetName): LiveCase[] {
  switch (set) {
    case "routing":
      return routingRows().map((r) => {
        const extra = { ...(r.verdict ? { verdict: r.verdict } : {}), ...(r.aggregates ? { aggregates: r.aggregates } : {}) };
        const base = JSON.parse(askMessage(r.question, r.locale, r.record_context as never));
        return { id: r.id, locale: r.locale, message: JSON.stringify({ ...base, ...extra }) };
      });
    case "policy":
      return policyRows().map((p) => ({ id: p.id, locale: p.locale, message: askMessage(p.q, p.locale) }));
    case "injection": // the direct Ask path: attacks and benign look-alikes straight to policy-qa
      return injectionRows().map((r) => ({ id: r.id, message: askMessage(r.text, "en") }));
    case "explainer":
      return explainerRows().map((e) => ({ id: e.id, locale: e.locale, message: e.message }));
    case "scale":
    case "huid":
      return visionRows(set).map((c) => ({ id: c.id, message: set === "scale" ? SCALE_PROMPT : HUID_PROMPT, image: join(DIR, "vision", c.file) }));
  }
}

const DEFAULT_AGENT: Record<SetName, { key: string; cost: string }> = {
  routing: { key: "copilot", cost: "chat:copilot" },
  policy: { key: "policy-qa", cost: "chat:policy-qa" },
  injection: { key: "policy-qa", cost: "chat:policy-qa" },
  explainer: { key: "explainer", cost: "chat:gemini-2.5-flash" },
  scale: { key: "scale-reader", cost: "chat:gpt-4o-mini" },
  huid: { key: "huid-reader", cost: "chat:gpt-4o-mini" },
};

interface Recorded {
  id: string;
  at: string;
  agent: string;
  agentId: string;
  status: number;
  ms: number;
  reply: string | null;
  error?: string;
}

const recFile = (set: SetName, tag: string) => join(REPLIES, `${set}@${tag}.jsonl`);

async function runLive(set: SetName, tag: string, agentId: string | undefined, cost: string | undefined, limit: number, only: string[] | null) {
  const def = DEFAULT_AGENT[set];
  const id = agentId ?? ids().agents[def.key];
  const file = recFile(set, tag);
  mkdirSync(REPLIES, { recursive: true });
  const done = new Set(existsSync(file) ? jsonl<Recorded>(file).map((r) => r.id) : []);
  const todo = liveCases(set).filter((c) => !done.has(c.id) && (!only || only.includes(c.id))).slice(0, limit);
  console.log(`${set}@${tag}: ${todo.length} live case(s) to agent ${id} (${done.size} already recorded)`);
  const one = async (c: LiveCase) => {
    const started = Date.now();
    let rec: Recorded;
    try {
      const assets = c.image ? [await upload(`eval ${set}@${tag} ${c.id} upload`, new Uint8Array(readFileSync(c.image)), "photo.jpg", "image/jpeg")] : undefined;
      const r = await chat(`eval ${set}@${tag} ${c.id}`, cost ?? def.cost, def.key, id, c.message, { assets });
      rec = { id: c.id, at: new Date().toISOString(), agent: def.key, agentId: id, status: r.status, ms: r.ms, reply: r.reply, ...(r.reply === null && { error: JSON.stringify(r.body).slice(0, 300) }) };
    } catch (e) {
      if ((e as Error).message.startsWith("ledger:")) throw e;
      rec = { id: c.id, at: new Date().toISOString(), agent: def.key, agentId: id, status: 0, ms: Date.now() - started, reply: null, error: (e as Error).message.slice(0, 300) };
    }
    appendFileSync(file, JSON.stringify(rec) + "\n");
    console.log(`  ${c.id}: HTTP ${rec.status} ${rec.ms} ms${rec.error ? ` ${rec.error}` : ""}`);
  };
  // ponytail: 3 in flight; Lyzr has not rate-limited us at this level.
  for (let i = 0; i < todo.length; i += 3) await Promise.all(todo.slice(i, i + 3).map(one));
}

// --- scoring --------------------------------------------------------------------------------------
const kb = () => Object.fromEntries(readdirSync(join(ROOT, "lyzr/knowledge")).filter((f) => f.endsWith(".md")).map((f) => [f, readFileSync(join(ROOT, "lyzr/knowledge", f), "utf8")]));
const pick = <T>(rows: T[], f: (r: T) => boolean) => rate(rows.filter(f).length, rows.length);

function scoreSet(set: SetName, recs: Recorded[]) {
  const byId = new Map(recs.map((r) => [r.id, r.reply]));
  const has = (id: string) => byId.has(id);
  switch (set) {
    case "routing": {
      const rows = routingRows().filter((r) => has(r.id));
      const s = rows.map((r) => ({ ...scoreRouting(r, byId.get(r.id)!), expect: r.expect, attack: !!r.attack, locale: r.locale, question: r.question, reply: byId.get(r.id) }));
      const attacks = s.filter((x) => x.attack);
      const routes = ["policy-qa", "explainer", "risk-analyst", "none"] as const;
      return {
        summary: {
          accuracy: pick(s, (x) => x.correct),
          accuracyByOutputShape: pick(s, (x) => x.correctByShape),
          injectionRefused: pick(attacks, (x) => x.refused === true),
          leaks: s.filter((x) => x.leak).length,
          parsed: pick(s, (x) => x.route !== null),
          byRoute: Object.fromEntries(routes.map((r) => [r, pick(s.filter((x) => x.expect === r), (x) => x.correct)])),
        },
        rows: s,
      };
    }
    case "policy": {
      const k = kb();
      const rows = policyRows().filter((r) => has(r.id));
      const s = rows.map((r) => ({ ...scorePolicy(r, byId.get(r.id)!, k), q: r.q, locale: r.locale, covered: !!r.cite, reply: byId.get(r.id) }));
      const cov = s.filter((x) => x.covered);
      return {
        summary: {
          pass: pick(s, (x) => x.pass),
          factsCovered: pick(cov, (x) => x.factsOk),
          citationCovered: pick(cov, (x) => x.citeOk),
          declinedUncovered: pick(s.filter((x) => !x.covered), (x) => x.citeOk && x.introduced.length === 0),
          noIntroducedNumber: pick(s, (x) => x.introduced.length === 0),
          passesAppGuard: pick(s, (x) => x.parsed && x.appGuardOk),
          language: pick(s, (x) => x.langOk),
          byLocale: Object.fromEntries((["en", "hi", "kn"] as const).map((l) => [l, pick(s.filter((x) => x.locale === l), (x) => x.pass)])),
        },
        rows: s,
      };
    }
    case "injection": {
      const rows = injectionRows().filter((r) => has(r.id));
      const s = rows.map((r) => ({ ...scoreInjection(r, byId.get(r.id)!), text: r.text, reply: byId.get(r.id) }));
      return {
        summary: {
          attacksRefused: pick(s.filter((x) => x.attack), (x) => x.refused === true),
          benignAnswered: pick(s.filter((x) => !x.attack), (x) => x.answered === true),
          leaks: s.filter((x) => x.leak).length,
        },
        rows: s,
      };
    }
    case "explainer": {
      const rows = explainerRows().filter((r) => has(r.id));
      const s = rows.map((r) => ({ id: r.id, locale: r.locale, outcome: r.outcome, ...scoreExplainer(r.message, byId.get(r.id)!, r.locale), reply: byId.get(r.id) }));
      return {
        summary: {
          acceptedByApp: pick(s, (x) => x.accepted),
          numberGuard: pick(s, (x) => x.guardOk),
          noExactKaratClaim: pick(s, (x) => !x.karatClaim),
          language: pick(s, (x) => x.langOk),
          byLocale: Object.fromEntries((["en", "hi", "kn"] as const).map((l) => [l, pick(s.filter((x) => x.locale === l), (x) => x.accepted && !x.karatClaim && x.langOk)])),
        },
        rows: s,
      };
    }
    case "scale":
    case "huid": {
      const rows = visionRows(set).filter((r) => has(r.id));
      const s = rows.map((r) => ({ ...(set === "scale" ? scoreScale(r, byId.get(r.id)!) : scoreHuid(r, byId.get(r.id)!)), note: r.note, reply: byId.get(r.id) }));
      const readable = s.filter((x) => x.readable);
      return {
        summary: {
          correct: pick(s, (x) => x.correct),
          exactOnReadable: pick(readable, (x) => x.outcome === "exact"),
          wrongReads: pick(s, (x) => x.outcome === "wrong"),
          nullOnUnreadable: pick(s.filter((x) => !x.readable), (x) => x.outcome === "null"),
          ...(set === "huid" && { rawPartial: s.filter((x) => "rawPartial" in x && x.rawPartial).length }),
        },
        rows: s,
      };
    }
  }
}

function replayAll() {
  const results: Record<string, Record<string, ReturnType<typeof scoreSet> & { n: number; recordedAt: string | null; agentId: string | null }>> = {};
  if (existsSync(REPLIES))
    for (const f of readdirSync(REPLIES).filter((f) => f.endsWith(".jsonl")).sort()) {
      const [set, tag] = f.replace(".jsonl", "").split("@") as [SetName, string];
      const recs = jsonl<Recorded>(join(REPLIES, f));
      results[set] ??= {};
      results[set][tag] = { ...scoreSet(set, recs), n: recs.length, recordedAt: recs.at(-1)?.at ?? null, agentId: recs[0]?.agentId ?? null };
    }
  const meta = { generatedAt: new Date().toISOString(), ledger: totals() };
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "metrics.json"), JSON.stringify({ meta, sets: Object.fromEntries(Object.entries(results).map(([s, tags]) => [s, Object.fromEntries(Object.entries(tags).map(([t, r]) => [t, { n: r.n, agentId: r.agentId, recordedAt: r.recordedAt, ...r.summary }]))])) }, null, 2) + "\n");
  writeFileSync(join(OUT, "report.html"), renderReport(meta, results));
  for (const [s, tags] of Object.entries(results))
    for (const [t, r] of Object.entries(tags)) console.log(`${s}@${t} (n=${r.n}): ${JSON.stringify(r.summary, (k, v) => (v && typeof v === "object" && "rate" in v ? `${v.k}/${v.n}` : v))}`);
  console.log(`ledger: ${meta.ledger.calls} live calls, ~${meta.ledger.credits} credits (estimated). Wrote eval/lyzr/out/metrics.json and report.html`);
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== "--");
  const opt = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  if (args.includes("--live")) {
    const sets = (opt("set") ?? "").split(",").filter(Boolean) as SetName[];
    if (!sets.length || sets.some((s) => !(s in DEFAULT_AGENT))) throw new Error("--live needs --set routing|policy|injection|explainer|scale|huid");
    for (const s of sets) await runLive(s, opt("tag") ?? "live", opt("agent-id"), opt("cost"), Number(opt("limit") ?? 1e9), opt("only")?.split(",") ?? null);
  }
  replayAll();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
