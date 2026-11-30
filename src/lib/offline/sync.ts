// Outbox sync: register the operator if needed, POST records, then PUT their photos.
// Never overwrites: a 409 keeps the local copy and stores the server's beside it.
import type { LocalOperator, LocalPhoto, LocalRecord, OutboxItem } from "./types";

export interface SyncStore {
  operator(): Promise<LocalOperator | undefined>;
  saveOperator(op: LocalOperator): Promise<void>;
  outbox(): Promise<OutboxItem[]>; // sorted by seq
  putOutbox(item: OutboxItem): Promise<void>;
  dropOutbox(key: string): Promise<void>;
  record(id: string): Promise<LocalRecord | undefined>;
  putRecord(r: LocalRecord): Promise<void>;
  photo(id: string): Promise<LocalPhoto | undefined>;
  putPhoto(p: LocalPhoto): Promise<void>;
}

export interface SyncReport {
  registered: boolean;
  posted: number;
  photos: number;
  conflicts: number;
  errors: number;
  offline: boolean;
}

class Offline extends Error {}

async function call(fetchFn: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetchFn(url, init);
  } catch {
    throw new Offline();
  }
}

async function errorText(res: Response): Promise<string> {
  const body = await res.json().catch(() => null);
  return `${res.status} ${body?.error ?? res.statusText}`.trim();
}

export async function runSync(store: SyncStore, fetchFn: typeof fetch = fetch): Promise<SyncReport> {
  const report: SyncReport = { registered: false, posted: 0, photos: 0, conflicts: 0, errors: 0, offline: false };
  try {
    let op = await store.operator();
    if (!op) return report;

    if (op.status === "pending") {
      const res = await call(fetchFn, "/api/operators", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: op.name,
          role: op.role,
          orgName: op.orgName,
          orgKind: op.role === "jeweller" ? "jeweller" : "lender",
          branch: op.branch,
          devicePubKey: op.devicePubKey,
        }),
      });
      if (!res.ok) {
        report.errors++;
        return report;
      }
      const body = await res.json();
      op = { ...op, status: "registered", token: body.token, operator: body.operator };
      await store.saveOperator(op);
      report.registered = true;
    }
    const auth = `Bearer ${op.token}`;

    for (const item of await store.outbox()) {
      if (item.kind === "record") {
        const r = await store.record(item.ref);
        if (!r) {
          await store.dropOutbox(item.key);
          continue;
        }
        const res = await call(fetchFn, "/api/records", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: auth },
          body: JSON.stringify(r.signed),
        });
        if (res.ok) {
          const body = await res.json().catch(() => ({}));
          const server = body?.record ?? body;
          const signed = server?.serverSig
            ? { ...r.signed, serverSig: server.serverSig, serverSignedAt: server.serverSignedAt }
            : r.signed;
          await store.putRecord({ ...r, signed, sync: "synced", error: undefined });
          await store.dropOutbox(item.key);
          report.posted++;
        } else if (res.status === 409) {
          const serverCopy = await res.json().catch(() => null);
          await store.putRecord({ ...r, sync: "conflict", serverCopy });
          await store.dropOutbox(item.key);
          report.conflicts++;
        } else {
          const error = await errorText(res);
          await store.putRecord({ ...r, sync: "error", error });
          await store.putOutbox({ ...item, tries: item.tries + 1, error });
          report.errors++;
        }
      } else {
        const p = await store.photo(item.ref);
        if (!p?.ciphertext || !p.recordId) {
          await store.dropOutbox(item.key);
          continue;
        }
        const owner = await store.record(p.recordId);
        if (owner?.sync !== "synced") continue; // photos follow their record
        const res = await call(fetchFn, `/api/photos/${p.id}`, {
          method: "PUT",
          headers: {
            "content-type": "application/octet-stream",
            authorization: auth,
            "x-record-id": p.recordId,
            "x-kind": p.kind,
            "x-iv": p.iv ?? "",
          },
          body: p.ciphertext as BodyInit,
        });
        if (res.ok || res.status === 409) {
          await store.putPhoto({ ...p, sync: res.ok ? "synced" : "conflict" });
          await store.dropOutbox(item.key);
          if (res.ok) report.photos++;
          else report.conflicts++;
        } else {
          await store.putOutbox({ ...item, tries: item.tries + 1, error: await errorText(res) });
          report.errors++;
        }
      }
    }
  } catch (e) {
    if (!(e instanceof Offline)) throw e;
    report.offline = true;
  }
  return report;
}
