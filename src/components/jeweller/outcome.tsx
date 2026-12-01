"use client";
// Step 7: the verdict. Medallion with rays, outcome word + glyph + colour, top reasons,
// density and karat ranges with provenance, and a customer explanation in their language.
import { useState } from "react";
import { Choice, Kicker, Note } from "@/components/jeweller/bits";
import { reasonText as oneReason, speak, t } from "@/components/jeweller/deps";
import { buildMeasurement, isSimulated } from "@/components/jeweller/logic";
import { getPref, PREF } from "@/components/jeweller/prefs";
import { SimulatedLabel, StepFrame, type StepProps } from "@/components/jeweller/steps";
import { probText } from "@/components/record/format";
import { HuidPanel } from "@/components/record/parts";
import { Card, Medallion, OUTCOME_STYLE, ProvenanceBadge } from "@/components/ui";
import { LOCALES, num } from "@/lib/i18n";
import type { Locale, Provenance, Reading, Verdict } from "@/lib/types";

type Explanation = { headline: string; explanation: string; nextStep: string; source: "lyzr" | "template"; locale: Locale };

export const reasonText = (v: Verdict, locale: Locale, n = 3) => v.reasons.slice(0, n).map((r) => oneReason(locale, r));

/** On an uncertainty abstain: the leading and runner-up outcomes the engine weighed (confidence is meaningless there). */
export function likelyText(v: Verdict, locale: Locale, key: string): string | null {
  const u = v.outcome === "abstain" ? v.reasons.find((r) => r.code === "uncertainty_wide")?.params : undefined;
  if (!u) return null;
  return t(locale, key, {
    lead: t(locale, `outcome.${u.leadingOutcome}`),
    leadPct: probText(Number(u.leadingProbability)),
    next: t(locale, `outcome.${u.runnerUpOutcome}`),
    nextPct: probText(Number(u.runnerUpProbability)),
  });
}

function template(v: Verdict, locale: Locale): Explanation {
  return {
    headline: t(locale, `outcome.${v.outcome}`),
    explanation: [t(locale, `outcome.${v.outcome}.meaning`), ...reasonText(v, locale, 2)].join(" "),
    nextStep: t(locale, `j.next.${v.outcome}`),
    source: "template",
    locale,
  };
}

async function explain(v: Verdict, locale: Locale): Promise<Explanation> {
  if (navigator.onLine) {
    try {
      const res = await fetch("/api/ai/explain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ verdict: v, locale }),
        signal: AbortSignal.timeout(20000),
      });
      const j = await res.json();
      if (res.ok && typeof j.headline === "string") return { headline: j.headline, explanation: j.explanation, nextStep: j.nextStep, source: j.source === "lyzr" ? "lyzr" : "template", locale };
    } catch {}
  }
  return template(v, locale);
}

function Row({ label, value, provenance, locale }: { label: string; value: string; provenance: Provenance; locale: Locale }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t-[1.5px] border-ink/20 py-2 first:border-t-0">
      <span className="text-ink-2">{label}</span>
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-semibold tnum">{value}</span>
        <ProvenanceBadge provenance={provenance} label={t(locale, `prov.${provenance}`)} />
      </span>
    </div>
  );
}

export function VerdictStep(p: StepProps) {
  const { d, go, locale } = p;
  const v = d.verdict!;
  const m = buildMeasurement(d, Number(getPref(PREF.scaleRes)))!;
  const o = OUTCOME_STYLE[v.outcome];
  const simulated = isSimulated(m);
  const [exLocale, setExLocale] = useState<Locale>(d.consent?.locale ?? locale);
  const [ex, setEx] = useState<Explanation | "busy" | null>(null);
  const [noVoice, setNoVoice] = useState(false);
  const w = (r: Reading, unit: string, digits = 2) => `${num(r.value, digits)} ${unit}`;
  const likely = likelyText(v, locale, "j.verdict.likelyValue");
  const karat =
    v.outcome === "hollow"
      ? t(locale, "j.verdict.karatHollow") // density-implied, not the alloy's
      : v.karatRange
        ? `${num(v.karatRange.low, 1)}–${num(v.karatRange.high, 1)} K`
        : t(locale, "j.verdict.noKarat");

  async function runExplain(l: Locale) {
    setEx("busy");
    setEx(await explain(v, l));
  }
  function say() {
    const e = ex && ex !== "busy" && ex.locale === exLocale ? ex : template(v, exLocale);
    setNoVoice(!speak([e.headline, e.explanation, e.nextStep].join(". "), exLocale));
  }

  return (
    <StepFrame
      d={d}
      locale={locale}
      title={t(locale, "j.verdict.title")}
      back={() => go(-1)}
      next={
        <button type="button" className="btn" onClick={() => go(1)}>
          {t(locale, "j.next")}
        </button>
      }
    >
      {simulated && (
        <div className="rounded-md border-[2.5px] border-ink bg-sand p-3">
          <SimulatedLabel locale={locale} />
          <p>{t(locale, "j.verdict.simulatedNote")}</p>
        </div>
      )}

      <section aria-labelledby="verdict-word" className="flex flex-col items-center text-center" style={{ ["--plate" as string]: o.base }}>
        <div className="rays pop grid h-[200px] w-[200px] place-items-center">
          <Medallion size={112} plate={o.base}>
            {o.glyph}
          </Medallion>
        </div>
        <h2
          id="verdict-word"
          className="stamp mt-2 font-display leading-[1.05] [overflow-wrap:anywhere]"
          style={{ color: o.ink, fontSize: "min(2.75rem, 10.5vw)" }}
        >
          {t(locale, `outcome.${v.outcome}`)}
        </h2>
        <p className="mt-2 text-lg">{t(locale, `outcome.${v.outcome}.meaning`)}</p>
      </section>

      <Card plate={o.base}>
        <Kicker>{t(locale, "j.verdict.why")}</Kicker>
        <ol className="list-decimal space-y-1.5 pl-6">
          {reasonText(v, locale).map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ol>
      </Card>

      {d.huid && <HuidPanel huid={d.huid} locale={locale} />}

      <Card>
        <Kicker>{t(locale, "j.verdict.numbers")}</Kicker>
        <Row
          label={t(locale, "j.verdict.density")}
          value={`${num(v.density.low)}–${num(v.density.high)} g/cm³`}
          provenance="computed"
          locale={locale}
        />
        <Row label={t(locale, "j.verdict.karat")} value={karat} provenance="computed" locale={locale} />
        {likely && <Row label={t(locale, "j.verdict.likely")} value={likely} provenance="computed" locale={locale} />}
        <Row label={t(locale, "j.verdict.air")} value={w(m.weightAir, "g")} provenance={m.weightAir.provenance} locale={locale} />
        <Row label={t(locale, "j.verdict.water")} value={w(m.weightWater, "g")} provenance={m.weightWater.provenance} locale={locale} />
        <Row label={t(locale, "j.verdict.temp")} value={w(m.waterTempC, "°C", 0)} provenance={m.waterTempC.provenance} locale={locale} />
        {m.probe && (
          <Row
            label={t(locale, "j.verdict.probe")}
            value={`${num(m.probe.surfaceIndex)} / ${num(m.probe.depthIndex)}${m.probe.ferromagnetic ? " · " + t(locale, "j.probe.ferro") : ""}`}
            provenance={m.probe.provenance}
            locale={locale}
          />
        )}
        <p className="mt-2 text-sm text-ink-2">
          {t(locale, "j.verdict.declared", { karat: v.declared.karat, piece: t(locale, `j.piece.${v.declared.pieceType}`) })} ·{" "}
          {t(locale, "j.verdict.engine", { v: v.engineVersion })}
        </p>
      </Card>

      <Card plate="var(--color-hollow)">
        <Kicker>{t(locale, "j.verdict.forCustomer")}</Kicker>
        <div className="flex flex-wrap gap-2">
          {LOCALES.map((l) => (
            <Choice key={l.code} on={exLocale === l.code} onClick={() => setExLocale(l.code)}>
              <span lang={l.code}>{l.label}</span>
            </Choice>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" className="btn btn-secondary flex-1" disabled={ex === "busy"} onClick={() => runExplain(exLocale)}>
            {ex === "busy" ? t(locale, "j.verdict.explaining") : t(locale, "j.verdict.explain")}
          </button>
          <button type="button" className="btn btn-secondary flex-1" onClick={say}>
            {t(locale, "j.speak")}
          </button>
        </div>
        {noVoice && (
          <div className="mt-3">
            <Note tone="warn">{t(locale, "j.noVoice")}</Note>
          </div>
        )}
        {ex && ex !== "busy" && (
          <div lang={ex.locale} className="mt-3 space-y-1.5 rounded-md border-[2px] border-ink bg-paper p-3">
            <p className="text-lg font-bold">{ex.headline}</p>
            <p>{ex.explanation}</p>
            <p className="font-semibold">{ex.nextStep}</p>
            <p className="text-sm text-ink-2">{t(locale, ex.source === "lyzr" ? "j.verdict.sourceAi" : "j.verdict.sourceTemplate")}</p>
          </div>
        )}
      </Card>
    </StepFrame>
  );
}
