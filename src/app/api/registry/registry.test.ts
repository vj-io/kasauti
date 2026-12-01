// Pledge registry through the real handlers against in-memory PGlite: a piece pledged at Lender A is
// flagged at Lender B even without a full test record at A; a released pledge no longer flags.
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { pledgeOutcome, type CandidateMatch } from "@/components/lender/logic";
import { getDb } from "@/db";
import { operators, pledgeRegistry } from "@/db/schema";
import { hashToken, newToken } from "@/lib/server/auth";
import type { Fingerprint } from "@/lib/types";

vi.mock("next/server", () => ({ connection: async () => {} }));
process.env.KASAUTI_SIGNING_KEY = "42".repeat(32);

const pledgeRoute = await import("./pledge/route");
const releaseRoute = await import("./release/route");
const candidatesRoute = await import("./candidates/route");

type Handler = (req: Request, ctx: unknown) => Promise<Response>;
async function post(h: Handler, token: string | null, body: unknown) {
  const res = await h(
    new Request("http://localhost/api/registry", {
      method: "POST",
      headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    }),
    {},
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, body: (await res.json()) as any };
}

/** Operators straight into the table: these tests are about the registry, not sign-up or join codes. */
async function operator(orgId: string, role: "jeweller" | "appraiser" | "risk") {
  const token = newToken();
  const db = await getDb();
  await db.insert(operators).values({ id: `op_${crypto.randomUUID()}`, orgId, name: "T", role, devicePubKey: "0".repeat(64), tokenHash: hashToken(token) });
  return token;
}

const fp = (seed: string): Fingerprint => ({ algo: "orb-v1", width: 640, height: 480, keypoints: 3, data: seed, meanLab: [70, 5, 30] });
const piece = { recordId: "rec_reg_0001", weightG: 31.1, pieceType: "coin", fingerprint: fp("PIECE"), consent: true };
/** Stand-in for ORB matching (needs OpenCV): same data string = same piece. */
const matchAll = (cands: (CandidateMatch & { fingerprint: Fingerprint })[], probe: Fingerprint) =>
  cands.map((c) => ({ ...c, match: c.fingerprint.data === probe.data ? { score: 0.9, inliers: 150, decision: "same" as const } : { score: 0.02, inliers: 2, decision: "different" as const } }));

const lenderA = await operator("org_demo_lender_a", "appraiser");
const riskA = await operator("org_demo_lender_a", "risk");
const lenderB = await operator("org_demo_lender_b", "appraiser");
const jeweller = await operator("org_demo_kundanvi", "jeweller");

describe("pledge registry", () => {
  let pledgeId = "";

  it("POST /api/registry/pledge stores a consented pledge under the caller's org", async () => {
    expect((await post(pledgeRoute.POST, null, piece)).status).toBe(401);
    expect((await post(pledgeRoute.POST, jeweller, piece)).status).toBe(403);
    expect((await post(pledgeRoute.POST, lenderA, { ...piece, consent: false })).status).toBe(400);
    expect((await post(pledgeRoute.POST, lenderA, { ...piece, weightG: -1 })).status).toBe(400);
    const r = await post(pledgeRoute.POST, lenderA, piece);
    expect(r.status).toBe(201);
    expect(r.body.id).toMatch(/^pl_/);
    pledgeId = r.body.id;
    const again = await post(pledgeRoute.POST, riskA, piece); // same record still pledged at this org: same row
    expect(again).toEqual({ status: 200, body: r.body });
  });

  it("candidates at Lender B include Lender A's active pledge, even for the record being pledged", async () => {
    const r = await post(candidatesRoute.POST, lenderB, { weightG: 31.12, pieceType: "coin", excludeRecordId: piece.recordId });
    expect(r.status).toBe(200);
    expect(r.body).toEqual([
      {
        source: "pledge",
        pledgeId,
        recordId: piece.recordId,
        version: null,
        orgName: "Lender A — Co-op Bank (demo)",
        orgKind: "lender",
        createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
        fingerprint: piece.fingerprint,
      },
    ]);
    const out = pledgeOutcome(null, matchAll(r.body, fp("PIECE")));
    expect(out.kind).toBe("flag");
    if (out.kind === "flag") expect(out.hit).toMatchObject({ orgName: "Lender A — Co-op Bank (demo)", source: "pledge" });
    expect(pledgeOutcome(null, matchAll(r.body, fp("OTHER"))).kind).toBe("new"); // an impostor is not flagged
  });

  it("a lender never sees its own pledges as candidates, and unconsented rows never show", async () => {
    const db = await getDb();
    const [{ id: opId }] = await db.select({ id: operators.id }).from(operators).limit(1);
    await db.insert(pledgeRegistry).values({ id: "pl_noconsent", orgId: "org_demo_lender_b", operatorId: opId, weightG: 31.1, pieceType: "coin", fingerprint: fp("X"), consent: false });
    expect((await post(candidatesRoute.POST, lenderA, { weightG: 31.1, pieceType: "coin" })).body).toEqual([]);
  });

  it("POST /api/registry/release marks the pledge released at the caller's org only; then it no longer flags", async () => {
    expect((await post(releaseRoute.POST, lenderA, {})).status).toBe(400);
    expect((await post(releaseRoute.POST, jeweller, { recordId: piece.recordId })).status).toBe(403);
    expect((await post(releaseRoute.POST, lenderB, { recordId: piece.recordId })).body).toEqual({ released: 0 }); // not B's pledge
    expect((await post(releaseRoute.POST, lenderA, { recordId: piece.recordId })).body).toEqual({ released: 1 });
    expect((await post(releaseRoute.POST, lenderA, { pledgeId })).body).toEqual({ released: 0 }); // already released
    const r = await post(candidatesRoute.POST, lenderB, { weightG: 31.1, pieceType: "coin" });
    expect(r.body).toEqual([]);
    expect(pledgeOutcome(null, matchAll(r.body, fp("PIECE"))).kind).toBe("new");
  });

  it("a pledge without a record id can be registered and released by its id", async () => {
    const r = await post(pledgeRoute.POST, lenderB, { weightG: 8.2, pieceType: "ring", fingerprint: fp("RING"), consent: true });
    expect(r.status).toBe(201);
    const seen = await post(candidatesRoute.POST, lenderA, { weightG: 8.2, pieceType: "ring" });
    expect(seen.body).toMatchObject([{ source: "pledge", pledgeId: r.body.id, recordId: null, orgKind: "lender" }]);
    expect((await post(releaseRoute.POST, lenderB, { pledgeId: r.body.id })).body).toEqual({ released: 1 });
  });

  it("a seeded demo pledge (id demo-…) is never released, so every judge still sees the flag", async () => {
    const db = await getDb();
    const [{ id: opId }] = await db.select({ id: operators.id }).from(operators).where(eq(operators.orgId, "org_demo_lender_a")).limit(1);
    await db.insert(pledgeRegistry).values({ id: "demo-pledge-test", orgId: "org_demo_lender_a", operatorId: opId, recordId: "rec_demo_guard", weightG: 12.5, pieceType: "bangle", fingerprint: fp("G"), consent: true });
    expect((await post(releaseRoute.POST, lenderA, { recordId: "rec_demo_guard" })).body).toEqual({ released: 0 });
    expect((await post(releaseRoute.POST, lenderA, { pledgeId: "demo-pledge-test" })).body).toEqual({ released: 0 });
    const seen = await post(candidatesRoute.POST, lenderB, { weightG: 12.5, pieceType: "bangle" });
    expect(seen.body).toMatchObject([{ source: "pledge", pledgeId: "demo-pledge-test" }]);
  });
});
