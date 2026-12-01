// Server-only: the record an AI route may talk about.
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { records } from "@/db/schema";
import { canonical, sha256Hex } from "@/lib/records/canonical";
import { HttpError } from "@/lib/server/http";
import type { Operator, RecordPayload } from "@/lib/types";

/** The latest version of a record the operator may see. Lenders (appraiser, risk) check any record a
 *  customer brings them (records are public by link anyway); a jeweller sees only its own org's.
 *  `tampered`: the stored payload no longer hashes to the signed payloadHash. */
export async function latestVisibleRecord(op: Operator, recordId: string): Promise<{ payload: RecordPayload; tampered: boolean }> {
  const db = await getDb();
  const [row] = await db.select().from(records).where(eq(records.recordId, recordId)).orderBy(desc(records.version)).limit(1);
  if (!row) throw new HttpError(404, "record not found");
  if (op.role === "jeweller" && row.orgId !== op.orgId) throw new HttpError(403, "record_not_visible");
  return { payload: row.payload, tampered: sha256Hex(canonical(row.payload)) !== row.payloadHash };
}
