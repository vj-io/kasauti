// GET /api/health: Render's health check. 200 when the database answers, else 503.
import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/db";
import { json, route } from "@/lib/server/http";
import pkg from "../../../../package.json";

export const GET = route(async () => {
  await connection();
  let db = false;
  try {
    await (await getDb()).execute(sql`select 1`);
    db = true;
  } catch (e) {
    console.error("[health] database check failed", e);
  }
  const commit = process.env.RENDER_GIT_COMMIT?.slice(0, 7);
  return json({ ok: db, db, version: pkg.version, ...(commit && { commit }) }, db ? 200 : 503);
});
