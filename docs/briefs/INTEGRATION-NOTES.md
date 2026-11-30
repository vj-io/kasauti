# Integration notes (orchestrator)

From W1 (engine):
- UI must validate inputs or catch RangeError from decide(), computeDensity(), valuate().
- Abstain: do not show `confidence`; show leading/runner-up from the uncertainty_wide reason params.
- Hide karatRange on a `hollow` verdict (it is density-implied, not the alloy's).
- valuate(): cap the high karat at the declared karat.
- Eval CSV schema (eval/README.md) differs from DATA-CAPTURE.md: reconcile column names (temp_assumed, consent, notes, photo names).

From W3 (records/server):
- No org list existed: added GET /api/orgs (untested until UI integration).
- Send record versions in order; show 409 `stored` as a conflict.
- Verify in browser: versions.map((v,i)=>verifyRecord(v, serverPubKey, versions[i-1] ?? null)).
- Render: pnpm on Render (corepack enable), free Postgres expiry before 27 Dec.

From W2 (fingerprint):
- ORB + homography cannot separate identical-design pieces (synthetic twins 113–233 inliers = "same"). Release check must lean on weight (±0.02 g) + wear close-up; pitch must say so. Test on real pairs; consider aligned-difference check.
- sw.js: cache-first /opencv/opencv-5.0.0.js and /_next/static/chunks/turbopack-worker-*.js; call fingerprintClient.warmUp() on capture/match screens.
- First OpenCV load ~1 s on localhost; 13 MB on mobile data may exceed 20 s timeout; precache.
- Stale .next/dev/types after deleting a page breaks next build: delete .next/dev/types.

From W5b (lender UI):
- Swap src/components/lender/deps.ts to real modules; delete _stubs/. Stub signing scheme differs from W3's real one (device signs raw payloadHash bytes; server signs canonical {deviceSig,payloadHash,serverSignedAt}); verify.ts takes `verify` injected: pass W3 verifyRecord.
- Dashboard shape mismatch: W3 returns {branches:[{branch,tests,outcomes,abstentions,pledges,pledgeFlags,releases,releaseFailures}], recent}; W5b expects `events`. Adapt.
- Candidates: W3 returns a bare array (W5b accepts both). x-iv is b64url (matches).
- /onboard must support lender roles (appraiser/risk) and org picker via /api/orgs.
- Pledge events not queued offline.
- Recheck screenshots after @layer components change (utilities now override .card/.btn).
