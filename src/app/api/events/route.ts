// POST /api/events (auth): store a CheckEvent. Idempotent on the client-made id; org and branch come
// from the operator's token, never from the body.
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { events } from "@/db/schema";
import { requireOperator } from "@/lib/server/auth";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { toEvent } from "@/lib/server/rows";
import { checkEventSchema } from "@/lib/server/schemas";

export const POST = route(async (req) => {
  const op = await requireOperator(req);
  const e = await readJson(req, checkEventSchema, 16_000);
  const db = await getDb();
  const [row] = await db
    .insert(events)
    .values({
      id: e.id,
      orgId: op.orgId,
      operatorId: op.id,
      branch: op.branch ?? null,
      kind: e.kind,
      recordId: e.recordId ?? null,
      pieceWeightG: e.pieceWeightG ?? null,
      result: e.result,
      detail: e.detail ?? null,
      createdAt: new Date(e.createdAt),
    })
    .onConflictDoNothing()
    .returning();
  if (row) return json(toEvent(row), 201);
  const [old] = await db.select().from(events).where(eq(events.id, e.id));
  if (old.orgId !== op.orgId) throw new HttpError(409, "event id already used");
  return json(toEvent(old), 200);
});
