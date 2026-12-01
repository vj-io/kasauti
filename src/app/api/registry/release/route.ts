// POST /api/registry/release (appraiser, risk) { pledgeId } | { recordId } → { released: n }.
// Marks the caller org's active pledges released; another org's pledge is never touched.
// Seeded demo pledges (id "demo-…") are never released, so every judge who opens /demo sees the
// double-pledge flag at Lender B even after another visitor ran a passing release at Lender A.
import { and, eq, isNull, notLike } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { pledgeRegistry } from "@/db/schema";
import { requireOperator } from "@/lib/server/auth";
import { json, readJson, route } from "@/lib/server/http";
import { idSchema } from "@/lib/server/schemas";

const body = z
  .object({ pledgeId: idSchema.optional(), recordId: idSchema.optional() })
  .refine((b) => b.pledgeId || b.recordId, "pledgeId or recordId is required");

export const POST = route(async (req) => {
  const op = await requireOperator(req, ["appraiser", "risk"]);
  const b = await readJson(req, body, 1024);
  const db = await getDb();
  const rows = await db
    .update(pledgeRegistry)
    .set({ releasedAt: new Date() })
    .where(
      and(
        eq(pledgeRegistry.orgId, op.orgId),
        isNull(pledgeRegistry.releasedAt),
        notLike(pledgeRegistry.id, "demo-%"),
        b.pledgeId ? eq(pledgeRegistry.id, b.pledgeId) : undefined,
        b.recordId ? eq(pledgeRegistry.recordId, b.recordId) : undefined,
      ),
    )
    .returning({ id: pledgeRegistry.id });
  return json({ released: rows.length });
});
