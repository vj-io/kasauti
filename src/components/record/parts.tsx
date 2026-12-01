"use client";
// Record display pieces shared by the public record page and the lender screens.
// Quiet by rule: ink on cream, hairline rows, colour only in chips and the seal; the verdict medallion is the one bold element.
import type { CSSProperties, ReactNode } from "react";
import { Card, Medallion, OUTCOME_STYLE, ProvenanceBadge } from "@/components/ui";
import { num } from "@/lib/i18n";
import type { Locale, Outcome, PhotoKind, Provenance, RecordPayload, Reading } from "@/lib/types";
import { reasonText, t } from "@/components/lender/deps";
import { probText } from "./format";
import type { PhotoState } from "./use-record";
import { versionChanges, type Change, type CheckedVersion, type Seal } from "./verify";

export type Tone = Outcome | "neutral";
const TONE_BG: Record<Tone, string> = {
  consistent: "bg-ok-tint",
  plated: "bg-plated-tint",
  hollow: "bg-hollow-tint",
  not_gold: "bg-notgold-tint",
  abstain: "bg-abstain-tint",
  neutral: "bg-sand",
};

/** Status chip: glyph + word on a tint, ink text. The only place colour appears in tables. */
export function Chip({ tone, glyph, children }: { tone: Tone; glyph: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink px-2.5 py-0.5 text-sm font-semibold ${TONE_BG[tone]}`}>
      <span aria-hidden>{glyph}</span>
      {children}
    </span>
  );
}

export function OutcomeChip({ outcome, locale }: { outcome: Outcome; locale: Locale }) {
  return (
    <Chip tone={outcome} glyph={OUTCOME_STYLE[outcome].glyph}>
      {t(locale, `lender.outcome.short.${outcome}`)}
    </Chip>
  );
}

/** Alfa Slab has no Devanagari or Kannada glyphs, and letter-spacing breaks Indic conjuncts: both apply to English only. */
export const DISPLAY = "font-display [&:lang(hi)]:font-sans [&:lang(hi)]:font-bold [&:lang(kn)]:font-sans [&:lang(kn)]:font-bold";
export const EYEBROW = "text-sm font-semibold text-ink-2 [&:lang(en)]:uppercase [&:lang(en)]:tracking-[0.14em]";

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className={EYEBROW}>{children}</p>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 text-xl font-bold">{children}</h2>;
}

export const fmtDate = (iso: string, locale: Locale, withTime = true) =>
  new Date(iso).toLocaleString(`${locale}-IN`, withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" });
/** Day, month and time, no year: for event lists. */
export const fmtShort = (iso: string, locale: Locale) =>
  new Date(iso).toLocaleString(`${locale}-IN`, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const shortId = (id: string) => id.slice(0, 8);

const prov = (locale: Locale, p: Provenance) => <ProvenanceBadge provenance={p} label={t(locale, `prov.${p}`)} />;

// ── Verdict ────────────────────────────────────────────────────────────────

/** The one bold element. `untrusted` (tampered record): no rays, no colour plate, and the eyebrow says it is unverified. */
export function VerdictBlock({ payload, locale, untrusted }: { payload: RecordPayload; locale: Locale; untrusted?: boolean }) {
  const v = payload.verdict;
  const s = OUTCOME_STYLE[v.outcome];
  const d = payload.declaration;
  const base = untrusted ? "var(--color-ink-2)" : s.base;
  const plate = { "--plate": base } as CSSProperties;
  return (
    <Card plate={base}>
      <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
        <div className={`grid size-[144px] shrink-0 place-items-center print:size-24 ${untrusted ? "" : "rays"}`} style={plate}>
          <Medallion size={84} plate={base} className={untrusted ? "opacity-60" : "pop"}>
            {s.glyph}
          </Medallion>
        </div>
        <div className="min-w-0">
          <Eyebrow>{t(locale, untrusted ? "lender.rec.verdictUntrusted" : "lender.rec.verdict")}</Eyebrow>
          <h2 className={`${untrusted ? "" : "stamp plate-text"} ${DISPLAY} text-[length:min(2.25rem,9vw)] leading-tight [overflow-wrap:anywhere]`} style={plate}>
            {t(locale, `outcome.${v.outcome}`)}
          </h2>
          <p className="mt-1 text-ink-2">{t(locale, `outcome.${v.outcome}.meaning`)}</p>
        </div>
      </div>
      <dl className="mt-4 border-t-[1.5px] border-ink/25 pt-3">
        <dt className="text-sm font-semibold text-ink-2">{t(locale, "lender.rec.declared")}</dt>
        <dd>
          {[
            `${d.karat}K`,
            t(locale, `lender.piece.${d.pieceType}`),
            t(locale, d.hollowPossible ? "lender.rec.hollowYes" : "lender.rec.hollowNo"),
            t(locale, d.hasStones ? "lender.rec.stonesYes" : "lender.rec.stonesNo"),
          ].join(" · ")}
        </dd>
      </dl>
      {payload.huid && (
        <div className="mt-3">
          <HuidPanel huid={payload.huid} locale={locale} />
        </div>
      )}
      {v.reasons.length > 0 && (
        <div className="mt-3">
          <p className="text-sm font-semibold text-ink-2">{t(locale, "lender.rec.reasons")}</p>
          <ul className="mt-1 space-y-1">
            {v.reasons.map((r, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden className="text-ink-2">
                  —
                </span>
                <span>{reasonText(locale, r)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

/** The hallmark HUID with how to check it, and the plain warning that it does not prove purity. */
export function HuidPanel({ huid, locale }: { huid: NonNullable<RecordPayload["huid"]>; locale: Locale }) {
  return (
    <div className="rounded-sm border-2 border-ink bg-sand p-3 text-left">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="mr-auto font-semibold">{t(locale, "x.huid.label")}</span>
        <span className="font-mono text-xl font-bold tracking-[0.12em]">{huid.value}</span>
        {prov(locale, huid.provenance)}
      </div>
      <p className="mt-2">{t(locale, "x.huid.verify", { huid: huid.value })}</p>
      <p className="mt-1 text-ink-2">{t(locale, "x.huid.notProof")}</p>
    </div>
  );
}

/** What a correction changed against the version before it, then its reason (the version's note). */
export function ChangeList({ prev, next, locale }: { prev: RecordPayload; next: RecordPayload; locale: Locale }) {
  const changes = versionChanges(prev, next);
  const val = (c: Change, v: Change["from"]) =>
    v === null
      ? "–"
      : c.field === "karat"
        ? `${v}K`
        : c.field === "pieceType"
          ? t(locale, `lender.piece.${v}`)
          : c.field === "outcome"
            ? t(locale, `outcome.${v}`)
            : c.field === "weightAir" || c.field === "weightWater"
              ? `${num(Number(v), 2)}${NB}g`
              : c.field === "waterTemp"
                ? `${num(Number(v), 1)}${NB}°C`
                : String(v);
  return (
    <ul className="space-y-1">
      {changes.length === 0 && <li className="text-ink-2">{t(locale, "x.change.none")}</li>}
      {changes.map((c) => (
        <li key={c.field} className="flex flex-wrap gap-x-2">
          <span className="font-medium">{t(locale, `x.change.${c.field}`)}:</span>
          <span className="tnum font-semibold">
            {c.field === "valuation" ? t(locale, c.to ? "x.change.added" : "x.change.removed") : `${val(c, c.from)} → ${val(c, c.to)}`}
          </span>
        </li>
      ))}
      {next.note && <li>{t(locale, "x.change.reason", { note: next.note })}</li>}
    </ul>
  );
}

// ── Readings ───────────────────────────────────────────────────────────────

/** One reading: label, value, provenance. A wrapping row, not a table: at 360 px and 200 % text the value drops under its label. */
function Row({ label, at, value, sub, p, locale }: { label: string; at?: string; value: ReactNode; sub?: ReactNode; p: Provenance; locale: Locale }) {
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1 border-t-[1.5px] border-ink/15 py-2 first:border-t-0">
      <dt className="min-w-0 flex-1 basis-[120px] font-medium">
        {label}
        {at && <span className="block text-sm text-ink-2">{fmtDate(at, locale)}</span>}
      </dt>
      <dd className="ml-auto flex flex-col items-end gap-1 text-right sm:flex-row sm:items-start sm:gap-3 print:flex-row print:items-start print:gap-3">
        <span className="tnum font-semibold">
          {value}
          {sub && <span className="block text-sm font-medium text-ink-2">{sub}</span>}
        </span>
        <span className="sm:w-[9.5rem] print:w-[9rem]">{prov(locale, p)}</span>
      </dd>
    </div>
  );
}

// Numbers keep their unit (no-break space) and ranges never split at the dash (word joiners); a long range may still wrap before its unit.
const NB = "\u00a0";
const range = (a: string, b: string) => `${a}\u2060–\u2060${b}`;
const reading = (r: Reading, digits: number, unit: string) => `${num(r.value, digits)}${NB}${unit}`;

export function ReadingsTable({ payload, locale }: { payload: RecordPayload; locale: Locale }) {
  const m = payload.measurement;
  const v = payload.verdict;
  const L = (k: string) => t(locale, `lender.rec.${k}`);
  // Abstain: the probability of "abstain" means nothing; show what the engine weighed instead.
  const u = v.outcome === "abstain" ? v.reasons.find((r) => r.code === "uncertainty_wide")?.params : undefined;
  const simulated = [m.weightAir, m.weightWater, m.waterTempC].some((r) => r.provenance === "simulated") || m.probe?.provenance === "simulated";
  return (
    <Card>
      <SectionTitle>{L("readings")}</SectionTitle>
      {simulated && (
        <p className="mb-3 rounded-sm border-2 border-ink bg-sand p-2">
          <span className="mr-2 font-bold tracking-[0.08em]">
            <span aria-hidden>◇ </span>
            {t(locale, "j.simulated")}
          </span>
          {t(locale, "j.verdict.simulatedNote")}
        </p>
      )}
      <dl>
          <Row label={L("weightAir")} at={m.weightAir.at} value={reading(m.weightAir, 2, "g")} p={m.weightAir.provenance} locale={locale} />
          <Row label={L("weightWater")} at={m.weightWater.at} value={reading(m.weightWater, 2, "g")} p={m.weightWater.provenance} locale={locale} />
          <Row label={L("waterTemp")} value={reading(m.waterTempC, 1, "°C")} p={m.waterTempC.provenance} locale={locale} />
          <Row
            label={L("density")}
            value={`${range(num(v.density.low, 2), num(v.density.high, 2))} g/cm³`}
            sub={t(locale, "lender.rec.densityCentre", { value: num(v.density.value, 3) })}
            p="computed"
            locale={locale}
          />
          <Row
            label={L("karatRange")}
            value={v.outcome === "hollow" ? L("karatHollow") : v.karatRange ? `${range(num(v.karatRange.low, 1), num(v.karatRange.high, 1))}${NB}K` : L("karatNone")}
            p="computed"
            locale={locale}
          />
          {v.outcome !== "abstain" && <Row label={L("probability")} value={`${probText(v.confidence)}${NB}%`} p="computed" locale={locale} />}
          {u && (
            <Row
              label={L("likely")}
              value={t(locale, "lender.rec.likelyValue", {
                lead: t(locale, `outcome.${u.leadingOutcome}`),
                leadPct: probText(Number(u.leadingProbability)),
                next: t(locale, `outcome.${u.runnerUpOutcome}`),
                nextPct: probText(Number(u.runnerUpProbability)),
              })}
              p="computed"
              locale={locale}
            />
          )}
          {m.probe && (
            <>
              <Row label={L("probeSurface")} value={num(m.probe.surfaceIndex, 2)} p={m.probe.provenance} locale={locale} />
              <Row label={L("probeDepth")} value={num(m.probe.depthIndex, 2)} p={m.probe.provenance} locale={locale} />
              <Row label={L("probeFerro")} value={L(m.probe.ferromagnetic ? "ferroYes" : "ferroNo")} p={m.probe.provenance} locale={locale} />
            </>
          )}
          <Row label={L("scaleRes")} value={`${num(m.scaleResolutionG, 2)} g`} p="assumed" locale={locale} />
      </dl>
      <p className="mt-3 text-sm text-ink-2">{t(locale, "lender.rec.engine", { v: v.engineVersion })}</p>
    </Card>
  );
}

export function ValuationTable({ payload, locale }: { payload: RecordPayload; locale: Locale }) {
  const val = payload.valuation;
  if (!val) return null;
  const L = (k: string) => t(locale, `lender.rec.${k}`);
  const inr = (n: number) => `₹${num(n, 0)}`;
  return (
    <Card>
      <SectionTitle>{L("valuation")}</SectionTitle>
      <dl>
          <Row label={L("rate")} at={val.ratePerGram24k.at} value={`${inr(val.ratePerGram24k.value)} /g`} p={val.ratePerGram24k.provenance} locale={locale} />
          <Row label={L("netWeight")} value={`${num(val.netWeightG, 2)} g`} p="computed" locale={locale} />
          <Row label={L("purity")} value={`${range(num(val.purityLow * 100, 1), num(val.purityHigh * 100, 1))}${NB}%`} p="computed" locale={locale} />
          {val.deductions.map((d, i) => (
            <Row key={i} label={d.label} value={`− ${inr(d.amountINR)}`} p="typed" locale={locale} />
          ))}
          <Row label={L("value")} value={`${inr(val.valueLowINR)} –${NB}${inr(val.valueHighINR)}`} p="computed" locale={locale} />
      </dl>
      <p className="mt-3 text-sm text-ink-2">{L("valuationNote")}</p>
    </Card>
  );
}

// ── Photos ─────────────────────────────────────────────────────────────────

export function PhotoFigure({ caption, state, empty }: { caption: string; state?: PhotoState | { status: "ok"; url: string }; empty?: string }) {
  return (
    <figure className="min-w-0">
      <div className="grid aspect-square place-items-center overflow-hidden rounded-sm border-2 border-ink bg-sand text-center text-sm text-ink">
        {state?.status === "ok" ? (
          // eslint-disable-next-line @next/next/no-img-element -- blob: URL of a photo decrypted in the browser
          <img src={state.url} alt={caption} className="size-full object-cover" />
        ) : (
          <span className="p-2">{empty}</span>
        )}
      </div>
      <figcaption className="mt-1 text-sm text-ink-2">{caption}</figcaption>
    </figure>
  );
}

export function PhotoGrid({ payload, photos, hasKey, locale }: { payload: RecordPayload; photos: Record<string, PhotoState>; hasKey: boolean; locale: Locale }) {
  const L = (k: string, p?: Record<string, string | number>) => t(locale, `lender.rec.${k}`, p);
  return (
    <Card>
      <SectionTitle>{L("photos")}</SectionTitle>
      {payload.photos.length === 0 ? (
        <p className="text-ink-2">{L("photosNone")}</p>
      ) : !hasKey ? (
        <p className="flex gap-2 rounded-sm bg-sand p-3">
          <span aria-hidden>🔒︎</span>
          {L("photosPrivate")}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-4">
          {payload.photos.map((p) => {
            const s = photos[p.id];
            const empty = !s ? L("photoLoading") : s.status === "mismatch" ? L("photoBad") : L("photoFailed");
            return <PhotoFigure key={p.id} caption={L(`photoKind.${p.kind}`)} state={s} empty={empty} />;
          })}
        </div>
      )}
    </Card>
  );
}

export const closeupOf = (payload: RecordPayload, photos: Record<string, PhotoState>) => {
  const p = payload.photos.find((x) => x.kind === ("closeup" satisfies PhotoKind));
  return p ? photos[p.id] : undefined;
};

// ── Seal ───────────────────────────────────────────────────────────────────

const SEAL: Record<Seal, { tint: string; plate: string; glyph: string }> = {
  valid: { tint: "var(--color-ok-tint)", plate: "var(--color-ok)", glyph: "✓" },
  tampered: { tint: "var(--color-notgold-tint)", plate: "var(--color-notgold)", glyph: "✕" },
  pending: { tint: "var(--color-sand)", plate: "var(--color-ink-2)", glyph: "◌" },
};

export function SealPanel({ seal, versions, locale }: { seal: Seal; versions: CheckedVersion[]; locale: Locale }) {
  const s = SEAL[seal];
  const L = (k: string, p?: Record<string, string | number>) => t(locale, `lender.rec.${k}`, p);
  const latest = versions[0];
  const all = (f: (v: CheckedVersion) => boolean) => versions.length > 0 && versions.every(f);
  const checks: [string, boolean | null, string][] = [
    [L("check.device"), all((v) => v.device), all((v) => v.device) ? L("check.ok") : L("check.fail")],
    [
      L("check.server"),
      latest?.server ?? null,
      latest?.server === null || !latest
        ? L("check.none")
        : latest.server
          ? `${L("check.ok")}${latest.record.serverSignedAt ? ` · ${fmtDate(latest.record.serverSignedAt, locale)}` : ""}`
          : L("check.fail"),
    ],
    [L("check.chain"), all((v) => v.chain), `${all((v) => v.chain) ? L("check.intact") : L("check.broken")} · ${L("versionsCount", { n: versions.length })}`],
  ];
  return (
    <Card tint={s.tint} plate={s.plate}>
      <div role="status" className="flex flex-wrap items-start gap-3">
        <span aria-hidden className="grid size-[44px] shrink-0 place-items-center rounded-full border-[2.5px] border-ink bg-cream text-[22px] font-bold">
          {s.glyph}
        </span>
        <div className="min-w-0 flex-1 basis-[180px]">
          <h2 className="text-[1.375rem] leading-tight font-bold">{L(`seal.${seal}`)}</h2>
          <p className="mt-1">{L(`seal.${seal}.body`)}</p>
        </div>
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-2 border-t-[1.5px] border-ink/25 pt-3 sm:grid-cols-3">
        {checks.map(([label, ok, text]) => (
          <div key={label}>
            <dt className="text-sm font-semibold text-ink-2">{label}</dt>
            <dd className="font-semibold">
              <span aria-hidden>{ok === null ? "◌ " : ok ? "✓ " : "✕ "}</span>
              {text}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
