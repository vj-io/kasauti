// POST /api/registry/candidates (appraiser, risk): consented records of the same piece type whose
// weight is within ±max(0.05 g, 0.5 %) of the query weight, nearest first. The phone matches fingerprints.
import { and, eq, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { orgs, registry } from "@/db/schema";
import { requireOperator } from "@/lib/server/auth";
import { json, readJson, route } from "@/lib/server/http";
import { candidatesSchema } from "@/lib/server/schemas";

export const POST = route(async (req) => {
  await requireOperator(req, ["appraiser", "risk"]);
  const { weightG, pieceType, excludeRecordId } = await readJson(req, candidatesSchema, 4096);
  const w = sql`${weightG}::double precision`;
  const diff = sql`abs(${registry.weightG} - ${w})`;
  const db = await getDb();
  const rows = await db
    .select({
      recordId: registry.recordId,
      version: registry.version,
      orgName: orgs.name,
      orgKind: orgs.kind,
      createdAt: registry.createdAt,
      fingerprint: registry.fingerprint,
    })
    .from(registry)
    .innerJoin(orgs, eq(orgs.id, registry.orgId))
    .where(
      and(
        eq(registry.consent, true),
        eq(registry.pieceType, pieceType),
        sql`${diff} <= greatest(0.05, 0.005 * ${w}) + 1e-9`, // 1e-9 absorbs float error at the window edge
        excludeRecordId ? ne(registry.recordId, excludeRecordId) : undefined,
      ),
    )
    .orderBy(diff)
    .limit(50); // ponytail: nearest 50 by weight; page if a real registry ever has more in one window
  return json(rows);
});
