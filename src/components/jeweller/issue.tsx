"use client";
// Steps 8–9: optional valuation slip, then issue the signed record and share it.
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Choice, Field, Kicker, Note } from "@/components/jeweller/bits";
import {
  encryptPhoto,
  fingerprintClient,
  keyToB64url,
  newRecordKey,
  sha256Hex,
  signWithStoredKey,
  t,
} from "@/components/jeweller/deps";
import { assemblePayload, isSimulated, parseNumber, safeValuation, shareUrl, whatsappUrl } from "@/components/jeweller/logic";
import { getPref, PREF } from "@/components/jeweller/prefs";
import { StepFrame, type StepProps } from "@/components/jeweller/steps";
import { Card, ProvenanceBadge } from "@/components/ui";
import { LOCALES, num } from "@/lib/i18n";
import { getDeviceKey, getOperator, getPhoto, saveIssued, syncNow, type LocalPhoto } from "@/lib/offline/db";
import type { CheckEvent, PhotoKind, RecordPayload } from "@/lib/types";

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

// 8. Valuation -------------------------------------------------------------------------------------

export function ValueStep(p: StepProps) {
  const { d, update, go, locale } = p;
  const v = d.verdict!;
  const net = d.air.value!;
  const [rate, setRate] = useState(d.valuation ? String(d.valuation.ratePerGram24k.value) : "");
  const [deds, setDeds] = useState<{ label: string; amount: string }[]>(
    d.valuation?.deductions.map((x) => ({ label: x.label, amount: String(x.amountINR) })) ?? [],
  );
  const canValue = v.outcome === "consistent" && !!v.karatRange;
  const rateN = parseNumber(rate, 1_000_000);
  const dedList = deds.filter((x) => x.label.trim() && parseNumber(x.amount) !== null).map((x) => ({ label: x.label.trim(), amountINR: parseNumber(x.amount)! }));
  const slip =
    canValue && rateN !== null
      ? safeValuation({ value: rateN, unit: "INR/g", provenance: "typed", at: new Date().toISOString() }, net, v.karatRange!, v.declared.karat, dedList)
      : null;
  const val = slip && "valuation" in slip ? slip.valuation : null;

  const skip = () => {
    update({ valuation: null });
    go(1);
  };

  return (
    <StepFrame
      d={d}
      locale={locale}
      title={t(locale, "j.value.title")}
      back={() => go(-1)}
      next={
        canValue ? (
          <button
            type="button"
            className="btn"
            disabled={!val}
            onClick={() => {
              update({ valuation: val });
              go(1);
            }}
          >
            {t(locale, "j.value.add")}
          </button>
        ) : (
          <button type="button" className="btn" onClick={skip}>
            {t(locale, "j.next")}
          </button>
        )
      }
    >
      {!canValue ? (
        <Note>{t(locale, "j.value.notOffered")}</Note>
      ) : (
        <>
          <Field
            label={t(locale, "j.value.rate")}
            inputMode="decimal"
            value={rate}
            placeholder="0"
            className="tnum"
            onChange={(e) => setRate(e.target.value)}
            hint={<ProvenanceBadge provenance="typed" label={t(locale, "prov.typed")} />}
          />
          <div className="space-y-3">
            <Kicker>{t(locale, "j.value.deductions")}</Kicker>
            {deds.map((x, i) => (
              <div key={i} className="grid grid-cols-[1fr_7rem] gap-2">
                <Field
                  label={t(locale, "j.value.dedLabel")}
                  value={x.label}
                  onChange={(e) => setDeds(deds.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))}
                />
                <Field
                  label="₹"
                  inputMode="decimal"
                  value={x.amount}
                  className="tnum"
                  onChange={(e) => setDeds(deds.map((y, j) => (j === i ? { ...y, amount: e.target.value } : y)))}
                />
              </div>
            ))}
            <button type="button" className="btn btn-secondary w-full" onClick={() => setDeds([...deds, { label: "", amount: "" }])}>
              {t(locale, "j.value.addDeduction")}
            </button>
          </div>
          {slip && "error" in slip && <Note tone="bad">{t(locale, "j.value.invalid", { error: slip.error })}</Note>}
          {val && (
            <Card plate="var(--color-ok)">
              <Kicker>{t(locale, "j.value.slip")}</Kicker>
              <p className="font-display text-[1.75rem] leading-tight tnum [overflow-wrap:anywhere]">
                {inr(val.valueLowINR)} – {inr(val.valueHighINR)}
              </p>
              <p className="mt-2 text-ink-2">
                {t(locale, "j.value.math", {
                  net: num(net),
                  low: num(val.purityLow * 100, 1),
                  high: num(val.purityHigh * 100, 1),
                  rate: inr(val.ratePerGram24k.value),
                })}
              </p>
              {v.karatRange!.high > v.declared.karat && <p className="mt-1 text-ink-2">{t(locale, "j.value.capped", { karat: v.declared.karat })}</p>}
              {val.deductions.map((x, i) => (
                <p key={i} className="tnum">
                  − {x.label}: {inr(x.amountINR)}
                </p>
              ))}
            </Card>
          )}
          <button type="button" className="btn btn-secondary w-full" onClick={skip}>
            {t(locale, "j.value.skip")}
          </button>
        </>
      )}
    </StepFrame>
  );
}

// 9. Issue -----------------------------------------------------------------------------------------

async function issue(p: StepProps) {
  const { d } = p;
  const [op, deviceKey] = await Promise.all([getOperator(), getDeviceKey()]);
  if (!op || !deviceKey) throw new Error("no-operator");
  const recordId = crypto.randomUUID();
  const key = await newRecordKey();
  const keyB64 = await keyToB64url(key);

  const enc: LocalPhoto[] = [];
  const raw = Object.entries(d.photos) as [PhotoKind, string][];
  const extra: [PhotoKind, string | undefined][] = [
    ["scale_air", d.air.photoId],
    ["scale_water", d.water.photoId],
  ];
  let closeup: Blob | undefined;
  for (const [kind, id] of [...raw, ...extra]) {
    const ph = id ? await getPhoto(id) : undefined;
    if (!ph?.blob) continue;
    if (kind === "closeup") closeup = ph.blob;
    const { iv, ciphertext } = await encryptPhoto(key, new Uint8Array(await ph.blob.arrayBuffer()));
    enc.push({ id: crypto.randomUUID(), kind, recordId, iv, ciphertext, sha256: sha256Hex(ciphertext), sync: "queued" });
  }

  let fingerprint: RecordPayload["fingerprint"];
  try {
    if (closeup) fingerprint = await fingerprintClient.extract(closeup);
  } catch {}

  const now = new Date().toISOString();
  const payload = assemblePayload({
    draft: d,
    operator: op,
    scaleResolutionG: Number(getPref(PREF.scaleRes)),
    recordId,
    now,
    photos: enc.map((x) => ({ id: x.id, kind: x.kind, sha256: x.sha256! })),
    fingerprint,
  });
  const signed = signWithStoredKey(payload, deviceKey);
  const rawIds = [...raw.map(([, id]) => id), d.air.photoId, d.water.photoId].filter((x): x is string => !!x);
  // One "test" check event per issued record, so lender and shop dashboards count tests. Queued with the record.
  const event: CheckEvent = {
    id: crypto.randomUUID(),
    orgId: op.operator?.orgId ?? "",
    kind: "test",
    recordId,
    pieceWeightG: payload.measurement.weightAir.value,
    result: payload.verdict.outcome,
    detail: { engineVersion: payload.verdict.engineVersion, declaredKarat: payload.declaration.karat, pieceType: payload.declaration.pieceType, simulated: isSimulated(payload.measurement) },
    createdAt: now,
  };
  await saveIssued({ recordId, version: 1, signed, keyB64, sync: "queued", createdAt: now }, enc, rawIds, event);
  p.update({ issued: { recordId, keyB64, at: now } });
  if (navigator.onLine) syncNow().catch(() => {});
  return !!fingerprint;
}

export function IssueStep(p: StepProps & { startNext: () => void }) {
  const { d, go, locale } = p;
  const [state, setState] = useState<"idle" | "busy" | "error" | "no-operator">("idle");
  const [noFingerprint, setNoFingerprint] = useState(false);

  if (d.issued) return <Shared {...p} noFingerprint={noFingerprint} />;

  async function run() {
    setState("busy");
    try {
      setNoFingerprint(!(await issue(p)));
      setState("idle");
    } catch (e) {
      setState(e instanceof Error && e.message === "no-operator" ? "no-operator" : "error");
    }
  }

  const v = d.verdict!;
  const photos = Object.keys(d.photos).length + (d.air.photoId ? 1 : 0) + (d.water.photoId ? 1 : 0);
  return (
    <StepFrame
      d={d}
      locale={locale}
      title={t(locale, "j.issue.title")}
      back={() => go(-1)}
      next={
        <button type="button" className="btn" disabled={state === "busy"} onClick={run}>
          {state === "busy" ? t(locale, "j.issue.busy") : t(locale, "j.issue.go")}
        </button>
      }
    >
      <Card>
        <Kicker>{t(locale, "j.issue.contains")}</Kicker>
        <ul className="space-y-1">
          <li>
            <span aria-hidden>✓ </span>
            {t(locale, "j.issue.itemVerdict", { outcome: t(locale, `outcome.${v.outcome}`) })}
          </li>
          <li>
            <span aria-hidden>✓ </span>
            {t(locale, "j.issue.itemReadings")}
          </li>
          <li>
            <span aria-hidden>✓ </span>
            {t(locale, "j.issue.itemPhotos", { n: photos })}
          </li>
          {d.valuation && (
            <li>
              <span aria-hidden>✓ </span>
              {t(locale, "j.issue.itemValuation")}
            </li>
          )}
          <li>
            <span aria-hidden>✓ </span>
            {t(locale, d.consent?.registry ? "j.issue.itemRegistryYes" : "j.issue.itemRegistryNo")}
          </li>
          {d.huid && (
            <li>
              <span aria-hidden>✓ </span>
              {t(locale, "x.huid.label")}: <span className="font-mono font-semibold">{d.huid.value}</span>
            </li>
          )}
        </ul>
      </Card>
      <Note>{t(locale, "j.issue.privacy")}</Note>
      {state === "error" && <Note tone="bad">{t(locale, "j.issue.error")}</Note>}
      {state === "no-operator" && <Note tone="bad">{t(locale, "j.issue.noOperator")}</Note>}
    </StepFrame>
  );
}

function Shared(p: StepProps & { startNext: () => void; noFingerprint: boolean }) {
  const { d, locale, startNext, noFingerprint } = p;
  const { recordId, keyB64 } = d.issued!;
  const url = shareUrl(window.location.origin, recordId, keyB64); // client-only: rendered after IndexedDB loads
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [lang, setLang] = useState(d.consent?.locale ?? locale);

  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: "M", color: { dark: "#2a2019", light: "#fff8e8" } }).then(setQr);
  }, [url]);

  const outcome = d.verdict!.outcome;
  const waText = t(lang, "j.issue.waText", { outcome: t(lang, `outcome.${outcome}`), url });

  return (
    <StepFrame
      d={d}
      locale={locale}
      title={t(locale, "j.issue.doneTitle")}
      next={
        <button type="button" className="btn" onClick={startNext}>
          {t(locale, "j.issue.next")}
        </button>
      }
    >
      <Note>{t(locale, "j.issue.saved")}</Note>
      {noFingerprint && <Note tone="warn">{t(locale, "j.issue.noFingerprint")}</Note>}
      <div className="mx-auto w-full max-w-[18rem]">
        <Card className="!p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
          {qr ? <img src={qr} alt={t(locale, "j.issue.qrAlt")} className="aspect-square w-full" /> : <div className="aspect-square w-full" />}
        </Card>
      </div>
      <p className="rounded-md border-[2px] border-ink bg-cream px-3 py-2 font-mono text-sm [overflow-wrap:anywhere]">{url}</p>
      <div>
        <Kicker>{t(locale, "j.issue.messageLang")}</Kicker>
        <div className="flex flex-wrap gap-2">
          {LOCALES.map((l) => (
            <Choice key={l.code} on={lang === l.code} onClick={() => setLang(l.code)}>
              <span lang={l.code}>{l.label}</span>
            </Choice>
          ))}
        </div>
      </div>
      <div className="grid gap-3">
        <a className="btn btn-secondary" href={whatsappUrl(waText)} target="_blank" rel="noopener noreferrer">
          {t(locale, "j.issue.whatsapp")}
        </a>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            navigator.clipboard
              ?.writeText(url)
              .then(() => setCopied(true))
              .catch(() => setCopied(false))
          }
        >
          <span aria-hidden>{copied ? "✓" : "⧉"}</span>
          {t(locale, copied ? "j.issue.copied" : "j.issue.copy")}
        </button>
        <a className="btn btn-secondary" href={url}>
          {t(locale, "j.records.open")}
        </a>
      </div>
    </StepFrame>
  );
}
