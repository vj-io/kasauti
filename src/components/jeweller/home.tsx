"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Actions, Kicker } from "@/components/jeweller/bits";
import { t } from "@/components/jeweller/deps";
import { STEPS } from "@/components/jeweller/logic";
import { RecordRow } from "@/components/jeweller/records";
import { Card } from "@/components/ui";
import { useLocale } from "@/lib/locale-context";
import { closeDraft, getOperator, latestOpenDraft, listRecords, pendingCount, type Draft, type LocalOperator, type LocalRecord } from "@/lib/offline/db";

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

  if (!d) return <AppShell tab="test">{null}</AppShell>;

  if (!d.op) {
    return (
      <AppShell
        tab="test"
        actions={
          <Actions
            next={
              <Link href="/onboard" className="btn">
                {t(locale, "j.home.setup")}
              </Link>
            }
          />
        }
      >
        <div className="wipe space-y-4 pt-4">
          <p className="font-display text-[3.25rem] leading-none plate-text">Kasauti</p>
          <p className="text-xl font-semibold">{t(locale, "j.home.tagline")}</p>
          <p className="text-ink-2">{t(locale, "j.home.lead")}</p>
        </div>
      </AppShell>
    );
  }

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
