"use client";
// Small per-phone preferences in localStorage (locale lives in @/lib/locale-context).
import { useCallback, useSyncExternalStore } from "react";

export const PREF = {
  scaleRes: { key: "kasauti.scaleRes", def: "0.01" },
  probeProfile: { key: "kasauti.probeProfile", def: "genuine22" },
} as const;
type Pref = (typeof PREF)[keyof typeof PREF];
const EVENT = "kasauti:pref";

export function getPref(p: Pref): string {
  try {
    return localStorage.getItem(p.key) ?? p.def;
  } catch {
    return p.def;
  }
}

const noop = () => () => {};
/** Browser capability checked after hydration (false during prerender). */
export const useCapability = (test: () => boolean) => useSyncExternalStore(noop, test, () => false);
export const hasBluetooth = () => "bluetooth" in navigator;
export const hasLiveCamera = () => !!navigator.mediaDevices?.getUserMedia;

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

export function usePref(p: Pref): [string, (v: string) => void] {
  const value = useSyncExternalStore(subscribe, () => getPref(p), () => p.def);
  const set = useCallback(
    (v: string) => {
      try {
        localStorage.setItem(p.key, v);
      } catch {}
      window.dispatchEvent(new Event(EVENT));
    },
    [p],
  );
  return [value, set];
}
