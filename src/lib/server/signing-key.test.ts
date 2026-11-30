import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { publicKeyFromPrivate } from "@/lib/records/sign";
import { loadServerKey } from "./signing-key";

const seed = "11".repeat(32);

describe("loadServerKey", () => {
  it("uses KASAUTI_SIGNING_KEY (hex seed) when set, in any environment", () => {
    const k = loadServerKey({ KASAUTI_SIGNING_KEY: seed, NODE_ENV: "production" }, "/nonexistent");
    expect(k).toEqual({ privateKey: seed, publicKey: publicKeyFromPrivate(seed) });
  });

  it("rejects a key that is not 64 hex characters", () => {
    expect(() => loadServerKey({ KASAUTI_SIGNING_KEY: "abc" }, "/nonexistent")).toThrow(/64 hex/);
  });

  it("refuses to sign in production without a key", () => {
    expect(() => loadServerKey({ NODE_ENV: "production" }, "/nonexistent")).toThrow(/KASAUTI_SIGNING_KEY/);
  });

  it("in development generates a key once into <dataDir>/signing-key, warns, then reuses it", () => {
    const dir = path.join(mkdtempSync(path.join(tmpdir(), "kasauti-key-")), ".data");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = loadServerKey({ NODE_ENV: "development" }, dir);
    const b = loadServerKey({ NODE_ENV: "development" }, dir);
    expect(a).toEqual(b);
    expect(readFileSync(path.join(dir, "signing-key"), "utf8").trim()).toBe(a.privateKey);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
