// Deployed-route smoke through a LOCAL server that uses the live Lyzr agents (run after every live
// agent change). Each route call spends the ledger for the Lyzr calls it makes; the server itself
// should run with a low LYZR_MAX_CALLS_PER_DAY so retries cannot run away, and be freshly started:
// the route cache would otherwise answer repeated inputs without calling the changed agent.
//   pnpm tsx eval/lyzr/smoke.ts <label> [baseUrl=http://localhost:3701]
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spend } from "./ledger";
import { ROOT } from "./live";

const label = process.argv[2];
const base = process.argv[3] ?? "http://localhost:3701";
if (!label) throw new Error("usage: smoke.ts <label> [baseUrl]");

const verdict = {
  outcome: "plated",
  reasons: [
    { code: "density_base_metal", weight: 0.8, params: { densityGcm3: 8.52, densityLowGcm3: 8.41, densityHighGcm3: 8.63, baseLowGcm3: 6.5, baseHighGcm3: 11 } },
    { code: "probe_simulated", weight: 0.1 },
  ],
};

async function call(path: string, init: RequestInit, token?: string) {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (token) headers.authorization = `Bearer ${token}`;
  if (typeof init.body === "string") headers["content-type"] = "application/json";
  const started = Date.now();
  const res = await fetch(base + path, { ...init, headers, signal: AbortSignal.timeout(90_000) });
  const body = await res.json().catch(() => null);
  return { status: res.status, ms: Date.now() - started, body };
}

async function register(role: "appraiser" | "risk", name: string) {
  const pub = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 7 + name.length) % 256)).toString("hex");
  const r = await call("/api/operators", {
    method: "POST",
    body: JSON.stringify({ name, role, orgName: "Lender A — Co-op Bank (demo)", orgKind: "lender", branch: "Smoke", devicePubKey: pub, joinCode: "LENDER-A-DEMO" }),
  });
  if (r.status !== 201) throw new Error(`register ${role}: HTTP ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.token as string;
}

async function main() {
  const appraiser = await register("appraiser", `Smoke appraiser ${label}`);
  const risk = await register("risk", `Smoke risk ${label}`);
  const results: Record<string, unknown> = {};
  const step = async (name: string, kinds: string[], f: () => Promise<{ status: number; ms: number; body: unknown }>, ok: (b: Record<string, unknown>, s: number) => boolean) => {
    for (const k of kinds) spend(`smoke ${label} ${name}`, k);
    const r = await f();
    const pass = ok((r.body ?? {}) as Record<string, unknown>, r.status);
    results[name] = { pass, status: r.status, ms: r.ms, body: r.body };
    console.log(`${pass ? "PASS" : "FAIL"} ${name}: HTTP ${r.status} ${r.ms} ms ${JSON.stringify(r.body).slice(0, 160)}`);
  };
  for (const locale of ["en", "hi", "kn"])
    await step(`explain ${locale}`, ["chat:gemini-2.5-flash"], () => call("/api/ai/explain", { method: "POST", body: JSON.stringify({ verdict, locale }) }), (b, s) => s === 200 && b.source === "lyzr");
  await step("ask", ["chat:policy-qa"], () => call("/api/ai/ask", { method: "POST", body: JSON.stringify({ question: "What is the maximum loan-to-value for a gold loan of Rs 2 lakh?", locale: "en" }) }, appraiser), (b, s) => s === 200 && b.source === "lyzr" && /85/.test(String(b.answer)));
  await step(
    "risk brief",
    ["chat:gpt-4o-mini"],
    () => call("/api/ai/risk-brief", { method: "POST", body: JSON.stringify({ locale: "en", aggregates: { branches: [{ branch: "Hubli", tests: 40, abstentions: 6, pledgeFlags: 2, releaseFailures: 1 }] } }) }, risk),
    (b, s) => s === 200 && b.source === "lyzr",
  );
  await step(
    "read-scale",
    ["upload", "chat:gpt-4o-mini"],
    () => {
      const form = new FormData();
      form.append("image", new Blob([readFileSync(join(ROOT, "public/demo/scale-10.48.jpg"))], { type: "image/jpeg" }), "scale.jpg");
      return call("/api/ai/read-scale", { method: "POST", body: form }, appraiser);
    },
    (b, s) => s === 200 && b.valueG === 10.48,
  );
  await step(
    "read-huid",
    ["upload", "chat:gemini-2.5-flash"],
    () => {
      const form = new FormData();
      form.append("image", new Blob([readFileSync(join(ROOT, "public/demo/closeup.jpg"))], { type: "image/jpeg" }), "closeup.jpg");
      return call("/api/ai/read-huid", { method: "POST", body: form }, appraiser);
    },
    (b, s) => s === 200 && (b.huid === "DEMO42" || b.huid === null), // the demo tag reads DEMO42; null (unsure) is safe
  );
  // New in this round: record-aware Ask in one conversation, and the appraisal memo.
  const conversationId = `smoke-${randomUUID()}`;
  await step("ask record turn 1", ["chat:policy-qa"], () => call("/api/ai/ask", { method: "POST", body: JSON.stringify({ question: "What LTV applies to a Rs 2 lakh loan on this piece?", locale: "en", recordId: "demo-chain-22k-sample", conversationId }) }, appraiser), (b, s) => s === 200 && b.source === "lyzr");
  await step("ask record turn 2", ["chat:policy-qa"], () => call("/api/ai/ask", { method: "POST", body: JSON.stringify({ question: "And for Rs 6 lakh?", locale: "en", recordId: "demo-chain-22k-sample", conversationId }) }, appraiser), (b, s) => s === 200 && b.source === "lyzr" && /75/.test(String(b.answer)));
  // Only answerable from session memory: the question names no amount and no topic.
  await step("ask record turn 3 (memory)", ["chat:policy-qa"], () => call("/api/ai/ask", { method: "POST", body: JSON.stringify({ question: "Repeat your previous answer in Hindi.", locale: "hi", recordId: "demo-chain-22k-sample", conversationId }) }, appraiser), (b, s) => s === 200 && /75/.test(String(b.answer)) && /[\u0900-\u097F]/.test(String(b.answer)));
  await step("memo", ["chat:policy-qa"], () => call("/api/ai/memo", { method: "POST", body: JSON.stringify({ recordId: "demo-chain-22k-sample", rateINRPerG24k: 7450, loanINR: 60000, deductionsG: 0.2, locale: "en" }) }, appraiser), (b, s) => s === 200 && !!b.numbers);
  const dir = join(import.meta.dirname, "out/smoke");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${label}.json`), JSON.stringify({ label, base, at: new Date().toISOString(), results }, null, 2) + "\n");
  const failed = Object.entries(results).filter(([, r]) => !(r as { pass: boolean }).pass).map(([n]) => n);
  console.log(failed.length ? `FAILED: ${failed.join(", ")}` : "all smoke steps passed");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
