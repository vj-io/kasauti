// Lyzr Studio client. Server-only (reads LYZR_API_KEY); import it only from route handlers.
//
// Env: LYZR_API_KEY, LYZR_MOCK=1 (canned "[mock]" answers, no network), LYZR_MAX_CALLS_PER_DAY
// (default 300, every network attempt counts, per process, resets at UTC midnight), LYZR_USER_ID
// (default "kasauti-server"), LYZR_AGENT_ID_<KEY> (e.g. LYZR_AGENT_ID_POLICY_QA) overriding
// lyzr/agent-ids.json, which scripts/lyzr-setup.ts writes. Endpoints: lyzr/README.md.
import { createHash, randomUUID } from "node:crypto";
import type { Locale } from "@/lib/types";
import agentIds from "../../../lyzr/agent-ids.json";

export type AgentKey = "scale-reader" | "huid-reader" | "explainer" | "policy-qa" | "risk-analyst" | "copilot";

export const LYZR_BASE = "https://agent-prod.studio.lyzr.ai";
const TIMEOUT_MS = 20_000;
const SESSION_TIMEOUT_MS = 45_000; // a conversation's follow-ups took up to 37 s live (2026-12-01)
const CACHE_MAX = 200;

export class LyzrError extends Error {
  constructor(
    public code: "not_configured" | "cap_reached" | "timeout" | "http" | "bad_response" | "network",
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

const MOCK: Record<AgentKey, string> = {
  "scale-reader": '{"value_g": 12.34, "stable": true, "unit": "g", "confidence": 0.5, "note": "[mock]"}',
  "huid-reader": '{"huid": "AB12CD", "bis_logo": true, "purity_mark": "22K916", "confidence": 0.5, "note": "[mock]"}',
  explainer:
    '{"headline": "[mock] Plain-language headline", "explanation": "[mock] The reasons above, said simply.", "next_step": "[mock] What to do next."}',
  "policy-qa": '{"answer": "[mock] Policy answers come from the knowledge base once Lyzr is set up.", "citations": ["kasauti-method.md"]}',
  "risk-analyst": '{"brief": "[mock] Risk brief from the dashboard figures.", "flags": ["[mock] example flag"]}',
  copilot: '{"answer": "[mock] The copilot routes questions to the right agent.", "citations": ["kasauti-method.md"]}',
};

const mock = () => process.env.LYZR_MOCK === "1";

export function agentId(key: AgentKey): string | null {
  const env = process.env[`LYZR_AGENT_ID_${key.toUpperCase().replace("-", "_")}`];
  return env || (agentIds.agents as Record<AgentKey, string | null>)[key] || null;
}

/** True when callAgent(key) can answer: mock mode, or a key plus an agent id. */
export function lyzrReady(key: AgentKey): boolean {
  return mock() || (!!process.env.LYZR_API_KEY && !!agentId(key));
}

// --- daily cap and LRU cache (per process) ---
let day = "";
let calls = 0;
const cache = new Map<string, string>();

export function callsToday(): number {
  return day === new Date().toISOString().slice(0, 10) ? calls : 0;
}

function spendCall(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) [day, calls] = [today, 0];
  const cap = Number(process.env.LYZR_MAX_CALLS_PER_DAY || 300);
  if (calls >= cap) throw new LyzrError("cap_reached", `daily Lyzr call cap (${cap}) reached`);
  calls++;
}

export function __resetLyzr(): void {
  [day, calls] = ["", 0];
  cache.clear();
}

/** One network attempt with a timeout (20 s by default); one retry on network error, timeout, 429 or 5xx. */
async function send(url: string, init: RequestInit, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    spendCall();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let err: LyzrError;
    try {
      const res = await fetch(url, { ...init, signal: ctl.signal });
      if (res.ok) return await res.json().catch(() => null);
      err = new LyzrError("http", `Lyzr HTTP ${res.status}`, res.status);
    } catch (e) {
      err = ctl.signal.aborted
        ? new LyzrError("timeout", `Lyzr timed out after ${timeoutMs} ms`)
        : new LyzrError("network", `Lyzr network error: ${(e as Error).message}`);
    } finally {
      clearTimeout(timer);
    }
    const retryable = err.code !== "http" || err.status === 429 || err.status! >= 500;
    if (!retryable || attempt >= 1) throw err;
  }
}

function requireReady(key: AgentKey): string {
  const id = agentId(key);
  if (!process.env.LYZR_API_KEY || !id) throw new LyzrError("not_configured", `Lyzr agent ${key} is not configured`);
  return id;
}

export interface CallOpts {
  locale?: Locale;
  /** Asset ids from uploadAsset (image input). Calls with assets are never cached. */
  assets?: string[];
  /** A conversation's Lyzr session (sessionIdFor in tasks.ts): the agent remembers earlier turns
   *  (it needs store_messages and the MEMORY feature, lyzr/README.md). Never cached. */
  sessionId?: string;
}

/** Sends `message` to the agent and returns its reply text. Throws LyzrError. */
export async function callAgent(key: AgentKey, message: string, opts: CallOpts = {}): Promise<string> {
  if (mock()) return MOCK[key];
  const id = requireReady(key);
  const cacheKey = opts.assets?.length || opts.sessionId
    ? null
    : createHash("sha256").update(`${key}\0${opts.locale ?? ""}\0${message}`).digest("hex");
  const hit = cacheKey ? cache.get(cacheKey) : undefined;
  if (cacheKey && hit !== undefined) {
    cache.delete(cacheKey);
    cache.set(cacheKey, hit);
    return hit;
  }
  const body: Record<string, unknown> = {
    user_id: process.env.LYZR_USER_ID || "kasauti-server",
    agent_id: id,
    session_id: opts.sessionId ?? `${id}-${randomUUID()}`, // default: a fresh session, no memory across calls
    message,
  };
  if (opts.assets?.length) body.assets = opts.assets; // confirmed live 2026-12-01, see lyzr/README.md
  const data = await send(`${LYZR_BASE}/v3/inference/chat/`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": process.env.LYZR_API_KEY! },
    body: JSON.stringify(body),
  }, opts.sessionId ? SESSION_TIMEOUT_MS : TIMEOUT_MS);
  const reply = (data as { response?: unknown } | null)?.response;
  if (typeof reply !== "string") throw new LyzrError("bad_response", "Lyzr reply has no response string");
  if (cacheKey) {
    cache.set(cacheKey, reply);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  }
  return reply;
}

function pickId(v: unknown): string | null {
  if (typeof v === "string" && v) return v;
  if (Array.isArray(v)) return v.length ? pickId(v[0]) : null;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["asset_id", "id", "_id", "asset_ids", "assets", "results"]) if (o[k] !== undefined) return pickId(o[k]);
  }
  return null;
}

/** Uploads an image for multimodal chat; returns its asset id (upload confirmed live 2026-12-01). */
export async function uploadAsset(file: Blob, filename: string): Promise<string> {
  if (mock()) return "mock-asset";
  if (!process.env.LYZR_API_KEY) throw new LyzrError("not_configured", "LYZR_API_KEY is not set");
  const form = new FormData();
  form.append("files", file, filename); // confirmed live 2026-12-01: field "files" → {results:[{asset_id}]}
  const data = await send(`${LYZR_BASE}/v3/assets/upload`, {
    method: "POST",
    headers: { "x-api-key": process.env.LYZR_API_KEY },
    body: form,
  });
  const id = pickId(data);
  if (!id) throw new LyzrError("bad_response", "asset upload returned no id");
  return id;
}
