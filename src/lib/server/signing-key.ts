// The server's ed25519 countersigning key. Server-only.
// KASAUTI_SIGNING_KEY = hex 32-byte seed (make one with `pnpm tsx scripts/gen-signing-key.ts`), or any
// other secret of at least 32 characters (e.g. Render's generateValue), hashed with SHA-256 into the seed.
// Unset in development: generated once into .data/signing-key with a warning. Unset in production: refuse.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { sha256Hex } from "@/lib/records/canonical";
import { generateDeviceKey, publicKeyFromPrivate, type DeviceKey } from "@/lib/records/sign";

export function loadServerKey(
  env: Record<string, string | undefined> = process.env,
  dataDir = path.join(process.cwd(), ".data"),
): DeviceKey {
  const fromEnv = env.KASAUTI_SIGNING_KEY?.trim();
  if (fromEnv) return /^[0-9a-fA-F]{64}$/.test(fromEnv) ? fromHex(fromEnv, "KASAUTI_SIGNING_KEY") : fromSecret(fromEnv);
  if (env.NODE_ENV === "production") {
    throw new Error("KASAUTI_SIGNING_KEY is not set: refusing to countersign records in production");
  }
  const file = path.join(dataDir, "signing-key");
  try {
    return fromHex(readFileSync(file, "utf8").trim(), file);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const key = generateDeviceKey();
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(file, key.privateKey + "\n", { mode: 0o600, flag: "wx" });
  console.warn(`[kasauti] KASAUTI_SIGNING_KEY unset: generated a development signing key at ${file} (public ${key.publicKey})`);
  return key;
}

function fromHex(hex: string, source: string): DeviceKey {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error(`${source} must be 64 hex characters (a 32-byte ed25519 seed)`);
  const privateKey = hex.toLowerCase();
  return { privateKey, publicKey: publicKeyFromPrivate(privateKey) };
}

function fromSecret(secret: string): DeviceKey {
  if (secret.length < 32) throw new Error("KASAUTI_SIGNING_KEY must be 64 hex characters or a random secret of at least 32 characters");
  return fromHex(sha256Hex(secret), "KASAUTI_SIGNING_KEY (derived)");
}

let cached: DeviceKey | undefined;

/** Loaded lazily on first use, so `next build` never needs the key. */
export function getServerKey(): DeviceKey {
  return (cached ??= loadServerKey());
}
