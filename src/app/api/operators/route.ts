// POST /api/operators: register an operator's device. Open (no token); returns the token once.
// Joining an existing org that has a join code needs that code (`joinCode`); creating a new org
// generates one, stored only as a hash and returned once, for its first operator to share.
import { randomInt, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { operators, orgs } from "@/db/schema";
import { sha256Hex } from "@/lib/records/canonical";
import { hashToken, newToken } from "@/lib/server/auth";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { toOperator } from "@/lib/server/rows";
import { operatorSchema } from "@/lib/server/schemas";

// No 0/O, 1/I/L: read aloud or copied by hand without mix-ups. 31^8 ≈ 2^39.6.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newJoinCode = () => {
  const c = Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
  return `${c.slice(0, 4)}-${c.slice(4)}`;
};
const hashJoinCode = (code: string) => sha256Hex(code.trim().toUpperCase());

export const POST = route(async (req) => {
  const b = await readJson(req, operatorSchema, 4096);
  // readJson returns the body as sent: joinCode is not in the shared schema, so check it here.
  const joinCode: unknown = (b as { joinCode?: unknown }).joinCode;
  if (joinCode !== undefined && (typeof joinCode !== "string" || joinCode.length > 64)) {
    throw new HttpError(400, "invalid body: joinCode: a string of at most 64 characters");
  }
  if ((b.role === "jeweller") !== (b.orgKind === "jeweller")) {
    throw new HttpError(400, "role jeweller needs orgKind jeweller; appraiser and risk need orgKind lender");
  }
  const orgName = b.orgName.trim();
  const token = newToken();
  const db = await getDb();
  const result = await db.transaction(async (tx) => {
    const fresh = newJoinCode();
    const created = await tx
      .insert(orgs)
      .values({ id: `org_${randomUUID()}`, name: orgName, kind: b.orgKind, joinCodeHash: hashJoinCode(fresh) })
      .onConflictDoNothing()
      .returning();
    const [org] = created.length ? created : await tx.select().from(orgs).where(eq(orgs.name, orgName));
    if (org.kind !== b.orgKind) throw new HttpError(409, `organisation "${orgName}" already exists as a ${org.kind}`);
    if (!created.length && org.joinCodeHash) {
      if (!joinCode?.trim()) throw new HttpError(403, "join_code_required");
      if (hashJoinCode(joinCode) !== org.joinCodeHash) throw new HttpError(403, "join_code_wrong");
    }
    const [op] = await tx
      .insert(operators)
      .values({
        id: `op_${randomUUID()}`,
        orgId: org.id,
        name: b.name.trim(),
        role: b.role,
        branch: b.branch?.trim() || null,
        devicePubKey: b.devicePubKey,
        tokenHash: hashToken(token),
      })
      .returning();
    return { operator: toOperator(op, org), ...(created.length ? { joinCode: fresh } : {}) };
  });
  return json({ ...result, token }, 201);
});
