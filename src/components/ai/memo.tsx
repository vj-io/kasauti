"use client";
// Lender appraisal memo screen. The appraiser types the day's 24K rate, the loan asked for and any
// deduction; the server computes every number (src/lib/lyzr/memo.ts) and policy-qa writes the
// wording. Offline, the same code runs on the phone with the standard wording, and nothing is saved.
import { useId, useState } from "react";
import { Card } from "@/components/ui";
import { num } from "@/lib/i18n";
import { computeMemo, memoFindings, RBI_LTV, templateMemo, type MemoNarrative, type MemoNumbers } from "@/lib/lyzr/memo";
import { ai } from "@/lib/lyzr/strings";
import type { Locale, RecordPayload } from "@/lib/types";
import { postJson, type LenderSession } from "./session";

type Memo = { numbers: MemoNumbers; narrative: MemoNarrative; source: "lyzr" | "template" | "offline"; saved: boolean };

const inr = (v: number) => `₹${v.toLocaleString("en-IN")}`;
const range = (r: { low: number; high: number }, f: (v: number) => string) => (r.low === r.high ? f(r.low) : `${f(r.low)} – ${f(r.high)}`);

export function AppraisalMemo(props: {
  payload: RecordPayload;
  session: LenderSession;
  locale: Locale;
  pledgeEventId?: string;
  registryMatch: boolean;
  tampered: boolean;
  onClose: () => void;
}) {
  const { payload, session, locale } = props;
  const [rate, setRate] = useState("");
  const [loan, setLoan] = useState("");
  const [deduct, setDeduct] = useState("0");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [memo, setMemo] = useState<Memo | null>(null);
  const id = useId();
  const L = (k: string, p?: Record<string, string | number>) => ai(locale, k, p);

  async function make() {
    const input = { rateINRPerG24k: Number(rate), loanINR: Number(loan), deductionsG: Number(deduct || 0) };
    if (!(input.rateINRPerG24k > 0 && input.loanINR > 0 && input.deductionsG >= 0)) return setError(L("memo.invalid"));
    setError(null);
    setBusy(true);
    try {
      setMemo(await postJson<Memo>("/api/ai/memo", session.token, { recordId: payload.recordId, ...input, pledgeEventId: props.pledgeEventId, locale }));
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status && status < 500) setError((e as Error).message);
      else {
        // Offline or server down: the same deterministic code, on the phone, with the standard wording.
        try {
          const numbers = computeMemo({ payload, ...input });
          setMemo({ numbers, narrative: templateMemo(locale, numbers, memoFindings(payload, { registryMatch: props.registryMatch, tampered: props.tampered })), source: "offline", saved: false });
        } catch (err) {
          setError((err as Error).message);
        }
      }
    }
    setBusy(false);
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div className="print:hidden">
        <button type="button" onClick={props.onClose} className="mb-2 inline-flex min-h-12 items-center gap-2 rounded-sm px-1 font-semibold">
          <span aria-hidden>←</span>
          {L("memo.close")}
        </button>
      </div>
      <header>
        <h1 className="font-display text-[1.75rem] leading-tight [&:lang(hi)]:font-sans [&:lang(hi)]:font-bold [&:lang(kn)]:font-sans [&:lang(kn)]:font-bold">{L("memo.title")}</h1>
        <p className="mt-1 text-ink-2">{L("memo.sub")}</p>
        <p className="mt-1 font-mono text-sm text-ink-2">
          {payload.recordId} · v{payload.version}
        </p>
      </header>

      {!memo && (
        <Card>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              make();
            }}
          >
            {(
              [
                ["rate", L("memo.rate"), rate, setRate, "1"],
                ["loan", L("memo.loan"), loan, setLoan, "1"],
                ["deduct", L("memo.deduct"), deduct, setDeduct, "0.01"],
              ] as const
            ).map(([k, label, value, set, step]) => (
              <label key={k} htmlFor={`${id}-${k}`} className="grid gap-1 font-semibold">
                {label}
                <input id={`${id}-${k}`} type="number" inputMode="decimal" min="0" step={step} value={value} onChange={(e) => set(e.target.value)} className="tnum min-h-12 rounded-md border-2 border-ink bg-cream px-3 text-lg" />
              </label>
            ))}
            {error && (
              <p role="alert" className="rounded-sm border-2 border-ink bg-notgold-tint p-3 font-semibold">
                {error}
              </p>
            )}
            <button type="submit" className="btn w-full" disabled={busy}>
              {busy ? L("memo.making") : L("memo.make")}
            </button>
          </form>
        </Card>
      )}

      {memo && <MemoView memo={memo} locale={locale} />}
    </div>
  );
}

function MemoView({ memo, locale }: { memo: Memo; locale: Locale }) {
  const n = memo.numbers;
  const L = (k: string, p?: Record<string, string | number>) => ai(locale, k, p);
  const rows: [string, string][] = [
    [L("memo.net"), `${num(n.netWeightG, 2)} g`],
    [L("memo.purity"), n.purityPct ? range(n.purityPct, (v) => `${num(v, 2)}%`) : L("memo.noValue")],
    [`${L("memo.value")} (${inr(n.rateINRPerG24k)}/g)`, n.valueINR ? range(n.valueINR, inr) : L("memo.noValue")],
    [L("memo.ltv"), `${n.ltvPct}% · ${n.ltvBandUpToINR ? L("memo.ltv.band", { upTo: n.ltvBandUpToINR.toLocaleString("en-IN") }) : L("memo.ltv.top")}`],
    [L("memo.maxLoan"), n.maxLoanINR ? range(n.maxLoanINR, inr) : L("memo.noValue")],
    [L("memo.loan"), inr(n.loanINR)],
  ];
  const tone = n.loanVsMax === "within" ? "bg-ok-tint" : n.loanVsMax === "partly" ? "bg-abstain-tint" : "bg-notgold-tint";
  return (
    <>
      <Card>
        <p className={`rounded-sm border-2 border-ink p-3 text-lg font-semibold ${tone}`}>{memo.narrative.summary}</p>
        <h2 className="mt-4 font-bold" data-ai="memo-numbers">
          {L("memo.numbers")}
        </h2>
        <dl className="mt-1 divide-y-[1.5px] divide-ink/15">
          {rows.map(([k, v]) => (
            <div key={k} className="flex flex-wrap justify-between gap-x-4 py-2">
              <dt className="font-medium">{k}</dt>
              <dd className="tnum font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-sm text-ink-2">
          {RBI_LTV.source}:{" "}
          <a href={RBI_LTV.url} target="_blank" rel="noreferrer" className="underline underline-offset-4 [overflow-wrap:anywhere]">
            {RBI_LTV.url}
          </a>
        </p>
      </Card>
      <Card>
        <h2 className="font-bold">{L("memo.rules")}</h2>
        <ol className="mt-2 list-decimal space-y-2 pl-6">
          {memo.narrative.rules.map((r, i) => (
            <li key={i}>
              {r.text}{" "}
              <a href={/^https?:/.test(r.citation) ? r.citation : undefined} target="_blank" rel="noreferrer" className="text-sm text-ink-2 underline underline-offset-4 [overflow-wrap:anywhere]">
                {r.citation}
              </a>
            </li>
          ))}
        </ol>
        <h2 className="mt-4 font-bold">{L("memo.checks")}</h2>
        <ul className="mt-2 space-y-2">
          {memo.narrative.checks.map((c, i) => (
            <li key={i} className="flex gap-2">
              <span aria-hidden className="font-bold">
                ☐
              </span>
              <span>{c}</span>
            </li>
          ))}
        </ul>
        <h2 className="mt-4 font-bold" data-ai="memo-flags">
          {L("memo.flags")}
        </h2>
        {memo.narrative.redFlags.length ? (
          <ul className="mt-2 space-y-2">
            {memo.narrative.redFlags.map((f, i) => (
              <li key={i} className="flex gap-2 rounded-sm border-2 border-ink bg-notgold-tint p-2 font-semibold">
                <span aria-hidden>⚑</span>
                <span>{f}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1">{L("memo.noFlags")}</p>
        )}
      </Card>
      <p className="text-sm text-ink-2">
        {memo.source === "offline" ? L("memo.offline") : `${L(`memo.source.${memo.source}`)} ${memo.saved ? L("memo.saved") : L("memo.notSaved")}`}
      </p>
      <button type="button" className="btn btn-secondary w-full print:hidden" onClick={() => print()}>
        {L("memo.print")}
      </button>
    </>
  );
}
