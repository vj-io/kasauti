// IndexedDB on the phone: tests in progress, records, photos, outbox, device key, operator.
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { DEMO_SAMPLE_NOTE } from "@/app/demo/samples";
import { signRecord, type DeviceKey } from "@/lib/records/sign";
import type { CheckEvent, RecordPayload } from "@/lib/types";
import { runSync, type SyncReport, type SyncStore } from "./sync";
import type { Draft, LocalOperator, LocalPhoto, LocalRecord, OutboxItem } from "./types";

export type { Draft, LocalOperator, LocalPhoto, LocalRecord, OutboxItem, ScaleEntry, SyncState } from "./types";

/** Device key exactly as records/sign generateDeviceKey() returns it (structured-cloned). */
export type StoredDeviceKey = unknown;

interface KasautiDB extends DBSchema {
  tests: { key: string; value: Draft; indexes: { updatedAt: string } };
  records: { key: string; value: LocalRecord };
  photos: { key: string; value: LocalPhoto; indexes: { testId: string; recordId: string } };
  outbox: { key: string; value: OutboxItem };
  deviceKey: { key: string; value: StoredDeviceKey };
  operator: { key: string; value: LocalOperator };
}

const DB_NAME = "kasauti";
const SELF = "self";
let dbp: Promise<IDBPDatabase<KasautiDB>> | null = null;

function db() {
  dbp ??= openDB<KasautiDB>(DB_NAME, 1, {
    upgrade(d) {
      d.createObjectStore("tests", { keyPath: "id" }).createIndex("updatedAt", "updatedAt");
      d.createObjectStore("records", { keyPath: "recordId" });
      const photos = d.createObjectStore("photos", { keyPath: "id" });
      photos.createIndex("testId", "testId");
      photos.createIndex("recordId", "recordId");
      d.createObjectStore("outbox", { keyPath: "key" });
      d.createObjectStore("deviceKey");
      d.createObjectStore("operator");
    },
  });
  return dbp;
}

/** Fired after anything that changes what the sync badge shows. */
export const SYNC_EVENT = "kasauti:sync";
const changed = () => typeof window !== "undefined" && window.dispatchEvent(new Event(SYNC_EVENT));

// operator + device key
export const getOperator = async () => (await db()).get("operator", SELF);
export async function saveOperator(op: LocalOperator) {
  await (await db()).put("operator", op, SELF);
  changed();
}
export const getDeviceKey = async () => (await db()).get("deviceKey", SELF);
export const saveDeviceKey = async (k: StoredDeviceKey) => void (await (await db()).put("deviceKey", k, SELF));

// Other profiles kept on this phone (judge demo): an operator and its device key under one slot.
// The active profile is always the one under SELF.
export async function getProfile(slot: string): Promise<{ op?: LocalOperator; key?: StoredDeviceKey }> {
  const d = await db();
  return { op: await d.get("operator", slot), key: await d.get("deviceKey", slot) };
}
export async function putProfile(slot: string, op: LocalOperator, key: StoredDeviceKey) {
  const tx = (await db()).transaction(["operator", "deviceKey"], "readwrite");
  await Promise.all([tx.objectStore("operator").put(op, slot), tx.objectStore("deviceKey").put(key, slot), tx.done]);
}
export async function dropProfile(slot: string) {
  const tx = (await db()).transaction(["operator", "deviceKey"], "readwrite");
  await Promise.all([tx.objectStore("operator").delete(slot), tx.objectStore("deviceKey").delete(slot), tx.done]);
}
/** Makes `op` (signing with `key`) this phone's operator; none → back to a phone never set up. */
export async function setActiveProfile(op?: LocalOperator, key?: StoredDeviceKey) {
  await (op && key ? putProfile(SELF, op, key) : dropProfile(SELF));
  changed();
}

// tests in progress
export const saveDraft = async (d: Draft) => void (await (await db()).put("tests", d));
export async function latestOpenDraft(): Promise<Draft | undefined> {
  const all = await (await db()).getAllFromIndex("tests", "updatedAt");
  return all.reverse().find((d) => !d.closed);
}
export async function closeDraft(d: Draft) {
  await saveDraft({ ...d, closed: true, updatedAt: new Date().toISOString() });
}

// photos
export const putPhoto = async (p: LocalPhoto) => void (await (await db()).put("photos", p));
export const getPhoto = async (id: string) => (await db()).get("photos", id);
export const deletePhoto = async (id: string) => (await db()).delete("photos", id);

// records + outbox
let seqN = 0;
const nextSeq = () => Date.now() * 1000 + (seqN++ % 1000);

const eventItem = (e: CheckEvent): OutboxItem => ({ key: `event:${e.id}`, kind: "event", ref: e.id, recordId: e.recordId, event: e, seq: nextSeq(), tries: 0 });

/** The demo's bundled sample photos reach the test as Files with this name prefix (structured
 *  clone keeps a File's name in IndexedDB), so an issued record can say it used them. */
export const SAMPLE_FILE_PREFIX = "kasauti-demo-sample-";
export const isSamplePhoto = (b?: Blob) => typeof File !== "undefined" && b instanceof File && b.name.startsWith(SAMPLE_FILE_PREFIX);
export const withSampleNote = (p: RecordPayload): RecordPayload =>
  p.note?.includes(DEMO_SAMPLE_NOTE) ? p : { ...p, note: p.note ? `${DEMO_SAMPLE_NOTE} ${p.note}` : DEMO_SAMPLE_NOTE };

/** Saves an issued record, its encrypted photos and its "test" check event, and queues them, in one transaction.
 *  A record made with any demo sample photo is re-signed with the DEMO SAMPLE note first: every
 *  record passes through here, so no sample can reach a record unlabelled. */
export async function saveIssued(rec: LocalRecord, photos: LocalPhoto[], rawPhotoIds: string[], event?: CheckEvent) {
  const raws = await Promise.all(rawPhotoIds.map((id) => getPhoto(id)));
  if (raws.some((ph) => isSamplePhoto(ph?.blob))) rec = { ...rec, signed: await idbSyncStore.sign(withSampleNote(rec.signed.payload)) };
  const d = await db();
  const tx = d.transaction(["records", "photos", "outbox"], "readwrite");
  await tx.objectStore("records").put(rec);
  await tx.objectStore("outbox").put({ key: `record:${rec.recordId}:${rec.version}`, kind: "record", ref: rec.recordId, seq: nextSeq(), tries: 0 });
  for (const p of photos) {
    await tx.objectStore("photos").put(p);
    await tx.objectStore("outbox").put({ key: `photo:${p.id}`, kind: "photo", ref: p.id, recordId: rec.recordId, seq: nextSeq(), tries: 0 });
  }
  if (event) await tx.objectStore("outbox").put(eventItem(event));
  for (const id of rawPhotoIds) await tx.objectStore("photos").delete(id);
  await tx.done;
  changed();
}

/** Queues a check event (pledge, release) and tries to send it now. "queued": kept on this phone until online. */
export async function logEvent(e: CheckEvent): Promise<"sent" | "queued"> {
  const item = eventItem(e);
  await (await db()).put("outbox", item);
  changed();
  const queued = async () => !!(await (await db()).get("outbox", item.key));
  // Twice: a sync already in flight may have read the outbox before this item was added.
  for (let i = 0; i < 2 && navigator.onLine && (await queued()); i++) await syncNow().catch(() => {});
  return (await queued()) ? "queued" : "sent";
}

export async function listRecords(): Promise<LocalRecord[]> {
  const all = await (await db()).getAll("records");
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
/** Things not yet on the server: records with anything still queued, plus a pending operator sign-up. */
export async function pendingCount(): Promise<number> {
  const [items, op] = await Promise.all([(await db()).getAll("outbox"), getOperator()]);
  return new Set(items.map((o) => o.recordId ?? o.ref)).size + (op?.status === "pending" ? 1 : 0);
}

export async function clearAll() {
  const d = await db();
  d.close();
  dbp = null;
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
  changed();
}

export const idbSyncStore: SyncStore = {
  operator: getOperator,
  saveOperator,
  outbox: async () => (await (await db()).getAll("outbox")).sort((a, b) => a.seq - b.seq),
  putOutbox: async (o) => void (await (await db()).put("outbox", o)),
  dropOutbox: async (k) => (await db()).delete("outbox", k),
  record: async (id) => (await db()).get("records", id),
  putRecord: async (r) => void (await (await db()).put("records", r)),
  photo: getPhoto,
  putPhoto,
  sign: async (payload) => {
    const key = (await getDeviceKey()) as DeviceKey | undefined;
    if (!key) throw new Error("no device key on this phone");
    return signRecord(payload, key.privateKey);
  },
};

let running: Promise<SyncReport> | null = null;
export let syncing = false;

/** Single-flight sync against the real server. Safe to call often. */
export function syncNow(): Promise<SyncReport> {
  running ??= (async () => {
    syncing = true;
    changed();
    try {
      return await runSync(idbSyncStore);
    } finally {
      syncing = false;
      running = null;
      changed();
    }
  })();
  return running;
}
