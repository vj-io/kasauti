"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Choice, Kicker, Note } from "@/components/jeweller/bits";
import { connectBleProbe, PROBE_PROFILES, t } from "@/components/jeweller/deps";
import { hasBluetooth, PREF, useCapability, usePref } from "@/components/jeweller/prefs";
import { Card } from "@/components/ui";
import { LOCALES } from "@/lib/i18n";
import { useLocale } from "@/lib/locale-context";
import { clearAll, getOperator, listRecords, type LocalOperator } from "@/lib/offline/db";

const RESOLUTIONS = ["0.1", "0.01", "0.001"];

export function Settings() {
  const { locale, setLocale } = useLocale();
  const [op, setOp] = useState<LocalOperator | null>(null);
  const [res, setRes] = usePref(PREF.scaleRes);
  const [profile, setProfile] = usePref(PREF.probeProfile);
  const [ble, setBle] = useState<"idle" | "busy" | "ok" | string>("idle");
  const [confirm, setConfirm] = useState<number | null>(null);
  const hasBt = useCapability(hasBluetooth);

  useEffect(() => {
    getOperator().then((o) => setOp(o ?? null));
  }, []);

  async function pair() {
    setBle("busy");
    try {
      await connectBleProbe();
      setBle("ok");
    } catch (e) {
      setBle(e instanceof Error ? e.message : String(e));
    }
  }

  async function askClear() {
    const recs = await listRecords();
    setConfirm(recs.filter((r) => r.sync !== "synced").length);
  }

  async function clear() {
    await clearAll();
    try {
      for (const p of Object.values(PREF)) localStorage.removeItem(p.key);
    } catch {}
    // Full reload on purpose: every mounted screen must drop what it read from the deleted store.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/");
  }

  return (
    <AppShell tab="settings">
      <div className="space-y-6">
        <h1 className="font-display text-[1.75rem] leading-tight">{t(locale, "j.settings.title")}</h1>

        <section>
          <Kicker>{t(locale, "j.shell.language")}</Kicker>
          <div className="flex flex-wrap gap-2">
            {LOCALES.map((l) => (
              <Choice key={l.code} on={locale === l.code} onClick={() => setLocale(l.code)}>
                <span lang={l.code}>{l.label}</span>
              </Choice>
            ))}
          </div>
        </section>

        <section>
          <Kicker>{t(locale, "j.settings.operator")}</Kicker>
          <Card>
            {op ? (
              <>
                <p className="text-xl font-semibold">{op.name}</p>
                <p className="text-ink-2">
                  {t(locale, `j.role.${op.role}`)} · {op.orgName}
                  {op.branch ? ` · ${op.branch}` : ""}
                </p>
                <p className="mt-1 font-semibold">
                  <span aria-hidden>{op.status === "registered" ? "✓ " : "↑ "}</span>
                  {t(locale, op.status === "registered" ? "j.settings.registered" : "j.settings.pending")}
                </p>
              </>
            ) : (
              <p className="text-ink-2">{t(locale, "j.settings.noOperator")}</p>
            )}
            <Link href="/onboard" className="btn btn-secondary mt-3 w-full">
              {t(locale, op ? "j.settings.editOperator" : "j.home.setup")}
            </Link>
          </Card>
        </section>

        <section>
          <Kicker>{t(locale, "j.settings.scale")}</Kicker>
          <div className="flex flex-wrap gap-2">
            {RESOLUTIONS.map((r) => (
              <Choice key={r} on={res === r} onClick={() => setRes(r)}>
                <span className="tnum">{r} g</span>
              </Choice>
            ))}
          </div>
          <p className="mt-2 text-ink-2">{t(locale, "j.settings.scaleHint")}</p>
        </section>

        <section className="space-y-3">
          <Kicker>{t(locale, "j.settings.probe")}</Kicker>
          {hasBt ? (
            <button type="button" className="btn btn-secondary w-full" onClick={pair} disabled={ble === "busy"}>
              {t(locale, "j.settings.pair")}
            </button>
          ) : (
            <Note>{t(locale, "j.probe.noBluetooth")}</Note>
          )}
          {ble === "ok" && <Note>{t(locale, "j.settings.paired")}</Note>}
          {ble !== "idle" && ble !== "ok" && ble !== "busy" && <Note tone="warn">{t(locale, "j.probe.bleFailed", { error: ble })}</Note>}
          <label className="block">
            <span className="mb-1 block font-semibold">{t(locale, "j.probe.profile")}</span>
            <select
              value={profile}
              onChange={(e) => setProfile(e.target.value)}
              className="min-h-14 w-full rounded-md border-[2.5px] border-ink bg-cream px-3 text-lg font-semibold"
            >
              {PROBE_PROFILES.map((p) => (
                <option key={p} value={p}>
                  {t(locale, `j.probe.profile.${p}`)}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="space-y-3">
          <Kicker>{t(locale, "j.settings.data")}</Kicker>
          {confirm === null ? (
            <button type="button" className="btn btn-secondary w-full" onClick={askClear}>
              {t(locale, "j.settings.clear")}
            </button>
          ) : (
            <Card plate="var(--color-notgold)">
              <p className="font-semibold">{t(locale, "j.settings.clearConfirm")}</p>
              {confirm > 0 && <p className="mt-1">{t(locale, "j.settings.clearUnsynced", { n: confirm })}</p>}
              <div className="mt-3 grid gap-3">
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ ["--plate" as string]: "var(--color-notgold)", color: "var(--color-notgold-ink)" }}
                  onClick={clear}
                >
                  {t(locale, "j.settings.clearYes")}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setConfirm(null)}>
                  {t(locale, "j.cancel")}
                </button>
              </div>
            </Card>
          )}
        </section>
      </div>
    </AppShell>
  );
}
