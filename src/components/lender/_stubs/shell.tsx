"use client";
// STUB for W5a's AppShell (@/components/app-shell): wordmark, language, the four lender tabs.
// Delete at integration; deps.ts then points Shell at the real shell (or a passthrough if (app)/layout renders it).
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { LOCALES } from "@/lib/i18n";
import type { Locale } from "@/lib/types";
import { t } from "./i18n";
import { useLocale } from "./locale";

const TABS = [
  { href: "/lender/pledge", key: "lender.nav.pledge", glyph: "⊕" },
  { href: "/lender/release", key: "lender.nav.release", glyph: "⊖" },
  { href: "/lender/dashboard", key: "lender.nav.dashboard", glyph: "▤" },
  { href: "/ask", key: "lender.nav.ask", glyph: "?" },
];

export function Shell({ children }: { children: ReactNode }) {
  const { locale, setLocale } = useLocale();
  const path = usePathname();
  return (
    <div className="min-h-dvh pb-24 md:pb-8">
      <header className="border-b-[2.5px] border-ink bg-paper">
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-2">
          <Link href="/" className="font-display text-2xl leading-none">
            Kasauti
          </Link>
          <nav
            aria-label={t(locale, "lender.nav.label")}
            className="flex md:ml-6 md:gap-1 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-10 max-md:border-t-[2.5px] max-md:border-ink max-md:bg-cream max-md:pb-[env(safe-area-inset-bottom)]"
          >
            {TABS.map((tab) => {
              const active = path === tab.href;
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-14 flex-1 flex-col items-center justify-center rounded-sm px-3 text-sm font-semibold md:min-h-12 md:flex-row md:gap-2 md:text-[1.0625rem] ${active ? "bg-ink text-cream" : "text-ink"}`}
                >
                  <span aria-hidden className="text-lg leading-none">
                    {tab.glyph}
                  </span>
                  {t(locale, tab.key)}
                </Link>
              );
            })}
          </nav>
          <label className="ml-auto flex items-center gap-2">
            <span className="sr-only">{t(locale, "lender.lang")}</span>
            <select
              value={locale}
              onChange={(e) => setLocale(e.target.value as Locale)}
              className="min-h-12 rounded-sm border-2 border-ink bg-cream px-2 font-semibold"
            >
              {LOCALES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">{children}</main>
    </div>
  );
}
