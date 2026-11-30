# Kasauti prototype: architecture and build contract

Kasauti turns the 0.01 g scale a jeweller already owns into a fake-gold screen, and gives each gold piece a signed record that the family keeps and a lender can check. Tagline: *Physics, not guesswork.* Product requirements: `docs/PRD.md`. Hackathon: Tech4Bharat GAVS 2026, problem 2.1 (Jeweltech, Applied AI). Prototype due **13 Dec 2026**; finale 27 Dec.

This file is the contract every builder works to. `src/lib/types.ts` is the type contract; change neither without the orchestrator.

## 1. Principles (non-negotiable)

1. **Physics is deterministic code.** Density, karat range, verdict and abstention come from `src/lib/physics` and `src/lib/verdict`. No language model ever writes a number into a record or chooses a verdict.
2. **Every number carries provenance** (`Provenance` in types.ts) on screen and in the record. A simulated value is labelled "simulated" wherever it appears.
3. **Never claim an exact karat.** Show ranges. Uncertain → `abstain` ("Can't judge: send to XRF").
4. **Works offline.** Capture, weighing, verdict and record creation run with no network. Sync later, never overwrite.
5. **Private by default.** No customer name, phone or address is stored. Photos are encrypted in the browser (AES-GCM); the key travels only in the share link's `#k=` fragment, which never reaches the server.
6. **Built for cheap Android phones**: 360 px wide, bright light, Hindi / Kannada / English, large targets.
7. **Lyzr Studio is the AI layer** (sponsor platform; 120 credits ≈ $120). Use gpt-4o-mini class models, cache, cap calls.

## 2. System

```
Phone (PWA, Next.js client)                          Server (Next.js on Render)            Lyzr Studio
 ├ capture + quality check (fingerprint/quality)      ├ /api/operators   (device keys)        ├ scale-reader (vision)
 ├ scale photo ──────────────────────────────────────▶├ /api/ai/read-scale ─────────────────▶├ explainer (hi/kn/en)
 ├ density + verdict (physics, verdict)  [offline]    ├ /api/ai/explain  ─────────────────────▶├ policy-qa (RAG: BIS, RBI)
 ├ probe over Web Bluetooth or simulated [offline]    ├ /api/ai/ask      ─────────────────────▶├ risk-analyst
 ├ fingerprint (OpenCV.js ORB, web worker) [offline]  ├ /api/ai/risk-brief ───────────────────▶└ copilot (manager agent)
 ├ record: canonical JSON, sha256, ed25519 device sig ├ /api/records  (verify + countersign, append-only, hash chain)
 ├ photos: AES-GCM encrypt, key in #k=                ├ /api/photos   (ciphertext only)
 ├ IndexedDB outbox ⇄ sync                            ├ /api/registry/candidates (consented fingerprints by weight)
 └ lender: pledge 1:N, release 1:1, dashboard         ├ /api/events, /api/dashboard
                                                      └ Postgres (Render) / PGlite locally, via drizzle
```

Stack: Next.js 16.4 App Router (`cacheComponents: true`; read `node_modules/next/dist/docs/` before using any Next API), React 19, Tailwind v4, TypeScript, pnpm, vitest. Database via drizzle-orm: `@electric-sql/pglite` when `DATABASE_URL` is unset (local dev and tests, file at `.data/pglite`), `postgres` (postgres-js) when it is set (Render). All deps are already installed: **do not add dependencies**; if you truly need one, say so in your report.

## 3. Modules, interfaces and ownership

Paths are relative to the repo root. A worker edits only its owned paths. A file outside them that needs a change is reported, not edited.

### W1 engine: `src/lib/physics/**`, `src/lib/verdict/**`, `src/lib/valuation.ts`, `eval/**`
- `physics/density.ts`: `waterDensity(tempC: number): number` (Tanaka 2001 or equivalent, 0–40 °C); `computeDensity(m: Measurement): DensityResult` with uncertainty propagated from `scaleResolutionG` (treat each reading's error as uniform ±resolution/2, plus temperature uncertainty ±2 °C when provenance is `assumed`); `low/high` = value ∓ 2σ.
- `physics/karat.ts`: alloy model `1/ρ = Σ wᵢ/ρᵢ` (Au 19.32, Ag 10.49, Cu 8.96, Zn 7.13 optional); `expectedDensityRange(karat)` over silver-rich to copper-rich balances; `karatRangeFromDensity(d)` → karat range (fractional karat, clipped 0–24) or `null`.
- `verdict/fuse.ts`: `decide(m: Measurement, d: Declaration): Verdict`, `ENGINE_VERSION`. A measurement-likelihood model, not trained ML: treat measured density as Normal(ρ, σ) and compute the probability mass in each outcome's density band given the declaration and probe, then combine with probe evidence (surface index, depth index, ferromagnetic) by explicit likelihood ratios. Required behaviour:
  - stones declared → `abstain` (density meaningless).
  - weight in air < 1.00 g, or 2σ wider than the gap between bands → `abstain` (`too_light` / `uncertainty_wide`).
  - density inside declared karat band → `consistent` (unless the probe surface says not gold → `plated`/`not_gold`).
  - density in base-metal band (≈ 7.0–11.0) → `plated` when no probe or probe surface reads gold-like; `not_gold` when the probe surface reads non-gold.
  - density between base-metal band and declared band → `hollow` when `hollowPossible` or piece type is bangle/chain/earring/pendant; else `abstain`.
  - ferromagnetic probe → reason `probe_ferromagnetic`, pushes to `plated`/`not_gold` even if density looks right (tungsten-alloy cores).
  - chosen outcome probability < 0.90 → `abstain` with the runner-up in reasons.
  - simulated probe adds reason `probe_simulated`; typed weights add `weight_typed`.
- `valuation.ts`: `valuate(rate: Reading, netWeightG: number, karatRange: {low,high}, deductions)` → `Valuation` (purity = karat/24; low/high, never one number).
- `eval/`: `pnpm eval` (`tsx eval/run.ts`) reads `eval/data/pieces.csv` (schema in `eval/README.md`: piece_id, session, piece_type, declared_karat, hollow_possible, has_stones, truth (genuine | plated | imitation | hollow | stone), truth_source, w_air_g, w_water_g, water_temp_c, probe_surface, probe_depth, probe_ferro, probe_provenance, closeup_path), runs the **same** `decide()` and writes `eval/out/metrics.json` + `eval/out/report.html` (confusion matrix, fake recall, genuine false-alarm rate, abstention rate, reliability diagram as inline SVG, sample sizes). Ships `eval/data/sample-simulated.csv` (≥ 60 rows generated from physics with noise, every row `truth_source=simulated`) and a blank `eval/data/pieces.csv` template the team fills with real weighings. Report header states which file was used and labels simulated data.
- Tests: hand-worked density cases match to 3 decimals; every rule above has a test.

### W2 fingerprint: `src/lib/fingerprint/**`, `public/opencv/**`, `scripts/eval-fingerprint.ts`
- `quality.ts` (plain TS, no OpenCV): `assessQuality(img: ImageData): { ok: boolean; sharpness: number; brightness: number; issues: ("blurry" | "dark" | "bright")[] }` using variance of Laplacian on a downscaled grey image. Runs on every capture frame before acceptance.
- `orb.ts` (OpenCV.js `@techstark/opencv-js`, loaded lazily; copy the wasm/js into `public/opencv/` if needed for a web worker): `extractFingerprint(img: ImageData): Fingerprint` (resize long side to 640, CLAHE, ORB up to 800 keypoints, pack per types.ts); `matchFingerprints(a, b): MatchResult` (Hamming BF kNN, Lowe ratio 0.75, RANSAC homography, inlier count → score; thresholds `same ≥ 0.6`, `different < 0.3`, else `uncertain`; tune on test pairs and document).
- `worker.ts` + `client.ts`: a Web Worker so the UI never blocks; `fingerprintClient.extract(blob|ImageData)` and `.match(a, b)` return promises; works offline once cached.
- Node test (vitest) with synthetic images: same image under rotation/scale/brightness change → `same`; different texture → `different`.
- `scripts/eval-fingerprint.ts`: folder of `pieceId_session.jpg` close-ups → genuine/impostor score lists, true-match rate at 1% false-match, EER, to `eval/out/fingerprint.json` (W1's report reads it if present).

### W3 records and server: `src/db/**`, `src/lib/records/**`, `src/lib/server/**`, `src/app/api/{operators,records,photos,registry,events,dashboard,health}/**`, `render.yaml`, `scripts/gen-signing-key.ts`, `drizzle.config.ts`, `.env.example`
- `records/canonical.ts`: deterministic JSON (sorted keys, no whitespace, numbers as JS `JSON.stringify`); `sha256Hex()` (`@noble/hashes`).
- `records/sign.ts`: ed25519 (`@noble/ed25519`): `generateDeviceKey()`, `signRecord(payload, privKey) → SignedRecord`, `verifyRecord(SignedRecord, serverPubKey?) → { device: boolean; server: boolean | null; chain?: boolean }`. Browser-safe (no Node crypto).
- `records/crypto.ts`: AES-GCM-256 `newRecordKey()`, `encryptPhoto(key, bytes) → {iv, ciphertext}`, `decryptPhoto`, `keyToB64url/keyFromB64url` (WebCrypto; works in browser and Node 20+).
- `db/schema.ts` (drizzle, Postgres dialect): orgs, operators (token hash, device pubkey, role), records (record_id, version, prev_hash, payload jsonb, payload_hash, device_sig, device_pubkey, server_sig, server_signed_at, created_at; **unique(record_id, version)**, no updates or deletes; append-only enforced in code and by a DB trigger in the migration), photos (id, record_id, kind, iv, ciphertext bytea, sha256), registry (record_id, weight_g, piece_type, fingerprint jsonb, org_id, consent bool), events (CheckEvent). `db/index.ts` picks PGlite or postgres-js and runs migrations on start.
- API (JSON; auth = `Authorization: Bearer <operator token>` except public GETs; validate bodies with zod; errors `{ error: string }` with proper status):
  - `POST /api/operators` `{ name, role, orgName, orgKind, branch?, devicePubKey }` → `{ operator: Operator, token }`. Seed a demo jeweller org and a demo lender org ("Lender A", "Lender B") on first run.
  - `POST /api/records` `SignedRecord` → verifies device signature and hash chain (version 1 needs `prevHash=null`; version n needs the stored n−1 hash), countersigns with `KASAUTI_SIGNING_KEY` (hex ed25519 seed; dev key generated into `.data/` when unset), stores, upserts registry row if `consent.registry`. Duplicate (same id+version+hash) is idempotent; conflicting version → 409 with the stored version.
  - `GET /api/records/[id]` (public) → `{ versions: SignedRecord[], serverPubKey }`.
  - `PUT /api/photos/[id]` (auth, octet-stream, headers `x-record-id`, `x-kind`, `x-iv`) and `GET /api/photos/[id]` (public, returns ciphertext + `x-iv`). Max 600 KB per photo.
  - `POST /api/registry/candidates` (auth, lender roles) `{ weightG, pieceType, excludeRecordId? }` → consented entries with weight within ±max(0.05 g, 0.5 %) and same type: `{ recordId, version, orgName, createdAt, fingerprint }[]`.
  - `POST /api/events` (auth) `CheckEvent` → stored. `GET /api/dashboard` (auth, risk/appraiser) → per branch: tests, outcomes by type, abstentions, pledge flags, release failures, last 20 events.
  - `GET /api/health` → `{ ok, db, version }`.
- `render.yaml`: one Node web service (`pnpm install --frozen-lockfile && pnpm build`, `pnpm start`), one Postgres database, env `DATABASE_URL` from the database, `KASAUTI_SIGNING_KEY` sync:false, `LYZR_API_KEY` sync:false, `NODE_VERSION` 22.
- Tests: tamper any payload byte → device signature fails; broken chain rejected; append-only; idempotent re-post; candidate weight window.

### W4 AI, language, voice, probe: `src/lib/lyzr/**`, `src/app/api/ai/**`, `lyzr/**`, `scripts/lyzr-setup.ts`, `src/lib/i18n/common.ts`, `src/lib/i18n/reasons.ts`, `src/lib/voice.ts`, `src/lib/probe/**`, `firmware/**`
- Lyzr API (verified from docs.lyzr.ai, re-check before relying): `POST https://agent-prod.studio.lyzr.ai/v3/inference/chat/`, header `x-api-key`, body `{ user_id, agent_id, session_id, message, system_prompt_variables? }` → `{ response: string }`. Image input is said to use `POST /v3/assets/upload` then `assets: [id]` in the chat body: **UNCONFIRMED**, prove with one live call before building on it. Agent create: `POST /v3/agents/` (see docs `api/agents/create`). Credits: 1 credit = $1; gpt-4o-mini rate 1×, gpt-4o 16×.
- `lyzr/agents/*.json`: definitions for `scale-reader` (vision model, strict JSON `{value_g: number|null, stable: boolean, unit, confidence}`), `explainer` (gpt-4o-mini; input = verdict JSON + locale; output JSON `{headline, explanation, next_step}`; must not introduce numbers), `policy-qa` (knowledge base: BIS hallmarking/HUID rules, RBI gold-loan directions 2025/26, Kasauti method doc `docs/METHOD.md`; cites sources), `risk-analyst` (input = dashboard aggregates JSON, no PII; output a short risk brief with flags), `copilot` (manager agent routing to the four). `scripts/lyzr-setup.ts` creates or updates them via API from these files and writes ids to `lyzr/agent-ids.json` (not secret). Also a Responsible-AI policy (PII redaction + prompt-injection) attached to `policy-qa` and `copilot`.
- `src/lib/lyzr/client.ts` (server-only): `callAgent(key, message, opts)` with timeout 20 s, 1 retry, a per-process daily cap (`LYZR_MAX_CALLS_PER_DAY`, default 300), an in-memory LRU cache by hash of (agent, message, locale), and `LYZR_MOCK=1` returning canned answers for tests and offline demos (canned answers say "[mock]").
- **Number guard**: `explain` output is rejected (falls back to template text) if it contains any number not present in the verdict input. Same for `risk-brief` vs aggregates.
- API: `POST /api/ai/read-scale` (multipart image) → `{ valueG, confidence, raw }` or `{ error }`; result is validated (digit pattern, 0 < g < 2000) and is always confirmed by the operator in the UI. `POST /api/ai/explain` `{ verdict, locale }` → `{ headline, explanation, nextStep, source: "lyzr" | "template" }`. `POST /api/ai/ask` `{ question, locale, recordId? }` → `{ answer, citations[] }`. `POST /api/ai/risk-brief` `{ aggregates }` → `{ brief, flags[] }`. No auth required for `explain` (cheap, cached); others require a Bearer operator token (reuse W3's `src/lib/server/auth.ts` `requireOperator(req)`; until it lands, write against that signature).
- `i18n/common.ts` + `i18n/reasons.ts`: outcome names, outcome one-line meaning, every `Reason.code` template (with `{param}` slots), provenance labels, karat/units, in en/hi/kn. Hindi and Kannada must be plain, spoken-register, short; add a header comment "machine-drafted, needs native review". `t(locale, "reason.<code>", params)`, `t(locale, "outcome.<o>")`, `t(locale, "outcome.<o>.meaning")`, `t(locale, "prov.<p>")`.
- `voice.ts`: `speak(text, locale)` with Web Speech API (`hi-IN`, `kn-IN`, `en-IN`), returns false when no voice for the locale so the UI can say so.
- `probe/`: `ble.ts` Web Bluetooth client (service `6f1a0001-4b61-7361-7574-692d70726f62`, notify characteristic `…0002…` sending JSON `{"s":surface,"d":depth,"f":0|1,"t":ms}`, calibrate command characteristic `…0003…`); `simulated.ts` deterministic simulator keyed by a demo profile (`genuine22`, `genuine18`, `plated_brass`, `silver_core`, `tungsten_core`, `hollow22`) with small noise, every reading `provenance: "simulated"`; `index.ts` exports `ProbeSource`.
- `firmware/kasauti-probe/`: ESP32 Arduino sketch (LDC1614 over I2C, two tank configurations for surface/depth, ferromagnetic via inductance shift sign, coupon calibration on start, BLE GATT as above), `README.md` with BOM (₹ prices to confirm), wiring, coil spec, kill-test protocol.
- Tests with `LYZR_MOCK=1` and mocked fetch: number guard, cap, cache, JSON validation fallbacks.

### W5a jeweller UI + offline: `src/app/page.tsx`, `src/app/(app)/{onboard,test,records,settings}/**`, `src/app/manifest.ts`, `public/sw.js`, `public/icons/**`, `src/lib/offline/**`, `src/lib/i18n/ui-jeweller.ts`, `src/components/jeweller/**`, `src/components/app-shell.tsx`, `src/lib/locale-context.tsx`
### W5b lender UI + record page: `src/app/(app)/lender/**`, `src/app/(app)/ask/**`, `src/app/r/**`, `src/lib/i18n/ui-lender.ts`, `src/components/lender/**`, `src/components/record/**`
- UI rules in §5. Both build against the interfaces above; until a module lands, import it anyway and add a thin local stub file in your own folder only if the build breaks, removing it at integration (report every stub).
- W5a flow `/test/new`: consent (tap or voice; registry opt-in) → guided capture (4 angles + close-up, `assessQuality` gate, retake prompts) → weigh in air (photo of the scale → `/api/ai/read-scale` when online, else type; badge read/typed/read+typed) → weigh in water + water temperature (default 25 °C `assumed`) → probe (BLE, simulated with a visible "SIMULATED" label, or skip) → declaration (karat chips, piece type pictograms, hollow?, stones?) → verdict (medallion + outcome word + glyph + reasons + density/karat ranges + provenance badges + "Explain in Hindi/Kannada" via `/api/ai/explain` with template fallback + speak button) → optional valuation slip (day's rate typed) → issue record (sign on device, encrypt photos, outbox, QR + WhatsApp share link `https://<host>/r/<id>#k=<key>`). `/records`: local list with sync state. `/settings`: locale, operator profile, scale resolution, probe pairing. Offline: `src/lib/offline/` IndexedDB (idb) stores records, photos, outbox, device key; `public/sw.js` caches app shell, `/_next/static`, fonts, `/opencv/`, and falls back to cached pages; sync on `online`.
- W5b: `/lender/pledge` (scan QR or open link → fetch record, verify signatures, show verdict; re-capture close-up → `fingerprintClient.extract` → `/api/registry/candidates` → match each → "new piece" / "matches this record" / "**already recorded at <org>**" flag; logs a `pledge` event), `/lender/release` (pick a pledged record → re-capture + re-weigh → 1:1 match + weight check → pass releases / fail blocks and logs an incident), `/lender/dashboard` (branch table of tests, outcomes, abstentions, flags, release failures; "Risk brief" from `/api/ai/risk-brief`), `/ask` (copilot chat → `/api/ai/ask`, citations), `/r/[id]` public record page (no account; fetch versions; verify device + server signatures and hash chain in the browser; decrypt photos with `#k`; show every version, the seal "Signature valid" / "Tampered"; QR; print-friendly).

## 4. Data and demo

- Demo orgs: "Kundanvi Jewels (demo)" (jeweller), "Lender A — Co-op Bank (demo)", "Lender B — NBFC (demo)". All demo data labelled demo.
- `eval/data/sample-simulated.csv` until real weighings arrive; the team weighs real pieces with `docs/DATA-CAPTURE.md` (orchestrator writes it).

## 5. UI rules (Opuscar midcentury-toon, quiet form)

Tokens live in `src/app/globals.css` (Tailwind v4 namespaces reset: only `paper, cream, sand, ink, ink-2, gold, gold-ink` and verdict `ok/plated/hollow/notgold/abstain` with `-ink` and `-tint` exist). Primitives in `src/components/ui.tsx` (`Card`, `Medallion`, `ProvenanceBadge`, `StepHeader`, `OUTCOME_STYLE`), and classes `.card`, `.btn`, `.btn-secondary`, `.plate-text`, `.rays`, `.pop`, `.stamp`, `.wipe`, `.tnum`. Reference look: `/Users/mac/Documents/Projects/Tech4bharat/submission/deck/kasauti-deck.html` (outside the repo, read-only).
- Text colours: `ink`, `ink-2`, or a verdict `-ink` on paper/cream only. Never base hues or gold as text. Tints carry ink text only.
- Fonts: display = `font-display` (Alfa Slab One) for headings ≥ 24 px, verdict word, big numerals; body = Jost ≥ 17 px (18 px for hi/kn). Indic text uses the sans stack automatically.
- Targets ≥ 48 px; primary action 56 px, bottom thumb zone; one job per screen; "Step n of N" + explicit Back; ≤ 4 tabs.
- Every verdict = word + glyph + colour; every provenance badge = glyph + word. Never colour alone.
- Motion: resting CSS is the final state; only `.pop` (medallion), `.stamp` (verdict), `.wipe` (step change), all inside `prefers-reduced-motion: no-preference` (already in globals.css). Measured numbers never count up.
- Only the verdict medallion gets `.rays`. No grain, no jitter, no broken outlines on controls. Light theme only (deliberate, for counter glare).
- Layout must hold at 360 px width and at 200 % text size without truncating verdict words.

## 6. Shared surfaces and rules for parallel workers

| Surface | Owner / rule |
|---|---|
| `src/lib/types.ts`, `src/app/globals.css`, `src/components/ui.tsx`, `src/lib/i18n/index.ts`, `package.json`, `pnpm-lock.yaml`, configs | orchestrator; read-only for workers |
| Git | your own worktree and branch only; stage by explicit path; never `git add -A`/`.`, never `git stash`, never push |
| Ports | dev servers: W1 none, W2 3102, W3 3103, W4 3104, W5a 3105, W5b 3106 |
| Database | PGlite file under your worktree's `.data/` only |
| Browser | never use the user's Chrome or the app's browser pane. For screenshots use Playwright from `~/.claude/brag-scaled-venv/bin/python` with `PLAYWRIGHT_BROWSERS_PATH=~/.cache/brag-scaled/ms-playwright`; never run `playwright install` |
| Lyzr credits | W4 only, and only when `LYZR_API_KEY` is set; at most 25 live calls in total, gpt-4o-mini unless vision needs more; log each call's purpose in your report |
| Scratch | `/private/tmp/claude-501/-Users-mac-Documents-Projects-Tech4bharat/cb049f11-e8df-472c-9a98-ffdf9cb6bb3f/scratchpad/<worker-id>/` |

Integration gate (orchestrator, on `main` after merges): `pnpm typecheck && pnpm lint && pnpm test && pnpm build`, then the end-to-end flow in a browser at 360 px.
