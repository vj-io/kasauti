# Kasauti on Lyzr Studio

Lyzr Studio is Kasauti's language layer: it reads scale photos and hallmarks, rewords verdicts in Hindi, Kannada and English, answers policy questions and drafts risk briefs. It never writes a number into a record and never picks a verdict (docs/ARCHITECTURE.md §1).

| Path | What it is |
|---|---|
| `agents/*.json` | Agent definitions: Lyzr create-agent fields plus Kasauti keys starting with `_` (`_knowledge_base`, `_rai_policy`, `_managed`), which the setup script turns into features and managed agents and never sends as-is. An agent file may pin its own `llm_credential_id` |
| `knowledge/*.md` | Sources for `policy-qa`: BIS hallmarking and HUID, RBI 2025 gold-lending directions, the Kasauti method. Each fact carries a `Source:` URL; facts we could not confirm say UNVERIFIED |
| `agent-ids.json` | Ids written by `scripts/lyzr-setup.ts`. Not secret; commit it |
| `../src/lib/lyzr/client.ts` | Server-side client: 20 s timeout, 1 retry, daily cap, LRU cache, `LYZR_MOCK=1` |
| `../src/app/api/ai/*` | The five routes. Every one degrades cleanly when Lyzr is not set up |

## Agents (live since 1 Dec 2026)

| Agent | Model | Route | Input → output | Guard |
|---|---|---|---|---|
| `scale-reader` | gpt-4o-mini (vision) | `/api/ai/read-scale` | scale photo → `{value_g, stable, unit, confidence}` | Grams only, 0 < g < 2000, ≤ 3 decimals; the operator confirms every value |
| `huid-reader` | gpt-4o-mini (vision) | `/api/ai/read-huid` | close-up photo → `{huid, bis_logo, purity_mark, confidence}` | HUID must be exactly 6 of A-Z 0-9, else null; purity mark kept only if it looks like `22K916` or `916`; the operator confirms or types; the UI says a HUID is not proof of purity and points to BIS Care → Verify HUID |
| `explainer` | Gemini 2.5 Flash (`lyzr_google` credential) | `/api/ai/explain` | verdict rendered by the i18n templates → `{headline, explanation, next_step}` | Number guard: any number not in the input → template text |
| `policy-qa` | Gemini 2.5 Flash (`lyzr_google`) + knowledge base + RAI policy | `/api/ai/ask` | question → `{answer, citations}` | Says when its sources do not cover a question |
| `risk-analyst` | gpt-4o-mini | `/api/ai/risk-brief` | dashboard aggregates (personal fields stripped) → `{brief, flags}` | Number guard → template notice |
| `copilot` | gpt-4o-mini manager, RAI policy | none | routes to policy-qa / explainer / risk-analyst | Kept in Studio, not called: see below |

Explainer and policy-qa moved to Gemini 2.5 Flash for more fluent Hindi and Kannada; the others stay on gpt-4o-mini (the OpenAI credential is the default when an agent file names none).

## Confirmed live (1 Dec 2026)

Through the app's own routes and client:

- **Chat**: `POST https://agent-prod.studio.lyzr.ai/v3/inference/chat/`, header `x-api-key`, body `{user_id, agent_id, session_id, message}` → `{response: string}`. Explain (en, hi), risk brief and ask all answered.
- **Image input**: `POST /v3/assets/upload`, multipart field **`files`** (not `file`) → `{results: [{asset_id}]}`; then `assets: [asset_id]` in the chat body. Proved by a scale read (12.34 g at 0.95) and by three hallmark reads (below).
- **Agents**: create `POST /v3/agents/` → `{agent_id}`; update `PUT /v3/agents/{id}`. `scripts/lyzr-setup.ts` is idempotent: it updates existing agents in place and creates only missing ones.
- **Knowledge base and RAI policy attach** through the feature objects the setup script sends (`KNOWLEDGE_BASE` with `lyzr_rag`, `RAI` with `policy_id`): an RBI loan-to-value question came back with a citation, and a Kannada question about the method cited the method note.
- **RAI PII types** use Lyzr's (Presidio) names: `PERSON, PHONE_NUMBER, EMAIL_ADDRESS, LOCATION, CREDIT_CARD`; actions `redact` / `block`.
- **Prompt-injection check is off**: it scored a plain RBI loan-to-value question 0.95 "injection". The agents have no tools and answer only from the knowledge base; PII redaction, toxicity and secret masking stay on.
- **`/api/ai/ask` calls policy-qa directly**: the copilot manager agent routed a Kasauti-verdict question to the explainer in live tests, so routing is deterministic in the route. The copilot still exists in Studio.

### HUID reader, round 2 (6 live calls: 3 reads × upload + chat)

Synthetic hallmark close-ups (PIL: gold texture, BIS-like triangle, `22K916`, HUID `K7P2M9`):

1. Clear hallmark, through the client: `{"huid": "K7P2M9", "bis_logo": true, "purity_mark": "22K916", "confidence": 0.9}`.
2. Same hallmark with the last two characters worn away: the model answered `"huid": "K7P2"` at confidence 0.9, breaking its own "null if any character is uncertain" rule. The route's validator turned it into `huid: null`, confidence 0, so the screen asks the operator to type it. The server-side check is what makes this safe; the prompt alone is not.
3. Clear hallmark, through the UI (close-up step → Read hallmark → `/api/ai/read-huid`): "The reader read: K7P2M9".

## Cost and limits

- Credits used: 0.68 before round 2. The six round-2 hallmark calls add an estimated 0.03–0.1 (gpt-4o-mini vision at 0.01–0.03 per call, from the credits page; not read from the console). Sponsor budget: 120 credits.
- Each route call is at most 2 network attempts (1 retry), each counted against `LYZR_MAX_CALLS_PER_DAY` (default 300; Render sets 100; per server process, reset at UTC midnight). Cached answers (same agent, message and locale; 200 entries) cost nothing. Image reads (scale, HUID) are never cached and each costs two calls: upload + chat.
- Expected per call: explain or risk-brief ≈ 0.01–0.02 credits; ask with retrieval and the RAI check ≈ 0.03–0.10 (estimate); a scale or hallmark read ≈ 0.02–0.06 for upload + chat (estimate; gpt-4o would cost about 16× that).
- At `LYZR_MAX_CALLS_PER_DAY=100` the worst day is about 10 credits.

## Setup and updates

Run from the repo root with `LYZR_API_KEY` in `.env.local` (never on the command line):

1. Preview, free: `pnpm tsx scripts/lyzr-setup.ts --dry-run` prints every request (key redacted) and changes nothing.
2. Apply: `pnpm tsx --env-file=.env.local scripts/lyzr-setup.ts`. It keeps the RAI policy `kasauti-guard`, keeps the knowledge base unless `knowledge/` changed (a change makes a new collection `kasauti_policy_<hash>`, so no duplicate chunks), updates every existing agent in place (PUT) and creates missing ones (copilot last). Ids are written to `agent-ids.json` after every step.
3. Commit `agent-ids.json`. On Render set `LYZR_API_KEY` and `LYZR_MAX_CALLS_PER_DAY=100`; never `LYZR_MOCK`.

Still unconfirmed: whether agent creation and knowledge-base embedding cost credits (expected near zero, not documented), and `LYZR_USER_ID` semantics (default `kasauti-server` works).

## Without a key

- `LYZR_MOCK=1` returns canned answers marked `[mock]` from every agent, with no network, for demos and tests.
- With neither a key nor mock mode: `explain` and `risk-brief` return template text (`source: "template"`), `read-scale` and `read-huid` return `reader_unavailable` (the UI asks the operator to type), `ask` returns `ai_unavailable` (503).
