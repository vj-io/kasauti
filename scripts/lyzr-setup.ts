// Creates or updates Kasauti's Lyzr Studio resources from lyzr/agents/*.json and lyzr/knowledge/*.md,
// and records their ids in lyzr/agent-ids.json (not secret; commit it).
//
//   LYZR_API_KEY=... pnpm tsx scripts/lyzr-setup.ts            # create or update
//   pnpm tsx scripts/lyzr-setup.ts --dry-run                   # print the requests, send nothing
//   ... --only policy-qa,copilot                                # update only these agents
//
// Idempotent: agents with an id are updated (PUT); the RAI policy is created once; the knowledge
// base is re-created only when lyzr/knowledge changes (new collection, so no duplicate chunks).
// Endpoints and what is unconfirmed: lyzr/README.md. Optional env (defaults are UNCONFIRMED
// guesses at Lyzr's built-in credentials): LYZR_USER_ID, LYZR_LLM_CREDENTIAL_ID,
// LYZR_EMBEDDING_CREDENTIAL_ID, LYZR_VECTOR_DB_CREDENTIAL_ID, LYZR_VECTOR_STORE_PROVIDER,
// LYZR_EMBEDDING_MODEL.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const AGENT = "https://agent-prod.studio.lyzr.ai";
const RAG = "https://rag-prod.studio.lyzr.ai";
const RAI = "https://rai-prod.studio.lyzr.ai";
const KEYS = ["scale-reader", "huid-reader", "explainer", "policy-qa", "risk-analyst", "copilot"] as const; // copilot last: it needs the others' ids
type Key = (typeof KEYS)[number];

export interface Ids {
  agents: Record<Key, string | null>;
  knowledgeBase: { id: string; collection: string; hash: string } | null;
  raiPolicy: { id: string; name: string } | null;
}
export const EMPTY_IDS: Ids = {
  agents: { "scale-reader": null, "huid-reader": null, explainer: null, "policy-qa": null, "risk-analyst": null, copilot: null },
  knowledgeBase: null,
  raiPolicy: null,
};

export interface SetupOpts {
  root: string;
  dryRun: boolean;
  apiKey: string;
  ids: Ids;
  fetchImpl: typeof fetch;
  log: (line: string) => void;
  onIds?: (ids: Ids) => void;
  env?: Record<string, string | undefined>;
  /** Update only these agents (the RAI policy and knowledge base steps still run). */
  only?: Key[];
}

export async function setup(o: SetupOpts): Promise<Ids> {
  const env = o.env ?? {};
  const ids: Ids = structuredClone(o.ids);
  const save = () => o.onIds?.(structuredClone(ids));

  async function call<T>(method: string, url: string, body: unknown, dryReply: T): Promise<T> {
    o.log(`${method} ${url}  (x-api-key: <redacted>)\n${JSON.stringify(body, null, 2)}\n`);
    if (o.dryRun) return dryReply;
    const res = await o.fetchImpl(url, {
      method,
      headers: { "content-type": "application/json", accept: "application/json", "x-api-key": o.apiKey },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${url} failed: HTTP ${res.status} ${text.slice(0, 500)}`);
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as T;
    }
  }

  // 1. Responsible-AI policy (PII redaction + prompt-injection), attached to policy-qa and copilot.
  if (!ids.raiPolicy) {
    const name = "kasauti-guard";
    const r = await call<{ _id?: string }>(
      "POST",
      `${RAI}/v1/rai/policies`,
      {
        name,
        description: "Kasauti: redact personal data, block prompt injection, mask secrets.",
        allowed_topics: { enabled: false, topics: [] },
        banned_topics: { enabled: false, topics: [] },
        keywords: { enabled: false, keywords: [] },
        toxicity_check: { enabled: true, threshold: 0.4 },
        // Off: live test 2026-12-01 scored a plain RBI loan-to-value question 0.95 "injection". The agents have
        // no tools and answer only from the knowledge base; PII redaction and toxicity stay on.
        prompt_injection: { enabled: false, threshold: 0.9 },
        secrets_detection: { enabled: true, action: "mask" },
        // Confirmed live: PII types use Presidio names (PHONE_NUMBER, EMAIL_ADDRESS); actions redact/block.
        // No LOCATION: live probe 2026-12-01 showed it rewriting Hindi vowel signs (े, ा) and branch names
        // as <LOCATION_n>; the live policy was updated the same day (eval/lyzr/out/agents-before-location/).
        pii_detection: {
          enabled: true,
          types: { PERSON: "redact", PHONE_NUMBER: "redact", EMAIL_ADDRESS: "redact", CREDIT_CARD: "block" },
          custom_pii: [],
        },
      },
      { _id: "dry-run-rai-policy" },
    );
    if (!r._id) throw new Error("RAI policy create returned no _id");
    ids.raiPolicy = { id: r._id, name };
    save();
  } else o.log(`RAI policy ${ids.raiPolicy.id} exists, kept\n`);

  // 2. Knowledge base for policy-qa: one collection per content hash.
  const kdir = join(o.root, "lyzr/knowledge");
  const docs = readdirSync(kdir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => ({ file: f, text: readFileSync(join(kdir, f), "utf8") }));
  const hash = createHash("sha256").update(docs.map((d) => `${d.file}\0${d.text}`).join("\0")).digest("hex").slice(0, 12);
  if (ids.knowledgeBase?.hash !== hash) {
    const collection = `kasauti_policy_${hash}`;
    const r = await call<{ id?: string }>(
      "POST",
      `${RAG}/v3/rag/`,
      {
        user_id: env.LYZR_USER_ID || "kasauti-server",
        llm_credential_id: env.LYZR_LLM_CREDENTIAL_ID || "lyzr_openai",
        embedding_credential_id: env.LYZR_EMBEDDING_CREDENTIAL_ID || "lyzr_openai",
        vector_db_credential_id: env.LYZR_VECTOR_DB_CREDENTIAL_ID || "lyzr_qdrant",
        collection_name: collection,
        description: "Kasauti policy sources: BIS hallmarking and HUID, RBI gold-loan directions 2025, Kasauti method.",
        llm_model: "gpt-4o-mini",
        embedding_model: env.LYZR_EMBEDDING_MODEL || "text-embedding-ada-002",
        vector_store_provider: env.LYZR_VECTOR_STORE_PROVIDER || "Qdrant [Lyzr]",
        semantic_data_model: false,
        meta_data: {},
      },
      { id: "dry-run-rag" },
    );
    if (!r.id) throw new Error("RAG create returned no id");
    await call(
      "POST",
      `${RAG}/v3/train/text/?rag_id=${encodeURIComponent(r.id)}`,
      {
        data: docs.map((d) => ({ text: d.text, source: d.file, extra_info: { file: d.file } })),
        chunk_size: 1000,
        chunk_overlap: 100,
      },
      "dry-run",
    );
    ids.knowledgeBase = { id: r.id, collection, hash };
    save();
  } else o.log(`Knowledge base ${ids.knowledgeBase.id} matches lyzr/knowledge (hash ${hash}), kept\n`);

  // 3. Agents, copilot last.
  for (const key of KEYS) {
    if (o.only && !o.only.includes(key)) continue;
    const def = JSON.parse(readFileSync(join(o.root, `lyzr/agents/${key}.json`), "utf8")) as Record<string, unknown>;
    const body: Record<string, unknown> = Object.fromEntries(Object.entries(def).filter(([k]) => !k.startsWith("_")));
    // An agent file may pin its own credential (Gemini agents use "lyzr_google"); otherwise OpenAI.
    body.llm_credential_id = (def.llm_credential_id as string | undefined) || env.LYZR_LLM_CREDENTIAL_ID || "lyzr_openai";
    const features: unknown[] = [];
    // UNCONFIRMED feature shapes (seen in Lyzr docs snippets, not on a fetched API page): lyzr/README.md.
    if (def._knowledge_base && ids.knowledgeBase)
      features.push({
        type: "KNOWLEDGE_BASE",
        config: {
          lyzr_rag: {
            base_url: RAG,
            rag_id: ids.knowledgeBase.id,
            rag_name: ids.knowledgeBase.collection,
            params: { top_k: 5, retrieval_type: "basic", score_threshold: 0 },
          },
        },
        priority: 0,
      });
    if (def._rai_policy && ids.raiPolicy)
      features.push({
        type: "RAI",
        config: { endpoint: `${RAI}/v1/rai/inference`, policy_id: ids.raiPolicy.id, policy_name: ids.raiPolicy.name },
        priority: 0,
      });
    // Conversation memory (confirmed live 2026-12-01, eval/lyzr/out/experiments/): the MEMORY feature
    // plus store_messages; Lyzr answers 422 to memory without store_messages, and SHORT_TERM_MEMORY broke chat.
    if (def._memory) {
      features.push({ type: "MEMORY", config: { provider: "lyzr", max_messages_context_count: def._memory }, priority: 0 });
      body.store_messages = true;
    }
    body.features = features;
    if (def._managed)
      body.managed_agents = Object.entries(def._managed as Record<Key, string>).map(([k, usage]) => ({
        id: ids.agents[k as Key],
        name: `kasauti-${k}`,
        usage_description: usage,
      }));
    const id = ids.agents[key];
    if (id) {
      await call("PUT", `${AGENT}/v3/agents/${id}`, body, { message: "dry-run" });
    } else {
      const r = await call<{ agent_id?: string }>("POST", `${AGENT}/v3/agents/`, body, { agent_id: `dry-run-${key}` });
      if (!r.agent_id) throw new Error(`agent create for ${key} returned no agent_id`);
      ids.agents[key] = r.agent_id;
      save();
    }
  }
  return ids;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const onlyArg = process.argv.indexOf("--only");
  const only = onlyArg >= 0 ? (process.argv[onlyArg + 1].split(",") as Key[]) : undefined;
  if (only?.some((k) => !KEYS.includes(k))) throw new Error(`--only takes agent keys: ${KEYS.join(", ")}`);
  const apiKey = process.env.LYZR_API_KEY ?? "";
  if (!apiKey && !dryRun) {
    console.error("LYZR_API_KEY is not set. Run with --dry-run to print the requests without sending them.");
    process.exit(1);
  }
  const root = new URL("..", import.meta.url).pathname;
  const idsPath = join(root, "lyzr/agent-ids.json");
  const write = (ids: Ids) => writeFileSync(idsPath, JSON.stringify(ids, null, 2) + "\n");
  const ids = await setup({
    root,
    dryRun,
    apiKey,
    ids: JSON.parse(readFileSync(idsPath, "utf8")) as Ids,
    fetchImpl: fetch,
    log: (s) => console.log(s),
    onIds: dryRun ? undefined : write,
    env: process.env,
    only,
  });
  console.log(dryRun ? "Dry run: nothing sent, lyzr/agent-ids.json unchanged." : `Done. Ids in lyzr/agent-ids.json:\n${JSON.stringify(ids, null, 2)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
