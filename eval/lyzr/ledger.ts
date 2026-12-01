// Live-call ledger for every Lyzr request a script makes (eval, snapshots, setup experiments, smoke).
// One JSON line per request in eval/lyzr/out/ledger.jsonl, written BEFORE the request goes out, so a
// crash still counts. spend() refuses past the round's caps. Credits are estimates (Lyzr's API has no
// usage endpoint we could find): per-call figures below, conservative, see lyzr/README.md "Cost".
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const MAX_CALLS = 1500;
export const MAX_CREDITS = 20;
export const LEDGER = join(import.meta.dirname, "out/ledger.jsonl");

/** Estimated credits per request (1 credit = $1). ponytail: flat per-call guesses, not token counts. */
export const EST: Record<string, number> = {
  meta: 0, // GET/PUT/POST of agent, policy or KB definitions
  upload: 0.002,
  rai: 0.005, // standalone prompt-injection detector
  "chat:gpt-4o-mini": 0.03,
  "chat:gemini-2.5-flash": 0.03,
  "chat:gemini-2.5-pro": 0.15,
  "chat:gpt-4o": 0.3,
  "chat:policy-qa": 0.05, // Gemini Flash + retrieval + RAI
  "chat:copilot": 0.1, // manager + one managed agent
};

export interface Entry {
  t: string;
  purpose: string;
  kind: string; // key into EST
  agent?: string;
  est: number;
}

export function readLedger(path = LEDGER): Entry[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Entry);
}

export function totals(path = LEDGER) {
  const rows = readLedger(path);
  return { calls: rows.length, credits: Math.round(rows.reduce((s, r) => s + r.est, 0) * 1000) / 1000 };
}

/** Records one live request, or throws if it would pass MAX_CALLS or MAX_CREDITS. */
export function spend(purpose: string, kind: string, agent?: string, path = LEDGER): Entry {
  const est = EST[kind];
  if (est === undefined) throw new Error(`ledger: unknown cost kind ${kind}`);
  const { calls, credits } = totals(path);
  if (calls + 1 > MAX_CALLS) throw new Error(`ledger: call cap ${MAX_CALLS} reached (${calls} used)`);
  if (credits + est > MAX_CREDITS) throw new Error(`ledger: credit cap ${MAX_CREDITS} reached (${credits} estimated)`);
  const e: Entry = { t: new Date().toISOString(), purpose, kind, ...(agent && { agent }), est };
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, JSON.stringify(e) + "\n");
  return e;
}
