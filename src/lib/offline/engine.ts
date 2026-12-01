// The piece-fingerprint engine (OpenCV in a web worker) must be loaded once while the service
// worker controls the page: only then do the worker's script and the 13 MB OpenCV file pass
// through the service worker's cache, so a later test with no network still gets a fingerprint.
// On a first visit the page starts uncontrolled (the worker registers, installs, then claims it),
// so wait for control before the first load.
import { fingerprintClient } from "@/lib/fingerprint/client";

export const OPENCV_URL = "/opencv/opencv-5.0.0.js"; // as in src/lib/fingerprint/worker.ts
const CONTROL_WAIT_MS = 15_000;

export type EngineState = "offline-ready" | "ready" | "unavailable";

/** Resolves true once a service worker controls this page (false: none within the wait, or none at all). */
function controlled(): Promise<boolean> {
  const sw = navigator.serviceWorker;
  // AppShell registers /sw.js in production builds only.
  if (!sw || process.env.NODE_ENV !== "production") return Promise.resolve(false);
  if (sw.controller) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (v: boolean) => {
      clearTimeout(timer);
      sw.removeEventListener("controllerchange", onChange);
      resolve(v);
    };
    const onChange = () => done(true);
    const timer = setTimeout(() => done(!!sw.controller), CONTROL_WAIT_MS);
    sw.addEventListener("controllerchange", onChange);
  });
}

let started: Promise<EngineState> | null = null;

/** Loads the engine (once per page) and says whether it will also work offline. */
export function warmUpEngine(): Promise<EngineState> {
  started ??= (async () => {
    const sw = await controlled();
    try {
      await fingerprintClient.warmUp();
    } catch {
      started = null; // offline and not cached: let a later screen try again
      return "unavailable";
    }
    const cached = sw && "caches" in window && !!(await caches.match(OPENCV_URL).catch(() => undefined));
    return cached ? "offline-ready" : "ready";
  })();
  return started;
}
