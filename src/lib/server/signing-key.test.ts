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

  it("rejects a key that is neither 64 hex characters nor a 32+ character secret", () => {
    expect(() => loadServerKey({ KASAUTI_SIGNING_KEY: "abc" }, "/nonexistent")).toThrow(/64 hex/);
  });

  it("derives a stable key from a generated secret (Render generateValue)", () => {
    const secret = "q2VbN0m8T5x1kL7pR3sZ9wY4hJ6cF2aD+gE8uI0oP1Q="; // base64 of 32 random bytes, Render's shape
    const a = loadServerKey({ KASAUTI_SIGNING_KEY: secret, NODE_ENV: "production" }, "/nonexistent");
    const b = loadServerKey({ KASAUTI_SIGNING_KEY: secret, NODE_ENV: "production" }, "/nonexistent");
    expect(a).toEqual(b);
    expect(a.privateKey).toMatch(/^[0-9a-f]{64}$/);
    expect(a.publicKey).toBe(publicKeyFromPrivate(a.privateKey));
    const other = loadServerKey({ KASAUTI_SIGNING_KEY: secret.replace("q", "r"), NODE_ENV: "production" }, "/nonexistent");
    expect(other.privateKey).not.toBe(a.privateKey);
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
