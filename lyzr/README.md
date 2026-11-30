# Kasauti on Lyzr Studio

Lyzr Studio is Kasauti's language layer: it reads scale photos, rewords verdicts in Hindi, Kannada and English, answers policy questions and drafts risk briefs. It never writes a number into a record and never picks a verdict (docs/ARCHITECTURE.md §1).

| Path | What it is |
|---|---|
| `agents/*.json` | Agent definitions: Lyzr create-agent fields plus Kasauti keys starting with `_` (`_knowledge_base`, `_rai_policy`, `_managed`), which the setup script turns into features and managed agents and never sends as-is |
| `knowledge/*.md` | Sources for `policy-qa`: BIS hallmarking and HUID, RBI 2025 gold-lending directions, the Kasauti method. Each fact carries a `Source:` URL; facts we could not confirm say UNVERIFIED |
| `agent-ids.json` | Ids written by `scripts/lyzr-setup.ts`. Not secret; commit it. All `null` until setup runs |
| `../src/lib/lyzr/client.ts` | Server-side client: 20 s timeout, 1 retry, daily cap, LRU cache, `LYZR_MOCK=1` |
| `../src/app/api/ai/*` | The four routes. Every one degrades cleanly when Lyzr is not set up |

## Agents

| Agent | Model | Input → output | Guard |
|---|---|---|---|
| `scale-reader` | gpt-4o-mini (vision) | scale photo → `{value_g, stable, unit, confidence}` | Route accepts grams only, 0 < g < 2000, ≤ 3 decimals; the operator confirms every value |
| `explainer` | gpt-4o-mini | verdict rendered by the i18n templates → `{headline, explanation, next_step}` | Number guard: any number not in the input → template text |
| `policy-qa` | gpt-4o-mini + knowledge base + RAI policy | question → `{answer, citations}` | Says when its sources do not cover a question |
| `risk-analyst` | gpt-4o-mini | dashboard aggregates (personal fields stripped) → `{brief, flags}` | Number guard → template notice |
| `copilot` | gpt-4o-mini manager, RAI policy | question → routes to policy-qa / explainer / risk-analyst | Passes answers through unchanged |

## What the docs confirm, and what they do not

Checked on 1 Dec 2026. No live call has been made: no key was available while building.

**Confirmed from the API reference:**

- Chat: `POST https://agent-prod.studio.lyzr.ai/v3/inference/chat/`, header `x-api-key`, body `{user_id, agent_id, session_id, message, system_prompt_variables?, filter_variables?, features?}` → `{response: string}`; 400/401/500 errors. ([chat](https://docs.lyzr.ai/enterprise/api/agents/chat.md))
- Create agent: `POST https://agent-prod.studio.lyzr.ai/v3/agents/` → `{agent_id}`. Fields include `name, description, agent_role, agent_goal, agent_instructions, examples, provider_id, model, llm_credential_id, temperature, top_p, max_iterations, store_messages, features, tools, response_format, managed_agents[{id, name, usage_description}]`. No field is marked required; 422 on a bad payload. ([create](https://docs.lyzr.ai/enterprise/api/agents/create.md))
- Update agent: `PUT https://agent-prod.studio.lyzr.ai/v3/agents/{agent_id}`, same fields → `{message}`. ([update](https://docs.lyzr.ai/enterprise/api/agents/update.md))
- RAI policy: `POST https://rai-prod.studio.lyzr.ai/v1/rai/policies` with `name, description, allowed_topics, banned_topics, keywords, toxicity_check{enabled, threshold}, prompt_injection{enabled, threshold}, secrets_detection{enabled, action}, pii_detection{enabled, types, custom_pii}` → `{_id, ...}`. `GET` on the same path lists policies. ([create policy](https://docs.lyzr.ai/enterprise/lyzr-blocks/responsible-ai/api/create-policy.md))
- Knowledge base: `POST https://rag-prod.studio.lyzr.ai/v3/rag/` with required `user_id, llm_credential_id, embedding_credential_id, vector_db_credential_id, collection_name, llm_model, embedding_model, vector_store_provider` → `{id}`; then `POST https://rag-prod.studio.lyzr.ai/v3/train/text/?rag_id=<id>` with `{data: [{text, source, extra_info}], chunk_size, chunk_overlap}`. ([create RAG](https://docs.lyzr.ai/enterprise/lyzr-blocks/knowledge-base/api/create-rag.md), [train text](https://docs.lyzr.ai/enterprise/lyzr-blocks/knowledge-base/api/train-text.md))
- Credits: 1 credit = $1; gpt-4o-mini 1×, gpt-4o 16×; a simple gpt-4o-mini query costs about 0.01–0.02 credits; a knowledge base has no direct feature cost; Responsible AI cost varies with the checks run. ([credits](https://docs.lyzr.ai/enterprise/get-started/credits))

**UNCONFIRMED (prove with the smoke test below before relying on it):**

1. **Image input.** The chat endpoint's description says it supports multimodal input "by referencing uploaded asset IDs", but its schema has no `assets` field, and the multimodal page documents no upload endpoint. Kasauti follows the commonly described flow: `POST /v3/assets/upload` (multipart field `file`) → asset id (the client accepts `asset_id`, `id`, `_id` or the first item of an array), then `assets: [id]` in the chat body. If this is wrong, `/api/ai/read-scale` answers `{ "error": "reader_unavailable" }` and the app asks the operator to type the weight; nothing else breaks.
2. **Attaching the knowledge base and the RAI policy to an agent.** The create-agent schema lists `features` as an array of strings, while the chat schema and Studio exports use objects. The setup script sends objects: `{type: "KNOWLEDGE_BASE", config: {lyzr_rag: {base_url, rag_id, rag_name, params}}, priority: 0}` (shape seen in a Lyzr docs search snippet) and `{type: "RAI", config: {endpoint, policy_id, policy_name}, priority: 0}` (not seen in the docs at all). After setup, open each agent in Studio and check; if either is missing, attach it in the Studio UI (agent → Knowledge Base under core features → `kasauti_policy_<hash>`; Responsible AI → `kasauti-guard`).
3. **Built-in credential ids and vector store names** for the RAG create call: the script defaults to `lyzr_openai` (LLM and embeddings), `lyzr_qdrant`, `Qdrant [Lyzr]` and `text-embedding-ada-002`. Override with `LYZR_LLM_CREDENTIAL_ID`, `LYZR_EMBEDDING_CREDENTIAL_ID`, `LYZR_VECTOR_DB_CREDENTIAL_ID`, `LYZR_VECTOR_STORE_PROVIDER`, `LYZR_EMBEDDING_MODEL` if Studio shows other values (Studio → Knowledge Base → create, or an existing agent's API view). `LYZR_USER_ID` (default `kasauti-server`) may need to be the account email.
4. **RAI PII keys and actions**: the script uses the ADK's names (`PERSON, PHONE, EMAIL, LOCATION, CREDIT_CARD`) with `redact`/`block`; the API page does not list valid values.
5. `provider_id: "openai"` (the docs' example value) and `response_format: {type: "json_object"}`.
6. Whether agent and policy creation, and embedding about 14 KB of knowledge text, cost credits. Expected near zero, not documented.

## Once the key is set

Run from the repo root. Each step says what it costs.

1. Preview, free: `pnpm tsx scripts/lyzr-setup.ts --dry-run`. It prints every request (key redacted) and changes nothing.
2. Create, expected ≈ 0 credits: `LYZR_API_KEY=... pnpm tsx scripts/lyzr-setup.ts`. It creates
   - one RAI policy `kasauti-guard` (PII redaction, prompt-injection and toxicity checks, secret masking),
   - one knowledge base `kasauti_policy_<hash>` trained with the three files in `knowledge/` (about 14 KB, chunk 1000, overlap 100),
   - five agents `kasauti-scale-reader`, `kasauti-explainer`, `kasauti-policy-qa`, `kasauti-risk-analyst`, `kasauti-copilot` (copilot last, with the other three as managed agents),
   and writes their ids to `lyzr/agent-ids.json` after every step, so a failure halfway keeps what was made. Re-running updates the agents in place (PUT), keeps the policy, and makes a new knowledge base only if `knowledge/` changed.
3. Commit `lyzr/agent-ids.json`. Set `LYZR_API_KEY` (and `LYZR_MAX_CALLS_PER_DAY=100`) on Render.
4. Check in Studio that `kasauti-policy-qa` shows the knowledge base and the policy, and `kasauti-copilot` shows its three managed agents and the policy (UNCONFIRMED item 2).
5. Smoke test, 8 live calls, expected under 0.5 credits. Start `pnpm dev`, get an operator token from `POST /api/operators`, then:
   1. `POST /api/ai/explain` with a `plated` verdict, `locale: "en"` → `source: "lyzr"` (proves chat).
   2. Same verdict with `locale: "hi"` → Hindi wording, still no new numbers.
   3. `POST /api/ai/ask` "What is HUID and how do I check it?" → answer with a bis.gov.in or pib.gov.in citation (proves the knowledge base).
   4. `POST /api/ai/ask` "What is today's gold rate in Hubli?" → says its sources do not cover it.
   5. `POST /api/ai/risk-brief` with two branches of made-up counts → brief that repeats only those counts.
   6–8. `POST /api/ai/read-scale` with three scale photos (one clear, one with glare, one unstable) → values that match the displays, `null`/low confidence for the bad ones (proves UNCONFIRMED item 1). If the upload call fails, record the status and body and leave the reader off.
   Log each call's purpose and result. The architecture caps W4's live calls at 25 in total.

## Cost and limits

- Each route call is at most 2 network attempts (1 retry), each counted against `LYZR_MAX_CALLS_PER_DAY` (default 300, per server process, reset at UTC midnight). Cached answers (same agent, message and locale; 200 entries) cost nothing. Image reads are never cached.
- Expected per call, from the credits page: explain or risk-brief ≈ 0.01–0.02 credits; ask via copilot → policy-qa with retrieval and the RAI check ≈ 0.03–0.10 (estimate: two model calls plus retrieval); a scale read with gpt-4o-mini ≈ 0.01–0.03 (estimate; switching scale-reader to gpt-4o would cost about 16× that).
- At the default cap the worst day is about 300 × 0.1 = 30 credits; with `LYZR_MAX_CALLS_PER_DAY=100` it is about 10. The sponsor budget is 120 credits.

## Without a key

- `LYZR_MOCK=1` returns canned answers marked `[mock]` from every agent, with no network, for demos and tests.
- With neither a key nor mock mode: `explain` and `risk-brief` return template text (`source: "template"`), `read-scale` returns `reader_unavailable` (the UI asks the operator to type), `ask` returns `ai_unavailable` (503).
