"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Actions, Kicker, Note } from "@/components/jeweller/bits";
import { t } from "@/components/jeweller/deps";
import { STEPS } from "@/components/jeweller/logic";
import { RecordRow } from "@/components/jeweller/records";
import { Card, Medallion, OUTCOME_STYLE } from "@/components/ui";
import { useLocale } from "@/lib/locale-context";
import { closeDraft, getOperator, latestOpenDraft, listRecords, pendingCount, saveOperator, type Draft, type LocalOperator, type LocalRecord } from "@/lib/offline/db";
import type { Locale, Outcome } from "@/lib/types";

const OUTCOMES: Outcome[] = ["consistent", "plated", "hollow", "not_gold", "abstain"];

/** First visit: what Kasauti is, its five answers, and the two ways in. */
function Intro({ locale }: { locale: Locale }) {
  return (
    <AppShell
      bare
      actions={
        <div className="grid gap-3">
          <Link href="/demo" className="btn">
            {t(locale, "d.intro.try")}
          </Link>
          <Link href="/onboard" className="btn btn-secondary">
            {t(locale, "j.home.setup")}
          </Link>
        </div>
      }
    >
      <div className="space-y-7 pt-2">
        <section>
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-2">{t(locale, "d.intro.kicker")}</p>
          <h1 className="mt-3 font-display text-[min(4rem,19vw)] leading-[0.95] plate-text">Kasauti</h1>
          <p className="mt-3 font-display text-[min(1.75rem,8vw)] leading-tight text-gold-ink">{t(locale, "j.home.tagline")}</p>
          <p className="mt-3 text-lg">{t(locale, "d.intro.lead")}</p>
        </section>
        <section aria-labelledby="intro-verdicts">
          <h2 id="intro-verdicts" className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-ink-2">
            {t(locale, "d.intro.verdicts")}
          </h2>
          <ul className="card divide-y-[2px] divide-ink/15">
            {OUTCOMES.map((o) => (
              <li key={o} className="flex items-center gap-3 px-3 py-3">
                <Medallion size={44} plate={OUTCOME_STYLE[o].base}>
                  {OUTCOME_STYLE[o].glyph}
                </Medallion>
                <div className="min-w-0">
                  <p className="font-bold leading-tight" style={{ color: OUTCOME_STYLE[o].ink }}>
                    {t(locale, `outcome.${o}`)}
                  </p>
                  <p className="text-[15px] leading-snug text-ink-2">{t(locale, `outcome.${o}.meaning`)}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-ink-2">{t(locale, "d.intro.never")}</p>
        </section>
        <p className="flex gap-2 rounded-md border-[2px] border-dashed border-ink bg-sand px-3 py-2">
          <span aria-hidden className="font-bold">
            ◇
          </span>
          {t(locale, "d.intro.tryHint")}
        </p>
      </div>
    </AppShell>
  );
}

/** The code the server made for this phone's new organisation: shown until the operator says it is noted. */
function IssuedCode({ op, locale, onDone }: { op: LocalOperator; locale: Locale; onDone: () => void }) {
  return (
    <Card plate="var(--color-ok)">
      <Kicker>{t(locale, "d.join.issuedTitle")}</Kicker>
      <p className="font-display text-[min(2.25rem,11vw)] leading-none tracking-[0.06em] tnum [overflow-wrap:anywhere]">{op.issuedJoinCode}</p>
      <p className="mt-2">{t(locale, "d.join.issuedBody", { org: op.operator?.orgName ?? op.orgName })}</p>
      <button type="button" className="btn btn-secondary mt-3 w-full" onClick={onDone}>
        {t(locale, "d.join.noted")}
      </button>
    </Card>
  );
}

type HomeData = { op?: LocalOperator; draft?: Draft; records: LocalRecord[]; waiting: number };

export function Home() {
  const { locale } = useLocale();
  const router = useRouter();
  const [d, setD] = useState<HomeData | null>(null);

  useEffect(() => {
    Promise.all([getOperator(), latestOpenDraft(), listRecords(), pendingCount()])
      .then(([op, draft, records, waiting]) => setD({ op, draft: draft?.issued ? undefined : draft, records, waiting }))
      .catch(() => setD({ records: [], waiting: 0 }));
  }, []);

  if (!d) return <AppShell bare>{null}</AppShell>;

  if (!d.op) return <Intro locale={locale} />;

  const today = new Date().toISOString().slice(0, 10);
  const todayCount = d.records.filter((r) => r.createdAt.startsWith(today)).length;
  const role = d.op.role;

  async function startFresh() {
    if (d?.draft) await closeDraft(d.draft);
    router.push("/test/new");
  }

  const primary =
    role === "jeweller" ? (
      d.draft ? (
        <Link href="/test/new" className="btn">
          {t(locale, "j.home.resume")}
        </Link>
      ) : (
        <button type="button" className="btn" onClick={startFresh}>
          {t(locale, "j.home.start")}
        </button>
      )
    ) : (
      <Link href={role === "risk" ? "/lender/dashboard" : "/lender/pledge"} className="btn">
        {t(locale, role === "risk" ? "j.home.dashboard" : "j.home.pledge")}
      </Link>
    );

  return (
    <AppShell tab="test" actions={<Actions next={primary} />}>
      <div className="wipe space-y-5">
        <div>
          <Kicker>{d.op.orgName}</Kicker>
          <h1 className="font-display text-[1.75rem] leading-tight">{t(locale, "j.home.hello", { name: d.op.name })}</h1>
        </div>

        {d.op.issuedJoinCode && (
          <IssuedCode
            op={d.op}
            locale={locale}
            onDone={async () => {
              const op = { ...d.op!, issuedJoinCode: undefined };
              await saveOperator(op);
              setD({ ...d, op });
            }}
          />
        )}
        {d.op.status === "pending" && d.op.error?.startsWith("join_code") && (
          <Note tone="bad">
            {t(locale, "d.home.joinError", { org: d.op.orgName })}{" "}
            <Link href="/onboard" className="font-semibold underline decoration-2 underline-offset-4">
              {t(locale, "d.home.fix")}
            </Link>
          </Note>
        )}

        <ul className="space-y-1 text-lg">
          <li>
            <span aria-hidden>◎ </span>
            {t(locale, "j.home.today", { n: todayCount })}
          </li>
          <li>
            <Link href="/records" className="inline-flex min-h-12 items-center underline decoration-2 underline-offset-4">
              <span aria-hidden>{d.waiting ? "↑" : "✓"}&nbsp;</span>
              {d.waiting ? t(locale, "j.home.waiting", { n: d.waiting }) : t(locale, "j.home.allSynced")}
            </Link>
          </li>
        </ul>

        {d.draft && role === "jeweller" && (
          <Card plate="var(--color-hollow)">
            <p className="font-semibold">{t(locale, "j.home.inProgress")}</p>
            <p className="text-ink-2">
              {t(locale, "j.step", { n: Math.min(d.draft.step + 1, STEPS.length), total: STEPS.length })} ·{" "}
              {new Date(d.draft.startedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
            </p>
            <button type="button" className="btn btn-secondary mt-3 w-full" onClick={startFresh}>
              {t(locale, "j.home.startOver")}
            </button>
          </Card>
        )}

        {role !== "jeweller" && (
          <div className="grid gap-3">
            {role === "risk" && (
              <Link href="/lender/pledge" className="btn btn-secondary">
                {t(locale, "j.home.pledge")}
              </Link>
            )}
            <Link href="/lender/release" className="btn btn-secondary">
              {t(locale, "j.home.release")}
            </Link>
            <Link href="/test/new" className="btn btn-secondary">
              {t(locale, "j.home.start")}
            </Link>
          </div>
        )}

        {d.records.length > 0 && (
          <section>
            <Kicker>{t(locale, "j.home.recent")}</Kicker>
            <ul className="space-y-3">
              {d.records.slice(0, 3).map((r) => (
                <RecordRow key={r.recordId} r={r} locale={locale} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </AppShell>
  );
}
