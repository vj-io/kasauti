"use client";
// Client helpers for the AI features: the lender session on this phone, one conversation id per
// screen (kept for the browser tab, new on "New conversation"), and a JSON POST with the token.
import { useCallback, useEffect, useState } from "react";
import { getOperator } from "@/lib/offline/db";
import type { Operator } from "@/lib/types";

export type LenderSession = { operator: Operator; token: string };

/** The registered appraiser or risk operator on this phone; null for anyone else; undefined while loading. */
export function useLenderSession(): LenderSession | null | undefined {
  const [s, setS] = useState<LenderSession | null | undefined>(undefined);
  useEffect(() => {
    getOperator().then(
      (op) => setS(op?.status === "registered" && op.token && op.operator && op.operator.role !== "jeweller" ? { operator: op.operator, token: op.token } : null),
      () => setS(null),
    );
  }, []);
  return s;
}

const newId = () => crypto.randomUUID();

/** A conversation id for one screen (e.g. one record). The server scopes it to the operator. */
export function useConversation(scope: string): [string, () => void] {
  const key = `kasauti.conversation.${scope}`;
  const [id, setId] = useState(() => {
    try {
      const old = sessionStorage.getItem(key);
      if (old) return old;
      const fresh = newId();
      sessionStorage.setItem(key, fresh);
      return fresh;
    } catch {
      return newId(); // storage blocked: the conversation lasts as long as the screen
    }
  });
  const reset = useCallback(() => {
    const fresh = newId();
    try {
      sessionStorage.setItem(key, fresh);
    } catch {}
    setId(fresh);
  }, [key]);
  return [id, reset];
}

export async function postJson<T>(path: string, token: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error((data as { error?: string } | null)?.error ?? `HTTP ${res.status}`), { status: res.status });
  return data as T;
}
