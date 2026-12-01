// Kasauti service worker. App shell works offline; hashed static files, fonts, icons and OpenCV
// are cache-first; pages are network-first with a cached fallback; /api/ is never cached.
// OpenCV (/opencv/opencv-5.0.0.js, 13 MB) and the fingerprint worker chunk
// (/_next/static/chunks/…, loaded by new Worker()) are cached on first use, which only works once
// this worker controls the page: setup and the capture screens call warmUpEngine()
// (src/lib/offline/engine.ts), which waits for control before loading them. Not precached here:
// the worker's own load would fetch the same 13 MB again in parallel.
const VERSION = "kasauti-v3";
const SHELL = ["/", "/test/new", "/records", "/settings", "/onboard", "/demo", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];
const ASSET = /^\/(_next\/static|opencv|icons|demo)\//;
const NAV_TIMEOUT_MS = 4000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      await Promise.allSettled(SHELL.map((u) => cache.add(new Request(u, { cache: "reload" }))));
      // Also fetch the scripts, styles and fonts each shell page references, so a screen that was
      // never opened online still runs offline.
      const assets = new Set();
      for (const u of SHELL) {
        const res = await cache.match(u);
        if (!res || !(res.headers.get("content-type") || "").includes("text/html")) continue;
        for (const m of (await res.text()).matchAll(/\/_next\/static\/[^"'\s)\\]+/g)) assets.add(m[0]);
      }
      await Promise.allSettled([...assets].map((u) => cache.add(u)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) (await caches.open(VERSION)).put(req, res.clone());
  return res;
}

const OFFLINE_PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline · Kasauti</title><body style="margin:0;padding:24px;background:#f4ead5;color:#2a2019;font:500 18px/1.5 system-ui,sans-serif">
<h1 style="font-size:28px">You are offline</h1><p>This page is not saved on this phone yet. Tests and records still work.</p>
<p><a href="/" style="color:#2a2019;font-weight:700">Open Kasauti</a></p></body>`;

async function page(req) {
  const cache = await caches.open(VERSION);
  const network = fetch(req).then((res) => {
    if (res.ok) cache.put(new URL(req.url).pathname, res.clone());
    return res;
  });
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), NAV_TIMEOUT_MS));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
  } catch {}
  const hit = await cache.match(new URL(req.url).pathname);
  if (hit) return hit;
  try {
    return await network; // slow network, nothing cached: keep waiting
  } catch {
    return new Response(OFFLINE_PAGE, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
  }
}

async function networkFirst(req) {
  try {
    const res = await fetch(req);
    if (res.ok) (await caches.open(VERSION)).put(req, res.clone());
    return res;
  } catch {
    const hit = await caches.match(req);
    if (hit) return hit;
    throw new Error("offline");
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  // React Server Component payloads: when they fail, Next falls back to a full page load,
  // which the navigation handler below serves from the cache.
  if (req.headers.get("RSC") || url.searchParams.has("_rsc")) return;
  if (ASSET.test(url.pathname)) return event.respondWith(cacheFirst(req));
  if (req.mode === "navigate") return event.respondWith(page(req));
  event.respondWith(networkFirst(req));
});
