import { describe, expect, it, vi } from "vitest";
import { EMPTY_IDS, setup, type Ids } from "./lyzr-setup";

const root = new URL("..", import.meta.url).pathname;

function fakeLyzr() {
  let n = 0;
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    init = init!;
    const u = String(url);
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    const reply = u.endsWith("/v1/rai/policies")
      ? { _id: "rai-1", ...body }
      : u.endsWith("/v3/rag/")
        ? { id: "rag-1", ...body }
        : u.includes("/v3/train/text/")
          ? "trained"
          : init.method === "POST"
            ? { agent_id: `agent-${++n}` }
            : { message: "updated" };
    return new Response(JSON.stringify(reply), { status: 200 });
  });
}
const calls = (f: ReturnType<typeof fakeLyzr>) => f.mock.calls.map(([u, i]) => `${i!.method} ${String(u).replace(/\?.*/, "")}`);

describe("lyzr-setup", () => {
  it("--dry-run prints every request and sends nothing", async () => {
    const fetchImpl = vi.fn();
    const lines: string[] = [];
    await setup({ root, dryRun: true, apiKey: "secret-key", ids: EMPTY_IDS, fetchImpl, log: (s) => lines.push(s) });
    expect(fetchImpl).not.toHaveBeenCalled();
    const out = lines.join("\n");
    expect(out.match(/POST https:\/\/agent-prod\.studio\.lyzr\.ai\/v3\/agents\//g)).toHaveLength(6);
    expect(out).toContain("POST https://rai-prod.studio.lyzr.ai/v1/rai/policies");
    expect(out).toContain("POST https://rag-prod.studio.lyzr.ai/v3/rag/");
    expect(out).toContain("POST https://rag-prod.studio.lyzr.ai/v3/train/text/?rag_id=");
    expect(out).not.toContain("secret-key");
  });

  it("creates once, then updates in place and reuses the knowledge base and policy", async () => {
    const f1 = fakeLyzr();
    const saved: Ids[] = [];
    const ids = await setup({ root, dryRun: false, apiKey: "k", ids: EMPTY_IDS, fetchImpl: f1, log: () => {}, onIds: (i) => saved.push(i) });
    expect(Object.values(ids.agents).every((v) => typeof v === "string")).toBe(true);
    expect(ids.raiPolicy?.id).toBe("rai-1");
    expect(ids.knowledgeBase?.id).toBe("rag-1");
    expect(saved.length).toBeGreaterThan(3); // written after each step, so a failure keeps progress
    for (const [, init] of f1.mock.calls) expect((init!.headers as Record<string, string>)["x-api-key"]).toBe("k");

    const agentBodies = f1.mock.calls.filter(([u, i]) => String(u).endsWith("/v3/agents/") && i!.method === "POST").map(([, i]) => JSON.parse(String(i!.body)));
    const policyQa = agentBodies.find((b) => b.name === "kasauti-policy-qa");
    expect(JSON.stringify(policyQa.features)).toContain('"rag_id":"rag-1"');
    expect(JSON.stringify(policyQa.features)).toContain('"policy_id":"rai-1"');
    const copilot = agentBodies.find((b) => b.name === "kasauti-copilot");
    expect(copilot.managed_agents.map((m: { id: string }) => m.id).sort()).toEqual(
      [ids.agents["policy-qa"], ids.agents.explainer, ids.agents["risk-analyst"]].sort(),
    );
    expect(agentBodies.every((b) => Object.keys(b).every((k) => !k.startsWith("_")))).toBe(true);

    const f2 = fakeLyzr();
    const again = await setup({ root, dryRun: false, apiKey: "k", ids, fetchImpl: f2, log: () => {} });
    expect(calls(f2)).toEqual(Object.values(ids.agents).map((id) => `PUT https://agent-prod.studio.lyzr.ai/v3/agents/${id}`));
    expect(again).toEqual(ids);
  });

  it("an agent with _memory gets store_messages and the MEMORY feature (confirmed live: Lyzr refuses memory without store_messages)", async () => {
    const f = fakeLyzr();
    const ids: Ids = { ...EMPTY_IDS, agents: { ...EMPTY_IDS.agents, "policy-qa": "pqa", copilot: "cop" }, knowledgeBase: { id: "kb", collection: "c", hash: "x" }, raiPolicy: { id: "rai", name: "kasauti-guard" } };
    await setup({ root, dryRun: false, apiKey: "k", ids, fetchImpl: f, log: () => {}, only: ["policy-qa"] });
    const agentCalls = f.mock.calls.filter(([u]) => String(u).includes("/v3/agents/"));
    expect(agentCalls.map(([u, i]) => `${i!.method} ${u}`)).toEqual(["PUT https://agent-prod.studio.lyzr.ai/v3/agents/pqa"]);
    const body = JSON.parse(String(agentCalls[0][1]!.body));
    expect(body.store_messages).toBe(true);
    expect(body.features).toContainEqual({ type: "MEMORY", config: { provider: "lyzr", max_messages_context_count: 10 }, priority: 0 });
    expect(body._memory).toBeUndefined();
  });
});

