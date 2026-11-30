// Database rows → contract types. Server-only.
import type { events, operators, orgs, records } from "@/db/schema";
import type { CheckEvent, Operator, SignedRecord } from "@/lib/types";

export function toSigned(r: typeof records.$inferSelect): SignedRecord {
  return {
    payload: r.payload,
    payloadHash: r.payloadHash,
    deviceSig: r.deviceSig,
    devicePubKey: r.devicePubKey,
    serverSig: r.serverSig,
    serverSignedAt: r.serverSignedAt,
  };
}

export function toOperator(op: typeof operators.$inferSelect, org: typeof orgs.$inferSelect): Operator {
  return {
    id: op.id,
    orgId: org.id,
    orgName: org.name,
    orgKind: org.kind,
    branch: op.branch ?? undefined,
    name: op.name,
    role: op.role,
    devicePubKey: op.devicePubKey,
  };
}

export function toEvent(e: typeof events.$inferSelect): CheckEvent & { branch: string | null } {
  return {
    id: e.id,
    orgId: e.orgId,
    kind: e.kind,
    recordId: e.recordId ?? undefined,
    pieceWeightG: e.pieceWeightG ?? undefined,
    result: e.result as CheckEvent["result"],
    detail: e.detail ?? undefined,
    createdAt: e.createdAt.toISOString(),
    branch: e.branch,
  };
}
