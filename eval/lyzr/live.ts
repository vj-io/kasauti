// Ledgered Lyzr requests for scripts (never imported by the app). Every request spends the ledger
// first; the key comes from LYZR_API_KEY (run with `pnpm tsx --env-file=.env.local ...`) and is
// never printed.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { spend } from "./ledger";

export const AGENT_API = "https://agent-prod.studio.lyzr.ai";
export const RAI_API = "https://rai-prod.studio.lyzr.ai";
export const ROOT = join(import.meta.dirname, "../..");

export type Ids = { agents: Record<string, string>; raiPolicy: { id: string; name: string }; knowledgeBase: { id: string; collection: string } };
export const ids = (): Ids => JSON.parse(readFileSync(join(ROOT, "lyzr/agent-ids.json"), "utf8"));

function key(): string {
  const k = process.env.LYZR_API_KEY;
  if (!k) throw new Error("LYZR_API_KEY is not set (run with --env-file=.env.local), or use replay mode");
  return k;
}

/** One ledgered HTTP request. Returns status and parsed body (text if not JSON). */
export async function lyzr(purpose: string, kind: string, url: string, init: RequestInit = {}, agent?: string) {
  spend(purpose, kind, agent);
  const headers: Record<string, string> = { accept: "application/json", "x-api-key": key() };
  if (typeof init.body === "string") headers["content-type"] = "application/json";
  const started = Date.now();
  const res = await fetch(url, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) }, signal: AbortSignal.timeout(90_000) });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {}
  return { status: res.status, ok: res.ok, body, ms: Date.now() - started };
}

/** Chat with an agent through the same endpoint the app uses. */
export async function chat(
  purpose: string,
  kind: string,
  agentKey: string,
  agentId: string,
  message: string,
  opts: { sessionId?: string; assets?: string[] } = {},
) {
  const body: Record<string, unknown> = {
    user_id: "kasauti-eval",
    agent_id: agentId,
    session_id: opts.sessionId ?? `${agentId}-${randomUUID()}`,
    message,
  };
  if (opts.assets?.length) body.assets = opts.assets;
  const r = await lyzr(purpose, kind, `${AGENT_API}/v3/inference/chat/`, { method: "POST", body: JSON.stringify(body) }, agentKey);
  const reply = (r.body as { response?: unknown } | null)?.response;
  return { ...r, reply: typeof reply === "string" ? reply : null, sessionId: body.session_id as string };
}

export async function upload(purpose: string, bytes: Uint8Array, filename: string, type: string) {
  const form = new FormData();
  form.append("files", new Blob([bytes as BlobPart], { type }), filename);
  const r = await lyzr(purpose, "upload", `${AGENT_API}/v3/assets/upload`, { method: "POST", body: form });
  const id = (r.body as { results?: { asset_id?: string }[] } | null)?.results?.[0]?.asset_id;
  if (!r.ok || !id) throw new Error(`upload failed: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  return id;
}
