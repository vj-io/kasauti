"use client";
import { useEffect, useState } from "react";
import type { RecordPayload, SignedRecord } from "@/lib/types";
import { decryptPhoto, keyFromB64url, verifyRecord } from "@/components/lender/deps";
import { checkVersions, type CheckedVersion, type Seal } from "./verify";

export type RecordState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error"; error: string }
  | { status: "ready"; seal: Seal; versions: CheckedVersion[] };

/** GET /api/records/[id], then every signature and the hash chain checked here in the browser. */
export function useRecord(id: string | null) {
  const [state, setState] = useState<RecordState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!id) return;
    let live = true;
    (async () => {
      try {
        const res = await fetch(`/api/records/${encodeURIComponent(id)}`, { cache: "no-store" });
        if (res.status === 404) return live && setState({ status: "missing" });
        if (!res.ok) throw new Error(((await res.json().catch(() => null))?.error as string) ?? `HTTP ${res.status}`);
        const body = (await res.json()) as { versions: SignedRecord[]; serverPubKey: string };
        const checked = await checkVersions(id, body.versions ?? [], body.serverPubKey, verifyRecord);
        if (live) setState({ status: "ready", ...checked });
      } catch (e) {
        if (live) setState({ status: "error", error: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      live = false;
    };
  }, [id, attempt]);
  return {
    state,
    retry: () => {
      setState({ status: "loading" });
      setAttempt((n) => n + 1);
    },
  };
}

export type PhotoState = { status: "ok"; url: string } | { status: "mismatch" } | { status: "failed" };

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/**
 * Fetches each photo's ciphertext, checks its sha256 against the signed record, decrypts with the #k key.
 * No key → empty map (the caller shows "photos are private").
 */
export function usePhotos(payload: RecordPayload | null, key: string | null) {
  const [photos, setPhotos] = useState<Record<string, PhotoState>>({});
  useEffect(() => {
    if (!payload || !key) return;
    let live = true;
    const urls: string[] = [];
    (async () => {
      let cryptoKey: CryptoKey | null = null;
      try {
        cryptoKey = await keyFromB64url(key);
      } catch {}
      for (const p of payload.photos) {
        let s: PhotoState = { status: "failed" };
        try {
          const res = await fetch(`/api/photos/${encodeURIComponent(p.id)}`);
          const ciphertext = new Uint8Array(await res.arrayBuffer());
          const iv = res.headers.get("x-iv");
          if (!res.ok || !iv || !cryptoKey) throw new Error("unavailable");
          if (hex(await crypto.subtle.digest("SHA-256", ciphertext)) !== p.sha256) s = { status: "mismatch" };
          else {
            const plain = await decryptPhoto(cryptoKey, { iv: b64url(iv), ciphertext });
            const url = URL.createObjectURL(new Blob([plain as BlobPart], { type: "image/jpeg" }));
            urls.push(url);
            s = { status: "ok", url };
          }
        } catch {}
        if (!live) break;
        setPhotos((m) => ({ ...m, [p.id]: s }));
      }
    })();
    return () => {
      live = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [payload, key]);
  return photos;
}
