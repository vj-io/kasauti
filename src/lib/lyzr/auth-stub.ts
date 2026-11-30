// TEMPORARY STUB (W4) for W3's requireOperator in src/lib/server/auth.ts, which is not in this
// worktree yet. Integration: in src/app/api/ai/{read-scale,ask,risk-brief}/route.ts import
// requireOperator from "@/lib/server/auth" instead, then delete this file.
// Accepts any well-formed bearer token (W3's format: 43 base64url chars) outside production and
// refuses every request in production, so it cannot ship open by accident.
import type { Operator, Role } from "@/lib/types";

const fail = (status: number, message: string) => Object.assign(new Error(message), { status });

export async function requireOperator(req: Request, roles?: Role[]): Promise<Operator> {
  if (process.env.NODE_ENV === "production") throw fail(503, "operator auth is not wired yet (W4 stub)");
  if (!/^Bearer [A-Za-z0-9_-]{43}$/.test(req.headers.get("authorization") ?? "")) throw fail(401, "missing or malformed bearer token");
  const op: Operator = {
    id: "stub-operator",
    orgId: "stub-org",
    orgName: "Stub org (demo)",
    orgKind: "lender",
    name: "Stub operator",
    role: "risk",
    devicePubKey: "",
  };
  if (roles && !roles.includes(op.role)) throw fail(403, `role ${op.role} may not do this`);
  return op;
}
