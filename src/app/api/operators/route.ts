// POST /api/operators: register an operator's device. Open (no token); returns the token once.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { operators, orgs } from "@/db/schema";
import { hashToken, newToken } from "@/lib/server/auth";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { toOperator } from "@/lib/server/rows";
import { operatorSchema } from "@/lib/server/schemas";

export const POST = route(async (req) => {
  const b = await readJson(req, operatorSchema, 4096);
  if ((b.role === "jeweller") !== (b.orgKind === "jeweller")) {
    throw new HttpError(400, "role jeweller needs orgKind jeweller; appraiser and risk need orgKind lender");
  }
  const orgName = b.orgName.trim();
  const token = newToken();
  const db = await getDb();
  const operator = await db.transaction(async (tx) => {
    await tx.insert(orgs).values({ id: `org_${randomUUID()}`, name: orgName, kind: b.orgKind }).onConflictDoNothing();
    const [org] = await tx.select().from(orgs).where(eq(orgs.name, orgName));
    if (org.kind !== b.orgKind) throw new HttpError(409, `organisation "${orgName}" already exists as a ${org.kind}`);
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
    return toOperator(op, org);
  });
  return json({ operator, token }, 201);
});
