"use client";
import { use, useEffect, useState } from "react";
import { browser } from "react-dom";
import QRCode from "qrcode";
import { Card } from "@/components/ui";
import { LOCALES } from "@/lib/i18n";
import type { Locale } from "@/lib/types";
import { t, useLocale } from "@/components/lender/deps";
import { ChangeList, Chip, Eyebrow, fmtDate, OutcomeChip, PhotoGrid, ReadingsTable, SealPanel, SectionTitle, ValuationTable, VerdictBlock } from "./parts";
import { usePhotos, useRecord } from "./use-record";
import { AskAboutPieceIfLender } from "@/components/ai/ask-piece";
import "./print.css";

/** Public record page body. Browser-only: the #k photo key lives in the URL fragment and never reaches the server. */
export function RecordPage({ id }: { id: string }) {
  use(browser("The record is verified and its photos decrypted in the browser; the #k key never reaches the server."));
  const { locale, setLocale } = useLocale();
  const [key] = useState(() => new URLSearchParams(location.hash.slice(1)).get("k"));
  const { state, retry } = useRecord(id);
  const [shown, setShown] = useState<number | null>(null);
  const L = (k: string, p?: Record<string, string | number>) => t(locale, `lender.rec.${k}`, p);

  const versions = state.status === "ready" ? state.versions : [];
  const current = versions.find((v) => v.record.payload.version === shown) ?? versions[0];
  const payload = current?.record.payload ?? null;
  const before = current ? versions[versions.indexOf(current) + 1]?.record.payload : undefined;
  const photos = usePhotos(payload, key);

  return (
    <div className="mx-auto max-w-5xl px-4 pt-4 pb-10 print:max-w-none print:p-0">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b-[2.5px] border-ink pb-3">
        <div className="mr-auto min-w-0">
          <p className="font-display text-2xl leading-none">Kasauti</p>
          <h1 className="mt-1 text-xl font-bold">
            {L("title")} <span className="tnum font-mono text-[1rem] font-medium text-ink-2">{id}</span>
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <label>
            <span className="sr-only">{t(locale, "lender.lang")}</span>
            <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)} className="min-h-12 rounded-sm border-2 border-ink bg-cream px-2 font-semibold">
              {LOCALES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          {state.status === "ready" && (
            <button type="button" className="btn btn-secondary" onClick={() => print()}>
              {L("print")}
            </button>
          )}
        </div>
      </header>

      <div className="mt-5 space-y-5">
        {state.status === "loading" && <p aria-live="polite">{L("checking")}</p>}
        {state.status === "missing" && (
          <Card>
            <p className="text-lg font-semibold">{L("notFound")}</p>
          </Card>
        )}
        {state.status === "error" && (
          <Card>
            <p className="font-semibold">{t(locale, "lender.error.load", { error: state.error })}</p>
            <button type="button" className="btn mt-4" onClick={retry}>
              {t(locale, "lender.retry")}
            </button>
          </Card>
        )}
        {state.status === "ready" && payload && current && (
          <>
            <SealPanel seal={state.seal} versions={versions} locale={locale} />
            {current !== versions[0] && (
              <div className="flex flex-wrap items-center gap-3 rounded-sm border-2 border-ink bg-sand p-3 print:hidden">
                <p className="mr-auto font-semibold">{L("olderVersion", { n: payload.version, latest: versions[0].record.payload.version })}</p>
                <button type="button" className="btn btn-secondary" onClick={() => setShown(null)}>
                  {L("showLatest")}
                </button>
              </div>
            )}
            {before && (
              <section className="rounded-sm border-2 border-ink bg-cream p-3">
                <h2 className="mb-1 font-bold">
                  {t(locale, "x.change.corrected", { n: payload.version, total: versions[0].record.payload.version })} · {fmtDate(payload.createdAt, locale)}
                </h2>
                <ChangeList prev={before} next={payload} locale={locale} />
              </section>
            )}
            <div className="grid gap-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] print:block print:space-y-3">
              <div className="space-y-5 print:space-y-3">
                <VerdictBlock payload={payload} locale={locale} untrusted={state.seal === "tampered"} />
                <ReadingsTable payload={payload} locale={locale} />
                <ValuationTable payload={payload} locale={locale} />
                {current === versions[0] && state.seal !== "tampered" && <AskAboutPieceIfLender recordId={payload.recordId} locale={locale} />}
              </div>
              <div className="space-y-5 print:space-y-3">
                <Card>
                  <SectionTitle>{L("issued")}</SectionTitle>
                  <p className="text-lg font-bold">{payload.shop.name}</p>
                  <p>{L("testedBy", { name: payload.shop.operatorName })}</p>
                  <p className="text-ink-2">{fmtDate(payload.createdAt, locale)}</p>
                  {payload.note && !before && <p className="mt-2 border-t-[1.5px] border-ink/25 pt-2">{payload.note}</p>}
                </Card>
                <PhotoGrid payload={payload} photos={photos} hasKey={!!key} locale={locale} />
                <Versions versions={versions} shown={payload.version} onShow={setShown} locale={locale} />
                <QrCard hasKey={!!key} locale={locale} />
              </div>
            </div>
            <p className="text-sm text-ink-2">{L("footer")}</p>
          </>
        )}
      </div>
    </div>
  );
}

function Versions({ versions, shown, onShow, locale }: { versions: import("./verify").CheckedVersion[]; shown: number; onShow: (n: number) => void; locale: Locale }) {
  const L = (k: string, p?: Record<string, string | number>) => t(locale, `lender.rec.${k}`, p);
  return (
    <Card>
      <SectionTitle>{L("versions")}</SectionTitle>
      <ol className="divide-y-[1.5px] divide-ink/15">
        {versions.map((v, i) => {
          const p = v.record.payload;
          const ok = v.device && v.chain && v.server !== false;
          return (
            <li key={p.version} className="py-2">
              <p className="font-semibold">
                {L("versionN", { n: p.version })}
                {i === 0 && <span className="ml-2 text-sm text-ink-2">{L("latest")}</span>}
              </p>
              <p className="text-sm text-ink-2">
                {fmtDate(p.createdAt, locale)} · <span className="tnum font-mono">{v.record.payloadHash.slice(0, 12)}</span>
              </p>
              {versions[i + 1] ? (
                <div className="mt-1 text-sm">
                  <ChangeList prev={versions[i + 1].record.payload} next={p} locale={locale} />
                </div>
              ) : (
                p.note && <p className="text-sm">{p.note}</p>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-2">
              <OutcomeChip outcome={p.verdict.outcome} locale={locale} />
              <Chip tone={ok ? (v.server === null ? "neutral" : "consistent") : "not_gold"} glyph={ok ? (v.server === null ? "◌" : "✓") : "✕"}>
                {ok ? (v.server === null ? L("sig.pending") : L("sig.ok")) : L("sig.fail")}
              </Chip>
              <span className="ml-auto print:hidden">
                {p.version === shown ? (
                  <span className="inline-flex min-h-12 items-center px-2 text-sm font-semibold text-ink-2">{L("showing")}</span>
                ) : (
                  <button type="button" className="min-h-12 rounded-sm border-2 border-ink px-3 font-semibold" onClick={() => onShow(p.version)}>
                    {L("view")}
                  </button>
                )}
              </span>
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function QrCard({ hasKey, locale }: { hasKey: boolean; locale: Locale }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    QRCode.toString(location.href, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#2a2019ff", light: "#fff8e8ff" } }).then(setSvg, () => {});
  }, []);
  const L = (k: string) => t(locale, `lender.rec.${k}`);
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-4">
        <div className="size-[128px] shrink-0 print:size-[104px]" role="img" aria-label={L("qr")} dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="min-w-0 flex-1 basis-[160px]">
          <p className="font-semibold">{L("qr")}</p>
          <p className="mt-1 text-sm text-ink-2">{L(hasKey ? "qrKey" : "qrNoKey")}</p>
        </div>
      </div>
    </Card>
  );
}

export function RecordSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 pt-4">
      <p className="font-display text-2xl leading-none">Kasauti</p>
      <Eyebrow>…</Eyebrow>
    </div>
  );
}
