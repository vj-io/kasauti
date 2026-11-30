import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { operators } from "@/db/schema";
import { sha256Hex } from "@/lib/records/canonical";
import { AuthError, hashToken, newToken, requireOperator } from "./auth";

const token = newToken();

beforeAll(async () => {
  const db = await getDb();
  await db.insert(operators).values({
    id: "op_auth", orgId: "org_demo_lender_a", name: "Ravi", role: "appraiser", branch: "Hubli",
    devicePubKey: "ab".repeat(32), tokenHash: hashToken(token),
  });
});

const req = (auth?: string) => new Request("http://x/api", { headers: auth ? { authorization: auth } : {} });

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    expect(e).toBeInstanceOf(AuthError);
    return (e as AuthError).status;
  }
}

describe("tokens", () => {
  it("are 32 random bytes in base64url and stored as sha256 hex", () => {
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newToken()).not.toBe(token);
    expect(hashToken(token)).toBe(sha256Hex(token));
  });
});

describe("requireOperator", () => {
  it("returns the operator with its org for a valid bearer token", async () => {
    expect(await requireOperator(req(`Bearer ${token}`))).toEqual({
      id: "op_auth", orgId: "org_demo_lender_a", orgName: "Lender A — Co-op Bank (demo)", orgKind: "lender",
      branch: "Hubli", name: "Ravi", role: "appraiser", devicePubKey: "ab".repeat(32),
    });
  });

  it("401 without a header, with another scheme or an unknown token", async () => {
    expect(await status(requireOperator(req()))).toBe(401);
    expect(await status(requireOperator(req(`Basic ${token}`)))).toBe(401);
    expect(await status(requireOperator(req(`Bearer ${newToken()}`)))).toBe(401);
  });

  it("403 when the role is not allowed", async () => {
    expect(await status(requireOperator(req(`Bearer ${token}`), ["risk"]))).toBe(403);
    expect(await status(requireOperator(req(`Bearer ${token}`), ["risk", "appraiser"]))).toBe(200);
  });
});
