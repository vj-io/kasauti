"use client";
// UI locale: kept in localStorage, mirrored to <html lang>. Shared by every mounted screen.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { Locale } from "@/lib/types";

const KEY = "kasauti.locale";
const EVENT = "kasauti:locale";
const isLocale = (v: unknown): v is Locale => v === "en" || v === "hi" || v === "kn";

function read(): Locale {
  try {
    const v = localStorage.getItem(KEY);
    return isLocale(v) ? v : "en";
  } catch {
    return "en";
  }
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useLocale(): { locale: Locale; setLocale: (l: Locale) => void } {
  const locale = useSyncExternalStore(subscribe, read, () => "en" as Locale);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const setLocale = useCallback((l: Locale) => {
    try {
      localStorage.setItem(KEY, l);
    } catch {}
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { locale, setLocale };
}
