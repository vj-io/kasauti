import type { RecordPayload, SignedRecord } from "@/lib/types";

export type Seal = "valid" | "tampered" | "pending";

type Verify = (rec: SignedRecord, serverPubKey?: string) => Promise<{ device: boolean; server: boolean | null }> | { device: boolean; server: boolean | null };

export interface CheckedVersion {
  record: SignedRecord;
  device: boolean;
  /** null: not countersigned yet. */
  server: boolean | null;
  /** This version links to the one before it (v1: prevHash null) and belongs to the requested record. */
  chain: boolean;
}

/**
 * Verifies every version (device signature, server countersignature, hash chain) in the browser.
 * Returns versions newest first. Any failure anywhere → "tampered": a broken old version breaks trust in the chain.
 */
export async function checkVersions(id: string, versions: SignedRecord[], serverPubKey: string, verify: Verify) {
  const asc = [...versions].sort((a, b) => a.payload.version - b.payload.version);
  const checked: CheckedVersion[] = await Promise.all(
    asc.map(async (record, i) => {
      const prev = asc[i - 1];
      const chain =
        record.payload.recordId === id &&
        record.payload.version === i + 1 &&
        record.payload.prevHash === (prev ? prev.payloadHash : null);
      try {
        const { device, server } = await verify(record, serverPubKey);
        return { record, device, server: record.serverSig ? server : null, chain };
      } catch {
        return { record, device: false, server: record.serverSig ? false : null, chain };
      }
    }),
  );
  const broken = checked.length === 0 || checked.some((v) => !v.device || !v.chain || v.server === false);
  const seal: Seal = broken ? "tampered" : checked.some((v) => v.server === null) ? "pending" : "valid";
  return { seal, versions: checked.reverse() };
}

/** Accepts a full share link (…/r/<id>#k=<key>), a path, or a bare record id. */
export function parseRecordLink(text: string): { id: string; key: string | undefined } | null {
  const s = text.trim();
  if (!s) return null;
  if (/^[\w-]+$/.test(s)) return { id: s, key: undefined };
  let url: URL;
  try {
    url = new URL(s, "https://placeholder.invalid");
  } catch {
    return null;
  }
  const m = url.pathname.match(/\/r\/([\w-]+)\/?$/);
  if (!m) return null;
  const key = new URLSearchParams(url.hash.slice(1)).get("k") ?? undefined;
  return { id: m[1], key };
}

export type Change = { field: "karat" | "pieceType" | "weightAir" | "weightWater" | "waterTemp" | "outcome" | "huid" | "valuation"; from: string | number | boolean | null; to: string | number | boolean | null };

/** What version `next` changed against `prev`, for "what changed" on the record page. The note is shown on its own. */
export function versionChanges(prev: RecordPayload, next: RecordPayload): Change[] {
  const pairs: [Change["field"], (p: RecordPayload) => Change["from"]][] = [
    ["karat", (p) => p.declaration.karat],
    ["pieceType", (p) => p.declaration.pieceType],
    ["weightAir", (p) => p.measurement.weightAir.value],
    ["weightWater", (p) => p.measurement.weightWater.value],
    ["waterTemp", (p) => p.measurement.waterTempC.value],
    ["outcome", (p) => p.verdict.outcome],
    ["huid", (p) => p.huid?.value ?? null],
    ["valuation", (p) => !!p.valuation],
  ];
  return pairs.flatMap(([field, get]) => (get(prev) === get(next) ? [] : [{ field, from: get(prev), to: get(next) }]));
}
