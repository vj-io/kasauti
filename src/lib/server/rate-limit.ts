// Per-client fixed-window limiter for open endpoints (/api/ai/explain has no auth).
// ponytail: in memory, per process; several instances or a restart reset it. The Lyzr daily cap
// (LYZR_MAX_CALLS_PER_DAY) still bounds spend; move to a shared store if the app ever scales out.

const hits = new Map<string, { start: number; n: number }>();

/** True while `key` has made at most `limit` calls in the current window. */
export function allow(key: string, limit = 30, windowMs = 60_000, now = Date.now()): boolean {
  const h = hits.get(key);
  if (h && now - h.start < windowMs) return ++h.n <= limit;
  if (hits.size > 10_000) for (const [k, v] of hits) if (now - v.start >= windowMs) hits.delete(k);
  hits.set(key, { start: now, n: 1 });
  return true;
}

/** The client's address as our proxy saw it; "local" without a proxy.
 *  Render's proxy appends the connecting address to whatever X-Forwarded-For the client sent, so
 *  only the LAST entry is trustworthy: the first ones are the client's own, free to forge per request.
 *  ponytail: assumes exactly one proxy hop (Render). Behind a second proxy (a CDN in front), the
 *  last entry is that proxy's address; then read the entry that proxy appends instead. */
export function clientIp(req: Request): string {
  const last = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return last || req.headers.get("x-real-ip")?.trim() || "local";
}
