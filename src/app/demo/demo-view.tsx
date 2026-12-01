"use client";
// /demo: one tap sets up four demo profiles in this browser, then a six-step walkthrough that
// switches to the right profile and opens the right screen, the seeded sample records, and the
// public demo join codes.
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Kicker, Note } from "@/components/jeweller/bits";
import { Card, Medallion } from "@/components/ui";
import { t } from "@/lib/i18n";
import { useLocale } from "@/lib/locale-context";
import type { LocalOperator } from "@/lib/offline/db";
import { demoProfiles, leaveDemo, startDemo, switchProfile, useDemoSlot } from "@/lib/offline/demo";
import { DEMO_PROFILES, demoPhotoKey, SAMPLE_RECORD_ID, SEEDED_RECORDS, type DemoSlot } from "./samples";

const recordLink = (id: string) => `/r/${id}#k=${demoPhotoKey(id)}`;

const STEPS: { slot: DemoSlot | null; href: string }[] = [
  { slot: "jeweller", href: "/test/new" },
  { slot: "jeweller", href: "/test/new" },
  { slot: null, href: recordLink(SAMPLE_RECORD_ID) },
  { slot: "lenderB", href: "/lender/pledge" },
  { slot: "lenderA", href: "/lender/release" },
  { slot: "risk", href: "/lender/dashboard" },
];

const CODES = [...new Map(DEMO_PROFILES.map((p) => [p.orgName, p.joinCode])).entries()];

const DemoTag = ({ label }: { label: string }) => (
  <span className="rounded-full border-[2px] border-ink bg-sand px-2 text-[13px] font-bold tracking-[0.14em]">{label}</span>
);

export function DemoView() {
  const { locale } = useLocale();
  const active = useDemoSlot();
  const [profiles, setProfiles] = useState<Partial<Record<DemoSlot, LocalOperator>> | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "offline" | "failed">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    demoProfiles().then(setProfiles, () => setProfiles({}));
  }, []);

  const ready = !!profiles && DEMO_PROFILES.every((p) => profiles[p.slot]);

  async function ensureStarted(): Promise<boolean> {
    if (ready) return true;
    if (!navigator.onLine) {
      setState("offline");
      return false;
    }
    setState("busy");
    try {
      await startDemo();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setState("failed");
      return false;
    }
  }

  /** Switch to the step's profile (setting the demo up first if needed), then open its screen on a fresh page. */
  async function go(slot: DemoSlot | null, href: string) {
    if (slot) {
      if (!(await ensureStarted())) return;
      setState("busy");
      try {
        await switchProfile(slot);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return setState("failed");
      }
    }
    window.location.assign(href);
  }

  const start = (
    <button type="button" className="btn w-full py-2" disabled={state === "busy" || profiles === null} onClick={() => go("jeweller", "/demo")}>
      {state === "busy" ? t(locale, "d.demo.starting") : t(locale, "d.demo.start")}
    </button>
  );

  return (
    <AppShell actions={ready && active ? undefined : start}>
      <div className="space-y-7">
        <section>
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.14em] text-ink-2">
            {!active && <DemoTag label={t(locale, "d.band.label")} />}
            {t(locale, "d.demo.kicker")}
          </p>
          <h1 className="font-display text-[min(2.25rem,10vw)] leading-tight">{t(locale, "d.demo.title")}</h1>
          <p className="mt-2 text-lg">{t(locale, "d.demo.lead")}</p>
          <div aria-live="polite" className="mt-3 empty:hidden">
            {state === "offline" && <Note tone="warn">{t(locale, "d.demo.offline")}</Note>}
            {state === "failed" && <Note tone="bad">{t(locale, "d.demo.failed", { error })}</Note>}
            {state === "idle" && ready && active && <Note>{t(locale, "d.demo.ready")}</Note>}
          </div>
        </section>

        <section aria-labelledby="demo-walk">
          <h2 id="demo-walk" className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-ink-2">
            {t(locale, "d.demo.walk")}
          </h2>
          <ol className="space-y-4">
            {STEPS.map((s, i) => (
              <li key={i}>
                <Card className="flex gap-3">
                  <Medallion size={44}>{i + 1}</Medallion>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xl font-bold leading-tight">{t(locale, `d.step.${i + 1}.title`)}</h3>
                    <p className="mt-0.5 text-[15px] font-semibold text-ink-2">
                      {s.slot ? t(locale, "d.demo.as", { who: t(locale, `d.profile.${s.slot}`) }) : t(locale, "d.demo.anyone")}
                    </p>
                    <p className="mt-1">{t(locale, `d.step.${i + 1}.body`)}</p>
                    <button type="button" className="btn btn-secondary mt-3 w-full py-2" disabled={state === "busy" || profiles === null} onClick={() => go(s.slot, s.href)}>
                      {t(locale, `d.step.${i + 1}.go`)}
                      <span aria-hidden>→</span>
                    </button>
                  </div>
                </Card>
              </li>
            ))}
          </ol>
        </section>

        {ready && (
          <section aria-labelledby="demo-profiles">
            <h2 id="demo-profiles" className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-ink-2">
              {t(locale, "d.demo.profiles")}
            </h2>
            <ul className="card divide-y-[2px] divide-ink/15">
              {DEMO_PROFILES.map((p) => (
                <li key={p.slot} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{t(locale, `d.profile.${p.slot}`)}</span>
                  {active === p.slot ? (
                    <span className="inline-flex min-h-12 items-center gap-1 font-bold">
                      <span aria-hidden>✓</span>
                      {t(locale, "d.demo.inUse")}
                    </span>
                  ) : (
                    <button type="button" className="btn btn-secondary min-h-12 px-4 text-base" disabled={state === "busy"} onClick={() => go(p.slot, "/demo")}>
                      {t(locale, "d.demo.use")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="demo-records">
          <h2 id="demo-records" className="mb-1 text-sm font-semibold uppercase tracking-[0.14em] text-ink-2">
            {t(locale, "d.demo.records")}
          </h2>
          <p className="mb-3 text-[15px] text-ink-2">{t(locale, "d.demo.recordsLead")}</p>
          <ul className="card divide-y-[2px] divide-ink/15">
            {SEEDED_RECORDS.map((id) => (
              <li key={id}>
                {/* A plain link: the record page reads its key from the # fragment. */}
                <a href={recordLink(id)} className="flex min-h-14 items-center gap-3 px-3 py-2 font-semibold">
                  <span className="min-w-0 flex-1 underline decoration-2 underline-offset-4">{t(locale, `d.rec.${id}`)}</span>
                  <span aria-hidden>→</span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="demo-codes">
          <h2 id="demo-codes" className="mb-1 text-sm font-semibold uppercase tracking-[0.14em] text-ink-2">
            {t(locale, "d.demo.codes")}
          </h2>
          <p className="mb-3 text-[15px] text-ink-2">{t(locale, "d.demo.codesLead")}</p>
          <dl className="card divide-y-[2px] divide-ink/15">
            {CODES.map(([org, code]) => (
              <div key={code} className="px-3 py-2">
                <dt className="text-[15px] text-ink-2 [overflow-wrap:anywhere]">{org}</dt>
                <dd className="font-mono text-lg font-bold tracking-[0.06em]">{code}</dd>
              </div>
            ))}
          </dl>
        </section>

        {active && (
          <section className="space-y-2">
            <Kicker>{t(locale, "d.demo.leave")}</Kicker>
            <p className="text-ink-2">{t(locale, "d.demo.leaveHint")}</p>
            <button
              type="button"
              className="btn btn-secondary w-full"
              disabled={state === "busy"}
              onClick={async () => {
                setState("busy");
                await leaveDemo();
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load, so every screen re-reads the operator
                window.location.assign("/");
              }}
            >
              {t(locale, "d.demo.leave")}
            </button>
          </section>
        )}
      </div>
    </AppShell>
  );
}
