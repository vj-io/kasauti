// Server-only database handle. Postgres (postgres-js) when DATABASE_URL is set (Render);
// otherwise PGlite: in memory under vitest, else a file at .data/pglite in the working directory.
// Migrations in src/db/migrations are applied on first use.
import { mkdirSync } from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const migrationsFolder = path.join(process.cwd(), "src/db/migrations");

async function open(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    // Hosted Postgres (Neon and others) hands out URLs with libpq-only parameters such as
    // channel_binding that postgres-js would forward to the server as settings; drop them.
    // prepare: false keeps it working behind a transaction-mode pooler too.
    const u = new URL(url);
    u.searchParams.delete("channel_binding");
    const db = drizzle({ client: postgres(u.toString(), { max: 5, prepare: false, onnotice: () => {} }), schema });
    await migrate(db, { migrationsFolder });
    return db as unknown as Db;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  let dataDir = "memory://";
  if (!process.env.VITEST) {
    mkdirSync(".data", { recursive: true });
    dataDir = path.join(process.cwd(), ".data/pglite");
  }
  const db = drizzle({ client: new PGlite(dataDir), schema });
  await migrate(db, { migrationsFolder });
  return db as unknown as Db;
}

// One instance per process, kept on globalThis so dev-mode module reloads never open the PGlite
// directory twice.
const g = globalThis as typeof globalThis & { kasautiDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  g.kasautiDb ??= open().catch((e) => {
    g.kasautiDb = undefined;
    throw e;
  });
  return g.kasautiDb;
}
