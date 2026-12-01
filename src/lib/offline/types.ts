// Shapes persisted on the phone (IndexedDB). Server shapes come from src/lib/types.ts.
import type {
  CheckEvent,
  Declaration,
  Locale,
  Operator,
  PhotoKind,
  ProbeReading,
  Provenance,
  Role,
  SignedRecord,
  Valuation,
  Verdict,
} from "@/lib/types";

/** This phone's operator. `pending` until POST /api/operators succeeds. */
export interface LocalOperator {
  localId: string;
  name: string;
  role: Role;
  orgName: string;
  branch?: string;
  devicePubKey: string;
  status: "pending" | "registered";
  token?: string;
  operator?: Operator;
  createdAt: string;
  /** Join code to send at registration (an existing org that has one needs it); dropped once registered. */
  joinCode?: string;
  /** Why the server refused the sign-up, e.g. "join_code_required" | "join_code_wrong"; cleared on success. */
  error?: string;
  /** The code the server made for a NEW org, shown to this first operator to share; cleared once seen. */
  issuedJoinCode?: string;
  /** Set on the judge-demo profiles (/demo): which demo role this is. */
  demo?: string;
}

export type SyncState = "queued" | "synced" | "conflict" | "error";

export interface LocalRecord {
  recordId: string;
  version: number;
  signed: SignedRecord;
  /** Photo key (base64url). Stays on this phone and in the share link fragment only. */
  keyB64: string;
  sync: SyncState;
  error?: string;
  /** On a 409, whatever the server holds for this id+version. The local copy is never replaced. */
  serverCopy?: unknown;
  createdAt: string;
}

export interface LocalPhoto {
  id: string;
  kind: PhotoKind;
  /** Raw JPEG while the test is in progress; deleted once the record is issued. */
  testId?: string;
  blob?: Blob;
  /** After issue: AES-GCM ciphertext, iv as base64url, sha256 hex of the ciphertext. */
  recordId?: string;
  iv?: string;
  ciphertext?: Uint8Array;
  sha256?: string;
  sync?: SyncState;
}

export interface OutboxItem {
  key: string; // "record:<id>:<version>" | "photo:<id>" | "event:<id>"
  kind: "record" | "photo" | "event";
  ref: string; // recordId (record), photo id (photo) or event id (event)
  recordId?: string; // photos and events: the record they belong to
  event?: CheckEvent; // events: the body for POST /api/events
  seq: number;
  tries: number;
  error?: string;
}

/** A scale reading being captured: the reader's guess, then what the operator settled on. */
export interface ScaleEntry {
  photoId?: string;
  read?: { valueG: number; confidence: number; raw?: string };
  value?: number;
  provenance?: Extract<Provenance, "read" | "typed" | "read+typed">;
  at?: string;
}

/** One test in progress. Saved on every change so a reload never loses it. */
export interface Draft {
  id: string;
  startedAt: string;
  updatedAt: string;
  step: number;
  shot: number;
  consent?: { at: string; method: "tap" | "voice"; registry: boolean; locale: Locale };
  photos: Partial<Record<PhotoKind, string>>;
  air: ScaleEntry;
  water: ScaleEntry & { tempC?: number; tempTyped?: boolean };
  /** undefined = not done yet, null = skipped. */
  probe?: ProbeReading | null;
  declaration?: Partial<Declaration>;
  verdict?: Verdict;
  /** undefined = not decided, null = skipped. */
  valuation?: Valuation | null;
  issued?: { recordId: string; keyB64: string; at: string };
  closed?: boolean;
}
