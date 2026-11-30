// GET /api/dashboard (risk, appraiser): per-branch aggregates of the operator's own org. No PII.
import { desc, eq, sql } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/db";
import { events } from "@/db/schema";
import { requireOperator } from "@/lib/server/auth";
import { foldCounts, type Dashboard } from "@/lib/server/dashboard";
import { json, route } from "@/lib/server/http";
import { toEvent } from "@/lib/server/rows";

export const GET = route(async (req) => {
  await connection();
  const op = await requireOperator(req, ["risk", "appraiser"]);
  const db = await getDb();
  const counts = await db
    .select({ branch: events.branch, kind: events.kind, result: events.result, n: sql<number>`count(*)::int` })
    .from(events)
    .where(eq(events.orgId, op.orgId))
    .groupBy(events.branch, events.kind, events.result);
  const recent = await db
    .select()
    .from(events)
    .where(eq(events.orgId, op.orgId))
    .orderBy(desc(events.createdAt), desc(events.receivedAt))
    .limit(20);
  const out: Dashboard = {
    orgId: op.orgId,
    orgName: op.orgName,
    generatedAt: new Date().toISOString(),
    branches: foldCounts(counts),
    recent: recent.map(toEvent),
  };
  return json(out);
});
