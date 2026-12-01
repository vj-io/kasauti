import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __resetLyzr, callAgent, callsToday, lyzrReady, uploadAsset } from "./client";

const ok = (response: string) => new Response(JSON.stringify({ response }), { status: 200 });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  __resetLyzr();
  vi.unstubAllEnvs();
  vi.stubEnv("LYZR_MOCK", "");
  vi.stubEnv("LYZR_API_KEY", "test-key");
  vi.stubEnv("LYZR_AGENT_ID_EXPLAINER", "agent-explainer");
  vi.stubEnv("LYZR_AGENT_ID_SCALE_READER", "agent-scale");
  fetchMock = vi.fn(async () => ok("hello"));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("callAgent", () => {
  it("posts the documented chat body with the x-api-key header", async () => {
    expect(await callAgent("explainer", "hi there", { locale: "hi" })).toBe("hello");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://agent-prod.studio.lyzr.ai/v3/inference/chat/");
    expect(init.method).toBe("POST");
    expect(init.headers["x-api-key"]).toBe("test-key");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ agent_id: "agent-explainer", message: "hi there", user_id: "kasauti-server" });
    expect(body.session_id).toMatch(/^agent-explainer-/);
  });

  it("LYZR_MOCK=1 answers with canned [mock] text and never calls fetch", async () => {
    vi.stubEnv("LYZR_MOCK", "1");
    vi.stubEnv("LYZR_API_KEY", "");
    expect(lyzrReady("policy-qa")).toBe(true);
    expect(await callAgent("policy-qa", "What is HUID?")).toContain("[mock]");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws not_configured without a key or without an agent id", async () => {
    vi.stubEnv("LYZR_API_KEY", "");
    expect(lyzrReady("explainer")).toBe(false);
    await expect(callAgent("explainer", "x")).rejects.toMatchObject({ code: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.stubEnv("LYZR_API_KEY", "k");
    expect(lyzrReady("risk-analyst")).toBe(true); // id from lyzr/agent-ids.json (written by lyzr-setup)
  });

  it("caches by agent + message + locale", async () => {
    await callAgent("explainer", "same", { locale: "en" });
    await callAgent("explainer", "same", { locale: "en" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await callAgent("explainer", "same", { locale: "kn" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("evicts the least recently used entry past 200", async () => {
    for (let i = 0; i < 201; i++) await callAgent("explainer", `m${i}`);
    expect(fetchMock).toHaveBeenCalledTimes(201);
    await callAgent("explainer", "m200"); // still cached
    expect(fetchMock).toHaveBeenCalledTimes(201);
    await callAgent("explainer", "m0"); // evicted
    expect(fetchMock).toHaveBeenCalledTimes(202);
  });

  it("retries once on a 5xx, then succeeds", async () => {
    fetchMock.mockResolvedValueOnce(new Response("boom", { status: 502 }));
    expect(await callAgent("explainer", "retry me")).toBe("hello");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a 4xx", async () => {
    fetchMock.mockResolvedValueOnce(new Response("bad", { status: 400 }));
    await expect(callAgent("explainer", "bad")).rejects.toMatchObject({ code: "http", status: 400 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("times out after 20 s per attempt and gives up after the retry", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_u: string, init: RequestInit) =>
        new Promise((_r, reject) => init.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))),
    );
    const p = callAgent("explainer", "slow");
    const settled = expect(p).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(19_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(20_002);
    await settled;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives a conversation call 45 s per attempt (memory makes follow-ups slower)", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_u: string, init: RequestInit) =>
        new Promise((_r, reject) => init.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))),
    );
    const p = callAgent("explainer", "slow follow-up", { sessionId: "s-1" });
    const settled = expect(p).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(44_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(45_002);
    await settled;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops at the daily cap (every network attempt counts)", async () => {
    vi.stubEnv("LYZR_MAX_CALLS_PER_DAY", "2");
    await callAgent("explainer", "a");
    await callAgent("explainer", "b");
    expect(callsToday()).toBe(2);
    await expect(callAgent("explainer", "c")).rejects.toMatchObject({ code: "cap_reached" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await callAgent("explainer", "a")).toBe("hello"); // cached answers still flow
  });

  it("rejects a 200 without a string response", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ nope: 1 }), { status: 200 }));
    await expect(callAgent("explainer", "odd")).rejects.toMatchObject({ code: "bad_response" });
  });

  it("passes asset ids in the chat body and skips the cache for them", async () => {
    await callAgent("scale-reader", "read", { assets: ["as1"] });
    await callAgent("scale-reader", "read", { assets: ["as1"] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).assets).toEqual(["as1"]);
  });
});

describe("uploadAsset", () => {
  it("posts multipart 'files' and reads the asset id from the live response shape", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ results: [{ success: true, asset_id: "a-1", type: "image" }] }), { status: 200 }));
    expect(await uploadAsset(new Blob([new Uint8Array([1, 2])], { type: "image/jpeg" }), "s.jpg")).toBe("a-1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://agent-prod.studio.lyzr.ai/v3/assets/upload");
    expect((init.body as FormData).get("files")).toBeInstanceOf(Blob);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([{ id: "a-2" }]), { status: 200 }));
    expect(await uploadAsset(new Blob(["x"]), "s.jpg")).toBe("a-2");
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await expect(uploadAsset(new Blob(["x"]), "s.jpg")).rejects.toMatchObject({ code: "bad_response" });
  });
});
