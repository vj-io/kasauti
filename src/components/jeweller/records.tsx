"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Actions, Choice, Field, Kicker, Note } from "@/components/jeweller/bits";
import { signWithStoredKey, t } from "@/components/jeweller/deps";
import { buildCorrection, parseNumber, shareUrl, type Correction } from "@/components/jeweller/logic";
import { Medallion, OUTCOME_STYLE } from "@/components/ui";
import { num } from "@/lib/i18n";
import { useLocale } from "@/lib/locale-context";
import { getDeviceKey, getOperator, listRecords, saveIssued, SYNC_EVENT, syncNow, type LocalRecord, type SyncState } from "@/lib/offline/db";
import type { Karat, Locale } from "@/lib/types";

const SYNC_GLYPH: Record<SyncState, string> = { queued: "↑", synced: "✓", conflict: "!", error: "✕" };

export function RecordRow({ r, locale, correctable = false }: { r: LocalRecord; locale: Locale; correctable?: boolean }) {
  const [fixing, setFixing] = useState(false);
  const [saved, setSaved] = useState(false);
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
            {p.version > 1 && <> · {t(locale, "x.fix.version", { n: p.version })}</>}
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
      {saved && (
        <div className="mt-3">
          <Note>{t(locale, "x.fix.saved", { n: p.version })}</Note>
        </div>
      )}
      <a href={url} className="btn btn-secondary mt-3 w-full">
        {t(locale, "j.records.open")}
      </a>
      {correctable &&
        r.sync === "synced" &&
        (fixing ? (
          <CorrectionForm
            r={r}
            locale={locale}
            onCancel={() => setFixing(false)}
            onSaved={() => {
              setFixing(false);
              setSaved(true);
            }}
          />
        ) : (
          <button type="button" className="btn btn-secondary mt-3 w-full" onClick={() => setFixing(true)}>
            {t(locale, "x.fix.open")}
          </button>
        ))}
    </li>
  );
}

const KARATS: Karat[] = [24, 22, 20, 18, 14];

/** PRD P0-6: a correction never edits the record; it signs version n+1 on this phone, chained to version n. */
function CorrectionForm({ r, locale, onCancel, onSaved }: { r: LocalRecord; locale: Locale; onCancel: () => void; onSaved: () => void }) {
  const p = r.signed.payload;
  const [kind, setKind] = useState<"weight" | "karat" | "note">("weight");
  const [air, setAir] = useState(String(p.measurement.weightAir.value));
  const [water, setWater] = useState(String(p.measurement.weightWater.value));
  const [karat, setKarat] = useState<Karat>(p.declaration.karat);
  const [reason, setReason] = useState(t(locale, "x.fix.reason.weight"));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = p.version + 1;
  const airG = parseNumber(air, 2000);
  const waterG = parseNumber(water, 2000);
  const change: Correction = {
    reason,
    ...(kind === "karat" && { karat }),
    ...(kind === "weight" && airG !== null && waterG !== null && { reweigh: { airG, waterG } }),
  };
  const preview = kind === "weight" && (airG === null || waterG === null) ? { error: "g" } : buildCorrection(r.signed, change, "", new Date().toISOString());
  const problem = "error" in preview ? (preview.error === "reason" ? t(locale, "x.fix.reasonNeeded") : t(locale, "x.fix.invalid", { error: preview.error })) : null;
  const next = "payload" in preview ? preview.payload.verdict.outcome : null;

  function pick(k: typeof kind) {
    setKind(k);
    setReason(k === "weight" ? t(locale, "x.fix.reason.weight") : k === "karat" ? t(locale, "x.fix.reason.karat", { karat }) : "");
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const [op, key] = await Promise.all([getOperator(), getDeviceKey()]);
      if (!op || !key) throw new Error("no operator on this phone");
      const res = buildCorrection(r.signed, change, op.name, new Date().toISOString());
      if ("error" in res) throw new Error(res.error);
      const signed = signWithStoredKey(res.payload, key);
      await saveIssued({ ...r, version: signed.payload.version, signed, sync: "queued", error: undefined, serverCopy: undefined }, [], []);
      if (navigator.onLine) syncNow().catch(() => {});
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <section aria-label={t(locale, "x.fix.title", { n })} className="mt-3 space-y-4 rounded-md border-[2px] border-ink bg-paper p-3">
      <h2 className="text-xl font-bold">{t(locale, "x.fix.title", { n })}</h2>
      <div>
        <Kicker>{t(locale, "x.fix.what")}</Kicker>
        <div className="flex flex-wrap gap-2">
          {(["weight", "karat", "note"] as const).map((k) => (
            <Choice key={k} on={kind === k} onClick={() => pick(k)}>
              {t(locale, `x.fix.kind.${k}`)}
            </Choice>
          ))}
        </div>
      </div>
      {kind === "weight" && (
        <div className="grid gap-3">
          <Field label={t(locale, "x.fix.air")} inputMode="decimal" autoComplete="off" value={air} className="tnum" onChange={(e) => setAir(e.target.value)} />
          <Field label={t(locale, "x.fix.water")} inputMode="decimal" autoComplete="off" value={water} className="tnum" onChange={(e) => setWater(e.target.value)} />
        </div>
      )}
      {kind === "karat" && (
        <div>
          <Kicker>{t(locale, "x.fix.karat")}</Kicker>
          <div className="flex flex-wrap gap-2">
            {KARATS.map((k) => (
              <Choice
                key={k}
                on={karat === k}
                onClick={() => {
                  setKarat(k);
                  setReason(t(locale, "x.fix.reason.karat", { karat: k }));
                }}
              >
                {k}K
              </Choice>
            ))}
          </div>
        </div>
      )}
      <Field label={t(locale, "x.fix.reason")} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
      {next && (
        <p className="flex flex-wrap items-center gap-2 text-lg">
          <span className="font-semibold">{t(locale, next === p.verdict.outcome ? "x.fix.sameVerdict" : "x.fix.newVerdict")}:</span>
          <span className="font-bold" style={{ color: OUTCOME_STYLE[next].ink }}>
            <span aria-hidden>{OUTCOME_STYLE[next].glyph} </span>
            {t(locale, `outcome.${next}`)}
          </span>
        </p>
      )}
      {problem && <Note tone="warn">{problem}</Note>}
      <p className="text-ink-2">{t(locale, "x.fix.explain", { n, prev: p.version })}</p>
      {error && <Note tone="bad">{t(locale, "x.fix.failed", { error })}</Note>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn flex-1" disabled={busy || !!problem} onClick={save}>
          {t(locale, busy ? "x.fix.saving" : "x.fix.save", { n })}
        </button>
        <button type="button" className="btn btn-secondary flex-none px-4" onClick={onCancel}>
          {t(locale, "x.fix.cancel")}
        </button>
      </div>
    </section>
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
        <ul className="space-y-4">{records?.map((r) => <RecordRow key={r.recordId} r={r} locale={locale} correctable />)}</ul>
      </div>
    </AppShell>
  );
}
