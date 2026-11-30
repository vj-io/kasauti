# W6 integration brief

All six module branches are merged on `main`. The two UI folders still call stand-ins. Your job: make the whole product run on the real modules, end to end, and prove it in a browser. You are the only worker; you own everything under `src/`, `public/`, `next.config.ts`, `render.yaml`, `scripts/`, `eval/`, `lyzr/`. The orchestrator owns `docs/` and `README.md` (do not edit them; report doc changes needed).

Read first: `docs/ARCHITECTURE.md`, `docs/briefs/COMMON.md` (all rules apply, except the base hash: yours is given in your prompt; ports: use 3201 for your server), `docs/briefs/INTEGRATION-NOTES.md` (every note is a task unless you show it is wrong), `src/components/jeweller/deps.ts`, `src/components/lender/deps.ts`, and the module headers they point to.

## Tasks
1. **Swap stand-ins.** Point both `deps.ts` files at the real modules and delete `src/components/jeweller/_stubs/` and `src/components/lender/_stubs/`. Real interfaces: `@/lib/records/sign` (`generateDeviceKey(): {privateKey, publicKey}` hex; `signRecord(payload, privHex)`; `verifyRecord(rec, serverPubKey?, prev?)`), `@/lib/records/crypto`, `@/lib/records/canonical`, `@/lib/fingerprint/client` + `quality`, `@/lib/probe` (`simulatedProbe(profile, seed)`, `connectBleProbe({onCal})`, `PROFILE_VALUES`), `@/lib/voice`, `@/lib/i18n` (`t`) and `@/lib/i18n/reasons` (`reasonText(locale, reason)` for every reason line), `@/lib/verdict/fuse` (`decide`), `@/lib/valuation`. Fix every adapter the stubs hid. Lender pages use `<AppShell tab="lender">`, `useLocale()`, and the operator token from `@/lib/offline/db` `getOperator()` (not localStorage).
2. **Onboarding** offers the demo orgs from `GET /api/orgs` (new, untested: test it) and supports lender roles (appraiser, risk) as well as jeweller; typing a new org name still works.
3. **Pending org id.** A v1 record signed before registration carries `shop.orgId = "pending:<localId>"`, which the server rejects (403). Before its first upload, rebuild that payload with the real org id and name and re-sign it with the same device key (it never left the device; the photos and hashes are unchanged). Test it.
4. **Engine use in the UI:** validate before `decide()`/`valuate()` and catch RangeError with a clear message; on `abstain` do not show `confidence`, show the leading and runner-up outcomes from the `uncertainty_wide` params; hide `karatRange` on a `hollow` verdict; cap the valuation's high karat at the declared karat; the day's rate Reading uses unit `"INR/g"` (now in types.ts).
5. **Events:** post a `test` CheckEvent (through the outbox, offline-safe) when a record is issued, so dashboards count tests; queue lender pledge/release events offline the same way.
6. **Dashboard** reads W3's real shape (`{branches:[{branch,tests,outcomes,abstentions,pledges,pledgeFlags,releases,releaseFailures}], recent}`).
7. **Probe UI:** calibration statuses `air, place_brass, remove, place_cu, ok, fail`; simulated profiles from `PROFILE_VALUES`; keep the SIMULATED label everywhere a simulated value appears.
8. **PWA:** `public/sw.js` caches `/opencv/opencv-5.0.0.js` cache-first on first use and the Turbopack worker chunk; capture and match screens call `fingerprintClient.warmUp()`; `next.config.ts` sends `Cache-Control: no-cache` for `/sw.js`; `layout.tsx` gets icons and `apple-touch-icon`. `src/components/ui.tsx` `StepHeader`: `min-w-0` on the text block and wrapping h1 (remove W5a's workaround).
9. **Abuse guard:** a small per-IP limiter (in memory) on `/api/ai/explain` (e.g. 30/min) since it has no auth.
10. **Demo seed:** `scripts/seed-demo.ts` (runs against `DATABASE_URL` or PGlite): creates demo operators and a handful of signed demo records and events so a judge opening the deployed app sees a non-empty dashboard and can open a sample `/r/<id>#k=…` link. Every seeded record is labelled demo and uses simulated probe readings. Print the sample links.

## Proof (all with `next build && next start`, PGlite, `LYZR_MOCK=1`, port 3201, Playwright from the brag venv)
Two browser contexts (jeweller phone, lender phones) at 360x780, real camera path replaced by file inputs with generated textured JPEGs (same close-up for the same piece, a different texture for the impostor):
1. Jeweller onboards to "Kundanvi Jewels (demo)", runs a full test with simulated probe `plated_brass` and weights that give a brass density → verdict `plated` from the real engine with real reasons in English and Hindi; issues the record with registry consent; sync reaches the server; `/r/<id>#k=…` shows "Signature valid", every version, decrypted photos; flipping one byte in the stored payload (directly in the DB) shows "Tampered".
2. A genuine piece (simulated `genuine22`, 22K density) gives `consistent` with a karat range and a valuation slip.
3. Appraiser at "Lender A — Co-op Bank (demo)" tests a piece with consent (registry); appraiser at "Lender B — NBFC (demo)" runs a pledge check with the same close-up and weight → flag "Already recorded at Lender A…"; an impostor close-up → "New piece".
4. Release at Lender A: same close-up and weight → PASS; different close-up or weight off by 0.10 g → FAIL with the reason.
5. Risk head dashboard shows the tests, flags and failed release; risk brief returns (template or mock) with its source shown.
6. Offline: after one online visit, go offline, run a test to an issued record, go online, it syncs (pending org id path included).
Capture screenshots of each step and list them. Every check must be able to fail: say what each examined.

## Report
As COMMON.md says, plus: the proof table (step, expected, observed, screenshot path), every adapter you changed, every note in INTEGRATION-NOTES.md marked done / not needed (why) / not done.
