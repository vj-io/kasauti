// i18n entry. Each dictionary file has one owner (see docs/ARCHITECTURE.md §Ownership):
//   common.ts + reasons.ts: AI/i18n worker; ui-jeweller.ts: jeweller-UI worker; ui-lender.ts: lender-UI worker.
// Keys are flat strings; {name} placeholders are filled from params. Missing hi/kn keys fall back to en.
import type { Locale } from "@/lib/types";
import { common } from "./common";
import { reasons } from "./reasons";
import { uiJeweller } from "./ui-jeweller";
import { uiLender } from "./ui-lender";
import { uiDemo } from "./ui-demo";
import { uiExtra } from "./ui-extra";

export type Dict = Record<string, string>;
export type Dicts = Record<Locale, Dict>;

const sources: Dicts[] = [common, reasons, uiJeweller, uiLender, uiDemo, uiExtra];

const merged: Dicts = { en: {}, hi: {}, kn: {} };
for (const src of sources) {
  for (const loc of ["en", "hi", "kn"] as const) Object.assign(merged[loc], src[loc]);
}

export const LOCALES: { code: Locale; label: string }[] = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
  { code: "kn", label: "ಕನ್ನಡ" },
];

export function t(locale: Locale, key: string, params?: Record<string, string | number>): string {
  let s = merged[locale][key] ?? merged.en[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** Format a number for display in the locale (digits stay Latin: shop scales show Latin digits). */
export function num(value: number, digits = 2): string {
  return value.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
