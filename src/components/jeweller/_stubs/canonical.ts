// [stub] stands in for @/lib/records/canonical (W3): sha256Hex only.
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

export const sha256Hex = (data: Uint8Array | string) => bytesToHex(sha256(typeof data === "string" ? utf8ToBytes(data) : data));
