// GET /api/orgs: org names and kinds for onboarding pickers (no operator data).
import { connection } from "next/server";
import { asc } from "drizzle-orm";
import { getDb } from "@/db";
import { orgs } from "@/db/schema";
import { json, route } from "@/lib/server/http";

export const GET = route(async () => {
  await connection();
  const db = await getDb();
  const rows = await db.select({ id: orgs.id, name: orgs.name, kind: orgs.kind }).from(orgs).orderBy(asc(orgs.name));
  return json({ orgs: rows });
});
