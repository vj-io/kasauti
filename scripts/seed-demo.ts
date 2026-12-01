// Demo seed: demo operators, a handful of signed demo records (with an encrypted close-up each),
// lender pledges and check events, so a fresh deployment shows a non-empty lender dashboard, working
// sample record links and the judge walkthrough on /demo (the sample chain is pledged at Lender A, so
// pledging it at Lender B raises the double-pledge flag). Every record is labelled demo and uses
// SIMULATED probe readings and typed weights.
//
//   pnpm seed:demo                       # PGlite at .data/pglite (stop the dev server first), or DATABASE_URL
//   SEED_BASE_URL=https://… pnpm seed:demo   # base for the printed sample links
//
// Idempotent: fixed ids, and keys derived from the ids, so a re-run inserts nothing new and prints
// the same links. Demo keys are public by construction; never reuse this for real records.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "../src/db";
import { DEMO_PROFILES, DEMO_SAMPLE_NOTE, demoPhotoKey, SAMPLE_RECORD_ID, SAMPLE_WEIGHT_G } from "../src/app/demo/samples";
import { events, operators, orgs, photos, pledgeRegistry, records, registry } from "../src/db/schema";
import { extractFingerprint, setOpenCv } from "../src/lib/fingerprint/orb";
import { loadOpenCvNode } from "../src/lib/fingerprint/opencv-node";
import { makeTexture, renderView, type RGBAImage } from "../src/lib/fingerprint/synthetic";
import { simulatedProbe, type ProbeProfile } from "../src/lib/probe";
import { sha256Hex } from "../src/lib/records/canonical";
import { bytesToB64url, keyFromB64url } from "../src/lib/records/crypto";
import { countersign, publicKeyFromPrivate, signRecord } from "../src/lib/records/sign";
import { getServerKey } from "../src/lib/server/signing-key";
import type { CheckEvent, Declaration, Fingerprint, Karat, PhotoKind, PieceType, RecordPayload, SignedRecord } from "../src/lib/types";
import { valuate } from "../src/lib/valuation";
import { decide } from "../src/lib/verdict/fuse";

const DEMO_NOTE = "Demo record (seeded): simulated probe readings, typed weights. Not a real piece.";
const WATER_25C = 0.99705; // g/cm³; the engine recomputes it from the 25 °C reading
const hexBytes = (hex: string) => Uint8Array.from(hex.match(/../g)!, (b) => parseInt(b, 16));

type Op = { id: string; orgId: string; orgName: string; name: string; role: "jeweller" | "appraiser" | "risk"; branch: string | null };
const OPS: Op[] = [
  { id: "op_demo_kundanvi_1", orgId: "org_demo_kundanvi", orgName: "Kundanvi Jewels (demo)", name: "Demo jeweller", role: "jeweller", branch: null },
  { id: "op_demo_lender_a_appr", orgId: "org_demo_lender_a", orgName: "Lender A — Co-op Bank (demo)", name: "Demo appraiser", role: "appraiser", branch: "Dharwad (demo)" },
  { id: "op_demo_lender_a_risk", orgId: "org_demo_lender_a", orgName: "Lender A — Co-op Bank (demo)", name: "Demo risk head", role: "risk", branch: null },
  { id: "op_demo_lender_b_appr", orgId: "org_demo_lender_b", orgName: "Lender B — NBFC (demo)", name: "Demo appraiser", role: "appraiser", branch: "Hubballi (demo)" },
];
const opKey = (op: Op) => sha256Hex(`kasauti-demo-device:${op.id}`); // 32-byte ed25519 seed, hex

type Piece = { id: string; op: Op; profile: ProbeProfile; karat: Karat; pieceType: PieceType; hollow: boolean; airG: number; rho: number; texture: number; registry: boolean; rate?: number; sample?: true };
const PIECES: Piece[] = [
  { id: "demo-ring-22k-genuine", op: OPS[0], profile: "genuine22", karat: 22, pieceType: "ring", hollow: false, airG: 8.46, rho: 17.85, texture: 101, registry: true, rate: 7400 },
  { id: "demo-chain-plated-brass", op: OPS[0], profile: "plated_brass", karat: 22, pieceType: "chain", hollow: false, airG: 15.2, rho: 8.5, texture: 102, registry: false },
  // Too light for a confident call: the engine abstains and names the leading and runner-up outcomes.
  { id: "demo-ring-22k-too-light", op: OPS[0], profile: "genuine22", karat: 22, pieceType: "ring", hollow: false, airG: 1.6, rho: 17.73, texture: 106, registry: false },
  { id: "demo-bangle-hollow-22k", op: OPS[0], profile: "hollow22", karat: 22, pieceType: "bangle", hollow: true, airG: 21.6, rho: 12.9, texture: 103, registry: false },
  { id: "demo-coin-tungsten-core", op: OPS[1], profile: "tungsten_core", karat: 24, pieceType: "coin", hollow: false, airG: 10.02, rho: 19.3, texture: 104, registry: false },
  { id: "demo-pendant-18k-genuine", op: OPS[1], profile: "genuine18", karat: 18, pieceType: "pendant", hollow: false, airG: 6.38, rho: 15.45, texture: 105, registry: true },
  // Last, so the pieces above keep their seeded times and probe seeds.
  // The chain in /demo's sample photos (public/demo): 10.48 g in air, 9.89 g in water.
  { id: SAMPLE_RECORD_ID, op: OPS[0], profile: "genuine22", karat: 22, pieceType: "chain", hollow: false, airG: SAMPLE_WEIGHT_G, rho: 17.71, texture: 0, registry: true, sample: true },
];

/** Minimal RGBA PNG (stored by the browser as the decrypted close-up). */
function png(img: RGBAImage): Uint8Array {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Uint8Array) => {
    let c = 0xffffffff;
    for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    Buffer.from(data).copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0);
  ihdr.writeUInt32BE(img.height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const row = img.width * 4;
  const raw = Buffer.alloc((row + 1) * img.height);
  for (let y = 0; y < img.height; y++) Buffer.from(img.data.buffer, y * row, row).copy(raw, y * (row + 1) + 1);
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array(0))]);
}

async function main() {
  const db = await getDb();
  setOpenCv(await loadOpenCvNode());
  const server = getServerKey();
  const base = (process.env.SEED_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const t0 = Date.parse("2026-12-01T09:00:00.000Z");
  const at = (min: number) => new Date(t0 + min * 60_000).toISOString();

  for (const op of OPS) {
    await db
      .insert(operators)
      .values({ ...op, devicePubKey: publicKeyFromPrivate(opKey(op)), tokenHash: sha256Hex(randomBytes(32).toString("base64url")) })
      .onConflictDoNothing();
  }

  const links: string[] = [];
  const made: { piece: Piece; payload: RecordPayload }[] = [];
  for (const [i, pc] of PIECES.entries()) {
    const keyB64 = demoPhotoKey(pc.id);
    const key = await keyFromB64url(keyB64);
    let fingerprint: Fingerprint;
    let shots: [PhotoKind, Uint8Array][];
    if (pc.sample) {
      // The drawn sample photos and the close-up's fingerprint as the browser computes it
      // (public/demo/make-samples.py documents how both were made).
      const file = (name: string) => new Uint8Array(readFileSync(path.join(process.cwd(), "public/demo", name)));
      fingerprint = JSON.parse(readFileSync(path.join(process.cwd(), "public/demo/closeup.fingerprint.json"), "utf8"));
      shots = [
        ["angle1", file("angle-1.jpg")],
        ["angle2", file("angle-2.jpg")],
        ["angle3", file("angle-3.jpg")],
        ["angle4", file("angle-4.jpg")],
        ["closeup", file("closeup.jpg")],
        ["scale_air", file("scale-10.48.jpg")],
        ["scale_water", file("scale-9.89.jpg")],
      ];
    } else {
      const view = renderView(makeTexture(pc.texture), { width: 480, height: 360 });
      fingerprint = extractFingerprint(view);
      shots = [["closeup", png(view)]];
    }
    // Deterministic ciphertext: a fixed IV per demo photo, so re-runs never change the stored hash.
    // The close-up keeps the seed's original id and IV, so rows from earlier runs stay identical.
    const shot = async ([kind, bytes]: [PhotoKind, Uint8Array]) => {
      const id = kind === "closeup" ? `ph-${pc.id}` : `ph-${pc.id}-${kind}`;
      const ivSeed = kind === "closeup" ? pc.id : id;
      return { id, kind, ...(await encryptPhotoFixed(key, bytes, sha256Hex(`kasauti-demo-iv:${ivSeed}`).slice(0, 24))) };
    };
    const encs = await Promise.all(shots.map(shot));
    const createdAt = at(i * 37);
    const declaration: Declaration = { karat: pc.karat, pieceType: pc.pieceType, hollowPossible: pc.hollow, hasStones: false };
    const waterG = Math.round((pc.airG - (pc.airG * WATER_25C) / pc.rho) * 100) / 100;
    const measurement = {
      weightAir: { value: pc.airG, unit: "g" as const, provenance: "typed" as const, at: createdAt },
      weightWater: { value: waterG, unit: "g" as const, provenance: "typed" as const, at: createdAt },
      waterTempC: { value: 25, unit: "degC" as const, provenance: "assumed" as const, at: createdAt },
      probe: await simulatedProbe(pc.profile, i + 1).read(),
      scaleResolutionG: 0.01,
    };
    measurement.probe.calibratedAt = createdAt;
    const verdict = decide(measurement, declaration);
    const kr = verdict.karatRange;
    const valuation =
      pc.rate && verdict.outcome === "consistent" && kr
        ? valuate({ value: pc.rate, unit: "INR/g", provenance: "typed", at: createdAt }, pc.airG, { low: Math.min(kr.low, pc.karat), high: Math.min(kr.high, pc.karat) })
        : undefined;
    const v1: RecordPayload = {
      recordId: pc.id,
      version: 1,
      prevHash: null,
      createdAt,
      shop: { orgId: pc.op.orgId, name: pc.op.orgName, operatorName: pc.op.name },
      declaration,
      measurement,
      verdict,
      ...(valuation && { valuation }),
      fingerprint,
      photos: encs.map((e) => ({ id: e.id, kind: e.kind, sha256: sha256Hex(e.ciphertext) })),
      consent: { at: createdAt, method: "tap", locale: "en", registry: pc.registry },
      note: pc.sample ? `${DEMO_SAMPLE_NOTE} ${DEMO_NOTE}` : DEMO_NOTE,
    };
    const versions = [v1];
    if (i === 0) versions.push({ ...v1, version: 2, prevHash: "", createdAt: at(400), note: `${DEMO_NOTE} Version 2: re-weighed at the counter, same reading.` });

    let prev: SignedRecord | null = null;
    for (const p of versions) {
      const payload = { ...p, prevHash: prev ? prev.payloadHash : null };
      const signed = countersign(signRecord(payload, opKey(pc.op)), server.privateKey, at(5 + i * 37 + (p.version - 1) * 400));
      await db
        .insert(records)
        .values({
          recordId: payload.recordId,
          version: payload.version,
          prevHash: payload.prevHash,
          payload,
          payloadHash: signed.payloadHash,
          deviceSig: signed.deviceSig,
          devicePubKey: signed.devicePubKey,
          serverSig: signed.serverSig!,
          serverSignedAt: signed.serverSignedAt!,
          orgId: pc.op.orgId,
          operatorId: pc.op.id,
        })
        .onConflictDoNothing();
      prev = signed;
      made.push({ piece: pc, payload });
    }
    for (const e of encs) {
      await db
        .insert(photos)
        .values({ id: e.id, recordId: pc.id, kind: e.kind, iv: e.iv, ciphertext: e.ciphertext, sha256: sha256Hex(e.ciphertext), operatorId: pc.op.id })
        .onConflictDoNothing();
    }
    if (pc.registry) {
      const last = versions[versions.length - 1];
      await db
        .insert(registry)
        .values({ recordId: pc.id, version: last.version, orgId: pc.op.orgId, weightG: pc.airG, pieceType: pc.pieceType, fingerprint: v1.fingerprint!, consent: true, createdAt })
        .onConflictDoNothing();
    }
    links.push(`${pc.id.padEnd(26)} ${verdict.outcome.padEnd(10)} ${base}/r/${pc.id}#k=${keyB64}`);
  }

  // Pledges registered at the lenders (customer consent), for 1:N matching at the next pledge:
  // the sample chain at Lender A (so pledging it at Lender B is flagged), the 22K ring at Lender B
  // (the flag in Lender A's dashboard below).
  const fingerprintOf = (id: string) => made.find((m) => m.payload.recordId === id)!.payload.fingerprint!;
  await db
    .insert(pledgeRegistry)
    .values([
      { id: "demo-pledge-a-chain", orgId: OPS[1].orgId, operatorId: OPS[1].id, recordId: SAMPLE_RECORD_ID, weightG: SAMPLE_WEIGHT_G, pieceType: "chain", fingerprint: fingerprintOf(SAMPLE_RECORD_ID), consent: true, createdAt: new Date(at(250)) },
      { id: "demo-pledge-b-ring", orgId: OPS[3].orgId, operatorId: OPS[3].id, recordId: "demo-ring-22k-genuine", weightG: 8.46, pieceType: "ring", fingerprint: fingerprintOf("demo-ring-22k-genuine"), consent: true, createdAt: new Date(at(180)) },
    ])
    .onConflictDoUpdate({ target: pledgeRegistry.id, set: { releasedAt: null } }); // re-arm a demo pledge released before the release guard existed

  // Check events at Lender A, so its dashboard has tests, pledges, a flag and a failed release.
  const appr = OPS[1];
  const ev = (n: number, e: Omit<CheckEvent, "id" | "orgId" | "createdAt">, min: number) => ({
    id: `demo-ev-${String(n).padStart(3, "0")}`,
    orgId: appr.orgId,
    operatorId: appr.id,
    branch: appr.branch,
    kind: e.kind,
    recordId: e.recordId ?? null,
    pieceWeightG: e.pieceWeightG ?? null,
    result: e.result,
    detail: { ...e.detail, demo: true },
    createdAt: new Date(at(min)),
  });
  const outcomeOf = (id: string) => made.find((m) => m.payload.recordId === id)!.payload.verdict.outcome;
  await db
    .insert(events)
    .values([
      ev(1, { kind: "test", recordId: "demo-coin-tungsten-core", pieceWeightG: 10.02, result: outcomeOf("demo-coin-tungsten-core") }, 120),
      ev(2, { kind: "test", recordId: "demo-pendant-18k-genuine", pieceWeightG: 6.38, result: outcomeOf("demo-pendant-18k-genuine") }, 150),
      ev(3, { kind: "pledge", recordId: "demo-pendant-18k-genuine", pieceWeightG: 6.38, result: "pass", detail: { outcome: "match" } }, 160),
      // A flag only ever points at another lender (a jeweller's record is a known piece): the ring is pledged at Lender B.
      ev(4, { kind: "pledge", recordId: "demo-ring-22k-genuine", pieceWeightG: 8.46, result: "flag", detail: { outcome: "flag", flaggedOrg: "Lender B — NBFC (demo)", source: "pledge" } }, 200),
      ev(5, { kind: "release", recordId: "demo-pendant-18k-genuine", pieceWeightG: 6.38, result: "pass", detail: { problems: [] } }, 300),
      ev(6, { kind: "release", recordId: "demo-pendant-18k-genuine", pieceWeightG: 6.28, result: "fail", detail: { problems: ["weight_off"] } }, 330),
      ev(7, { kind: "pledge", recordId: SAMPLE_RECORD_ID, pieceWeightG: SAMPLE_WEIGHT_G, result: "pass", detail: { outcome: "new", registered: true } }, 250),
    ])
    // Upsert, so a database seeded by an older version gets the corrected events (demo-ev-004).
    .onConflictDoUpdate({ target: events.id, set: { recordId: sql`excluded.record_id`, result: sql`excluded.result`, detail: sql`excluded.detail` } });

  // The demo orgs' public join codes (/demo shows them). Migration 0002 sets the hashes; this only
  // fills one that is missing, and never replaces a code an org already has.
  const codes = new Map(DEMO_PROFILES.map((p) => [p.orgName, p.joinCode]));
  for (const [name, code] of codes) {
    await db.update(orgs).set({ joinCodeHash: sha256Hex(code.trim().toUpperCase()) }).where(and(eq(orgs.name, name), isNull(orgs.joinCodeHash)));
  }

  console.log(`Demo join codes: ${[...codes].map(([n, c]) => `${n} = ${c}`).join("; ")}`);
  console.log(`Demo data in ${process.env.DATABASE_URL ? "DATABASE_URL" : ".data/pglite"}. Sample record links:`);
  for (const l of links) console.log("  " + l);
}

/** records/crypto encryptPhoto with a given IV (hex, 12 bytes): the demo ciphertext stays identical across re-runs. */
async function encryptPhotoFixed(key: CryptoKey, bytes: Uint8Array, ivHex: string) {
  const iv = hexBytes(ivHex);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, Uint8Array.from(bytes)));
  return { iv: bytesToB64url(iv), ciphertext };
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
