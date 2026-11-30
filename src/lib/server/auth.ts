// Operator bearer tokens. Server-only. A token is 32 random bytes (base64url) shown once at
// registration; only its sha256 is stored.
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { operators, orgs } from "@/db/schema";
import { sha256Hex } from "@/lib/records/canonical";
import type { Operator, Role } from "@/lib/types";
import { HttpError } from "./http";

/** 401 (no or unknown token) or 403 (role not allowed). route() turns it into `{ error }`. */
export class AuthError extends HttpError {}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return sha256Hex(token);
}

export async function requireOperator(req: Request, roles?: Role[]): Promise<Operator> {
  const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get("authorization") ?? "");
  if (!m) throw new AuthError(401, "missing or malformed bearer token");
  const db = await getDb();
  const [row] = await db
    .select({ op: operators, org: orgs })
    .from(operators)
    .innerJoin(orgs, eq(orgs.id, operators.orgId))
    .where(eq(operators.tokenHash, hashToken(m[1])));
  if (!row) throw new AuthError(401, "unknown token");
  if (roles && !roles.includes(row.op.role)) throw new AuthError(403, `role ${row.op.role} may not do this`);
  return {
    id: row.op.id,
    orgId: row.org.id,
    orgName: row.org.name,
    orgKind: row.org.kind,
    branch: row.op.branch ?? undefined,
    name: row.op.name,
    role: row.op.role,
    devicePubKey: row.op.devicePubKey,
  };
}
