"use client";
// STUB for W5a (@/lib/locale-context). Assumed shape: useLocale() → { locale, setLocale }.
// No provider needed: localStorage "kasauti.locale" plus a listener set. Delete at integration.
import { useEffect, useSyncExternalStore } from "react";
import type { Locale } from "@/lib/types";

const KEY = "kasauti.locale";
const listeners = new Set<() => void>();

function read(): Locale {
  try {
    const v = localStorage.getItem(KEY);
    return v === "hi" || v === "kn" ? v : "en";
  } catch {
    return "en";
  }
}

function setLocale(l: Locale) {
  try {
    localStorage.setItem(KEY, l);
  } catch {}
  listeners.forEach((f) => f());
}

export function useLocale(): { locale: Locale; setLocale: (l: Locale) => void } {
  const locale = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => "en" as Locale,
  );
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return { locale, setLocale };
}
