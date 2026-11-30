// POST /api/records: verify, chain-check, countersign and store one record version (append-only).
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { records, registry } from "@/db/schema";
import { countersign, verifyRecord } from "@/lib/records/sign";
import { requireOperator } from "@/lib/server/auth";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { toSigned } from "@/lib/server/rows";
import { signedRecordSchema } from "@/lib/server/schemas";
import { getServerKey } from "@/lib/server/signing-key";
import type { SignedRecord } from "@/lib/types";

export const POST = route(async (req) => {
  const op = await requireOperator(req);
  const body = (await readJson(req, signedRecordSchema, 512_000)) as unknown as SignedRecord;
  const rec: SignedRecord = {
    payload: body.payload,
    payloadHash: body.payloadHash,
    deviceSig: body.deviceSig,
    devicePubKey: body.devicePubKey,
  };
  const p = rec.payload;

  if (!verifyRecord(rec).device) throw new HttpError(422, "invalid device signature or payload hash");
  if (rec.devicePubKey !== op.devicePubKey) throw new HttpError(403, "record is not signed by this operator's device key");
  if (p.shop.orgId !== op.orgId) throw new HttpError(403, "record belongs to another organisation");

  const db = await getDb();
  const find = async (version: number) =>
    (await db.select().from(records).where(and(eq(records.recordId, p.recordId), eq(records.version, version))))[0];

  const existing = await find(p.version);
  if (existing) return sameOrConflict(existing, rec);

  let prev: SignedRecord | null = null;
  if (p.version > 1) {
    const row = await find(p.version - 1);
    if (!row) throw new HttpError(409, `version ${p.version - 1} of ${p.recordId} is not stored yet; send it first`);
    if (row.orgId !== op.orgId) throw new HttpError(403, "record belongs to another organisation");
    prev = toSigned(row);
  }
  if (!verifyRecord(rec, undefined, prev).chain) {
    throw new HttpError(422, "broken hash chain: prevHash must be null for version 1, else the stored previous version's payloadHash");
  }

  const signed = countersign(rec, getServerKey().privateKey);
  const stored = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(records)
      .values({
        recordId: p.recordId,
        version: p.version,
        prevHash: p.prevHash,
        payload: p,
        payloadHash: signed.payloadHash,
        deviceSig: signed.deviceSig,
        devicePubKey: signed.devicePubKey,
        serverSig: signed.serverSig!,
        serverSignedAt: signed.serverSignedAt!,
        orgId: op.orgId,
        operatorId: op.id,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) return false;
    // Registry holds the latest version; a version without registry consent withdraws the record.
    if (p.consent.registry && p.fingerprint) {
      const latest = {
        version: p.version,
        weightG: p.measurement.weightAir.value,
        pieceType: p.declaration.pieceType,
        fingerprint: p.fingerprint,
        consent: true,
      };
      await tx
        .insert(registry)
        .values({ recordId: p.recordId, orgId: op.orgId, createdAt: p.createdAt, ...latest })
        .onConflictDoUpdate({ target: registry.recordId, set: latest });
    } else {
      await tx.update(registry).set({ consent: false, version: p.version }).where(eq(registry.recordId, p.recordId));
    }
    return true;
  });
  if (!stored) return sameOrConflict((await find(p.version))!, rec); // lost a race with a concurrent post
  return json(signed, 201);
});

function sameOrConflict(row: typeof records.$inferSelect, rec: SignedRecord): Response {
  if (row.payloadHash === rec.payloadHash) return json(toSigned(row), 200);
  throw new HttpError(409, `version ${row.version} of ${row.recordId} is already stored with different content`, {
    stored: toSigned(row),
  });
}
