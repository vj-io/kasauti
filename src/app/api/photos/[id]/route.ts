// PUT /api/photos/[id] (auth): store AES-GCM ciphertext. GET (public): return it with its x-iv.
// The server never sees the key; it travels only in the share link's #k= fragment.
import { eq } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/db";
import { photos, records } from "@/db/schema";
import { sha256Hex } from "@/lib/records/canonical";
import { requireOperator } from "@/lib/server/auth";
import { HttpError, json, readBody, route } from "@/lib/server/http";
import { photoMetaSchema } from "@/lib/server/schemas";

const MAX_PHOTO_BYTES = 600 * 1024;
type Ctx = { params: Promise<{ id: string }> };

export const PUT = route(async (req, ctx: Ctx) => {
  const op = await requireOperator(req);
  const meta = photoMetaSchema.safeParse({
    id: (await ctx.params).id,
    recordId: req.headers.get("x-record-id"),
    kind: req.headers.get("x-kind"),
    iv: req.headers.get("x-iv"),
  });
  if (!meta.success) {
    const i = meta.error.issues[0];
    throw new HttpError(400, `invalid photo upload: ${i.path.join(".")}: ${i.message}`);
  }
  const { id, recordId, kind, iv } = meta.data;
  const ciphertext = await readBody(req, MAX_PHOTO_BYTES);
  if (!ciphertext.length) throw new HttpError(400, "empty body");

  const db = await getDb();
  const [owner] = await db.select({ orgId: records.orgId }).from(records).where(eq(records.recordId, recordId)).limit(1);
  if (owner && owner.orgId !== op.orgId) throw new HttpError(403, "record belongs to another organisation");

  const sha256 = sha256Hex(ciphertext);
  const [row] = await db
    .insert(photos)
    .values({ id, recordId, kind, iv, ciphertext: Uint8Array.from(ciphertext), sha256, operatorId: op.id })
    .onConflictDoNothing()
    .returning({ id: photos.id });
  if (row) return json({ id, sha256 }, 201);
  const [old] = await db.select({ sha256: photos.sha256, recordId: photos.recordId }).from(photos).where(eq(photos.id, id));
  if (old.sha256 === sha256 && old.recordId === recordId) return json({ id, sha256 }, 200);
  throw new HttpError(409, "photo id already stored with different content");
});

export const GET = route(async (_req, ctx: Ctx) => {
  await connection();
  const { id } = await ctx.params;
  const db = await getDb();
  const [row] = await db.select({ iv: photos.iv, ciphertext: photos.ciphertext }).from(photos).where(eq(photos.id, id));
  if (!row) throw new HttpError(404, "photo not found");
  return new Response(row.ciphertext, {
    headers: { "content-type": "application/octet-stream", "x-iv": row.iv, "cache-control": "no-store" },
  });
});
