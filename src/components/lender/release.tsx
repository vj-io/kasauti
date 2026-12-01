"use client";
import { useEffect, useId, useState } from "react";
import { Card, StepHeader } from "@/components/ui";
import { num } from "@/lib/i18n";
import type { CheckEvent, Locale, MatchResult, RecordPayload } from "@/lib/types";
import { Chip, closeupOf, fmtDate, OutcomeChip, PhotoFigure, SealPanel, shortId } from "@/components/record/parts";
import { usePhotos, useRecord } from "@/components/record/use-record";
import { api, CloseupCapture, errText, LenderPage, logCheck, Notice, recallKey, RecordPicker, rememberKey, useStepFocus, type Capture, type Session } from "./common";
import { fingerprintClient, t } from "./deps";
import { releaseOutcome, weightCheck, type ReleaseProblem, type WeightCheck } from "./logic";
import { BackButton } from "./pledge";
import type { DashboardData } from "./dashboard";

type Pick = { id: string; key?: string };
/** Pledge registry after a passed release: released, nothing was registered, or the error. null when the release failed. */
type Registry = "released" | "none" | { error: string } | null;
type Result = { pass: boolean; problems: ReleaseProblem[]; match: MatchResult | null; weight: WeightCheck; logged: true | "queued" | string; registry: Registry };

export function Release() {
  return <LenderPage>{(s, locale) => <ReleaseFlow session={s} locale={locale} />}</LenderPage>;
}

function ReleaseFlow({ session, locale }: { session: Session; locale: Locale }) {
  const [pick, setPick] = useState<Pick | null>(null);
  useStepFocus(pick);
  if (pick) return <ReleaseCheck key={pick.id} pick={pick} session={session} locale={locale} onRestart={() => setPick(null)} />;
  const choose = (p: Pick) => {
    rememberKey(p.id, p.key);
    setPick({ id: p.id, key: p.key ?? recallKey(p.id) });
  };
  return (
    <div className="max-w-xl">
      <StepHeader step={1} of={3} title={t(locale, "lender.release.step1")} ofLabel={t(locale, "lender.stepOf")} />
      <div className="wipe mt-5 space-y-6">
        <RecentPledges session={session} locale={locale} onChoose={choose} />
        <div>
          <h2 className="mb-3 text-xl font-bold">{t(locale, "lender.release.orLink")}</h2>
          <RecordPicker locale={locale} onPick={choose} />
        </div>
      </div>
    </div>
  );
}

function RecentPledges({ session, locale, onChoose }: { session: Session; locale: Locale; onChoose: (p: Pick) => void }) {
  const [events, setEvents] = useState<CheckEvent[] | string | null>(null);
  useEffect(() => {
    api<DashboardData>("/api/dashboard", session.token).then(
      (d) => {
        const seen = new Set<string>();
        setEvents((d.recent ?? []).filter((e) => e.kind === "pledge" && e.recordId && !seen.has(e.recordId) && seen.add(e.recordId)));
      },
      (e) => setEvents(errText(e)),
    );
  }, [session.token]);
  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">{t(locale, "lender.release.recent")}</h2>
      {events === null ? (
        <p aria-live="polite">{t(locale, "lender.loading")}</p>
      ) : typeof events === "string" ? (
        <Notice tone="bad">{t(locale, "lender.error.load", { error: events })}</Notice>
      ) : events.length === 0 ? (
        <p className="text-ink-2">{t(locale, "lender.release.none")}</p>
      ) : (
        <ul className="divide-y-[1.5px] divide-ink/15 rounded-md border-[2.5px] border-ink bg-cream">
          {events.map((e) => (
            <li key={e.id}>
              <button type="button" className="flex min-h-14 w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left" onClick={() => onChoose({ id: e.recordId! })}>
                <span className="mr-auto min-w-0">
                  <span className="tnum block font-mono font-semibold">{shortId(e.recordId!)}</span>
                  <span className="block text-sm text-ink-2">
                    {fmtDate(e.createdAt, locale)}
                    {e.pieceWeightG !== undefined && ` · ${num(e.pieceWeightG, 2)} g`}
                  </span>
                </span>
                <span className="font-semibold">
                  {t(locale, "lender.release.choose")} <span aria-hidden>→</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ReleaseCheck({ pick, session, locale, onRestart }: { pick: Pick; session: Session; locale: Locale; onRestart: () => void }) {
  const { state, retry } = useRecord(pick.id);
  const [capture, setCapture] = useState<Capture | null>(null);
  const [grams, setGrams] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  useStepFocus(!!result);
  const latest = state.status === "ready" ? (state.versions[0]?.record.payload ?? null) : null;
  const photos = usePhotos(latest, pick.key ?? null);
  const weightId = useId();
  const L = (k: string, p?: Record<string, string | number>) => t(locale, `lender.release.${k}`, p);
  const nowG = Number(grams.replace(",", "."));
  const gramsOk = grams.trim() !== "" && Number.isFinite(nowG) && nowG > 0 && nowG < 2000;

  async function check(payload: RecordPayload, cap: Capture) {
    setBusy(true);
    setError(null);
    try {
      const fp = await fingerprintClient.extract(cap.blob);
      const match = payload.fingerprint ? await fingerprintClient.match(fp, payload.fingerprint) : null;
      const weight = weightCheck(payload.measurement.weightAir.value, nowG);
      const out = releaseOutcome(match, weight);
      const event: CheckEvent = {
        id: crypto.randomUUID(),
        orgId: session.operator.orgId,
        kind: "release",
        recordId: payload.recordId,
        pieceWeightG: nowG,
        result: out.pass ? "pass" : "fail",
        detail: { problems: out.problems, match, recordVersion: payload.version, ...weight, weightProvenance: "typed", branch: session.operator.branch },
        createdAt: new Date().toISOString(),
      };
      const logged = await logCheck(event);
      // Only a passed release frees the piece in the pledge registry; a blocked one stays pledged.
      const registry: Registry = out.pass
        ? await api<{ released: number }>("/api/registry/release", session.token, { recordId: payload.recordId }).then(
            (r) => (r.released > 0 ? "released" : "none"),
            (e) => ({ error: errText(e) }),
          )
        : null;
      setResult({ ...out, match, weight, logged, registry });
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

  if (result && capture)
    return <ReleaseResultView result={result} capture={capture} recordPhoto={closeupOf(latest, photos)} hasKey={!!pick.key} locale={locale} onRestart={onRestart} />;

  const recorded = latest.measurement.weightAir.value;
  const tol = weightCheck(recorded, recorded).toleranceG;
  return (
    <div className="max-w-xl">
      <BackButton locale={locale} onClick={onRestart} />
      <StepHeader step={2} of={3} title={L("step2")} ofLabel={t(locale, "lender.stepOf")} />
      <div className="wipe mt-5 space-y-5">
        <SealPanel seal={state.seal} versions={state.versions} locale={locale} />
        <Card>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="tnum mr-auto font-mono font-semibold">{shortId(latest.recordId)}</span>
            <OutcomeChip outcome={latest.verdict.outcome} locale={locale} />
          </div>
          <p className="mt-2">
            {latest.declaration.karat}K · {t(locale, `lender.piece.${latest.declaration.pieceType}`)} · {latest.shop.name}
          </p>
        </Card>
        {state.seal === "tampered" && <Notice tone="bad">{L("tampered")}</Notice>}
        {!latest.fingerprint && <Notice>{L("noFingerprint")}</Notice>}
        <section>
          <h2 className="mb-2 text-xl font-bold">{L("capture")}</h2>
          <CloseupCapture locale={locale} value={capture} onChange={setCapture} />
        </section>
        <section>
          <label htmlFor={weightId} className="block text-xl font-bold">
            {L("weightLabel")}
          </label>
          <p id={`${weightId}-help`} className="mt-1 text-ink-2">
            {L("weightHelp", { w: num(recorded, 2), tol: num(tol, 2) })}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <input
              id={weightId}
              aria-describedby={`${weightId}-help`}
              value={grams}
              onChange={(e) => setGrams(e.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              className="tnum min-h-14 w-40 rounded-sm border-2 border-ink bg-cream px-3 text-right text-xl font-semibold"
            />
            <span className="text-xl font-semibold">g</span>
            <Chip tone="neutral" glyph="✎">
              {t(locale, "prov.typed")}
            </Chip>
          </div>
        </section>
        {error && <Notice tone="bad">{error}</Notice>}
        {busy ? (
          <p aria-live="polite" className="font-semibold">
            {L("checking")}
          </p>
        ) : (
          <div className="space-y-2">
            <button type="button" className="btn w-full" disabled={!capture || !gramsOk} aria-describedby={`${weightId}-needs`} onClick={() => capture && check(latest, capture)}>
              {L("check")}
            </button>
            {(!capture || !gramsOk) && (
              <p id={`${weightId}-needs`} className="text-ink-2">
                {L("needs")}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ReleaseResultView({
  result,
  capture,
  recordPhoto,
  hasKey,
  locale,
  onRestart,
}: {
  result: Result;
  capture: Capture;
  recordPhoto: ReturnType<typeof closeupOf>;
  hasKey: boolean;
  locale: Locale;
  onRestart: () => void;
}) {
  const L = (k: string, p?: Record<string, string | number>) => t(locale, `lender.release.${k}`, p);
  const w = result.weight;
  const m = result.match;
  const sign = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${num(Math.abs(n), 2)}`;
  const tone = result.pass ? { tint: "var(--color-ok-tint)", plate: "var(--color-ok)", glyph: "✓" } : { tint: "var(--color-notgold-tint)", plate: "var(--color-notgold)", glyph: "✕" };
  const matchText = !m ? L("match.none") : L(`match.${m.decision}`, { score: num(m.score, 2) });
  return (
    <div className="max-w-2xl space-y-5">
      <StepHeader step={3} of={3} title={L("step3")} ofLabel={t(locale, "lender.stepOf")} />
      <Card tint={tone.tint} plate={tone.plate}>
        <div role="status" className="flex items-start gap-3">
          <span aria-hidden className="grid size-[48px] shrink-0 place-items-center rounded-full border-[2.5px] border-ink bg-cream text-[24px] font-bold">
            {tone.glyph}
          </span>
          <div className="min-w-0">
            <h1 className="text-[1.5rem] leading-tight font-bold break-words">{L(result.pass ? "pass" : "fail")}</h1>
            <p className="mt-1">{L(result.pass ? "pass.body" : "fail.body")}</p>
          </div>
        </div>
        {!result.pass && (
          <ul className="mt-3 space-y-1 border-t-[1.5px] border-ink/25 pt-3">
            {result.problems.map((p) => (
              <li key={p} className="flex gap-2 font-semibold">
                <span aria-hidden>✕</span>
                {L(`problem.${p}`, { score: m ? num(m.score, 2) : "–", delta: sign(w.deltaG), tol: num(w.toleranceG, 2) })}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <PhotoFigure caption={L("photoNow")} state={{ status: "ok", url: capture.url }} />
        <PhotoFigure caption={L("photoPledged")} state={recordPhoto} empty={hasKey ? t(locale, "lender.rec.photoLoading") : t(locale, "lender.rec.photosPrivate")} />
      </div>

      <Card>
        <table className="w-full border-collapse">
          <caption className="mb-2 text-left text-xl font-bold">{L("compare")}</caption>
          <thead>
            <tr className="text-left text-sm text-ink-2">
              <th scope="col" className="pb-1 font-semibold">
                {L("col.check")}
              </th>
              <th scope="col" className="pb-1 text-right font-semibold">
                {L("col.result")}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t-[1.5px] border-ink/15">
              <th scope="row" className="py-2 pr-3 text-left font-medium">
                {L("row.piece")}
              </th>
              <td className="py-2 text-right font-semibold">{matchText}</td>
            </tr>
            <tr className="border-t-[1.5px] border-ink/15">
              <th scope="row" className="py-2 pr-3 text-left font-medium">
                {L("row.recorded")}
              </th>
              <td className="tnum py-2 text-right font-semibold">{num(w.recordedG, 2)} g</td>
            </tr>
            <tr className="border-t-[1.5px] border-ink/15">
              <th scope="row" className="py-2 pr-3 text-left font-medium">
                {L("row.now")}
              </th>
              <td className="tnum py-2 text-right font-semibold">{num(w.nowG, 2)} g</td>
            </tr>
            <tr className="border-t-[1.5px] border-ink/15">
              <th scope="row" className="py-2 pr-3 text-left font-medium">
                {L("row.delta")}
              </th>
              <td className="tnum py-2 text-right font-semibold">
                {sign(w.deltaG)} g{" "}
                <span className="font-medium text-ink-2">
                  ({L("row.allowed", { tol: num(w.toleranceG, 2) })})
                </span>
              </td>
            </tr>
          </tbody>
        </table>
        <p className="mt-3 border-t-[1.5px] border-ink/15 pt-3 font-semibold">
          {result.logged === true
            ? L(result.pass ? "logged.pass" : "logged.fail")
            : result.logged === "queued"
              ? t(locale, "lender.pledge.queued")
              : t(locale, "lender.pledge.logFailed", { error: result.logged })}
        </p>
        {result.registry && (
          <p className="mt-2 font-semibold">
            {t(locale, "x.release.registry")}:{" "}
            {typeof result.registry === "string" ? t(locale, `x.release.${result.registry}`) : t(locale, "x.release.failed", { error: result.registry.error })}
          </p>
        )}
      </Card>

      <button type="button" className="btn w-full sm:w-auto" onClick={onRestart}>
        {L("again")}
      </button>
    </div>
  );
}
