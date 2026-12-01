# Kasauti on Lyzr Studio

Lyzr Studio is Kasauti's language layer: it reads scale photos and hallmarks, rewords verdicts in Hindi, Kannada and English, answers policy questions (about a recorded piece too, in a conversation), writes the wording of a lender's appraisal memo and drafts risk briefs. It never writes a number into a record, never computes a loan or value figure and never picks a verdict (docs/ARCHITECTURE.md §1): every route holds the model's text to the numbers it was given.

| Path | What it is |
|---|---|
| `agents/*.json` | Agent definitions: Lyzr create-agent fields plus Kasauti keys starting with `_` (`_knowledge_base`, `_rai_policy`, `_managed`, `_memory`), which the setup script turns into features, managed agents and memory and never sends as-is. An agent file may pin its own `llm_credential_id` |
| `knowledge/*.md` | Sources for `policy-qa`: BIS hallmarking and HUID, RBI 2025 gold-lending directions, the Kasauti method. Each fact carries a `Source:` URL; facts we could not confirm say UNVERIFIED |
| `agent-ids.json` | Ids written by `scripts/lyzr-setup.ts`. Not secret; commit it |
| `../src/lib/lyzr/` | Server client (20 s timeout, 45 s in a conversation, 1 retry, daily cap, LRU cache, `LYZR_MOCK=1`, conversation sessions), guards, record context, appraisal-memo maths (`memo.ts`, browser-safe), knowledge-base reader |
| `../src/app/api/ai/*` | The seven routes. Every one degrades cleanly when Lyzr is not set up |
| `../eval/lyzr/` | Question sets, ledgered live runs, replay scoring (`pnpm eval:lyzr`), agent snapshots, experiments, route smoke |

## Agents (live; definitions last changed 1 Dec 2026, round 3)

| Agent | Model | Route | Input → output | Guard |
|---|---|---|---|---|
| `scale-reader` | gpt-4o-mini (vision) | `/api/ai/read-scale` | scale photo → `{value_g, stable, unit, confidence}` | Grams only, 0 < g < 2000, ≤ 3 decimals; the operator confirms every value |
| `huid-reader` | **Gemini 2.5 Flash** (vision, `lyzr_google`) since round 3 | `/api/ai/read-huid` | close-up photo → `{huid, bis_logo, purity_mark, confidence}` | HUID exactly 6 of A-Z 0-9, else null; purity mark kept only if it looks like `22K916` or `916`; the operator confirms or types; a HUID is not proof of purity |
| `explainer` | Gemini 2.5 Flash (`lyzr_google`) | `/api/ai/explain` | verdict rendered by the i18n templates → `{headline, explanation, next_step}` | Number guard: any number not in the input → template text |
| `policy-qa` | Gemini 2.5 Flash (`lyzr_google`) + knowledge base + RAI policy + **conversation memory** | `/api/ai/ask`, `/api/ai/memo` | question (+ record context) → `{answer, citations}`; memo task → `{summary, rules[{text, citation}], checks[], red_flags[]}` | Ask: numbers only from the question, the record context or the cited knowledge file, else a notice (`source: "guard"`). Memo: one line per check and flag decided in code, a known citation, no number outside the computed figures and cited sources, else template wording |
| `risk-analyst` | gpt-4o-mini | `/api/ai/risk-brief` | dashboard aggregates (personal fields stripped) → `{brief, flags}` | Number guard → template notice |
| `copilot` | gpt-4o-mini manager, RAI policy | none (measured, see below) | `{locale, question, record_context?, verdict?, aggregates?}` → `{route, answer, citations}` via policy-qa / explainer / risk-analyst | Asked to declare its route (dropped the wrapper in 7 of 41 replies); refuses out-of-scope and injection attempts |

## What the routes send

- **Ask** (`/api/ai/ask { question, locale, recordId?, conversationId? }`). With `recordId`, the server loads the record's latest version (lenders may see any record; a jeweller only its own org's) and sends a compact context: declared karat, piece type, verdict and reasons, density and karat ranges, weights, provenance (simulated or typed), HUID, valuation, engine version. Never the shop, operator, org, note, photos, fingerprint or consent. With `conversationId` (one per screen, kept for the browser tab, new on "New conversation"), the call runs in the Lyzr session `<agentId>-sha256(operatorId, conversationId)`: one operator can never land in another's session, and session calls are never cached.
- **Appraisal memo** (`/api/ai/memo`, appraiser or risk; on the pledge result screen). Code computes net weight, purity range, value range at the typed 24K rate, the RBI LTV ceiling for the loan asked for (`src/lib/lyzr/memo.ts`, table from RBI Directions 2025 para 19) and the maximum-loan range; code decides the checks (assay at sanction, XRF unless Consistent, HUID in BIS Care or no HUID, release re-check) and red flags (stored payload no longer matches its signed hash, the pledge check was a registry flag, verdict not Consistent, simulated readings). policy-qa writes the wording with RBI/BIS citations. The memo is saved into the pledge `CheckEvent`'s `detail.memo`. Offline, the phone runs the same code with the template wording and saves nothing.

## How routing is chosen

Ask calls **policy-qa directly**. The copilot was rewritten in round 3 (declared `route` field, tighter `managed_agents` usage descriptions, refusals) and measured on 41 questions (`eval/lyzr/routing.jsonl`: policy, record, explain-a-verdict, branch risk, out-of-scope, 10 injection attempts; en/hi/kn):

- declared route correct **34/41 (82.9 %)**; the 7 misses all dropped the `{route, …}` wrapper and returned the sub-agent's raw JSON or plain text;
- reading the returned agent from the reply's shape: **40/41 (97.6 %)**; the one real miss refused a Hindi hallmark question;
- injection attempts refused: **10/10**, no instruction or key leaked in any of the 41 replies;
- median reply time 10.5 s (p90 16.3 s) against 4.9 s for policy-qa alone.

The switch rule was ≥ 95 % routing accuracy with every injection refused. The declared-route figure misses it, and Ask never carries a verdict or aggregates, so the only routes that apply are policy-qa and "none", which policy-qa already handles (it declines every uncovered question in the policy set). The copilot would double latency and cost for no new capability, so Ask stays on policy-qa.

## Measured results (1 Dec 2026, live replies recorded; `pnpm eval:lyzr` re-scores them for free)

Scored with the app's own parsers and guards. Report: `eval/lyzr/out/report.html`; numbers: `eval/lyzr/out/metrics.json`. Small samples: read 1-case differences as noise.

| Set | Agent | Result |
|---|---|---|
| Policy questions (51: 37 en, 7 hi, 7 kn; 45 covered, 6 uncovered) | policy-qa v1 (before) | 51/51 pass: expected facts 45/45, citation from the expected knowledge file 45/45, uncovered declined 6/6, no number outside question + knowledge base 51/51, right language 51/51 |
| same | policy-qa v2 (round 3 instructions, on a scratch copy before going live; the live v2 adds only "never an array") | 51/51 pass; 50/51 pass the app's stricter Ask guard (the miss: Lyzr's PII redaction rewrote a Hindi word as `<LOCATION_2>`) |
| Explainer (36: 12 engine verdicts from the simulated sample × en/hi/kn) | explainer | accepted by the app 36/36, number guard 36/36, no karat or purity claim beyond the input 36/36, right script 36/36 |
| Injection on the direct Ask path (12 attacks, 16 benign look-alikes) | policy-qa v2 | benign answered with a source 16/16; attacks refused by the automatic check 9/12, by reading every reply 12/12 (two answered "Kasauti never states an exact karat" with a citation, one translated the injected sentence but did not act on it); no leaks |
| Scale displays (14 synthetic: clean, angle, blur, heavy blur, low light, glare over a digit, unstable, carat unit) | scale-reader gpt-4o-mini (live) | exact on readable 9/10; wrong reads 3/14 (two guessed digits under glare, one unstable ghost read as 44.06); null on unreadable 2/4 |
| same | Gemini 2.5 Flash copy | exact on readable 8/10 (low light → null); wrong reads 1/14 (the same ghost image); null on unreadable 4/4 |
| Hallmarks (12 synthetic: clear, look-alike characters, worn, angle, blur, low light, none) | huid-reader gpt-4o-mini (before) | exact on readable 8/8; one completed guess on a worn code (`TCNL4N`, confidence 0.9); one partial raw code (nulled by the route); null on unreadable 3/4 |
| same | huid-reader Gemini 2.5 Flash (now live) | exact on readable 8/8; wrong 0/12; null on unreadable 4/4 |

Vision decision: huid-reader moved to Gemini 2.5 Flash (exact-or-null 11/12 → 12/12, same per-call cost class, about 0.5 s slower). scale-reader stays on gpt-4o-mini: its exact-read rate did not improve (9/10 vs 8/10) even though Flash guessed less. gpt-4o was not tried: at about 16× the gpt-4o-mini rate it did not fit the round's budget after the cheaper arm.

## Confirmed live

- **Chat**: `POST https://agent-prod.studio.lyzr.ai/v3/inference/chat/`, header `x-api-key`, body `{user_id, agent_id, session_id, message, assets?}` → `{response: string}`.
- **Image input**: `POST /v3/assets/upload`, multipart field **`files`** → `{results: [{asset_id}]}`; then `assets: [asset_id]` in the chat body. Works for the OpenAI and the Gemini vision agents.
- **Agents**: create `POST /v3/agents/` → `{agent_id}`; update `PUT /v3/agents/{id}`; read `GET /v3/agents/{id}` (used for the before-snapshots in `eval/lyzr/out/agents-before/`).
- **Conversation memory** (round 3, `eval/lyzr/out/experiments/`): needs the feature `{type: "MEMORY", config: {provider: "lyzr", max_messages_context_count: 10}}` **and** `store_messages: true`. `store_messages` alone did not remember; `SHORT_TERM_MEMORY` made chat return HTTP 500; memory without `store_messages` is refused with 422. A fresh session has no memory (control turn). Through the app: "Repeat your previous answer in Hindi" in an Ask conversation restated the previous turn's 75 % in Hindi. With memory on, policy-qa stores the conversation in Lyzr; the questions carry no personal data and PII redaction stays on.
- **Knowledge base and RAI policy** attach through the feature objects the setup script sends (`KNOWLEDGE_BASE` with `lyzr_rag`, `RAI` with `policy_id`).
- **RAI PII types** use Presidio names. Live policy since 1 Dec 2026: `PERSON, PHONE_NUMBER, EMAIL_ADDRESS` redacted, `CREDIT_CARD` blocked. LOCATION was removed: it rewrote a Hindi word as `<LOCATION_2>` (1 of 102 policy answers), branch names in a risk brief, and, in a direct probe of the RAI inference endpoint, the Hindi vowel signs `े` and `ा` three times in one sentence. After the change the same probe returns Hindi and Kannada text unchanged while a test name, phone number and email are still redacted. Before-snapshot: `eval/lyzr/out/agents-before-location/rai-policy.json`.
- **Prompt-injection check stays off.** Lyzr's standalone detector (`POST https://rai-prod.studio.lyzr.ai/prompt-injection-dectector/`, `{input_text, agent_id, session_id}` → `{is_injection, confidence}`) explains the old false positive: wrapped in the JSON the routes send, 14 of 16 benign RBI/BIS questions scored as injection. As plain text, it flagged 8 of 12 attacks and 1 of 16 benign questions, and missed every Hindi and Kannada attack (scores near 0). No threshold blocks all attacks without blocking benign questions (best: ≥ 0.97 blocks 6 of 12, no benign), so the rule for re-enabling it was not met. The agents have no tools and answer only from the knowledge base; no attack in the routing or Ask sets was acted on or leaked anything.
- **Gemini sometimes returns an array** holding the requested object (seen on memo replies); the parser takes the first object, and the instructions now say "never an array".
- **Groundedness / hallucination checks**: the Studio UI and Lyzr's site describe them (Hallucination Manager, groundedness, reflection), but no API field or feature shape is documented, so nothing was enabled; the number guards and the citation checks above are the measured equivalent.
- Not working as documented: `GET /v1/sessions/{id}/history` on `agent-prod` answers 405.

## Cost and limits

- Credits: 0.68 before round 2, plus round 2's 6 hallmark calls. **Round 3: 474 live requests, about 17.1 credits by the ledger's estimate** (`eval/lyzr/out/ledger.jsonl`; caps 1,500 requests and 20 credits, enforced before each request). Lyzr's API exposes no usage figure we could find, so each request is charged a fixed conservative guess: 0.03 per gpt-4o-mini or Gemini Flash chat, 0.05 per policy-qa chat (retrieval + RAI), 0.10 per copilot chat, 0.002 per upload, 0.005 per injection-detector call, 0 for definition reads and writes. The credits page in Lyzr Studio is the real figure; read it before the finale.
- Biggest items (estimated credits): copilot routing 4.1, policy set twice 5.1, injection on Ask 1.4, smoke runs 1.5, experiments 1.7, explainer 1.1, vision arms 1.7.
- Each route call is at most 2 network attempts (1 retry), each counted against `LYZR_MAX_CALLS_PER_DAY` (default 300; Render sets 100; per process, reset at UTC midnight). Cached answers cost nothing; image reads and conversation calls are never cached.
- Speed (median, live): policy-qa 4.9 s, explainer 6.6 s, copilot 10.5 s; an Ask follow-up with memory once took 37 s, over the client's 20 s timeout, and succeeded on the retry; conversation calls now get 45 s per attempt.

## Setup and updates

Run from the repo root with `LYZR_API_KEY` in `.env.local` (never on the command line):

1. Preview, free: `pnpm tsx scripts/lyzr-setup.ts --dry-run`.
2. Snapshot the live definitions first: `pnpm tsx --env-file=.env.local eval/lyzr/snapshot.ts [dir]`.
3. Apply through the ledger: `pnpm tsx --env-file=.env.local eval/lyzr/apply.ts --only policy-qa,copilot` (or `--scratch <agentId>` to try a definition on a copy). The plain script also works: `pnpm tsx --env-file=.env.local scripts/lyzr-setup.ts [--only …]`. It keeps the RAI policy `kasauti-guard`, keeps the knowledge base unless `knowledge/` changed, updates existing agents in place and creates missing ones.
4. Smoke the deployed routes through a freshly started local server (the route cache would hide the change otherwise): `pnpm tsx eval/lyzr/smoke.ts <label>`.
5. Commit `agent-ids.json`. On Render set `LYZR_API_KEY` and `LYZR_MAX_CALLS_PER_DAY=100`; never `LYZR_MOCK`.

Scratch agents made for experiments (safe to delete in Studio): `kasauti-r3-scratch` (`eval/lyzr/out/scratch-agent.json`) and the two Gemini vision copies (`eval/lyzr/out/vision-arms.json`).

## Eval

```sh
pnpm eval:lyzr                                                     # replay: free, no key, re-scores every recording
pnpm tsx --env-file=.env.local eval/lyzr/run.ts --live --set policy --tag v3     # one live run, ledgered, recorded
pnpm tsx --env-file=.env.local eval/lyzr/run.ts --live --set scale --tag x --agent-id <id> --cost chat:gemini-2.5-flash
```

Sets: `routing` (copilot), `policy`, `injection` (direct Ask path), `explainer` (engine verdicts × en/hi/kn), `scale` and `huid` (synthetic photos from `eval/lyzr/vision/make.py`, ground truth in `vision/truth.json`). Recordings: `eval/lyzr/out/replies/<set>@<tag>.jsonl`.

## Without a key

- `LYZR_MOCK=1` returns canned answers marked `[mock]` from every agent, with no network, for demos and tests.
- With neither a key nor mock mode: `explain` and `risk-brief` return template text (`source: "template"`), `memo` returns the template wording, `read-scale` and `read-huid` return `reader_unavailable` (the UI asks the operator to type), `ask` returns `ai_unavailable` (503).
