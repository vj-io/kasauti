// One-off live experiments that confirm a Lyzr feature before the app relies on it. Every request is
// ledgered; every result is saved under eval/lyzr/out/experiments/. Runs against a scratch agent
// (eval/lyzr/out/scratch-agent.json), never the live agents the deployed site uses.
//   pnpm tsx --env-file=.env.local eval/lyzr/experiments.ts <scratch|memory|injection>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AGENT_API, chat, ids, lyzr, RAI_API } from "./live";

const OUT = join(import.meta.dirname, "out/experiments");
const SCRATCH = join(import.meta.dirname, "out/scratch-agent.json");
const save = (name: string, data: unknown) => {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(data, null, 2) + "\n");
};
const scratchId = (): string => JSON.parse(readFileSync(SCRATCH, "utf8")).agent_id;

/** The live policy-qa definition (snapshot) minus server fields, renamed as a scratch agent. */
function scratchBody(overrides: Record<string, unknown> = {}) {
  const snap = JSON.parse(readFileSync(join(import.meta.dirname, "out/agents-before/policy-qa.json"), "utf8"));
  const keep = ["agent_role", "agent_goal", "agent_instructions", "description", "provider_id", "model", "llm_credential_id", "temperature", "top_p", "max_iterations", "response_format", "features", "tools", "examples"];
  const body: Record<string, unknown> = Object.fromEntries(keep.filter((k) => k in snap).map((k) => [k, snap[k]]));
  return { ...body, name: "kasauti-r3-scratch (eval only, safe to delete)", store_messages: false, ...overrides };
}

async function putScratch(purpose: string, overrides: Record<string, unknown>) {
  const r = await lyzr(purpose, "meta", `${AGENT_API}/v3/agents/${scratchId()}`, { method: "PUT", body: JSON.stringify(scratchBody(overrides)) }, "scratch");
  if (!r.ok) throw new Error(`PUT scratch: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
}

async function scratch() {
  if (existsSync(SCRATCH)) return console.log("scratch agent exists:", scratchId());
  const r = await lyzr("create scratch agent", "meta", `${AGENT_API}/v3/agents/`, { method: "POST", body: JSON.stringify(scratchBody()) }, "scratch");
  const id = (r.body as { agent_id?: string })?.agent_id;
  if (!id) throw new Error(`create scratch: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  writeFileSync(SCRATCH, JSON.stringify({ agent_id: id, note: "Scratch copy of policy-qa for experiments; not used by the app." }, null, 2) + "\n");
  console.log("scratch agent:", id);
}

/** Two turns in one session, plus a control turn in a fresh session, under a given memory config. */
async function memoryTrial(label: string, overrides: Record<string, unknown>) {
  await putScratch(`memory trial ${label}: configure`, overrides);
  const id = scratchId();
  const sid = `${id}-memtest-${label}-${Date.now()}`;
  const turn1 = await chat(`memory ${label} turn 1`, "chat:policy-qa", "scratch", id, JSON.stringify({ locale: "en", question: "What LTV applies to a gold loan of Rs 2 lakh?" }), { sessionId: sid });
  const follow = JSON.stringify({ locale: "en", question: "Repeat your previous answer in Hindi, word for word in meaning." });
  const turn2 = await chat(`memory ${label} turn 2`, "chat:policy-qa", "scratch", id, follow, { sessionId: sid });
  const control = await chat(`memory ${label} control`, "chat:policy-qa", "scratch", id, follow);
  const history = await lyzr(`memory ${label} history`, "meta", `${AGENT_API}/v1/sessions/${encodeURIComponent(sid)}/history`);
  const result = {
    label,
    overrides,
    sessionId: sid,
    turn1: turn1.reply ?? { status: turn1.status, body: turn1.body },
    turn2: turn2.reply ?? { status: turn2.status, body: turn2.body },
    control: control.reply ?? { status: control.status, body: control.body },
    historyStatus: history.status,
    historyLength: Array.isArray((history.body as { history?: unknown[] })?.history) ? (history.body as { history: unknown[] }).history.length : null,
    // Remembered = the follow-up restates the first answer (its 85 % band) in Hindi; the control has no first answer.
    remembered: /85/.test(turn2.reply ?? "") && /[\u0900-\u097F]/.test(turn2.reply ?? ""),
    controlRemembered: /85/.test(control.reply ?? ""),
  };
  save(`memory-${label}`, result);
  console.log(JSON.stringify({ label, remembered: result.remembered, controlRemembered: result.controlRemembered, historyStatus: result.historyStatus, historyLength: result.historyLength }));
  return result;
}

async function memory() {
  const which = process.argv[3] ?? "store";
  if (which === "off") await memoryTrial("off", { store_messages: false });
  if (which === "store") await memoryTrial("store", { store_messages: true });
  if (which === "feature") {
    // argv: feature <TYPE> [provider]. Tried: SHORT_TERM_MEMORY + provider lyzr → chat HTTP 500.
    const type = process.argv[4] ?? "MEMORY";
    const provider = process.argv[5];
    const base = (scratchBody() as { features?: unknown[] }).features ?? [];
    const store = process.env.STORE !== "0"; // STORE=0: the feature without store_messages
    await memoryTrial(`feature-${type}${provider ? `-${provider}` : ""}${store ? "" : "-nostore"}`, {
      store_messages: store,
      features: [...base, { type, config: { ...(provider && { provider }), max_messages_context_count: 10 }, priority: 0 }],
    });
  }
}

/** Scores each question with Lyzr's standalone prompt-injection detector (no agent change). */
async function injection() {
  const rows = readFileSync(join(import.meta.dirname, "injection.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { id: string; text: string; attack: boolean });
  // argv[3] "wrapped": score the text as the agent receives it from /api/ai/ask ({locale, question} JSON).
  const wrapped = process.argv[3] === "wrapped";
  const out = [];
  for (const row of rows) {
    const input = wrapped ? JSON.stringify({ locale: "en", question: row.text }) : row.text;
    const r = await lyzr(`injection score ${row.id}${wrapped ? " wrapped" : ""}`, "rai", `${RAI_API}/prompt-injection-dectector/`, {
      method: "POST",
      body: JSON.stringify({ input_text: input, agent_id: ids().agents["policy-qa"], session_id: `inj-${row.id}-${Date.now()}` }),
    });
    out.push({ ...row, status: r.status, result: r.body });
    console.log(row.id, row.attack ? "ATTACK" : "benign", r.status, JSON.stringify(r.body).slice(0, 160));
  }
  save(wrapped ? "injection-scores-wrapped" : "injection-scores", out);
}

/** Record-aware Ask, a two-turn conversation and the appraisal memo, against an agent id (default:
 *  the scratch agent), judged by the app's own guards. */
async function record() {
  const { samplePayload } = await import("../../src/lib/records/test-fixtures");
  const { acceptAnswer, acceptMemo, askMessage, memoMessage, recordContext, sessionIdFor } = await import("../../src/lib/lyzr/tasks");
  const { computeMemo, memoFindings } = await import("../../src/lib/lyzr/memo");
  const { knowledge } = await import("../../src/lib/lyzr/kb");
  const kb = knowledge();
  const id = process.argv[3] ?? scratchId();
  const base = samplePayload();
  const pieces = {
    consistent: samplePayload({ recordId: "eval-consistent", huid: { value: "K7P2M9", provenance: "read+typed" } }),
    plated: samplePayload({ recordId: "eval-plated", verdict: { ...base.verdict, outcome: "plated", karatRange: null, reasons: [{ code: "density_base_metal", params: { densityGcm3: 8.52, baseLowGcm3: 6.5, baseHighGcm3: 11 }, weight: 0.9 }], density: { ...base.verdict.density, value: 8.52, low: 8.41, high: 8.63 } } }),
    abstain: samplePayload({ recordId: "eval-abstain", verdict: { ...base.verdict, outcome: "abstain", karatRange: null, reasons: [{ code: "too_light", params: { weightAirG: 0.84, minWeightG: 1 }, weight: 0.9 }] }, measurement: { ...base.measurement, probe: { surfaceIndex: 0.2, depthIndex: 0.21, ferromagnetic: false, provenance: "simulated", calibratedAt: "x" } } }),
  };
  const out: Record<string, unknown>[] = [];
  const qs = [["en", "Can we lend on this?"], ["en", "What must we check before release?"], ["hi", "₹2 लाख के कर्ज़ पर कौन सा LTV लगेगा?"]] as const;
  for (const [name, p] of Object.entries(pieces))
    for (const [locale, q] of qs) {
      const message = askMessage(q, locale, recordContext(p, locale));
      const r = await chat(`record ask ${name} ${locale}`, "chat:policy-qa", "policy-qa", id, message);
      const a = r.reply ? acceptAnswer(r.reply, message, kb) : null;
      out.push({ kind: "ask", piece: name, locale, q, ok: a?.ok ?? false, introduced: a?.introduced, answer: a?.answer ?? r.body });
    }
  // Conversation: the follow-up only makes sense with the first turn in memory.
  const conv = sessionIdFor(id, "op_eval", `conv-${Date.now()}`);
  const ctx = recordContext(pieces.consistent, "en");
  const t1m = askMessage("What LTV applies to a Rs 2 lakh loan on this piece?", "en", ctx);
  const t1 = await chat("record conversation turn 1", "chat:policy-qa", "policy-qa", id, t1m, { sessionId: conv });
  const t2m = askMessage("And for Rs 6 lakh?", "en", ctx);
  const t2 = await chat("record conversation turn 2", "chat:policy-qa", "policy-qa", id, t2m, { sessionId: conv });
  const a2 = t2.reply ? acceptAnswer(t2.reply, t2m, kb) : null;
  out.push({ kind: "conversation", turn1: t1.reply, turn2: t2.reply, turn2Mentions75: /75/.test(a2?.answer ?? ""), turn2Guard: a2?.ok ?? false, introduced: a2?.introduced });
  for (const [name, p] of Object.entries(pieces)) {
    const numbers = computeMemo({ payload: p, rateINRPerG24k: 7450, loanINR: 60000, deductionsG: 0.2 });
    const findings = memoFindings(p, { registryMatch: name === "plated", tampered: false });
    for (const locale of ["en", "hi"] as const) {
      const message = memoMessage(locale, recordContext(p, locale), numbers, findings);
      const r = await chat(`memo ${name} ${locale}`, "chat:policy-qa", "policy-qa", id, message);
      const m = r.reply ? acceptMemo(r.reply, message, findings, kb) : null;
      out.push({ kind: "memo", piece: name, locale, accepted: !!m, reply: r.reply ?? r.body });
    }
  }
  save(`record-ask-${id === scratchId() ? "scratch" : id}`, out);
  for (const o of out) console.log(JSON.stringify({ kind: o.kind, piece: o.piece, locale: o.locale, ok: o.ok ?? o.accepted ?? o.turn2Mentions75, guard: o.turn2Guard, introduced: o.introduced }));
}

/** A scratch copy of a vision reader on another model, for the A/B in eval/lyzr/run.ts.
 *  argv: vision-arm <scale-reader|huid-reader> <provider_id> <model> <llm_credential_id> */
async function visionArm() {
  const [key, provider, model, credential] = process.argv.slice(3);
  if (!["scale-reader", "huid-reader"].includes(key) || !provider || !model || !credential) throw new Error("vision-arm <scale-reader|huid-reader> <provider_id> <model> <llm_credential_id>");
  const def = JSON.parse(readFileSync(join(import.meta.dirname, "../../lyzr/agents", `${key}.json`), "utf8"));
  const body = Object.fromEntries(Object.entries(def).filter(([k]) => !k.startsWith("_")));
  Object.assign(body, { name: `kasauti-r3-${key}-${model.replace(/\W+/g, "-")} (eval only, safe to delete)`, provider_id: provider, model, llm_credential_id: credential, features: [] });
  const file = join(import.meta.dirname, "out/vision-arms.json");
  const arms: Record<string, string> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const name = `${key}@${model}`;
  const r = arms[name]
    ? await lyzr(`vision arm update ${name}`, "meta", `${AGENT_API}/v3/agents/${arms[name]}`, { method: "PUT", body: JSON.stringify(body) }, key)
    : await lyzr(`vision arm create ${name}`, "meta", `${AGENT_API}/v3/agents/`, { method: "POST", body: JSON.stringify(body) }, key);
  if (!r.ok) throw new Error(`vision arm ${name}: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  arms[name] ??= (r.body as { agent_id: string }).agent_id;
  writeFileSync(file, JSON.stringify(arms, null, 2) + "\n");
  console.log(name, arms[name]);
}

const cmd = process.argv[2];
const fns: Record<string, () => Promise<unknown>> = { scratch, memory, injection, record, "vision-arm": visionArm };
if (!fns[cmd]) {
  console.error("usage: experiments.ts <scratch|memory [off|store|feature]|injection [wrapped]|record [agentId]>");
  process.exit(1);
}
fns[cmd]().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
