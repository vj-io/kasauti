"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui";
import { num } from "@/lib/i18n";
import type { CheckEvent, Locale, Outcome } from "@/lib/types";
import { Chip, fmtShort, OutcomeChip, shortId, type Tone } from "@/components/record/parts";
import { api, errText, LenderPage, Notice, PageTitle, type Session } from "./common";
import { t } from "./deps";

/** Assumed GET /api/dashboard shape (W3 owns it): per-branch aggregates + the last 20 events. */
export interface BranchRow {
  branch: string;
  tests: number;
  outcomes: Partial<Record<Outcome, number>>;
  abstentions: number;
  pledgeFlags: number;
  releaseFailures: number;
}
export interface DashboardData {
  branches: BranchRow[];
  events: CheckEvent[];
}
type Brief = { brief: string; flags?: string[]; source?: "lyzr" | "template" };

const OUTCOME_COLS: Outcome[] = ["consistent", "plated", "hollow", "not_gold"];

export function Dashboard() {
  return <LenderPage>{(s, locale) => <DashboardBody session={s} locale={locale} />}</LenderPage>;
}

function DashboardBody({ session, locale }: { session: Session; locale: Locale }) {
  const [data, setData] = useState<DashboardData | string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    api<DashboardData>("/api/dashboard", session.token).then(
      (d) => setData({ branches: d.branches ?? [], events: d.events ?? [] }),
      (e) => setData(errText(e)),
    );
  }, [session.token, attempt]);
  const L = (k: string, p?: Record<string, string | number>) => t(locale, `lender.dash.${k}`, p);

  return (
    <div className="space-y-6">
      <PageTitle title={L("title")} sub={session.operator.orgName} />
      {data === null && <p aria-live="polite">{t(locale, "lender.loading")}</p>}
      {typeof data === "string" && (
        <div className="space-y-3">
          <Notice tone="bad">{t(locale, "lender.error.load", { error: data })}</Notice>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setData(null);
              setAttempt((n) => n + 1);
            }}
          >
            {t(locale, "lender.retry")}
          </button>
        </div>
      )}
      {data && typeof data === "object" && (
        <>
          <BranchTable rows={data.branches} locale={locale} />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <EventsTable events={data.events} locale={locale} />
            <RiskBrief rows={data.branches} session={session} locale={locale} />
          </div>
        </>
      )}
    </div>
  );
}

// Below md the table re-flows into one block per branch; each cell carries its column name.
const cellLabel = "max-md:flex max-md:items-center max-md:justify-between max-md:gap-4 max-md:py-1 max-md:before:font-medium max-md:before:text-ink-2 max-md:before:content-[attr(data-label)]";

function Count({ n, tone, glyph }: { n: number; tone?: Tone; glyph?: string }) {
  return tone && n > 0 ? (
    <Chip tone={tone} glyph={glyph ?? "!"}>
      <span className="tnum">{n}</span>
    </Chip>
  ) : (
    <span className="tnum">{n}</span>
  );
}

function BranchTable({ rows, locale }: { rows: BranchRow[]; locale: Locale }) {
  const L = (k: string) => t(locale, `lender.dash.${k}`);
  const total: BranchRow = rows.reduce<BranchRow>(
    (a, r) => ({
      branch: L("total"),
      tests: a.tests + r.tests,
      outcomes: Object.fromEntries(OUTCOME_COLS.map((o) => [o, (a.outcomes[o] ?? 0) + (r.outcomes?.[o] ?? 0)])),
      abstentions: a.abstentions + r.abstentions,
      pledgeFlags: a.pledgeFlags + r.pledgeFlags,
      releaseFailures: a.releaseFailures + r.releaseFailures,
    }),
    { branch: L("total"), tests: 0, outcomes: {}, abstentions: 0, pledgeFlags: 0, releaseFailures: 0 },
  );
  const head = [L("col.tests"), ...OUTCOME_COLS.map((o) => t(locale, `lender.outcome.short.${o}`)), L("col.abstain"), L("col.flags"), L("col.releaseFail")];
  const line = (r: BranchRow, foot = false) => {
    const cells = [
      <Count key="t" n={r.tests} />,
      ...OUTCOME_COLS.map((o) => <Count key={o} n={r.outcomes?.[o] ?? 0} />),
      <Count key="a" n={r.abstentions} />,
      <Count key="f" n={r.pledgeFlags} tone="not_gold" glyph="⚑" />,
      <Count key="r" n={r.releaseFailures} tone="not_gold" glyph="✕" />,
    ];
    return (
      <tr key={r.branch} className={`border-t-[1.5px] border-ink/15 max-md:grid max-md:grid-cols-2 max-md:gap-x-6 max-md:py-2 ${foot ? "border-t-[2.5px] border-ink font-bold" : ""}`}>
        <th scope="row" className="py-2 pr-3 text-left font-semibold max-md:col-span-2 max-md:text-lg">
          {r.branch}
        </th>
        {cells.map((c, i) => (
          <td key={i} data-label={head[i]} className={`tnum py-2 text-right md:px-2 ${cellLabel} ${i >= cells.length - 2 ? "max-md:col-span-2" : ""}`}>
            {c}
          </td>
        ))}
      </tr>
    );
  };
  return (
    <Card>
      <h2 className="mb-1 text-xl font-bold">{L("branches")}</h2>
      {rows.length === 0 ? (
        <p className="text-ink-2">{L("empty")}</p>
      ) : (
        <table className="w-full border-collapse max-md:block">
          <thead className="max-md:sr-only">
            <tr className="align-bottom text-sm text-ink-2">
              <th scope="col" className="py-2 pr-3 text-left font-semibold">
                {L("col.branch")}
              </th>
              {head.map((h, i) => (
                <th key={i} scope="col" className="px-2 py-2 text-right font-semibold">
                  {i >= 1 && i <= 5 ? (
                    <span className="inline-flex items-center gap-1">
                      <span aria-hidden>{i === 5 ? "?" : ["✓", "◐", "◯", "✕"][i - 1]}</span>
                      {h}
                    </span>
                  ) : (
                    h
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="max-md:block">{rows.map((r) => line(r))}</tbody>
          {rows.length > 1 && <tfoot className="max-md:block">{line(total, true)}</tfoot>}
        </table>
      )}
    </Card>
  );
}

function ResultChip({ e, locale }: { e: CheckEvent; locale: Locale }) {
  const r = e.result;
  if (r === "consistent" || r === "plated" || r === "hollow" || r === "not_gold" || r === "abstain") return <OutcomeChip outcome={r} locale={locale} />;
  const look: Record<string, [Tone, string]> = { pass: ["consistent", "✓"], fail: ["not_gold", "✕"], flag: ["not_gold", "⚑"], uncertain: ["abstain", "?"] };
  const [tone, glyph] = look[r] ?? ["neutral", "·"];
  return (
    <Chip tone={tone} glyph={glyph}>
      {t(locale, `lender.result.${r}`)}
    </Chip>
  );
}

function EventsTable({ events, locale }: { events: CheckEvent[]; locale: Locale }) {
  const L = (k: string) => t(locale, `lender.dash.${k}`);
  return (
    <Card>
      <h2 className="mb-1 text-xl font-bold">{L("events")}</h2>
      {events.length === 0 ? (
        <p className="text-ink-2">{L("eventsEmpty")}</p>
      ) : (
        <table className="w-full border-collapse max-md:block">
          <thead className="max-md:sr-only">
            <tr className="text-left text-sm text-ink-2">
              <th scope="col" className="py-2 pr-3 font-semibold">
                {L("ev.time")}
              </th>
              <th scope="col" className="py-2 pr-3 font-semibold">
                {L("ev.kind")}
              </th>
              <th scope="col" className="py-2 pr-3 font-semibold">
                {L("ev.record")}
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">
                {L("ev.weight")}
              </th>
              <th scope="col" className="py-2 text-right font-semibold">
                {L("ev.result")}
              </th>
            </tr>
          </thead>
          <tbody className="max-md:block">
            {events.map((e) => (
              <tr key={e.id} className="border-t-[1.5px] border-ink/15 max-md:grid max-md:grid-cols-[1fr_auto] max-md:gap-x-3 max-md:py-2">
                <td className="py-2 pr-3 whitespace-nowrap text-ink-2 max-md:col-span-2 max-md:py-0 max-md:text-sm">{fmtShort(e.createdAt, locale)}</td>
                <td className="py-2 pr-3 font-semibold max-md:py-0">{t(locale, `lender.kind.${e.kind}`)}</td>
                <td className="tnum py-2 pr-3 font-mono max-md:row-start-3 max-md:py-0">
                  {e.recordId ? (
                    <Link className="underline underline-offset-4" href={`/r/${encodeURIComponent(e.recordId)}`}>
                      {shortId(e.recordId)}
                    </Link>
                  ) : (
                    "–"
                  )}
                </td>
                <td className="tnum py-2 pr-3 text-right max-md:row-start-3 max-md:py-0">{e.pieceWeightG !== undefined ? `${num(e.pieceWeightG, 2)}\u00a0g` : "–"}</td>
                <td className="py-2 text-right max-md:col-start-2 max-md:row-start-2 max-md:py-0">
                  <ResultChip e={e} locale={locale} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function RiskBrief({ rows, session, locale }: { rows: BranchRow[]; session: Session; locale: Locale }) {
  const [brief, setBrief] = useState<Brief | string | null>(null);
  const [busy, setBusy] = useState(false);
  const L = (k: string, p?: Record<string, string | number>) => t(locale, `lender.dash.brief.${k}`, p);
  async function write() {
    setBusy(true);
    try {
      setBrief(await api<Brief>("/api/ai/risk-brief", session.token, { aggregates: { org: session.operator.orgName, branches: rows } }));
    } catch (e) {
      setBrief(errText(e));
    }
    setBusy(false);
  }
  return (
    <Card>
      <h2 className="mb-2 text-xl font-bold">{L("title")}</h2>
      {brief && typeof brief === "object" ? (
        <div className="space-y-3">
          <p className="rounded-sm border-[1.5px] border-ink bg-sand px-3 py-2 text-sm font-semibold">
            <span aria-hidden>◇ </span>
            {brief.source === "template" ? L("template") : L("ai")}
          </p>
          <p className="whitespace-pre-line">{brief.brief}</p>
          {brief.flags && brief.flags.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-ink-2">{L("flags")}</p>
              <ul className="mt-1 space-y-1">
                {brief.flags.map((f, i) => (
                  <li key={i} className="flex gap-2">
                    <span aria-hidden>⚑</span>
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <p className="text-ink-2">{rows.length === 0 ? L("needsData") : L("intro")}</p>
      )}
      {typeof brief === "string" && (
        <div className="mt-3">
          <Notice tone="bad">{L("failed", { error: brief })}</Notice>
        </div>
      )}
      <div className="mt-4">
        {busy ? (
          <p aria-live="polite" className="font-semibold">
            {L("writing")}
          </p>
        ) : (
          <button type="button" className="btn btn-secondary w-full" disabled={rows.length === 0} onClick={write}>
            {brief && typeof brief === "object" ? L("again") : L("action")}
          </button>
        )}
      </div>
    </Card>
  );
}
