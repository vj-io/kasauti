// GET /api/records/[id] (public): every version, oldest first, plus the key to check countersignatures.
import { asc, eq } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/db";
import { records } from "@/db/schema";
import { HttpError, json, route } from "@/lib/server/http";
import { toSigned } from "@/lib/server/rows";
import { getServerKey } from "@/lib/server/signing-key";

export const GET = route(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  await connection(); // request-time only, never prerendered
  const { id } = await ctx.params;
  const db = await getDb();
  const rows = await db.select().from(records).where(eq(records.recordId, id)).orderBy(asc(records.version));
  if (!rows.length) throw new HttpError(404, "record not found");
  return json({ versions: rows.map(toSigned), serverPubKey: getServerKey().publicKey });
});
