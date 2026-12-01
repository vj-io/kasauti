// POST /api/registry/pledge (appraiser, risk) { recordId?, weightG, pieceType, fingerprint, consent: true }
//   → 201 { id, createdAt }; the same record still pledged at this org → 200 with that row.
// The fingerprint is the lender's own close-up at pledge. Other lenders see the row as a candidate
// (POST /api/registry/candidates, source "pledge") until it is released.
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { pledgeRegistry } from "@/db/schema";
import { requireOperator } from "@/lib/server/auth";
import { json, readJson, route } from "@/lib/server/http";
import { idSchema, pieceTypeSchema } from "@/lib/server/schemas";
import type { Fingerprint } from "@/lib/types";

const body = z.object({
  recordId: idSchema.optional(),
  weightG: z.number().positive().max(5000),
  pieceType: pieceTypeSchema,
  fingerprint: z.object({
    algo: z.literal("orb-v1"),
    width: z.int(),
    height: z.int(),
    keypoints: z.int(),
    data: z.string().max(100_000),
    meanLab: z.tuple([z.number(), z.number(), z.number()]),
  }),
  consent: z.literal(true),
});

export const POST = route(async (req) => {
  const op = await requireOperator(req, ["appraiser", "risk"]);
  const b = await readJson(req, body, 128_000);
  const db = await getDb();
  const out = (r: { id: string; createdAt: Date }) => ({ id: r.id, createdAt: r.createdAt.toISOString() });
  if (b.recordId) {
    const [active] = await db
      .select()
      .from(pledgeRegistry)
      .where(and(eq(pledgeRegistry.orgId, op.orgId), eq(pledgeRegistry.recordId, b.recordId), isNull(pledgeRegistry.releasedAt)));
    if (active) return json(out(active));
  }
  const [row] = await db
    .insert(pledgeRegistry)
    .values({
      id: `pl_${crypto.randomUUID()}`,
      orgId: op.orgId,
      operatorId: op.id,
      recordId: b.recordId ?? null,
      weightG: b.weightG,
      pieceType: b.pieceType,
      fingerprint: b.fingerprint as Fingerprint,
      consent: true,
    })
    .returning();
  return json(out(row), 201);
});
