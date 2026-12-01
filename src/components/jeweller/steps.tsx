"use client";
// Steps 1–6 of the counter test: consent, photos, weigh in air, weigh in water, probe, declaration.
import { useEffect, useState, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { Actions, Choice, Field, Kicker, Note } from "@/components/jeweller/bits";
import { Camera } from "@/components/jeweller/camera";
import { connectBleProbe, PROBE_PROFILES, simulatedProbe, speak, t, type ProbeProfile, type ProbeSource } from "@/components/jeweller/deps";
import { buildMeasurement, decideSafely, huidProvenance, normaliseHuid, parseNumber, scaleProvenance, SHOTS, stepDone, STEPS, type TestDraft } from "@/components/jeweller/logic";
import { getPref, hasBluetooth, PREF, useCapability, usePref } from "@/components/jeweller/prefs";
import { probText } from "@/components/record/format";
import { Card, ProvenanceBadge, StepHeader } from "@/components/ui";
import { LOCALES, num } from "@/lib/i18n";
import { deletePhoto, getOperator, getPhoto, putPhoto, type Draft, type ScaleEntry } from "@/lib/offline/db";
import type { Declaration, Karat, Locale, PhotoKind, PieceType } from "@/lib/types";

export interface StepProps {
  d: TestDraft;
  update: (patch: Partial<TestDraft>) => void;
  go: (delta: number) => void;
  exit: () => void;
  locale: Locale;
}

export function StepFrame({ d, locale, title, next, back, children }: Pick<StepProps, "d" | "locale"> & { title: string; next?: ReactNode; back?: () => void; children: ReactNode }) {
  return (
    <AppShell tab="test" actions={<Actions back={back && { label: t(locale, "j.back"), onClick: back }} next={next} />}>
      <div className="space-y-5">
        <StepHeader step={d.step + 1} of={STEPS.length} title={title} ofLabel={t(locale, "j.stepOf")} />
        <div key={`${d.step}.${d.shot}`} className="wipe space-y-5">
          {children}
        </div>
      </div>
    </AppShell>
  );
}

const nextBtn = (label: string, enabled: boolean, onClick: () => void) => (
  <button type="button" className="btn" disabled={!enabled} onClick={onClick}>
    {label}
  </button>
);

const back = (p: StepProps) => () => (p.d.step === 0 ? p.exit() : p.go(-1));

// 1. Consent ---------------------------------------------------------------------------------------

export function ConsentStep(p: StepProps) {
  const { d, update, go, locale } = p;
  const [lang, setLang] = useState<Locale>(d.consent?.locale ?? locale);
  const [registry, setRegistry] = useState(d.consent?.registry ?? false);
  const [noVoice, setNoVoice] = useState(false);
  const agree = (method: "tap" | "voice") => {
    update({ consent: { at: new Date().toISOString(), method, registry, locale: lang } });
    go(1);
  };
  return (
    <StepFrame
      d={d}
      locale={locale}
      title={t(locale, "j.consent.title")}
      back={back(p)}
      next={nextBtn(t(locale, "j.consent.agreeTap"), true, () => agree("tap"))}
    >
      <div>
        <Kicker>{t(locale, "j.consent.language")}</Kicker>
        <div className="flex flex-wrap gap-2">
          {LOCALES.map((l) => (
            <Choice key={l.code} on={lang === l.code} onClick={() => setLang(l.code)}>
              <span lang={l.code}>{l.label}</span>
            </Choice>
          ))}
        </div>
      </div>
      <Card>
        <p lang={lang} className="text-lg">
          {t(lang, "j.consent.text")}
        </p>
        <button type="button" className="btn btn-secondary mt-3 w-full" onClick={() => setNoVoice(!speak(t(lang, "j.consent.text"), lang))}>
          {t(locale, "j.speak")}
        </button>
        {noVoice && (
          <div className="mt-3">
            <Note tone="warn">{t(locale, "j.noVoice")}</Note>
          </div>
        )}
      </Card>
      <label className="flex min-h-12 cursor-pointer items-start gap-3">
        <input type="checkbox" checked={registry} onChange={(e) => setRegistry(e.target.checked)} className="mt-1 h-6 w-6 shrink-0 accent-[var(--color-ink)]" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className="font-semibold">{t(locale, "j.consent.registry")}</span>
          <span className="block text-ink-2">{t(locale, "j.consent.registryHint")}</span>
        </span>
      </label>
      <button type="button" className="btn btn-secondary w-full" onClick={() => agree("voice")}>
        {t(locale, "j.consent.agreeVoice")}
      </button>
      {d.consent && <Note>{t(locale, "j.consent.given", { method: t(locale, `j.consent.method.${d.consent.method}`) })}</Note>}
    </StepFrame>
  );
}

// 2. Photos ----------------------------------------------------------------------------------------

function useObjectUrls(ids: (string | undefined)[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = ids.join("|");
  useEffect(() => {
    let live = true;
    const made: string[] = [];
    Promise.all(ids.map((id) => (id ? getPhoto(id) : undefined))).then((photos) => {
      if (!live) return;
      const next: Record<string, string> = {};
      photos.forEach((ph) => {
        if (ph?.blob) made.push((next[ph.id] = URL.createObjectURL(ph.blob)));
      });
      setUrls(next);
    });
    return () => {
      live = false;
      made.forEach(URL.revokeObjectURL);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ids are tracked through `key`
  }, [key]);
  return urls;
}

async function storeRaw(d: Draft, kind: PhotoKind, jpeg: Blob, old?: string) {
  const id = crypto.randomUUID();
  await putPhoto({ id, kind, testId: d.id, blob: jpeg });
  if (old) await deletePhoto(old);
  return id;
}

export function PhotosStep(p: StepProps) {
  const { d, update, go, locale } = p;
  const kind = SHOTS[d.shot];
  const urls = useObjectUrls(SHOTS.map((k) => d.photos[k]));
  const done = stepDone(d, STEPS.indexOf("photos"));

  async function accepted(jpeg: Blob) {
    const id = await storeRaw(d, kind, jpeg, d.photos[kind]);
    const photos = { ...d.photos, [kind]: id };
    const firstEmpty = SHOTS.findIndex((k) => !photos[k]);
    // A new close-up means a HUID read from the old one no longer has its photo.
    update({ photos, shot: firstEmpty === -1 ? d.shot : firstEmpty, ...(kind === "closeup" && d.huid?.provenance !== "typed" && { huid: undefined }) });
  }

  return (
    <StepFrame
      d={d}
      locale={locale}
      title={t(locale, "j.photos.title", { n: d.shot + 1, total: SHOTS.length })}
      back={() => (d.shot > 0 ? update({ shot: d.shot - 1 }) : go(-1))}
      next={nextBtn(t(locale, "j.next"), done, () => go(1))}
    >
      <div>
        <p className="text-xl font-semibold">{t(locale, `j.shot.${kind}`)}</p>
        <p className="text-ink-2">{t(locale, `j.shot.${kind}.hint`)}</p>
      </div>
      <Camera key={kind} shape="round" locale={locale} onAccepted={accepted} />
      {kind === "closeup" && d.photos.closeup && <HuidCard key={d.photos.closeup} d={d} update={update} locale={locale} />}
      <div>
        <Kicker>{t(locale, "j.photos.taken")}</Kicker>
        <ol className="grid grid-cols-5 gap-2">
          {SHOTS.map((k, i) => {
            const id = d.photos[k];
            return (
              <li key={k}>
                <button
                  type="button"
                  onClick={() => update({ shot: i })}
                  aria-current={i === d.shot ? "step" : undefined}
                  aria-label={`${t(locale, `j.shot.${k}`)}${id ? ` ✓` : ""}`}
                  className={`relative grid aspect-square w-full min-h-12 place-items-center overflow-hidden rounded-sm border-[2.5px] bg-cream font-display ${i === d.shot ? "border-ink shadow-[3px_3px_0_var(--color-gold)]" : "border-ink-2"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
                  {id && urls[id] ? <img src={urls[id]} alt="" className="h-full w-full object-cover" /> : <span aria-hidden>{i + 1}</span>}
                  {id && (
                    <span aria-hidden className="absolute bottom-0.5 right-0.5 grid h-5 w-5 place-items-center rounded-full bg-ink text-xs text-cream">
                      ✓
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </StepFrame>
  );
}

/** Sends one photo to a reader route (read-scale, read-huid) with the operator token. */
async function postPhoto(path: string, jpeg: Blob): Promise<{ ok: true; j: Record<string, unknown> } | { error: "offline" | "unread" }> {
  if (!navigator.onLine) return { error: "offline" };
  try {
    const op = await getOperator();
    const body = new FormData();
    body.append("image", jpeg, "photo.jpg");
    const res = await fetch(path, { method: "POST", body, headers: op?.token ? { authorization: `Bearer ${op.token}` } : {}, signal: AbortSignal.timeout(20000) });
    const j = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, j } : { error: "unread" };
  } catch {
    return { error: navigator.onLine ? "unread" : "offline" };
  }
}

type HuidRead = { huid: string | null; bisLogo: boolean; purityMark: string | null; confidence: number };

/** Optional hallmark on the close-up (PRD P1-4): the reader suggests, the operator confirms or types. Never proof of purity. */
function HuidCard({ d, update, locale }: Pick<StepProps, "d" | "update" | "locale">) {
  const [read, setRead] = useState<HuidRead | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "offline" | "unread">("idle");
  const [typed, setTyped] = useState(d.huid && d.huid.provenance !== "read" ? d.huid.value : "");
  const typedOk = normaliseHuid(typed);
  const yesNo = (b: boolean) => t(locale, b ? "x.huid.yes" : "x.huid.no");

  async function run() {
    const id = d.photos.closeup;
    const ph = id ? await getPhoto(id) : undefined;
    if (!ph?.blob) return;
    setState("busy");
    const r = await postPhoto("/api/ai/read-huid", ph.blob);
    if ("error" in r) return setState(r.error);
    const huid = typeof r.j.huid === "string" ? normaliseHuid(r.j.huid) : null;
    setRead({ huid, bisLogo: r.j.bisLogo === true, purityMark: typeof r.j.purityMark === "string" ? r.j.purityMark : null, confidence: Number(r.j.confidence) || 0 });
    setState(huid ? "idle" : "unread");
  }

  return (
    <Card>
      <Kicker>{t(locale, "x.huid.title")}</Kicker>
      <p className="text-ink-2">{t(locale, "x.huid.hint")}</p>
      <button type="button" className="btn btn-secondary mt-3 w-full" disabled={state === "busy"} onClick={run}>
        {t(locale, state === "busy" ? "x.huid.reading" : "x.huid.read")}
      </button>
      <div className="mt-3 space-y-3">
        {state === "offline" && <Note tone="warn">{t(locale, "x.huid.offline")}</Note>}
        {state === "unread" && <Note tone="warn">{t(locale, "x.huid.unread")}</Note>}
        {read?.huid && (
          <div className="rounded-md border-[2px] border-ink bg-paper p-3">
            <p className="font-semibold">{t(locale, "x.huid.readerSays")}</p>
            <p className="font-mono text-[1.75rem] leading-tight font-bold tracking-[0.12em]">{read.huid}</p>
            <p className="mt-1 text-ink-2">
              {t(locale, "x.huid.marks", { logo: yesNo(read.bisLogo), mark: read.purityMark ?? t(locale, "x.huid.none"), pct: probText(read.confidence) })}
            </p>
            <button
              type="button"
              aria-pressed={d.huid?.provenance === "read"}
              className="btn btn-secondary mt-3 w-full"
              onClick={() => {
                setTyped("");
                update({ huid: huidProvenance(read.huid!, undefined)! });
              }}
            >
              <span aria-hidden>✓</span>
              {t(locale, "x.huid.use", { huid: read.huid })}
            </button>
          </div>
        )}
        <Field
          label={t(locale, "x.huid.type")}
          value={typed}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={9}
          className="font-mono uppercase tracking-[0.12em]"
          onChange={(e) => {
            setTyped(e.target.value);
            const n = normaliseHuid(e.target.value);
            update({ huid: n ? huidProvenance(read?.huid ?? undefined, n)! : undefined });
          }}
        />
        {typed.trim() !== "" && !typedOk && <Note tone="warn">{t(locale, "x.huid.invalid")}</Note>}
        {d.huid && (
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{t(locale, "x.huid.saved")}</span>
            <span className="font-mono text-xl font-bold tracking-[0.12em]">{d.huid.value}</span>
            <ProvenanceBadge provenance={d.huid.provenance} label={t(locale, `prov.${d.huid.provenance}`)} />
            <button
              type="button"
              className="min-h-12 px-2 font-semibold underline underline-offset-4"
              onClick={() => {
                setTyped("");
                update({ huid: undefined });
              }}
            >
              {t(locale, "x.huid.clear")}
            </button>
          </p>
        )}
        <p className="text-ink-2">{t(locale, "x.huid.notProof")}</p>
      </div>
    </Card>
  );
}

// 3–4. Weigh in air / in water ---------------------------------------------------------------------

async function readScale(jpeg: Blob): Promise<ScaleEntry["read"] | { error: string }> {
  const r = await postPhoto("/api/ai/read-scale", jpeg);
  if ("error" in r) return r;
  const j = r.j;
  if (typeof j.valueG !== "number") return { error: "unread" };
  return { valueG: j.valueG, confidence: typeof j.confidence === "number" ? j.confidence : 0, raw: j.raw as string | undefined };
}

const LOW_CONFIDENCE = 0.8;

export function ScaleStep(p: StepProps & { which: "air" | "water" }) {
  const { d, update, go, locale, which } = p;
  const e: ScaleEntry & { tempC?: number; tempTyped?: boolean } = d[which];
  const [typed, setTyped] = useState(e.provenance === "typed" || e.provenance === "read+typed" ? String(e.value) : "");
  const [temp, setTemp] = useState(String(d.water.tempC ?? 25));
  const [reading, setReading] = useState<"idle" | "busy" | "offline" | "unread">("idle");
  const [retake, setRetake] = useState(false);
  const photoUrl = useObjectUrls([e.photoId])[e.photoId ?? ""];

  const set = (patch: Partial<ScaleEntry & { tempC: number; tempTyped: boolean }>) => update({ [which]: { ...e, ...patch } } as Partial<Draft>);

  function settle(read: ScaleEntry["read"], typedText: string, confirmed: boolean) {
    const typedN = parseNumber(typedText, 2000) ?? undefined;
    const r = typedN !== undefined ? scaleProvenance(read?.valueG, typedN) : confirmed && read ? scaleProvenance(read.valueG, undefined) : null;
    set({ read, value: r?.value, provenance: r?.provenance, at: new Date().toISOString() });
  }

  async function photo(jpeg: Blob) {
    const photoId = await storeRaw(d, which === "air" ? "scale_air" : "scale_water", jpeg, e.photoId);
    set({ photoId, read: undefined, value: undefined, provenance: undefined });
    setTyped("");
    setRetake(false);
    setReading("busy");
    const r = await readScale(jpeg);
    if (r && "error" in r) {
      setReading(r.error as "offline" | "unread");
      return;
    }
    setReading("idle");
    update({ [which]: { ...e, photoId, read: r, value: undefined, provenance: undefined } } as Partial<Draft>);
  }

  const air = d.air.value;
  const tooHeavy = which === "water" && e.value !== undefined && air !== undefined && e.value >= air;
  const ok = stepDone(d, STEPS.indexOf(which));

  return (
    <StepFrame
      d={d}
      locale={locale}
      title={t(locale, `j.scale.${which}.title`)}
      back={() => go(-1)}
      next={nextBtn(t(locale, "j.next"), ok, () => go(1))}
    >
      <p className="text-ink-2">{t(locale, `j.scale.${which}.hint`)}</p>
      {e.photoId && !retake ? (
        <div className="space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
          {photoUrl && <img src={photoUrl} alt={t(locale, "j.scale.photoAlt")} className="max-h-48 w-full rounded-md border-[2.5px] border-ink object-cover" />}
          <button type="button" className="btn btn-secondary w-full" onClick={() => setRetake(true)}>
            {t(locale, "j.cam.retake")}
          </button>
        </div>
      ) : (
        <Camera shape="display" locale={locale} onAccepted={photo} />
      )}

      {reading === "busy" && <Note>{t(locale, "j.scale.reading")}</Note>}
      {reading === "offline" && <Note tone="warn">{t(locale, "j.scale.offline")}</Note>}
      {reading === "unread" && <Note tone="warn">{t(locale, "j.scale.unread")}</Note>}

      {e.read && (
        <Card plate={e.read.confidence < LOW_CONFIDENCE ? "var(--color-plated)" : undefined}>
          <Kicker>{t(locale, "j.scale.readerSays")}</Kicker>
          <p className="font-display text-[2.25rem] leading-none tnum">{num(e.read.valueG)} g</p>
          <p className="mt-1 text-ink-2">{t(locale, "j.scale.confidence", { pct: probText(e.read.confidence) })}</p>
          {e.read.confidence < LOW_CONFIDENCE ? (
            <div className="mt-3">
              <Note tone="warn">{t(locale, "j.scale.lowConfidence")}</Note>
            </div>
          ) : (
            <button
              type="button"
              aria-pressed={e.provenance === "read"}
              className="btn btn-secondary mt-3 w-full"
              onClick={() => {
                setTyped("");
                settle(e.read, "", true);
              }}
            >
              <span aria-hidden>✓</span>
              {t(locale, "j.scale.confirm")}
            </button>
          )}
        </Card>
      )}

      <Field
        label={t(locale, e.read ? "j.scale.orType" : "j.scale.type")}
        inputMode="decimal"
        autoComplete="off"
        value={typed}
        placeholder="0.00"
        className="tnum"
        onChange={(ev) => {
          setTyped(ev.target.value);
          settle(e.read, ev.target.value, false);
        }}
      />

      {e.value !== undefined && e.provenance && (
        <p className="flex flex-wrap items-center gap-2 text-lg">
          <span className="font-semibold">{t(locale, "j.scale.using")}</span>
          <span className="font-display text-2xl tnum">{num(e.value)} g</span>
          <ProvenanceBadge provenance={e.provenance} label={t(locale, `prov.${e.provenance}`)} />
        </p>
      )}
      {tooHeavy && <Note tone="bad">{t(locale, "j.scale.waterTooHeavy", { air: num(air!) })}</Note>}

      {which === "water" && (
        <div className="space-y-2">
          <Field
            label={t(locale, "j.scale.temp")}
            inputMode="decimal"
            value={temp}
            className="tnum"
            onChange={(ev) => {
              setTemp(ev.target.value);
              const v = parseNumber(ev.target.value, 40);
              set(v === null ? { tempC: undefined, tempTyped: false } : { tempC: v, tempTyped: true });
            }}
            hint={t(locale, "j.scale.tempHint")}
          />
          <ProvenanceBadge provenance={e.tempTyped ? "typed" : "assumed"} label={t(locale, `prov.${e.tempTyped ? "typed" : "assumed"}`)} />
        </div>
      )}
    </StepFrame>
  );
}

// 5. Probe -----------------------------------------------------------------------------------------

export function ProbeStep(p: StepProps) {
  const { d, update, go, locale } = p;
  const [profile, setProfile] = usePref(PREF.probeProfile);
  const [state, setState] = useState<"idle" | "busy" | string>("idle");
  const [cal, setCal] = useState<string | null>(null);
  const hasBt = useCapability(hasBluetooth);
  const r = d.probe;

  async function take(src: () => Promise<ProbeSource>) {
    setState("busy");
    setCal(null);
    try {
      const probe = await src();
      try {
        // The probe streams readings only once calibrated: try a reading, else run the coupon calibration first.
        const reading = await probe.read().catch(async () => (await probe.calibrate(), probe.read()));
        update({ probe: reading });
      } finally {
        probe.disconnect();
      }
      setState("idle");
    } catch (e) {
      setState(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <StepFrame
      d={d}
      locale={locale}
      title={t(locale, "j.probe.title")}
      back={() => go(-1)}
      next={nextBtn(t(locale, "j.next"), !!r, () => go(1))}
    >
      <p className="text-ink-2">{t(locale, "j.probe.hint")}</p>
      {hasBt ? (
        <button type="button" className="btn btn-secondary w-full" disabled={state === "busy"} onClick={() => take(() => connectBleProbe({ onCal: setCal }))}>
          {t(locale, "j.probe.connect")}
        </button>
      ) : (
        <Note>{t(locale, "j.probe.noBluetooth")}</Note>
      )}
      <Card plate="var(--color-abstain)">
        <Kicker>{t(locale, "j.probe.simTitle")}</Kicker>
        <label className="block">
          <span className="mb-1 block font-semibold">{t(locale, "j.probe.profile")}</span>
          <select
            value={profile}
            onChange={(e) => setProfile(e.target.value)}
            className="min-h-14 w-full rounded-md border-[2.5px] border-ink bg-cream px-3 text-lg font-semibold"
          >
            {PROBE_PROFILES.map((x) => (
              <option key={x} value={x}>
                {t(locale, `j.probe.profile.${x}`)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn btn-secondary mt-3 w-full"
          disabled={state === "busy"}
          onClick={() => take(async () => simulatedProbe(getPref(PREF.probeProfile) as ProbeProfile))}
        >
          {t(locale, "j.probe.simulate")}
        </button>
      </Card>
      {cal && state === "busy" && (
        <div aria-live="polite">
          <Note tone={cal === "fail" ? "bad" : "info"}>{t(locale, `j.probe.cal.${cal}`)}</Note>
        </div>
      )}
      {state !== "idle" && state !== "busy" && <Note tone="warn">{t(locale, "j.probe.bleFailed", { error: state })}</Note>}

      {r && (
        <Card plate={r.provenance === "simulated" ? "var(--color-abstain)" : undefined} tint={r.provenance === "simulated" ? "var(--color-sand)" : undefined}>
          {r.provenance === "simulated" && <SimulatedLabel locale={locale} />}
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 [overflow-wrap:anywhere]">
            <dt>{t(locale, "j.probe.surface")}</dt>
            <dd className="font-display text-xl tnum">{num(r.surfaceIndex)}</dd>
            <dt>{t(locale, "j.probe.depth")}</dt>
            <dd className="font-display text-xl tnum">{num(r.depthIndex)}</dd>
            <dt>{t(locale, "j.probe.ferro")}</dt>
            <dd className="font-semibold">{t(locale, r.ferromagnetic ? "j.yes" : "j.no")}</dd>
          </dl>
          <div className="mt-2">
            <ProvenanceBadge provenance={r.provenance} label={t(locale, `prov.${r.provenance}`)} />
          </div>
        </Card>
      )}
      {r === null && <Note>{t(locale, "j.probe.skipped")}</Note>}
      <button
        type="button"
        className="btn btn-secondary w-full"
        onClick={() => {
          update({ probe: null });
          go(1);
        }}
      >
        {t(locale, "j.probe.skip")}
      </button>
    </StepFrame>
  );
}

export function SimulatedLabel({ locale }: { locale: Locale }) {
  return (
    <p className="mb-3 inline-flex max-w-full items-center gap-2 rounded-md border-[2.5px] border-ink bg-cream px-3 py-1 text-[min(1.125rem,6vw)] font-bold tracking-[0.08em] [overflow-wrap:anywhere]">
      <span aria-hidden>◇</span>
      {t(locale, "j.simulated")}
    </p>
  );
}

// 6. Declaration -----------------------------------------------------------------------------------

const KARATS: Karat[] = [24, 22, 20, 18, 14];
const PIECES: PieceType[] = ["chain", "ring", "bangle", "earring", "pendant", "coin", "bar", "other"];
const PICTO: Record<PieceType, ReactNode> = {
  chain: <path d="M4 12a3 3 0 0 1 3-3h3a3 3 0 0 1 0 6H7a3 3 0 0 1-3-3zM14 9h3a3 3 0 0 1 0 6h-3a3 3 0 0 1 0-6z" />,
  ring: (
    <>
      <circle cx="12" cy="14" r="6" />
      <path d="M9.5 5h5l-2.5 3z" />
    </>
  ),
  bangle: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="5.5" />
    </>
  ),
  earring: (
    <>
      <path d="M12 3a3 3 0 0 1 3 3c0 2-3 2-3 5" />
      <circle cx="12" cy="16" r="4" />
    </>
  ),
  pendant: (
    <>
      <path d="M4 4c2 4 5 6 8 6s6-2 8-6" />
      <path d="M12 10l4 5-4 5-4-5z" />
    </>
  ),
  coin: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v8M9.5 10h5" />
    </>
  ),
  bar: <path d="M3 16l3-7h12l3 7zM7.5 12.5h9" />,
  other: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M10 10a2 2 0 1 1 3 1.7c-.6.4-1 .8-1 1.6M12 16.5v.5" />
    </>
  ),
};

export function DeclareStep(p: StepProps) {
  const { d, update, go, locale } = p;
  const x = d.declaration ?? {};
  const set = (patch: Partial<Declaration>) => update({ declaration: { ...x, ...patch } });
  const ok = stepDone(d, STEPS.indexOf("declare"));
  const [invalid, setInvalid] = useState<string | null>(null);

  function decideNow() {
    const m = buildMeasurement(d, Number(getPref(PREF.scaleRes)));
    if (!m) return;
    const r = decideSafely(m, x as Declaration);
    if ("error" in r) return setInvalid(r.error);
    setInvalid(null);
    update({ verdict: r.verdict });
    go(1);
  }

  const yesNo = (key: "hollowPossible" | "hasStones") => (
    <div className="grid grid-cols-2 gap-2">
      {[true, false].map((v) => (
        <Choice key={String(v)} on={x[key] === v} onClick={() => set({ [key]: v })} className="min-w-0">
          {t(locale, v ? "j.yes" : "j.no")}
        </Choice>
      ))}
    </div>
  );

  return (
    <StepFrame d={d} locale={locale} title={t(locale, "j.declare.title")} back={() => go(-1)} next={nextBtn(t(locale, "j.declare.decide"), ok, decideNow)}>
      <fieldset className="min-w-0 [overflow-wrap:anywhere]">
        <legend className="mb-2 font-semibold">{t(locale, "j.declare.karat")}</legend>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(3.5rem,1fr))] gap-2">
          {KARATS.map((k) => (
            <Choice key={k} corner on={x.karat === k} onClick={() => set({ karat: k })} className="whitespace-nowrap px-1 font-display">
              {`${k}K`}
            </Choice>
          ))}
        </div>
      </fieldset>
      <fieldset className="min-w-0 [overflow-wrap:anywhere]">
        <legend className="mb-2 font-semibold">{t(locale, "j.declare.piece")}</legend>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
          {PIECES.map((pt) => (
            <Choice
              key={pt}
              corner
              on={x.pieceType === pt}
              onClick={() => set({ pieceType: pt })}
              className="px-1 py-2 text-base [overflow-wrap:anywhere]"
              icon={
                <svg aria-hidden viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {PICTO[pt]}
                </svg>
              }
            >
              {t(locale, `j.piece.${pt}`)}
            </Choice>
          ))}
        </div>
      </fieldset>
      <fieldset className="min-w-0 [overflow-wrap:anywhere]">
        <legend className="mb-2 font-semibold">{t(locale, "j.declare.hollow")}</legend>
        {yesNo("hollowPossible")}
      </fieldset>
      <fieldset className="min-w-0 [overflow-wrap:anywhere]">
        <legend className="font-semibold">{t(locale, "j.declare.stones")}</legend>
        <p className="mb-2 text-ink-2">{t(locale, "j.declare.stonesHint")}</p>
        {yesNo("hasStones")}
      </fieldset>
      {invalid && <Note tone="bad">{t(locale, "j.declare.invalid", { error: invalid })}</Note>}
    </StepFrame>
  );
}
