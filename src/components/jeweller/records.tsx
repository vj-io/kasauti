"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Actions, Note } from "@/components/jeweller/bits";
import { t } from "@/components/jeweller/deps";
import { shareUrl } from "@/components/jeweller/logic";
import { Medallion, OUTCOME_STYLE } from "@/components/ui";
import { num } from "@/lib/i18n";
import { useLocale } from "@/lib/locale-context";
import { listRecords, SYNC_EVENT, syncNow, type LocalRecord, type SyncState } from "@/lib/offline/db";
import type { Locale } from "@/lib/types";

const SYNC_GLYPH: Record<SyncState, string> = { queued: "↑", synced: "✓", conflict: "!", error: "✕" };

export function RecordRow({ r, locale }: { r: LocalRecord; locale: Locale }) {
  const p = r.signed.payload;
  const o = OUTCOME_STYLE[p.verdict.outcome];
  const url = shareUrl(window.location.origin, r.recordId, r.keyB64);
  return (
    <li className="card p-3" style={{ ["--plate" as string]: o.base }}>
      <div className="flex items-start gap-3">
        <Medallion size={44} plate={o.base}>
          {o.glyph}
        </Medallion>
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl leading-tight [overflow-wrap:anywhere]" style={{ color: o.ink }}>
            {t(locale, `outcome.${p.verdict.outcome}`)}
          </p>
          <p className="text-ink-2">
            {t(locale, `j.piece.${p.declaration.pieceType}`)} · {p.declaration.karat}K ·{" "}
            <span className="tnum">{num(p.measurement.weightAir.value)} g</span>
          </p>
          <p className="text-sm text-ink-2">
            {new Date(r.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} ·{" "}
            <span className="font-semibold text-ink">
              <span aria-hidden>{SYNC_GLYPH[r.sync]} </span>
              {t(locale, `j.sync.state.${r.sync}`)}
            </span>
          </p>
        </div>
      </div>
      {r.sync === "conflict" && (
        <div className="mt-3">
          <Note tone="bad">{t(locale, "j.records.conflict")}</Note>
        </div>
      )}
      {r.sync === "error" && r.error && (
        <div className="mt-3">
          <Note tone="warn">{t(locale, "j.records.error", { error: r.error })}</Note>
        </div>
      )}
      <a href={url} className="btn btn-secondary mt-3 w-full">
        {t(locale, "j.records.open")}
      </a>
    </li>
  );
}

export function Records() {
  const { locale } = useLocale();
  const [records, setRecords] = useState<LocalRecord[] | null>(null);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const load = () => {
      setOnline(navigator.onLine);
      listRecords().then(setRecords).catch(() => setRecords([]));
    };
    load();
    window.addEventListener(SYNC_EVENT, load);
    window.addEventListener("online", load);
    window.addEventListener("offline", load);
    return () => {
      window.removeEventListener(SYNC_EVENT, load);
      window.removeEventListener("online", load);
      window.removeEventListener("offline", load);
    };
  }, []);

  const waiting = records?.some((r) => r.sync !== "synced");

  return (
    <AppShell
      tab="records"
      actions={
        waiting ? (
          <Actions
            next={
              <button type="button" className="btn" disabled={!online} onClick={() => syncNow().catch(() => {})}>
                {online ? t(locale, "j.records.syncNow") : t(locale, "j.records.syncWhenOnline")}
              </button>
            }
          />
        ) : undefined
      }
    >
      <div className="space-y-4">
        <h1 className="font-display text-[1.75rem] leading-tight">{t(locale, "j.records.title")}</h1>
        {records && records.length === 0 && <p className="text-ink-2">{t(locale, "j.records.empty")}</p>}
        <ul className="space-y-4">{records?.map((r) => <RecordRow key={r.recordId} r={r} locale={locale} />)}</ul>
      </div>
    </AppShell>
  );
}
