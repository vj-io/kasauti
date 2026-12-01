// POST /api/registry/candidates (appraiser, risk): pieces of the same type whose weight is within
// ±max(0.05 g, 0.5 %) of the query weight, nearest first. The phone matches fingerprints. Two sources:
//   "record": consented Kasauti records (excludeRecordId drops the record being checked);
//   "pledge": active (unreleased, consented) pledges registered by OTHER lender orgs. These are kept
//   even for excludeRecordId: the same record pledged at another lender is exactly the double pledge.
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { orgs, pledgeRegistry, registry } from "@/db/schema";
import { requireOperator } from "@/lib/server/auth";
import { json, readJson, route } from "@/lib/server/http";
import { candidatesSchema } from "@/lib/server/schemas";

export const POST = route(async (req) => {
  const op = await requireOperator(req, ["appraiser", "risk"]);
  const { weightG, pieceType, excludeRecordId } = await readJson(req, candidatesSchema, 4096);
  const w = sql`${weightG}::double precision`;
  // 1e-9 absorbs float error at the window edge
  const near = (col: typeof registry.weightG | typeof pledgeRegistry.weightG) => sql`abs(${col} - ${w}) <= greatest(0.05, 0.005 * ${w}) + 1e-9`;
  const db = await getDb();
  const [records, pledges] = await Promise.all([
    db
      .select({
        recordId: registry.recordId,
        version: registry.version,
        orgName: orgs.name,
        orgKind: orgs.kind,
        createdAt: registry.createdAt,
        fingerprint: registry.fingerprint,
        diff: sql<number>`abs(${registry.weightG} - ${w})`,
      })
      .from(registry)
      .innerJoin(orgs, eq(orgs.id, registry.orgId))
      .where(
        and(
          eq(registry.consent, true),
          eq(registry.pieceType, pieceType),
          near(registry.weightG),
          excludeRecordId ? ne(registry.recordId, excludeRecordId) : undefined,
        ),
      )
      .orderBy(sql`abs(${registry.weightG} - ${w})`)
      .limit(50), // ponytail: nearest 50 per source by weight; page if a real registry ever has more in one window
    db
      .select({
        pledgeId: pledgeRegistry.id,
        recordId: pledgeRegistry.recordId,
        orgName: orgs.name,
        createdAt: pledgeRegistry.createdAt,
        fingerprint: pledgeRegistry.fingerprint,
        diff: sql<number>`abs(${pledgeRegistry.weightG} - ${w})`,
      })
      .from(pledgeRegistry)
      .innerJoin(orgs, eq(orgs.id, pledgeRegistry.orgId))
      .where(
        and(
          eq(pledgeRegistry.consent, true),
          isNull(pledgeRegistry.releasedAt),
          eq(orgs.kind, "lender"),
          ne(pledgeRegistry.orgId, op.orgId),
          eq(pledgeRegistry.pieceType, pieceType),
          near(pledgeRegistry.weightG),
        ),
      )
      .orderBy(sql`abs(${pledgeRegistry.weightG} - ${w})`)
      .limit(50),
  ]);
  const rows = [
    ...records.map(({ diff, ...r }) => ({ diff, row: { source: "record" as const, ...r } })),
    ...pledges.map(({ diff, createdAt, ...p }) => ({
      diff,
      row: { source: "pledge" as const, ...p, version: null, orgKind: "lender" as const, createdAt: createdAt.toISOString() },
    })),
  ];
  return json(rows.sort((a, b) => a.diff - b.diff).map((r) => r.row));
});
