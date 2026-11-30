import { describe, expect, it } from "vitest";
import type { SignedRecord } from "@/lib/types";
import { runSync, type SyncStore } from "./sync";
import type { LocalOperator, LocalPhoto, LocalRecord, OutboxItem } from "./types";

function memStore(init: { op?: LocalOperator; records?: LocalRecord[]; photos?: LocalPhoto[]; outbox?: OutboxItem[] }) {
  const s = {
    op: init.op,
    records: new Map((init.records ?? []).map((r) => [r.recordId, r])),
    photos: new Map((init.photos ?? []).map((p) => [p.id, p])),
    outbox: new Map((init.outbox ?? []).map((o) => [o.key, o])),
  };
  const store: SyncStore = {
    operator: async () => s.op,
    saveOperator: async (op) => void (s.op = op),
    outbox: async () => [...s.outbox.values()].sort((a, b) => a.seq - b.seq),
    putOutbox: async (o) => void s.outbox.set(o.key, o),
    dropOutbox: async (k) => void s.outbox.delete(k),
    record: async (id) => s.records.get(id),
    putRecord: async (r) => void s.records.set(r.recordId, r),
    photo: async (id) => s.photos.get(id),
    putPhoto: async (p) => void s.photos.set(p.id, p),
  };
  return { s, store };
}

type Route = (init: RequestInit) => Response | Promise<Response>;
function fakeFetch(routes: Record<string, Route>) {
  const calls: { method: string; url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    calls.push({ method, url, init });
    const route = routes[`${method} ${url}`];
    if (!route) throw new TypeError("Failed to fetch");
    return route(init);
  }) as typeof fetch;
  return { fn, calls };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const signed = (id: string): SignedRecord =>
  ({ payload: { recordId: id, version: 1 }, payloadHash: "h-" + id, deviceSig: "sig", devicePubKey: "pub" }) as unknown as SignedRecord;

const rec = (id: string): LocalRecord => ({
  recordId: id,
  version: 1,
  signed: signed(id),
  keyB64: "k",
  sync: "queued",
  createdAt: "2026-12-01T10:00:00Z",
});
const photo = (id: string, recordId: string): LocalPhoto => ({
  id,
  kind: "closeup",
  recordId,
  iv: "iv-" + id,
  ciphertext: new Uint8Array([1, 2, 3]),
  sha256: "s",
  sync: "queued",
});
const ob = (kind: "record" | "photo", ref: string, seq: number): OutboxItem => ({
  key: kind === "record" ? `record:${ref}:1` : `photo:${ref}`,
  kind,
  ref,
  seq,
  tries: 0,
});

const pendingOp: LocalOperator = {
  localId: "L1",
  name: "Asha",
  role: "jeweller",
  orgName: "Kundanvi Jewels (demo)",
  devicePubKey: "pub",
  status: "pending",
  createdAt: "2026-12-01T09:00:00Z",
};

describe("runSync", () => {
  it("registers a pending operator, posts records, then uploads their photos", async () => {
    const { s, store } = memStore({
      op: pendingOp,
      records: [rec("r1")],
      photos: [photo("p1", "r1")],
      outbox: [ob("record", "r1", 1), ob("photo", "p1", 2)],
    });
    const { fn, calls } = fakeFetch({
      "POST /api/operators": () => json(200, { operator: { id: "o1", orgId: "org1" }, token: "T" }),
      "POST /api/records": () => json(201, { ...signed("r1"), serverSig: "SS", serverSignedAt: "t" }),
      "PUT /api/photos/p1": () => json(200, { ok: true }),
    });
    const report = await runSync(store, fn);

    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "POST /api/operators",
      "POST /api/records",
      "PUT /api/photos/p1",
    ]);
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({ name: "Asha", role: "jeweller", orgKind: "jeweller", devicePubKey: "pub" });
    expect((calls[1].init.headers as Record<string, string>).authorization).toBe("Bearer T");
    const ph = calls[2].init.headers as Record<string, string>;
    expect(ph["x-record-id"]).toBe("r1");
    expect(ph["x-kind"]).toBe("closeup");
    expect(ph["x-iv"]).toBe("iv-p1");
    expect(s.op?.status).toBe("registered");
    expect(s.records.get("r1")?.sync).toBe("synced");
    expect(s.records.get("r1")?.signed.serverSig).toBe("SS");
    expect(s.photos.get("p1")?.sync).toBe("synced");
    expect(s.outbox.size).toBe(0);
    expect(report).toMatchObject({ registered: true, posted: 1, photos: 1, conflicts: 0, offline: false });
  });

  it("stays queued when the network is down", async () => {
    const op = { ...pendingOp, status: "registered" as const, token: "T" };
    const { s, store } = memStore({ op, records: [rec("r1")], photos: [photo("p1", "r1")], outbox: [ob("record", "r1", 1), ob("photo", "p1", 2)] });
    const { fn, calls } = fakeFetch({});
    const report = await runSync(store, fn);
    expect(calls).toHaveLength(1);
    expect(report.offline).toBe(true);
    expect(s.records.get("r1")?.sync).toBe("queued");
    expect(s.outbox.size).toBe(2);
  });

  it("does not post records while the operator cannot register", async () => {
    const { s, store } = memStore({ op: pendingOp, records: [rec("r1")], outbox: [ob("record", "r1", 1)] });
    const { fn, calls } = fakeFetch({ "POST /api/operators": () => json(500, { error: "db down" }) });
    const report = await runSync(store, fn);
    expect(calls).toHaveLength(1);
    expect(s.op?.status).toBe("pending");
    expect(s.outbox.size).toBe(1);
    expect(report.posted).toBe(0);
  });

  it("on 409 keeps the local copy, stores the server copy beside it, and never re-sends", async () => {
    const op = { ...pendingOp, status: "registered" as const, token: "T" };
    const before = rec("r1");
    const { s, store } = memStore({
      op,
      records: [before],
      photos: [photo("p1", "r1")],
      outbox: [ob("record", "r1", 1), ob("photo", "p1", 2)],
    });
    const server = { ...signed("r1"), payloadHash: "other" };
    const { fn, calls } = fakeFetch({ "POST /api/records": () => json(409, { error: "version exists", record: server }) });
    const report = await runSync(store, fn);

    const after = s.records.get("r1")!;
    expect(after.sync).toBe("conflict");
    expect(after.signed).toEqual(before.signed);
    expect(after.serverCopy).toMatchObject({ record: { payloadHash: "other" } });
    expect(calls.map((c) => c.url)).toEqual(["/api/records"]); // photo of a conflicted record is not uploaded
    expect(s.outbox.has("record:r1:1")).toBe(false);
    expect(report.conflicts).toBe(1);

    await runSync(store, fn);
    expect(calls).toHaveLength(1); // nothing re-sent
  });

  it("marks a rejected record as error, keeps it queued, and carries on with the next one", async () => {
    const op = { ...pendingOp, status: "registered" as const, token: "T" };
    const { s, store } = memStore({ op, records: [rec("bad"), rec("ok")], outbox: [ob("record", "bad", 1), ob("record", "ok", 2)] });
    let n = 0;
    const { fn } = fakeFetch({
      "POST /api/records": () => (n++ === 0 ? json(400, { error: "bad signature" }) : json(201, signed("ok"))),
    });
    const report = await runSync(store, fn);
    expect(s.records.get("bad")?.sync).toBe("error");
    expect(s.records.get("bad")?.error).toContain("bad signature");
    expect(s.outbox.get("record:bad:1")?.tries).toBe(1);
    expect(s.records.get("ok")?.sync).toBe("synced");
    expect(report).toMatchObject({ posted: 1, errors: 1 });
  });
});
