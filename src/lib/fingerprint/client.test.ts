import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Fingerprint } from "@/lib/types";

type Msg = { id: number; op: string };
let created = 0;
let last: FakeWorker | undefined;
let reply: (m: Msg) => object | null = () => null;

class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  terminated = false;
  constructor(public url: URL, public opts: WorkerOptions) {
    created++;
    last = this; // eslint-disable-line @typescript-eslint/no-this-alias
  }
  postMessage(m: Msg) {
    const r = reply(m);
    if (r) queueMicrotask(() => this.onmessage?.({ data: { id: m.id, ...r } }));
  }
  terminate() {
    this.terminated = true;
  }
}

beforeEach(() => {
  created = 0;
  vi.resetModules();
  vi.stubGlobal("Worker", FakeWorker);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("fingerprintClient", () => {
  it("creates no worker at import time", async () => {
    await import("./client");
    expect(created).toBe(0);
  });

  it("starts one module worker and resolves each call by id", async () => {
    reply = (m) => ({ ok: true, result: m.op });
    const { fingerprintClient } = await import("./client");
    const fp: Fingerprint = { algo: "orb-v1", width: 1, height: 1, keypoints: 0, data: "", meanLab: [0, 0, 0] };
    const [a, b] = await Promise.all([fingerprintClient.match(fp, fp), fingerprintClient.warmUp()]);
    expect([a, b]).toEqual(["match", "ping"]);
    expect(created).toBe(1);
    expect(last!.opts.type).toBe("module");
  });

  it("clears the call's timer once the reply arrives", async () => {
    vi.useFakeTimers();
    reply = (m) => ({ ok: true, result: m.op });
    const { fingerprintClient } = await import("./client");
    await fingerprintClient.warmUp();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects with the worker's error message", async () => {
    reply = () => ({ ok: false, error: "boom" });
    const { fingerprintClient } = await import("./client");
    await expect(fingerprintClient.warmUp()).rejects.toThrow("boom");
  });

  it("times out after 20 s", async () => {
    vi.useFakeTimers();
    reply = () => null;
    const { fingerprintClient, FINGERPRINT_TIMEOUT_MS } = await import("./client");
    expect(FINGERPRINT_TIMEOUT_MS).toBe(20_000);
    const p = fingerprintClient.warmUp();
    const settled = vi.fn();
    p.catch(settled);
    await vi.advanceTimersByTimeAsync(19_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).rejects.toThrow(/timed out/);
  });

  it("ignores a reply that arrives after its call timed out", async () => {
    vi.useFakeTimers();
    reply = () => null;
    const { fingerprintClient } = await import("./client");
    const p = fingerprintClient.warmUp();
    p.catch(() => {});
    await vi.advanceTimersByTimeAsync(20_000);
    expect(() => last!.onmessage?.({ data: { id: 1, ok: true, result: "late" } })).not.toThrow();
    await expect(p).rejects.toThrow(/timed out/);
  });

  it("rejects pending calls when the worker crashes, then starts a fresh worker", async () => {
    reply = () => null;
    const { fingerprintClient } = await import("./client");
    const p = fingerprintClient.warmUp();
    last!.onerror?.({ message: "script failed" });
    await expect(p).rejects.toThrow(/script failed/);
    expect(last!.terminated).toBe(true);
    reply = (m) => ({ ok: true, result: m.op });
    await expect(fingerprintClient.warmUp()).resolves.toBe("ping");
    expect(created).toBe(2);
  });
});
