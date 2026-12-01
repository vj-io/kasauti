import { boolean, customType, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import type { Fingerprint, RecordPayload } from "@/lib/types";

const bytea = customType<{ data: Uint8Array<ArrayBuffer>; driverData: Uint8Array }>({
  dataType: () => "bytea",
  // postgres-js wants a Buffer to send bytea; PGlite accepts either. Reads are copied out of any pool.
  toDriver: (v) => Buffer.from(v.buffer, v.byteOffset, v.byteLength),
  fromDriver: (v) => Uint8Array.from(v),
});

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const orgs = pgTable("orgs", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  kind: text("kind", { enum: ["jeweller", "lender"] }).notNull(),
  /** sha256 hex of the org's join code; null = open org (anyone may join by name). */
  joinCodeHash: text("join_code_hash"),
  createdAt: createdAt(),
});

export const operators = pgTable("operators", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull().references(() => orgs.id),
  name: text("name").notNull(),
  role: text("role", { enum: ["jeweller", "appraiser", "risk"] }).notNull(),
  branch: text("branch"),
  devicePubKey: text("device_pubkey").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: createdAt(),
});

/** Append-only: the migration adds a trigger that rejects UPDATE, DELETE and TRUNCATE. */
export const records = pgTable(
  "records",
  {
    recordId: text("record_id").notNull(),
    version: integer("version").notNull(),
    prevHash: text("prev_hash"),
    payload: jsonb("payload").$type<RecordPayload>().notNull(),
    payloadHash: text("payload_hash").notNull(),
    deviceSig: text("device_sig").notNull(),
    devicePubKey: text("device_pubkey").notNull(),
    serverSig: text("server_sig").notNull(),
    // Text, not timestamptz: it is part of the signed message and must round-trip byte for byte.
    serverSignedAt: text("server_signed_at").notNull(),
    orgId: text("org_id").notNull().references(() => orgs.id),
    operatorId: text("operator_id").notNull().references(() => operators.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.recordId, t.version] })],
);

export const photos = pgTable("photos", {
  id: text("id").primaryKey(),
  recordId: text("record_id").notNull(),
  kind: text("kind").notNull(),
  iv: text("iv").notNull(),
  ciphertext: bytea("ciphertext").notNull(),
  sha256: text("sha256").notNull(),
  operatorId: text("operator_id").notNull().references(() => operators.id),
  createdAt: createdAt(),
});

/** Latest consented version of each record, for 1:N matching at pledge. */
export const registry = pgTable(
  "registry",
  {
    recordId: text("record_id").primaryKey(),
    version: integer("version").notNull(),
    orgId: text("org_id").notNull().references(() => orgs.id),
    weightG: doublePrecision("weight_g").notNull(),
    pieceType: text("piece_type").notNull(),
    fingerprint: jsonb("fingerprint").$type<Fingerprint>().notNull(),
    consent: boolean("consent").notNull(),
    createdAt: text("created_at").notNull(), // payload.createdAt of the first registered version
  },
  (t) => [index("registry_type_weight_idx").on(t.pieceType, t.weightG)],
);

/** Pieces a lender registered at pledge (customer consent), for 1:N matching alongside `registry`. */
export const pledgeRegistry = pgTable(
  "pledge_registry",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull().references(() => orgs.id),
    operatorId: text("operator_id").notNull().references(() => operators.id),
    recordId: text("record_id"), // the Kasauti record shown at pledge, if any
    weightG: doublePrecision("weight_g").notNull(),
    pieceType: text("piece_type").notNull(),
    fingerprint: jsonb("fingerprint").$type<Fingerprint>().notNull(),
    consent: boolean("consent").notNull(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("pledge_registry_type_weight_idx").on(t.pieceType, t.weightG)],
);

export const events = pgTable(
  "events",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull().references(() => orgs.id),
    operatorId: text("operator_id").notNull().references(() => operators.id),
    branch: text("branch"),
    kind: text("kind", { enum: ["test", "pledge", "release"] }).notNull(),
    recordId: text("record_id"),
    pieceWeightG: doublePrecision("piece_weight_g"),
    result: text("result").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("events_org_created_idx").on(t.orgId, t.createdAt)],
);
