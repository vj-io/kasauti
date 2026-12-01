// Runs scripts/lyzr-setup.ts with every request on the ledger.
//   pnpm tsx --env-file=.env.local eval/lyzr/apply.ts --only policy-qa,copilot            # the LIVE agents
//   pnpm tsx --env-file=.env.local eval/lyzr/apply.ts --only policy-qa --scratch <agentId> # a scratch copy, renamed
// Before a live run: eval/lyzr/snapshot.ts; after it: the deployed-route smoke (eval/lyzr/smoke.ts).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setup, type Ids } from "../../scripts/lyzr-setup";
import { spend } from "./ledger";
import { ROOT } from "./live";

async function main() {
  const arg = (n: string) => {
    const i = process.argv.indexOf(`--${n}`);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  const only = arg("only")?.split(",") as Ids extends { agents: infer A } ? (keyof A)[] : never;
  if (!only?.length) throw new Error("--only <agent,...> is required");
  const scratch = arg("scratch");
  if (scratch && only.length !== 1) throw new Error("--scratch updates exactly one agent definition");
  const idsPath = join(ROOT, "lyzr/agent-ids.json");
  const ids = JSON.parse(readFileSync(idsPath, "utf8")) as Ids;
  if (scratch) ids.agents[only[0]] = scratch;
  const fetchImpl: typeof fetch = async (url, init) => {
    spend(`setup${scratch ? " (scratch)" : ""} ${init?.method} ${String(url).replace(/\?.*/, "")}`, "meta", only.join(","));
    if (scratch && init?.method === "PUT" && typeof init.body === "string") {
      const body = JSON.parse(init.body);
      body.name = `kasauti-r3-scratch-${only[0]} (eval only, safe to delete)`;
      init = { ...init, body: JSON.stringify(body) };
    }
    return fetch(url, init);
  };
  const out = await setup({
    root: ROOT,
    dryRun: false,
    apiKey: process.env.LYZR_API_KEY ?? "",
    ids,
    fetchImpl,
    log: (s) => console.log(s.split("\n")[0]),
    onIds: scratch ? undefined : (i) => writeFileSync(idsPath, JSON.stringify(i, null, 2) + "\n"),
    env: process.env,
    only,
  });
  if (!scratch) console.log("agent ids unchanged:", JSON.stringify(out.agents) === JSON.stringify(JSON.parse(readFileSync(idsPath, "utf8")).agents));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
