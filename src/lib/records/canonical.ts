// Deterministic JSON for hashing and signing. Browser-safe.
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * Sorted keys (UTF-16 code-unit order), no whitespace, numbers and strings as JSON.stringify.
 * The value is first passed through JSON so the result equals what the server rebuilds from the
 * request body: undefined keys vanish, NaN becomes null, toJSON() is applied.
 */
export function canonical(value: unknown): string {
  const json = JSON.stringify(value);
  if (json === undefined) throw new TypeError("canonical: value is not JSON");
  return write(JSON.parse(json));
}

function write(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(write).join(",")}]`;
  if (v !== null && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${write(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

/** sha256 as lowercase hex; strings are hashed as UTF-8. */
export function sha256Hex(data: string | Uint8Array): string {
  return bytesToHex(sha256(typeof data === "string" ? utf8ToBytes(data) : data));
}
