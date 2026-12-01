"use client";
import Link from "next/link";
import { useState } from "react";
import { Card, StepHeader } from "@/components/ui";
import { num } from "@/lib/i18n";
import type { CheckEvent, Fingerprint, Locale, MatchResult, RecordPayload } from "@/lib/types";
import { Chip, closeupOf, fmtDate, PhotoFigure, ReadingsTable, SealPanel, shortId, VerdictBlock } from "@/components/record/parts";
import { usePhotos, useRecord } from "@/components/record/use-record";
import { api, CloseupCapture, errText, LenderPage, logCheck, Notice, RecordPicker, rememberKey, useStepFocus, type Capture, type Session } from "./common";
import { fingerprintClient, t } from "./deps";
import { pledgeOutcome, type CandidateMatch, type PledgeOutcome } from "./logic";
import { AskAboutPiece } from "@/components/ai/ask-piece";
import { AppraisalMemo } from "@/components/ai/memo";
import { ai } from "@/lib/lyzr/strings";

type Pick = { id: string; key?: string };
/** From /api/registry/candidates: a consented record, or another lender's active pledge (recordId may be null). */
type Candidate = { source?: "record" | "pledge"; pledgeId?: string; recordId: string | null; version: number | null; orgName: string; orgKind: "jeweller" | "lender"; createdAt: string; fingerprint: Fingerprint };
/** Pledge registry write: done, or why not (an error message otherwise). */
type Registry = "registered" | "noConsent" | "notOnFlag" | "notOnUncertain" | { error: string };
type Result = { outcome: PledgeOutcome; self: MatchResult | null; compared: number; logged: true | "queued" | string; registry: Registry; eventId: string };

export function Pledge() {
  return <LenderPage>{(s, locale) => <PledgeFlow session={s} locale={locale} />}</LenderPage>;
}

function PledgeFlow({ session, locale }: { session: Session; locale: Locale }) {
  const [pick, setPick] = useState<Pick | null>(null);
  useStepFocus(pick);
  if (pick) return <PledgeRecord key={pick.id} pick={pick} session={session} locale={locale} onRestart={() => setPick(null)} />;
  return (
    <div className="max-w-xl">
      <StepHeader step={1} of={3} title={t(locale, "lender.pledge.step1")} ofLabel={t(locale, "lender.stepOf")} />
      <div className="wipe mt-5">
        <RecordPicker
          locale={locale}
          onPick={(p) => {
            rememberKey(p.id, p.key);
            setPick(p);
          }}
        />
      </div>
    </div>
  );
}

export function BackButton({ locale, onClick }: { locale: Locale; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mb-4 inline-flex min-h-12 items-center gap-2 rounded-sm px-1 font-semibold print:hidden">
      <span aria-hidden>←</span>
      {t(locale, "lender.back")}
    </button>
  );
}

function PledgeRecord({ pick, session, locale, onRestart }: { pick: Pick; session: Session; locale: Locale; onRestart: () => void }) {
  const { state, retry } = useRecord(pick.id);
  const [step, setStep] = useState<2 | 3>(2);
  const [capture, setCapture] = useState<Capture | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [consent, setConsent] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);
  useStepFocus(`${step}${result ? "r" : ""}${memoOpen ? "m" : ""}`);
  const latest = state.status === "ready" ? (state.versions[0]?.record.payload ?? null) : null;
  const photos = usePhotos(latest, pick.key ?? null);
  const L = (k: string, p?: Record<string, string | number>) => t(locale, `lender.pledge.${k}`, p);

  async function check(payload: RecordPayload, cap: Capture) {
    setBusy(true);
    setError(null);
    try {
      const fp = await fingerprintClient.extract(cap.blob);
      const self = payload.fingerprint ? await fingerprintClient.match(fp, payload.fingerprint) : null;
      const res = await api<Candidate[] | { candidates: Candidate[] }>("/api/registry/candidates", session.token, {
        weightG: payload.measurement.weightAir.value,
        pieceType: payload.declaration.pieceType,
        excludeRecordId: payload.recordId,
      });
      const cands = Array.isArray(res) ? res : res.candidates;
      const matched: CandidateMatch[] = await Promise.all(
        cands.map(async (c) => ({ ...c, recordId: c.recordId ?? c.pledgeId ?? "", match: await fingerprintClient.match(fp, c.fingerprint) })),
      );
      const outcome = pledgeOutcome(self, matched);
      const event: CheckEvent = {
        id: crypto.randomUUID(),
        orgId: session.operator.orgId,
        kind: "pledge",
        recordId: payload.recordId,
        pieceWeightG: payload.measurement.weightAir.value,
        result: outcome.result,
        detail: {
          outcome: outcome.kind,
          recordVersion: payload.version,
          selfMatch: self,
          compared: matched.length,
          ...(outcome.kind === "flag" && { flaggedRecordId: outcome.hit.recordId, flaggedOrg: outcome.hit.orgName, flagScore: outcome.hit.match.score, flaggedSource: outcome.hit.source ?? "record" }),
          branch: session.operator.branch,
        },
        createdAt: new Date().toISOString(),
      };
      const logged = await logCheck(event);
      // Only a clean check is registered, and only with the customer's consent.
      let registry: Registry = outcome.result === "flag" ? "notOnFlag" : outcome.kind === "uncertain" ? "notOnUncertain" : consent ? "registered" : "noConsent";
      if (registry === "registered")
        await api("/api/registry/pledge", session.token, {
          recordId: payload.recordId,
          weightG: payload.measurement.weightAir.value,
          pieceType: payload.declaration.pieceType,
          fingerprint: fp,
          consent: true,
        }).catch((e) => (registry = { error: errText(e) }));
      setResult({ outcome, self, compared: matched.length, logged, registry, eventId: event.id });
    } catch (e) {
      setError(t(locale, "lender.error.check", { error: errText(e) }));
    }
    setBusy(false);
  }

  if (state.status !== "ready" || !latest)
    return (
      <div className="max-w-xl">
        <BackButton locale={locale} onClick={onRestart} />
        {state.status === "loading" && <p aria-live="polite">{t(locale, "lender.rec.checking")}</p>}
        {state.status === "missing" && <Notice tone="bad">{t(locale, "lender.rec.notFound")}</Notice>}
        {state.status === "error" && (
          <div className="space-y-3">
            <Notice tone="bad">{t(locale, "lender.error.load", { error: state.error })}</Notice>
            <button type="button" className="btn" onClick={retry}>
              {t(locale, "lender.retry")}
            </button>
          </div>
        )}
      </div>
    );

  if (result && memoOpen)
    return (
      <AppraisalMemo
        payload={latest}
        session={session}
        locale={locale}
        pledgeEventId={result.logged === true ? result.eventId : undefined}
        registryMatch={result.outcome.kind === "flag"}
        tampered={state.seal === "tampered"}
        onClose={() => setMemoOpen(false)}
      />
    );

  if (result)
    return (
      <div className="max-w-2xl space-y-5">
        <PledgeResultView result={result} capture={capture!} payload={latest} recordPhoto={closeupOf(latest, photos)} hasKey={!!pick.key} locale={locale} onRestart={onRestart} onRetake={() => { setResult(null); setCapture(null); }} />
        <button type="button" className="btn w-full" onClick={() => setMemoOpen(true)}>
          <span aria-hidden>▤</span>
          {ai(locale, "memo.button")}
        </button>
        <AskAboutPiece recordId={latest.recordId} session={session} locale={locale} />
      </div>
    );

  if (step === 2)
    return (
      <div>
        <BackButton locale={locale} onClick={onRestart} />
        <StepHeader step={2} of={3} title={L("step2")} ofLabel={t(locale, "lender.stepOf")} />
        <div className="wipe mt-5 space-y-5">
          <SealPanel seal={state.seal} versions={state.versions} locale={locale} />
          <div className="grid gap-5 md:grid-cols-2">
            <VerdictBlock payload={latest} locale={locale} untrusted={state.seal === "tampered"} />
            <ReadingsTable payload={latest} locale={locale} />
          </div>
          <AskAboutPiece recordId={latest.recordId} session={session} locale={locale} />
          <p>
            <Link className="font-semibold underline underline-offset-4" href={`/r/${encodeURIComponent(pick.id)}${pick.key ? `#k=${pick.key}` : ""}`} target="_blank">
              {L("openFull")}
            </Link>
          </p>
          {state.seal === "tampered" ? (
            <Notice tone="bad">{L("tamperedStop")}</Notice>
          ) : (
            <button type="button" className="btn w-full sm:w-auto" onClick={() => setStep(3)}>
              {L("continue")}
            </button>
          )}
        </div>
      </div>
    );

  return (
    <div className="max-w-xl">
      <BackButton locale={locale} onClick={() => setStep(2)} />
      <StepHeader step={3} of={3} title={L("step3")} ofLabel={t(locale, "lender.stepOf")} />
      <div className="wipe mt-5 space-y-4">
        {!latest.fingerprint && <Notice>{L("noFingerprint")}</Notice>}
        <CloseupCapture locale={locale} value={capture} onChange={setCapture} />
        <label className="flex min-h-12 cursor-pointer items-start gap-3">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-6 w-6 shrink-0 accent-[var(--color-ink)]" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="font-semibold">{t(locale, "x.pledge.consent")}</span>
            <span className="block text-ink-2">{t(locale, "x.pledge.consentHint")}</span>
          </span>
        </label>
        {error && <Notice tone="bad">{error}</Notice>}
        {capture &&
          (busy ? (
            <p aria-live="polite" className="font-semibold">
              {L("checking")}
            </p>
          ) : (
            <button type="button" className="btn w-full" onClick={() => check(latest, capture)}>
              {L("check")}
            </button>
          ))}
      </div>
    </div>
  );
}

const RESULT_LOOK: Record<PledgeOutcome["kind"], { tint: string; plate: string; glyph: string }> = {
  flag: { tint: "var(--color-notgold-tint)", plate: "var(--color-notgold)", glyph: "⚑" },
  mismatch: { tint: "var(--color-notgold-tint)", plate: "var(--color-notgold)", glyph: "✕" },
  match: { tint: "var(--color-ok-tint)", plate: "var(--color-ok)", glyph: "✓" },
  new: { tint: "var(--color-ok-tint)", plate: "var(--color-ok)", glyph: "+" },
  known: { tint: "var(--color-ok-tint)", plate: "var(--color-ok)", glyph: "◉" },
  uncertain: { tint: "var(--color-abstain-tint)", plate: "var(--color-abstain)", glyph: "?" },
};

function PledgeResultView({
  result,
  capture,
  payload,
  recordPhoto,
  hasKey,
  locale,
  onRestart,
  onRetake,
}: {
  result: Result;
  capture: Capture;
  payload: RecordPayload;
  recordPhoto: ReturnType<typeof closeupOf>;
  hasKey: boolean;
  locale: Locale;
  onRestart: () => void;
  onRetake: () => void;
}) {
  const o = result.outcome;
  const look = RESULT_LOOK[o.kind];
  const L = (k: string, p?: Record<string, string | number>) => t(locale, `lender.pledge.${k}`, p);
  const score = (s: number) => num(s, 2);
  const pledged = o.kind === "flag" && o.hit.source === "pledge";
  const title = pledged
    ? t(locale, "x.pledge.flagPledged", { org: o.hit.orgName, date: fmtDate(o.hit.createdAt, locale, false) })
    : o.kind === "flag" || o.kind === "known"
      ? L(`result.${o.kind}`, { org: o.hit.orgName, date: fmtDate(o.hit.createdAt, locale, false) })
      : L(`result.${o.kind}`);
  const body = pledged
    ? t(locale, "x.pledge.flagPledged.body", { org: o.hit.orgName, score: score(o.hit.match.score) })
    : o.kind === "flag" || o.kind === "known"
      ? L(`result.${o.kind}.body`, { score: score(o.hit.match.score) })
      : o.kind === "mismatch" || o.kind === "match"
        ? L(`result.${o.kind}.body`, { score: score(o.score) })
        : L(`result.${o.kind}.body`);
  const recordEmpty = !hasKey ? t(locale, "lender.rec.photosPrivate") : !payload.photos.some((p) => p.kind === "closeup") ? L("noCloseup") : t(locale, "lender.rec.photoLoading");
  return (
    <div className="max-w-2xl space-y-5">
      <Card tint={look.tint} plate={look.plate}>
        <div role="status" className="flex items-start gap-3">
          <span aria-hidden className="grid size-[48px] shrink-0 place-items-center rounded-full border-[2.5px] border-ink bg-cream text-[24px] font-bold">
            {look.glyph}
          </span>
          <div className="min-w-0">
            <h1 className="text-[1.5rem] leading-tight font-bold break-words">{title}</h1>
            <p className="mt-1">{body}</p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <PhotoFigure caption={t(locale, "lender.capture.yours")} state={{ status: "ok", url: capture.url }} />
        {o.kind === "flag" || o.kind === "known" ? (
          <PhotoFigure caption={L("otherPhoto", { org: o.hit.orgName })} empty={L("otherPrivate")} />
        ) : (
          <PhotoFigure caption={L("recordPhoto")} state={recordPhoto} empty={recordEmpty} />
        )}
      </div>

      <Card>
        <dl className="divide-y-[1.5px] divide-ink/15">
          <div className="flex flex-wrap justify-between gap-x-4 py-2">
            <dt className="font-medium">{L("detail.record")}</dt>
            <dd className="tnum font-mono">{shortId(payload.recordId)}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4 py-2">
            <dt className="font-medium">{L("detail.self")}</dt>
            <dd className="tnum font-semibold">{result.self ? t(locale, `lender.release.match.${result.self.decision}`, { score: score(result.self.score) }) : t(locale, "lender.release.match.none")}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4 py-2">
            <dt className="font-medium">{L("detail.registry")}</dt>
            <dd className="tnum font-semibold">{L("detail.compared", { n: result.compared })}</dd>
          </div>
          {o.kind === "flag" && (
            <div className="flex flex-wrap justify-between gap-x-4 py-2">
              <dt className="font-medium">{L("detail.flagged")}</dt>
              <dd className="tnum font-mono">
                {shortId(o.hit.recordId)} · {score(o.hit.match.score)}
              </dd>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-4 py-2">
            <dt className="font-medium">{t(locale, "x.pledge.registry")}</dt>
            <dd className="font-semibold">
              {typeof result.registry === "string" ? t(locale, `x.pledge.${result.registry}`) : t(locale, "x.pledge.failed", { error: result.registry.error })}
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 py-2">
            <dt className="font-medium">{L("detail.log")}</dt>
            <dd>
              {result.logged === true ? (
                <Chip tone="neutral" glyph="✓">
                  {L("logged")}
                </Chip>
              ) : result.logged === "queued" ? (
                <span className="font-semibold">{L("queued")}</span>
              ) : (
                <span className="font-semibold">{L("logFailed", { error: result.logged })}</span>
              )}
            </dd>
          </div>
        </dl>
      </Card>

      <div className="flex flex-col gap-3 sm:flex-row">
        {(o.kind === "uncertain" || o.kind === "mismatch") && (
          <button type="button" className="btn" onClick={onRetake}>
            {L("retake")}
          </button>
        )}
        <button type="button" className={`btn ${o.kind === "uncertain" || o.kind === "mismatch" ? "btn-secondary" : ""}`} onClick={onRestart}>
          {L("again")}
        </button>
      </div>
    </div>
  );
}
