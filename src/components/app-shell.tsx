"use client";
// App frame: top bar (wordmark, sync status, language) and a bottom tab bar (4 tabs).
// Screens pass their primary actions in `actions`; they sit just above the tabs, in the thumb zone.
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { LOCALES } from "@/lib/i18n";
import { t } from "@/components/jeweller/deps";
import { useLocale } from "@/lib/locale-context";
import { getOperator, listRecords, outboxCount, SYNC_EVENT, syncing, syncNow } from "@/lib/offline/db";
import type { Locale } from "@/lib/types";

export type Tab = "test" | "records" | "lender" | "settings";

const TABS: { id: Tab; href: string; icon: ReactNode }[] = [
  {
    id: "test",
    href: "/",
    icon: (
      <>
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="4.5" />
      </>
    ),
  },
  { id: "records", href: "/records", icon: <path d="M6 3h9l3 3v15H6zM9 10h6M9 14h6M9 18h4" /> },
  { id: "lender", href: "/lender/pledge", icon: <path d="M12 3v18M5 21h14M4 8h16M7 8l-3 7h6zM17 8l-3 7h6z" /> },
  {
    id: "settings",
    href: "/settings",
    icon: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
      </>
    ),
  },
];

type SyncView = { online: boolean; waiting: number; conflicts: number; busy: boolean };

function useSyncView(): SyncView | null {
  const [v, setV] = useState<SyncView | null>(null);
  useEffect(() => {
    let live = true;
    const refresh = async () => {
      try {
        const [n, recs, op] = await Promise.all([outboxCount(), listRecords(), getOperator()]);
        if (live)
          setV({
            online: navigator.onLine,
            waiting: n + (op?.status === "pending" ? 1 : 0),
            conflicts: recs.filter((r) => r.sync === "conflict").length,
            busy: syncing,
          });
      } catch {
        if (live) setV({ online: navigator.onLine, waiting: 0, conflicts: 0, busy: false });
      }
    };
    const kick = () => {
      refresh();
      if (navigator.onLine) syncNow().catch(() => {});
    };
    kick();
    window.addEventListener(SYNC_EVENT, refresh);
    window.addEventListener("online", kick);
    window.addEventListener("offline", refresh);
    return () => {
      live = false;
      window.removeEventListener(SYNC_EVENT, refresh);
      window.removeEventListener("online", kick);
      window.removeEventListener("offline", refresh);
    };
  }, []);
  return v;
}

function SyncBadge({ v, locale }: { v: SyncView | null; locale: Locale }) {
  if (!v) return null;
  const [glyph, label] = v.conflicts
    ? ["!", t(locale, "j.sync.conflicts", { n: v.conflicts })]
    : v.busy
      ? ["↻", t(locale, "j.sync.busy")]
      : !v.online
        ? ["◌", v.waiting ? t(locale, "j.sync.offlineWaiting", { n: v.waiting }) : t(locale, "j.sync.offline")]
        : v.waiting
          ? ["…", t(locale, "j.sync.waiting", { n: v.waiting })]
          : ["✓", t(locale, "j.sync.done")];
  return (
    <Link
      href="/records"
      className={`inline-flex min-h-12 items-center gap-1.5 rounded-full border-[2px] border-ink px-3 text-sm font-semibold ${v.conflicts ? "bg-notgold-tint" : !v.online ? "bg-sand" : "bg-cream"}`}
      aria-live="polite"
    >
      <span aria-hidden>{glyph}</span>
      {label}
    </Link>
  );
}

export function AppShell({ tab, actions, children }: { tab?: Tab; actions?: ReactNode; children: ReactNode }) {
  const { locale, setLocale } = useLocale();
  const sync = useSyncView();

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b-[2.5px] border-ink bg-paper">
        <div className="mx-auto flex max-w-md flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5">
          <Link href="/" className="mr-auto flex min-h-12 items-center font-display text-[1.625rem] leading-none plate-text">
            Kasauti
          </Link>
          <SyncBadge v={sync} locale={locale} />
          <label className="sr-only" htmlFor="locale-select">
            {t(locale, "j.shell.language")}
          </label>
          <select
            id="locale-select"
            value={locale}
            onChange={(e) => setLocale(e.target.value as Locale)}
            className="min-h-12 rounded-full border-[2px] border-ink bg-cream px-3 text-base font-semibold"
          >
            {LOCALES.map((l) => (
              <option key={l.code} value={l.code} lang={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md flex-1 px-4 pb-6 pt-5">{children}</main>

      <div className="sticky bottom-0 z-20">
        {actions && <div className="mx-auto max-w-md border-t-[2.5px] border-ink bg-paper px-4 pb-3 pt-3">{actions}</div>}
        <nav aria-label={t(locale, "j.shell.tabs")} className="border-t-[2.5px] border-ink bg-cream pb-[env(safe-area-inset-bottom)]">
          <ul className="mx-auto grid max-w-md grid-cols-4">
            {TABS.map((x) => {
              const on = x.id === tab;
              return (
                <li key={x.id} className="min-w-0">
                  <Link
                    href={x.href}
                    aria-current={on ? "page" : undefined}
                    className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center text-sm leading-tight [overflow-wrap:anywhere] ${on ? "font-bold" : "font-medium text-ink-2"}`}
                  >
                    <svg
                      aria-hidden
                      viewBox="0 0 24 24"
                      className={`h-6 w-6 rounded-full ${on ? "bg-gold" : ""}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      {x.icon}
                    </svg>
                    {t(locale, `j.tab.${x.id}`)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}
