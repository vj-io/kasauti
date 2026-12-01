// Integration: the real route handlers against in-memory PGlite (see src/db/index.ts).
import { describe, expect, it, vi } from "vitest";
import type { Operator, RecordPayload, SignedRecord } from "@/lib/types";
import { generateDeviceKey, signRecord, verifyRecord } from "@/lib/records/sign";
import { samplePayload } from "@/lib/records/test-fixtures";

// connection() needs a Next request scope; outside Next it only has to resolve.
vi.mock("next/server", () => ({ connection: async () => {} }));
process.env.KASAUTI_SIGNING_KEY = "42".repeat(32);

const operatorsRoute = await import("@/app/api/operators/route");
const recordsRoute = await import("@/app/api/records/route");
const recordRoute = await import("@/app/api/records/[id]/route");
const photoRoute = await import("@/app/api/photos/[id]/route");
const candidatesRoute = await import("@/app/api/registry/candidates/route");
const eventsRoute = await import("@/app/api/events/route");
const dashboardRoute = await import("@/app/api/dashboard/route");
const healthRoute = await import("@/app/api/health/route");
const orgsRoute = await import("@/app/api/orgs/route");

type Handler = (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;

async function call(h: Handler, opts: { token?: string; body?: unknown; raw?: BodyInit; headers?: Record<string, string>; id?: string; method?: string } = {}) {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const req = new Request("http://localhost/api/x", {
    method: opts.method ?? (opts.body !== undefined || opts.raw !== undefined ? "POST" : "GET"),
    headers,
    body: opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  const res = await h(req, { params: Promise.resolve({ id: opts.id ?? "" }) });
  return res;
}

async function callJson(h: Handler, opts: Parameters<typeof call>[1] = {}) {
  const res = await call(h, opts);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (await res.json()) as any, res };
}

// The demo orgs' public join codes (migration 0002). register() sends the right one unless a test sets joinCode.
const DEMO_CODES: Record<string, string> = {
  "Kundanvi Jewels (demo)": "KUNDANVI-DEMO",
  "Lender A — Co-op Bank (demo)": "LENDER-A-DEMO",
  "Lender B — NBFC (demo)": "LENDER-B-DEMO",
};

async function register(input: Partial<{ name: string; role: string; orgName: string; orgKind: string; branch: string; devicePubKey: string; joinCode: string }>) {
  const orgName = input.orgName ?? "Kundanvi Jewels (demo)";
  return callJson(operatorsRoute.POST, {
    body: { name: "Asha", role: "jeweller", orgName, orgKind: "jeweller", devicePubKey: generateDeviceKey().publicKey, joinCode: DEMO_CODES[orgName], ...input },
  });
}

const shopKey = generateDeviceKey();
const lenderKey = generateDeviceKey();
const riskKey = generateDeviceKey();
const shop: { token: string; op: Operator } = { token: "", op: {} as Operator };
const lender: { token: string; op: Operator } = { token: "", op: {} as Operator };
const risk: { token: string; op: Operator } = { token: "", op: {} as Operator };
let serverPubKey = "";
let v1: SignedRecord;
let v2: SignedRecord;

const payloadFor = (over: Partial<RecordPayload>) =>
  samplePayload({ recordId: "rec_flow_0001", shop: { orgId: shop.op.orgId, name: shop.op.orgName, operatorName: "Asha" }, ...over });

describe("API flow", () => {
  it("POST /api/operators registers into the demo orgs and validates input", async () => {
    const a = await register({ devicePubKey: shopKey.publicKey });
    expect(a.status).toBe(201);
    expect(a.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.body.operator).toMatchObject({ orgId: "org_demo_kundanvi", orgKind: "jeweller", role: "jeweller", devicePubKey: shopKey.publicKey });
    Object.assign(shop, { token: a.body.token, op: a.body.operator });

    const b = await register({ name: "Ravi", role: "appraiser", orgName: "Lender B — NBFC (demo)", orgKind: "lender", branch: "Hubli", devicePubKey: lenderKey.publicKey });
    expect(b.status).toBe(201);
    expect(b.body.operator).toMatchObject({ orgId: "org_demo_lender_b", branch: "Hubli" });
    Object.assign(lender, { token: b.body.token, op: b.body.operator });

    const c = await register({ name: "Meera", role: "risk", orgName: "Lender B — NBFC (demo)", orgKind: "lender", devicePubKey: riskKey.publicKey });
    Object.assign(risk, { token: c.body.token, op: c.body.operator });

    const fresh = await register({ name: "New", orgName: "Sona Jewellers", orgKind: "jeweller" });
    expect(fresh.status).toBe(201);
    expect(fresh.body.operator.orgId).not.toMatch(/^org_demo/);

    expect((await register({ role: "appraiser" })).status).toBe(400); // role does not fit a jeweller org
    expect((await register({ orgName: "Lender A — Co-op Bank (demo)", orgKind: "jeweller" })).status).toBe(409);
    expect((await register({ devicePubKey: "nothex" })).status).toBe(400);
    expect((await callJson(operatorsRoute.POST, { raw: "{not json", headers: { "content-type": "application/json" } })).status).toBe(400);
  });

  it("POST /api/operators: joining an org that has a join code needs the code", async () => {
    const lenderA = { role: "risk", orgName: "Lender A — Co-op Bank (demo)", orgKind: "lender" };
    const missing = await register({ ...lenderA, joinCode: undefined });
    expect([missing.status, missing.body.error]).toEqual([403, "join_code_required"]);
    const blank = await register({ ...lenderA, joinCode: "   " });
    expect([blank.status, blank.body.error]).toEqual([403, "join_code_required"]);
    const wrong = await register({ ...lenderA, joinCode: "LENDER-B-DEMO" });
    expect([wrong.status, wrong.body.error]).toEqual([403, "join_code_wrong"]);
    expect((await register({ ...lenderA, joinCode: 42 as unknown as string })).status).toBe(400);
    expect((await register({ ...lenderA, joinCode: "X".repeat(65) })).status).toBe(400);

    const right = await register({ ...lenderA, joinCode: "  lender-a-demo " }); // trimmed, case-insensitive
    expect(right.status).toBe(201);
    expect(right.body.operator).toMatchObject({ orgId: "org_demo_lender_a", role: "risk" });
    expect(right.body.joinCode).toBeUndefined(); // only the org's creator ever sees its code
  });

  it("POST /api/operators: a new org gets a join code, returned once, that then admits colleagues", async () => {
    const first = await register({ orgName: "Ganga Gold House", joinCode: undefined });
    expect(first.status).toBe(201);
    const code: string = first.body.joinCode;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);

    const other = await register({ orgName: "Sagar Jewels", joinCode: undefined });
    expect(other.body.joinCode).not.toBe(code);

    expect((await register({ orgName: "Ganga Gold House", joinCode: undefined })).body.error).toBe("join_code_required");
    expect((await register({ orgName: "Ganga Gold House", joinCode: other.body.joinCode })).body.error).toBe("join_code_wrong");
    const colleague = await register({ name: "Kiran", orgName: "Ganga Gold House", joinCode: code.toLowerCase() });
    expect(colleague.status).toBe(201);
    expect(colleague.body.operator.orgId).toBe(first.body.operator.orgId);
    expect(colleague.body.joinCode).toBeUndefined();

    // An org made before join codes existed (null hash) stays open.
    const { getDb } = await import("@/db");
    const { orgs } = await import("@/db/schema");
    await (await getDb()).insert(orgs).values({ id: "org_legacy_open", name: "Old Open Shop", kind: "jeweller" });
    expect((await register({ orgName: "Old Open Shop", joinCode: undefined })).status).toBe(201);
  });

  it("GET /api/orgs lists org names and kinds for the onboarding picker, nothing else", async () => {
    const r = await callJson(orgsRoute.GET as unknown as Handler);
    expect(r.status).toBe(200);
    const byName = Object.fromEntries((r.body.orgs as { id: string; name: string; kind: string }[]).map((o) => [o.name, o]));
    expect(byName["Kundanvi Jewels (demo)"]).toEqual({ id: "org_demo_kundanvi", name: "Kundanvi Jewels (demo)", kind: "jeweller" });
    expect(byName["Lender A — Co-op Bank (demo)"]).toEqual({ id: "org_demo_lender_a", name: "Lender A — Co-op Bank (demo)", kind: "lender" });
    expect(byName["Lender B — NBFC (demo)"]?.kind).toBe("lender");
    expect(byName["Sona Jewellers"]?.kind).toBe("jeweller"); // registered above
    expect(r.body.orgs.every((o: object) => Object.keys(o).sort().join() === "id,kind,name")).toBe(true);
  });

  it("accepts a valuation whose day's rate is in INR/g", async () => {
    const payload = payloadFor({
      recordId: "rec_flow_val1",
      consent: { at: "2026-12-01T10:00:00.000Z", method: "tap", locale: "en", registry: false }, // keep it out of the candidate tests below
      valuation: {
        ratePerGram24k: { value: 7400, unit: "INR/g", provenance: "typed", at: "2026-12-01T10:00:00.000Z" },
        netWeightG: 12.34,
        purityLow: 0.875,
        purityHigh: 0.9167,
        valueLowINR: 79900,
        valueHighINR: 83700,
        deductions: [],
      },
    });
    const r = await callJson(recordsRoute.POST, { token: shop.token, body: signRecord(payload, shopKey.privateKey) });
    expect(r.status).toBe(201);
  });

  it("POST /api/records needs a token and countersigns v1", async () => {
    v1 = signRecord(payloadFor({}), shopKey.privateKey);
    expect((await callJson(recordsRoute.POST, { body: v1 })).status).toBe(401);

    const r = await callJson(recordsRoute.POST, { token: shop.token, body: v1 });
    expect(r.status).toBe(201);
    expect(r.res.headers.get("cache-control")).toBe("no-store");
    expect(r.body.payloadHash).toBe(v1.payloadHash);
    expect(r.body.serverSig).toMatch(/^[0-9a-f]{128}$/);
  });

  it("re-posting the same version is idempotent; a different body for it is a 409 with the stored one", async () => {
    const again = await callJson(recordsRoute.POST, { token: shop.token, body: v1 });
    expect(again.status).toBe(200);
    const clash = signRecord(payloadFor({ note: "different" }), shopKey.privateKey);
    const c = await callJson(recordsRoute.POST, { token: shop.token, body: clash });
    expect(c.status).toBe(409);
    expect(c.body.stored.payloadHash).toBe(v1.payloadHash);
    expect(c.body.serverSig ?? c.body.stored.serverSig).toBe(again.body.serverSig);
  });

  it("posts v2 chained to v1", async () => {
    v2 = signRecord(payloadFor({ version: 2, prevHash: v1.payloadHash, note: "re-weighed" }), shopKey.privateKey);
    expect((await callJson(recordsRoute.POST, { token: shop.token, body: v2 })).status).toBe(201);
  });

  it("rejects tampering, broken chains, gaps, foreign keys and foreign orgs", async () => {
    const tampered = structuredClone(v2);
    tampered.payload.version = 3;
    tampered.payload.prevHash = v2.payloadHash;
    // signed as v2, edited to look like v3 afterwards
    const t = await callJson(recordsRoute.POST, { token: shop.token, body: tampered });
    expect(t.status).toBe(422);
    expect(t.body.error).toMatch(/signature/);

    const weightEdit = structuredClone(v2);
    weightEdit.payload.measurement.weightAir.value = 12.35;
    expect((await callJson(recordsRoute.POST, { token: shop.token, body: weightEdit })).status).toBe(422);

    const badChain = signRecord(payloadFor({ version: 3, prevHash: v1.payloadHash }), shopKey.privateKey);
    const bc = await callJson(recordsRoute.POST, { token: shop.token, body: badChain });
    expect(bc.status).toBe(422);
    expect(bc.body.error).toMatch(/chain/);

    const v1WithPrev = signRecord(payloadFor({ recordId: "rec_flow_0002", prevHash: v1.payloadHash }), shopKey.privateKey);
    expect((await callJson(recordsRoute.POST, { token: shop.token, body: v1WithPrev })).status).toBe(422);

    const gap = signRecord(payloadFor({ version: 5, prevHash: v2.payloadHash }), shopKey.privateKey);
    expect((await callJson(recordsRoute.POST, { token: shop.token, body: gap })).status).toBe(409);

    const otherDevice = signRecord(payloadFor({ recordId: "rec_flow_0003" }), generateDeviceKey().privateKey);
    expect((await callJson(recordsRoute.POST, { token: shop.token, body: otherDevice })).status).toBe(403);

    // lender's own device, but the payload claims the jeweller's org
    const foreignOrg = signRecord(payloadFor({ recordId: "rec_flow_0004" }), lenderKey.privateKey);
    expect((await callJson(recordsRoute.POST, { token: lender.token, body: foreignOrg })).status).toBe(403);

    // lender appending v3 to the jeweller's record
    const hijack = signRecord(
      payloadFor({ version: 3, prevHash: v2.payloadHash, shop: { orgId: lender.op.orgId, name: "x", operatorName: "y" } }),
      lenderKey.privateKey,
    );
    expect((await callJson(recordsRoute.POST, { token: lender.token, body: hijack })).status).toBe(403);

    const missingProvenance = structuredClone(v1) as unknown as { payload: { measurement: { weightAir: Record<string, unknown> } } };
    delete missingProvenance.payload.measurement.weightAir.provenance;
    expect((await callJson(recordsRoute.POST, { token: shop.token, body: missingProvenance })).status).toBe(400);
  });

  it("GET /api/records/[id] returns both versions; signatures and chain verify", async () => {
    const r = await callJson(recordRoute.GET, { id: "rec_flow_0001" });
    expect(r.status).toBe(200);
    serverPubKey = r.body.serverPubKey;
    expect(serverPubKey).toMatch(/^[0-9a-f]{64}$/);
    const versions = r.body.versions as SignedRecord[];
    expect(versions.map((v) => v.payload.version)).toEqual([1, 2]);
    expect(versions.map((v) => v.payloadHash)).toEqual([v1.payloadHash, v2.payloadHash]);
    const checks = versions.map((v, i) => verifyRecord(v, serverPubKey, versions[i - 1] ?? null));
    expect(checks).toEqual([
      { device: true, server: true, chain: true },
      { device: true, server: true, chain: true },
    ]);
    expect((await callJson(recordRoute.GET, { id: "rec_nope_0001" })).status).toBe(404);
  });

  it("POST /api/registry/candidates finds the consented record by weight window and type", async () => {
    const find = (body: object, token = lender.token) => callJson(candidatesRoute.POST, { token, body });
    // a 2.00 g ring to test the 0.05 g floor
    const ring = signRecord(
      payloadFor({
        recordId: "rec_ring_0001",
        declaration: { karat: 22, pieceType: "ring", hollowPossible: false, hasStones: false },
        measurement: { ...v1.payload.measurement, weightAir: { ...v1.payload.measurement.weightAir, value: 2.0 } },
      }),
      shopKey.privateKey,
    );
    expect((await callJson(recordsRoute.POST, { token: shop.token, body: ring })).status).toBe(201);

    const hit = await find({ weightG: 12.4, pieceType: "bangle" }); // 0.06 g off, window 0.062 g
    expect(hit.status).toBe(200);
    expect(hit.body).toEqual([
      { source: "record", recordId: "rec_flow_0001", version: 2, orgName: "Kundanvi Jewels (demo)", orgKind: "jeweller", createdAt: v1.payload.createdAt, fingerprint: v1.payload.fingerprint },
    ]);
    expect((await find({ weightG: 12.41, pieceType: "bangle" })).body).toEqual([]); // 0.07 g off, window 0.062 g
    expect((await find({ weightG: 12.34, pieceType: "chain" })).body).toEqual([]);
    expect((await find({ weightG: 12.34, pieceType: "bangle", excludeRecordId: "rec_flow_0001" })).body).toEqual([]);
    expect((await find({ weightG: 2.05, pieceType: "ring" })).body).toHaveLength(1); // exactly 0.05 g off
    expect((await find({ weightG: 1.95, pieceType: "ring" })).body).toHaveLength(1);
    expect((await find({ weightG: 2.06, pieceType: "ring" })).body).toEqual([]);
    expect((await find({ weightG: 12.34, pieceType: "bangle" }, shop.token)).status).toBe(403);
    expect((await find({ weightG: -1, pieceType: "bangle" })).status).toBe(400);
  });

  it("a later version without registry consent drops the record from candidates", async () => {
    const v3 = signRecord(
      payloadFor({ version: 3, prevHash: v2.payloadHash, consent: { ...v1.payload.consent, registry: false } }),
      shopKey.privateKey,
    );
    expect((await callJson(recordsRoute.POST, { token: shop.token, body: v3 })).status).toBe(201);
    expect((await callJson(candidatesRoute.POST, { token: lender.token, body: { weightG: 12.34, pieceType: "bangle" } })).body).toEqual([]);
  });

  it("PUT/GET /api/photos/[id] stores ciphertext only, with limits", async () => {
    const bytes = crypto.getRandomValues(new Uint8Array(1000));
    const put = (id: string, raw: BodyInit, headers: Record<string, string> = {}, token = shop.token) =>
      callJson(photoRoute.PUT, {
        id, token, method: "PUT", raw,
        headers: { "content-type": "application/octet-stream", "x-record-id": "rec_flow_0001", "x-kind": "closeup", "x-iv": "AAAAAAAAAAAAAAAA", ...headers },
      });
    expect((await put("ph_flow_0001", bytes, {}, "")).status).toBe(401);
    const p = await put("ph_flow_0001", bytes);
    expect(p.status).toBe(201);
    expect(p.body.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect((await put("ph_flow_0001", bytes)).status).toBe(200);
    expect((await put("ph_flow_0001", new Uint8Array(10))).status).toBe(409);
    expect((await put("ph_flow_0002", bytes, { "x-kind": "selfie" })).status).toBe(400);
    expect((await put("ph_flow_0002", bytes, { "x-iv": "short" })).status).toBe(400);
    expect((await put("ph_flow_0003", new Uint8Array(600 * 1024 + 1))).status).toBe(413);
    expect((await put("ph_flow_0004", bytes, {}, lender.token)).status).toBe(403); // record belongs to the jeweller

    const g = await call(photoRoute.GET, { id: "ph_flow_0001" });
    expect(g.status).toBe(200);
    expect(g.headers.get("x-iv")).toBe("AAAAAAAAAAAAAAAA");
    expect(new Uint8Array(await g.arrayBuffer())).toEqual(bytes);
    expect((await call(photoRoute.GET, { id: "ph_none_0001" })).status).toBe(404);
  });

  it("POST /api/events stores events; GET /api/dashboard aggregates the lender's org", async () => {
    const ev = (kind: string, result: string, extra: object = {}) => ({
      id: crypto.randomUUID(), orgId: "ignored", kind, result, createdAt: new Date().toISOString(), ...extra,
    });
    const post = (token: string, body: object) => callJson(eventsRoute.POST, { token, body });
    expect((await post(shop.token, ev("test", "consistent"))).status).toBe(201); // jeweller org: not in lender dashboard
    const first = ev("pledge", "flag", { recordId: "rec_flow_0001", pieceWeightG: 12.34, detail: { matchedOrg: "Kundanvi" } });
    const stored = await post(lender.token, first);
    expect(stored.status).toBe(201);
    expect(stored.body.orgId).toBe("org_demo_lender_b"); // server sets the org from the token
    expect((await post(lender.token, first)).status).toBe(200); // same id again: idempotent
    for (const [k, r] of [["pledge", "pass"], ["release", "fail"], ["test", "abstain"], ["test", "plated"]]) {
      expect((await post(lender.token, ev(k, r))).status).toBe(201);
    }
    expect((await post(risk.token, ev("release", "pass"))).status).toBe(201);
    expect((await post(lender.token, ev("audit", "pass"))).status).toBe(400);
    expect((await callJson(eventsRoute.POST, { body: ev("test", "pass") })).status).toBe(401);

    const d = await callJson(dashboardRoute.GET, { token: risk.token });
    expect(d.status).toBe(200);
    expect(d.body.orgName).toBe("Lender B — NBFC (demo)");
    const zero = { consistent: 0, plated: 0, hollow: 0, not_gold: 0, abstain: 0 };
    expect(d.body.branches).toEqual([
      { branch: null, tests: 0, outcomes: zero, abstentions: 0, pledges: 0, pledgeFlags: 0, releases: 1, releaseFailures: 0 },
      { branch: "Hubli", tests: 2, outcomes: { ...zero, abstain: 1, plated: 1 }, abstentions: 1, pledges: 2, pledgeFlags: 1, releases: 1, releaseFailures: 1 },
    ]);
    expect(d.body.recent).toHaveLength(6);
    expect(d.body.recent.find((e: { id: string }) => e.id === first.id)).toMatchObject({ kind: "pledge", result: "flag", branch: "Hubli", pieceWeightG: 12.34 });
    expect((await callJson(dashboardRoute.GET, { token: lender.token })).status).toBe(200);
    expect((await callJson(dashboardRoute.GET, { token: shop.token })).status).toBe(403);
  });

  it("GET /api/health reports the database", async () => {
    const h = await callJson(healthRoute.GET);
    expect(h.status).toBe(200);
    expect(h.body).toMatchObject({ ok: true, db: true });
    expect(typeof h.body.version).toBe("string");
  });
});
