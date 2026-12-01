"use client";
// /test/new: one job per screen. The draft is saved to IndexedDB on every change,
// so a reload or a dead battery never loses a test.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Actions, Note } from "@/components/jeweller/bits";
import { t } from "@/components/jeweller/deps";
import { IssueStep, ValueStep } from "@/components/jeweller/issue";
import { stepDone, STEPS, type TestDraft } from "@/components/jeweller/logic";
import { VerdictStep } from "@/components/jeweller/outcome";
import { ConsentStep, DeclareStep, PhotosStep, ProbeStep, ScaleStep, type StepProps } from "@/components/jeweller/steps";
import { useLocale } from "@/lib/locale-context";
import { closeDraft, getOperator, latestOpenDraft, saveDraft, type Draft } from "@/lib/offline/db";

const INVALIDATES = ["air", "water", "probe", "declaration"] as const;

function fresh(): Draft {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), startedAt: now, updatedAt: now, step: 0, shot: 0, photos: {}, air: {}, water: {} };
}

/** Never resume past the first unfinished step. */
function clamp(d: Draft): Draft {
  const first = STEPS.findIndex((_, i) => !stepDone(d, i));
  return first !== -1 && d.step > first ? { ...d, step: first } : d;
}

export function TestFlow() {
  const { locale } = useLocale();
  const router = useRouter();
  const [d, setD] = useState<TestDraft | null>(null);
  const [hasOp, setHasOp] = useState<boolean | null>(null);

  useEffect(() => {
    Promise.all([latestOpenDraft(), getOperator()]).then(([draft, op]) => {
      setHasOp(!!op);
      setD(draft ? clamp(draft) : fresh());
    });
  }, []);

  useEffect(() => {
    if (d) saveDraft(d).catch(() => {});
  }, [d]);

  const update = useCallback((patch: Partial<TestDraft>) => {
    setD((cur) => {
      if (!cur) return cur;
      const stale = !cur.issued && INVALIDATES.some((k) => k in patch) ? { verdict: undefined, valuation: undefined } : {};
      return { ...cur, ...stale, ...patch, updatedAt: new Date().toISOString() };
    });
  }, []);

  const go = useCallback((delta: number) => {
    setD((cur) => cur && { ...cur, step: Math.max(0, Math.min(STEPS.length - 1, cur.step + delta)), updatedAt: new Date().toISOString() });
    window.scrollTo({ top: 0 });
  }, []);

  if (!d || hasOp === null) return <AppShell tab="test">{null}</AppShell>;

  if (!hasOp) {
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
        <Note tone="warn">{t(locale, "j.test.needOperator")}</Note>
      </AppShell>
    );
  }

  const p: StepProps = { d, update, go, exit: () => router.push("/"), locale };
  const startNext = async () => {
    await closeDraft(d);
    setD(fresh());
    window.scrollTo({ top: 0 });
  };

  switch (STEPS[d.step]) {
    case "consent":
      return <ConsentStep {...p} />;
    case "photos":
      return <PhotosStep {...p} />;
    case "air":
      return <ScaleStep key="air" {...p} which="air" />;
    case "water":
      return <ScaleStep key="water" {...p} which="water" />;
    case "probe":
      return <ProbeStep {...p} />;
    case "declare":
      return <DeclareStep {...p} />;
    case "verdict":
      return <VerdictStep {...p} />;
    case "value":
      return <ValueStep {...p} />;
    default:
      return <IssueStep {...p} startNext={startNext} />;
  }
}
