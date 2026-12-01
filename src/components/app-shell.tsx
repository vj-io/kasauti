"use client";
// App frame: top bar (wordmark, sync status, language) and a bottom tab bar (4 tabs).
// Screens pass their primary actions in `actions`; they sit just above the tabs, in the thumb zone.
import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { DEMO_PROFILES, homeFor, type DemoSlot } from "@/app/demo/samples";
import { LOCALES } from "@/lib/i18n";
import { t } from "@/components/jeweller/deps";
import { useLocale } from "@/lib/locale-context";
import { getOperator, listRecords, pendingCount, SYNC_EVENT, syncing, syncNow } from "@/lib/offline/db";
import { switchProfile, useDemoSlot } from "@/lib/offline/demo";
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

type SyncView = { online: boolean; waiting: number; conflicts: number; busy: boolean; setUp: boolean };

// Screens remount the shell on every step; keep the last reading so the badge never blinks,
// and sync once per page load (plus on every `online` event), not once per mount.
let lastView: SyncView | null = null;
let kicked = false;

function useSyncView(): SyncView | null {
  const [v, setV] = useState<SyncView | null>(lastView);
  useEffect(() => {
    let live = true;
    const refresh = async () => {
      let next: SyncView;
      try {
        const [waiting, recs, op] = await Promise.all([pendingCount(), listRecords(), getOperator()]);
        next = { online: navigator.onLine, waiting, conflicts: recs.filter((r) => r.sync === "conflict").length, busy: syncing, setUp: !!op };
      } catch {
        next = { online: navigator.onLine, waiting: 0, conflicts: 0, busy: false, setUp: false };
      }
      lastView = next;
      if (live) setV(next);
    };
    const kick = () => {
      refresh();
      if (navigator.onLine) syncNow().catch(() => {});
    };
    if (kicked) refresh();
    else {
      kicked = true;
      kick();
    }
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
  if (!v?.setUp) return null; // a phone never set up has nothing to sync: "Synced" would be untrue
  const [glyph, label] = v.conflicts
    ? ["!", t(locale, "j.sync.conflicts", { n: v.conflicts })]
    : v.busy
      ? ["↻", t(locale, "j.sync.busy")]
      : !v.online
        ? ["◌", t(locale, "j.sync.offline")]
        : v.waiting
          ? ["↑", t(locale, "j.sync.waiting", { n: v.waiting })]
          : ["✓", t(locale, "j.sync.done")];
  return (
    <Link
      href="/records"
      className={`inline-flex min-h-[48px] items-center gap-[4px] rounded-full border-[2px] border-ink px-[10px] text-[14px] font-semibold ${v.conflicts ? "bg-notgold-tint" : !v.online ? "bg-sand" : "bg-cream"}`}
      aria-live="polite"
    >
      <span aria-hidden>{glyph}</span>
      {label}
    </Link>
  );
}

/** Judge demo only: which demo profile is active, and a switch to any other. Clearly marked DEMO. */
function DemoBand({ slot, locale }: { slot: DemoSlot; locale: Locale }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  async function change(next: DemoSlot) {
    setBusy(true);
    try {
      const op = await switchProfile(next);
      window.location.assign(homeFor(op.role)); // a fresh page: every screen re-reads the new operator
    } catch {
      setBusy(false);
    }
  }
  return (
    <div className="border-t-[2px] border-dashed border-ink bg-sand">
      <div className="mx-auto flex max-w-md items-center gap-[6px] px-[16px] py-[4px]">
        <span className="shrink-0 rounded-full border-[2px] border-ink bg-cream px-[6px] text-[13px] font-bold leading-[22px] tracking-[0.08em]">{t(locale, "d.band.label")}</span>
        <label className="sr-only" htmlFor={id}>
          {t(locale, "d.band.switch")}
        </label>
        <select
          id={id}
          value={slot}
          disabled={busy}
          onChange={(e) => change(e.target.value as DemoSlot)}
          className="min-h-[48px] min-w-0 flex-1 truncate rounded-md border-[2px] border-ink bg-cream pl-[8px] pr-[4px] text-[16px] font-semibold"
        >
          {DEMO_PROFILES.map((p) => (
            <option key={p.slot} value={p.slot}>
              {t(locale, `d.profile.${p.slot}`)}
            </option>
          ))}
        </select>
        <Link href="/demo" className="inline-flex min-h-[48px] shrink-0 items-center px-[2px] text-[16px] font-semibold underline decoration-2 underline-offset-4">
          {t(locale, "d.band.guide")}
        </Link>
      </div>
    </div>
  );
}

// The header and tab bar are system chrome: fixed sizes, like a native tab bar, so they stay one row
// at 200 % text while the content scales. `bare` drops the tab bar (the first-visit intro).
export function AppShell({ tab, actions, bare, children }: { tab?: Tab; actions?: ReactNode; bare?: boolean; children: ReactNode }) {
  const { locale, setLocale } = useLocale();
  const sync = useSyncView();
  const demo = useDemoSlot();

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b-[2.5px] border-ink bg-paper">
        <div className="mx-auto flex max-w-md flex-wrap items-center gap-x-[8px] gap-y-[4px] px-[16px] py-[6px]">
          {/* The intro shows the name large; the bar keeps only the language there. */}
          <Link href="/" className={`mr-auto flex min-h-[48px] items-center font-display text-[22px] leading-none plate-text ${bare ? "invisible" : ""}`} aria-hidden={bare || undefined} tabIndex={bare ? -1 : undefined}>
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
            className="min-h-[48px] rounded-full border-[2px] border-ink bg-cream px-[10px] text-[16px] font-semibold"
          >
            {LOCALES.map((l) => (
              <option key={l.code} value={l.code} lang={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        {demo && <DemoBand slot={demo} locale={locale} />}
      </header>

      <main className="mx-auto w-full max-w-md flex-1 px-4 pb-6 pt-5">{children}</main>

      <div className="sticky bottom-0 z-20">
        {actions && <div className={`mx-auto max-w-md border-t-[2.5px] border-ink bg-paper px-4 pt-3 ${bare ? "pb-[max(0.75rem,env(safe-area-inset-bottom))]" : "pb-3"}`}>{actions}</div>}
        {!bare && <nav aria-label={t(locale, "j.shell.tabs")} className="border-t-[2.5px] border-ink bg-cream pb-[env(safe-area-inset-bottom)]">
          <ul className="mx-auto grid max-w-md grid-cols-4">
            {TABS.map((x) => {
              const on = x.id === tab;
              return (
                <li key={x.id} className="min-w-0">
                  <Link
                    href={x.href}
                    aria-current={on ? "page" : undefined}
                    className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center text-[14px] leading-tight [overflow-wrap:anywhere] ${on ? "font-bold" : "font-medium text-ink-2"}`}
                  >
                    <svg
                      aria-hidden
                      viewBox="0 0 24 24"
                      className={`h-[24px] w-[24px] rounded-full ${on ? "bg-gold" : ""}`}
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
        </nav>}
      </div>
    </div>
  );
}
