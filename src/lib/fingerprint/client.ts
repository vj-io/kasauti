// Promise API over the fingerprint web worker. Safe to import anywhere: nothing touches Worker,
// window or OpenCV until the first call. The first call also loads OpenCV in the worker (13 MB,
// cached by the service worker under /opencv/); call warmUp() when a capture screen mounts so the
// first real extract is not the one paying for it.

import type { Fingerprint, MatchResult } from "@/lib/types";

export const FINGERPRINT_TIMEOUT_MS = 20_000;

type Pending = { resolve: (v: never) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, Pending>();

/** Finish call `id` once: a reply, a timeout or a crash, whichever comes first. */
function settle(id: number, finish: (p: Pending) => void) {
  const p = pending.get(id);
  if (!p) return; // already settled (e.g. a reply arriving after its timeout)
  pending.delete(id);
  clearTimeout(p.timer);
  finish(p);
}

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: never; error?: string }>) =>
    settle(e.data.id, (p) => (e.data.ok ? p.resolve(e.data.result as never) : p.reject(new Error(e.data.error))));
  w.onerror = (e) => {
    // A crashed worker never answers: fail everything in flight and start fresh next call.
    for (const id of [...pending.keys()]) settle(id, (p) => p.reject(new Error(`fingerprint worker failed: ${e.message}`)));
    w.terminate();
    worker = null;
  };
  return (worker = w);
}

function call<T>(msg: object): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = ++seq;
    // ponytail: a timed-out call is dropped, not cancelled; the worker keeps going (it may still
    // be loading OpenCV on a slow phone), so the next call benefits from the finished load.
    const timer = setTimeout(
      () => settle(id, (p) => p.reject(new Error(`fingerprint worker timed out after ${FINGERPRINT_TIMEOUT_MS / 1000} s`))),
      FINGERPRINT_TIMEOUT_MS,
    );
    pending.set(id, { resolve: resolve as (v: never) => void, reject, timer });
    getWorker().postMessage({ id, ...msg });
  });
}

export const fingerprintClient = {
  /** Photo (Blob, e.g. a camera JPEG) or decoded pixels → ORB fingerprint. */
  extract: (image: Blob | ImageData) => call<Fingerprint>({ op: "extract", image }),
  /** 1:1 comparison; decision "same" | "different" | "uncertain". */
  match: (a: Fingerprint, b: Fingerprint) => call<MatchResult>({ op: "match", a, b }),
  /** Starts the worker and loads OpenCV ahead of the first extract. */
  warmUp: () => call<void>({ op: "ping" }),
};
