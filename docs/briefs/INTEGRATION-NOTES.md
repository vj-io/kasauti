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
