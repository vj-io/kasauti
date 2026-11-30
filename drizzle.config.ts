import { defineConfig } from "drizzle-kit";

// `pnpm drizzle-kit generate` writes SQL into src/db/migrations; src/db/index.ts applies it on first use.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
});
