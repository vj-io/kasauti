// Saves the live definition of every Kasauti agent (and the RAI policy) before a live change.
//   pnpm tsx --env-file=.env.local eval/lyzr/snapshot.ts [dir]   (default eval/lyzr/out/agents-before)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AGENT_API, ids, lyzr, RAI_API } from "./live";

// The repo is public: drop account fields (the Studio login email, owner ids) before writing.
const ACCOUNT = /^(created_by|updated_by|owner_email|owner_user_id|user_email|email)$/;
const scrub = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(scrub) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => !ACCOUNT.test(k)).map(([k, x]) => [k, scrub(x)])) : v;

async function main() {
  const dir = join(import.meta.dirname, "out", process.argv[2] ?? "agents-before");
  mkdirSync(dir, { recursive: true });
  const i = ids();
  for (const [k, id] of Object.entries(i.agents)) {
    const r = await lyzr(`snapshot ${k}`, "meta", `${AGENT_API}/v3/agents/${id}`, {}, k);
    if (!r.ok) throw new Error(`GET agent ${k}: HTTP ${r.status}`);
    writeFileSync(join(dir, `${k}.json`), JSON.stringify(scrub(r.body), null, 2) + "\n");
    console.log(`${k}: saved`);
  }
  const p = await lyzr("snapshot rai policy", "meta", `${RAI_API}/v1/rai/policies/${i.raiPolicy.id}`);
  writeFileSync(join(dir, "rai-policy.json"), JSON.stringify({ status: p.status, body: scrub(p.body) }, null, 2) + "\n");
  console.log(`rai policy: HTTP ${p.status}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
