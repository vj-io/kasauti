import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "./index";
import { operators, orgs, records } from "./schema";

/** Drizzle wraps driver errors; the Postgres message is on .cause. */
async function pgMessage(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return String((e as { cause?: Error }).cause?.message ?? e);
  }
  return "no error";
}

async function seedRecordRow() {
  const db = await getDb();
  await db.insert(operators).values({
    id: "op_t", orgId: "org_demo_kundanvi", name: "T", role: "jeweller", devicePubKey: "00", tokenHash: "h_t",
  }).onConflictDoNothing();
  const row = {
    recordId: "rec_db_1", version: 1, prevHash: null, payload: {} as never, payloadHash: "h", deviceSig: "s",
    devicePubKey: "00", serverSig: "ss", serverSignedAt: "2026-12-01T00:00:00.000Z", orgId: "org_demo_kundanvi", operatorId: "op_t",
  };
  await db.insert(records).values(row).onConflictDoNothing();
  return { db, row };
}

describe("database", () => {
  it("is in-memory PGlite under vitest, migrated, with the demo orgs seeded", async () => {
    const db = await getDb();
    expect(await getDb()).toBe(db); // one shared instance
    const rows = await db.select({ name: orgs.name, kind: orgs.kind }).from(orgs).orderBy(orgs.id);
    expect(rows).toEqual([
      { name: "Kundanvi Jewels (demo)", kind: "jeweller" },
      { name: "Lender A — Co-op Bank (demo)", kind: "lender" },
      { name: "Lender B — NBFC (demo)", kind: "lender" },
    ]);
  });

  it("records are append-only: UPDATE, DELETE and TRUNCATE are refused by the trigger", async () => {
    const { db } = await seedRecordRow();
    expect(await pgMessage(db.update(records).set({ payloadHash: "evil" }))).toMatch(/append-only: UPDATE/);
    expect(await pgMessage(db.delete(records))).toMatch(/append-only: DELETE/);
    expect(await pgMessage(db.execute(sql`truncate records`))).toMatch(/append-only: TRUNCATE/);
    const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(records));
    expect(n).toBe(1);
  });

  it("(record_id, version) is unique", async () => {
    const { db, row } = await seedRecordRow();
    await expect(db.insert(records).values({ ...row, payloadHash: "other" })).rejects.toThrow();
  });
});
