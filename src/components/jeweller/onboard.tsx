"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Actions, Choice, Field, Note } from "@/components/jeweller/bits";
import { fingerprintClient, newDeviceKey, t } from "@/components/jeweller/deps";
import { useLocale } from "@/lib/locale-context";
import { getOperator, saveDeviceKey, saveOperator, syncNow, type LocalOperator } from "@/lib/offline/db";
import type { Role } from "@/lib/types";

const ROLES: Role[] = ["jeweller", "appraiser", "risk"];
type Org = { id: string; name: string; kind: "jeweller" | "lender" };

export function Onboard() {
  const { locale } = useLocale();
  const router = useRouter();
  const [existing, setExisting] = useState<LocalOperator | null>(null);
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("jeweller");
  const [orgName, setOrgName] = useState("");
  const [branch, setBranch] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"registered" | "queued" | null>(null);
  const [orgs, setOrgs] = useState<Org[]>([]);

  useEffect(() => {
    // Setting up the phone is the one visit sure to be online: fetch the fingerprint engine now
    // (the service worker keeps it), so the first test can run with no network.
    fingerprintClient.warmUp().catch(() => {});
    fetch("/api/orgs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { orgs?: Org[] } | null) => setOrgs(j?.orgs ?? []))
      .catch(() => {}); // offline: typing the name still works
  }, []);

  useEffect(() => {
    getOperator().then((op) => {
      if (!op) return;
      setExisting(op);
      setName(op.name);
      setRole(op.role);
      setOrgName(op.orgName);
      setBranch(op.branch ?? "");
    });
  }, []);

  const lender = role !== "jeweller";
  const choices = orgs.filter((o) => o.kind === (lender ? "lender" : "jeweller"));
  const ready = name.trim() && orgName.trim();

  async function save() {
    setBusy(true);
    try {
      let devicePubKey = existing?.devicePubKey;
      if (!devicePubKey) {
        const k = await newDeviceKey();
        await saveDeviceKey(k.stored);
        devicePubKey = k.publicKeyHex;
      }
      await saveOperator({
        localId: existing?.localId ?? crypto.randomUUID(),
        name: name.trim(),
        role,
        orgName: orgName.trim(),
        branch: lender && branch.trim() ? branch.trim() : undefined,
        devicePubKey,
        status: "pending",
        createdAt: new Date().toISOString(),
      });
      if (navigator.onLine) await syncNow().catch(() => {});
      const op = await getOperator();
      setResult(op?.status === "registered" ? "registered" : "queued");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <AppShell
        tab="settings"
        actions={
          <Actions
            next={
              <button type="button" className="btn" onClick={() => router.push("/")}>
                {t(locale, "j.onboard.continue")}
              </button>
            }
          />
        }
      >
        <div className="wipe space-y-4">
          <h1 className="font-display text-[1.75rem] leading-tight">{t(locale, "j.onboard.doneTitle")}</h1>
          <Note tone={result === "registered" ? "info" : "warn"}>{t(locale, result === "registered" ? "j.onboard.registered" : "j.onboard.queued")}</Note>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      tab="settings"
      actions={
        <Actions
          back={existing ? { label: t(locale, "j.back"), onClick: () => router.back() } : undefined}
          next={
            <button type="button" className="btn" disabled={!ready || busy} onClick={save}>
              {busy ? t(locale, "j.onboard.saving") : t(locale, "j.onboard.save")}
            </button>
          }
        />
      }
    >
      <form className="space-y-5" onSubmit={(e) => (e.preventDefault(), ready && save())}>
        <div>
          <h1 className="font-display text-[1.75rem] leading-tight">{t(locale, existing ? "j.onboard.editTitle" : "j.onboard.title")}</h1>
          <p className="mt-1 text-ink-2">{t(locale, "j.onboard.lead")}</p>
        </div>
        <Field label={t(locale, "j.onboard.name")} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
        <fieldset>
          <legend className="mb-2 font-semibold">{t(locale, "j.onboard.role")}</legend>
          <div className="grid gap-2">
            {ROLES.map((r) => (
              <Choice key={r} on={role === r} onClick={() => setRole(r)} className="!items-start text-left">
                <span>
                  {t(locale, `j.role.${r}`)}
                  <span className={`block text-sm font-medium ${role === r ? "" : "text-ink-2"}`}>{t(locale, `j.role.${r}.hint`)}</span>
                </span>
              </Choice>
            ))}
          </div>
        </fieldset>
        {choices.length > 0 && (
          <fieldset>
            <legend className="mb-2 font-semibold">{t(locale, "j.onboard.pickOrg")}</legend>
            <div className="grid gap-2">
              {choices.map((o) => (
                <Choice key={o.id} on={orgName === o.name} onClick={() => setOrgName(o.name)} className="!items-start text-left [overflow-wrap:anywhere]">
                  {o.name}
                </Choice>
              ))}
            </div>
            <p className="mt-2 text-ink-2">{t(locale, "j.onboard.orNew")}</p>
          </fieldset>
        )}
        <Field
          label={t(locale, lender ? "j.onboard.lenderOrg" : "j.onboard.shop")}
          value={orgName}
          onChange={(e) => setOrgName(e.target.value)}
          placeholder={lender ? "Lender A — Co-op Bank (demo)" : "Kundanvi Jewels (demo)"}
          required
        />
        {lender && <Field label={t(locale, "j.onboard.branch")} value={branch} onChange={(e) => setBranch(e.target.value)} />}
        <Note>{t(locale, "j.onboard.privacy")}</Note>
      </form>
    </AppShell>
  );
}
