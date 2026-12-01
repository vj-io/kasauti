"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Actions, Choice, Field, Kicker, Note } from "@/components/jeweller/bits";
import { newDeviceKey, t } from "@/components/jeweller/deps";
import { Card } from "@/components/ui";
import { useLocale } from "@/lib/locale-context";
import { getOperator, saveDeviceKey, saveOperator, syncNow, type LocalOperator } from "@/lib/offline/db";
import { warmUpEngine } from "@/lib/offline/engine";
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
  const [joinCode, setJoinCode] = useState("");
  const [refused, setRefused] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"registered" | "queued" | null>(null);
  const [issued, setIssued] = useState<string | null>(null);
  const [orgs, setOrgs] = useState<Org[]>([]);

  useEffect(() => {
    // Setting up the phone is the one visit sure to be online: load the fingerprint engine now,
    // once the service worker controls the page so it keeps the files, and the first test can
    // run with no network.
    warmUpEngine();
    fetch("/api/orgs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { orgs?: Org[] } | null) => setOrgs(j?.orgs ?? []))
      .catch(() => {}); // offline: typing the name still works
  }, []);

  useEffect(() => {
    getOperator().then((op) => {
      if (!op || op.demo) return; // a demo profile is not this phone's own: set up from blank
      setExisting(op);
      setName(op.name);
      setRole(op.role);
      setOrgName(op.orgName);
      setBranch(op.branch ?? "");
      setJoinCode(op.joinCode ?? "");
      if (op.status === "pending" && op.error?.startsWith("join_code")) setRefused(op.error);
    });
  }, []);

  // A refusal arrives after Save, with the field below the fold: bring the field to the operator.
  useEffect(() => {
    if (!refused) return;
    const el = document.getElementById("join-code");
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  }, [refused]);

  const lender = role !== "jeweller";
  const choices = orgs.filter((o) => o.kind === (lender ? "lender" : "jeweller"));
  const ready = name.trim() && orgName.trim();
  // An org that already exists may have a join code (the server says if it is missing or wrong).
  const known = orgs.some((o) => o.name.trim().toLowerCase() === orgName.trim().toLowerCase());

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
        joinCode: joinCode.trim() || undefined,
      });
      if (navigator.onLine) await syncNow().catch(() => {});
      const op = await getOperator();
      if (op?.status === "pending" && op.error?.startsWith("join_code")) return setRefused(op.error); // stay on the form
      if (op?.issuedJoinCode) {
        setIssued(op.issuedJoinCode);
        await saveOperator({ ...op, issuedJoinCode: undefined }); // shown here, so Home need not show it again
      }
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
          {issued && (
            <Card plate="var(--color-ok)">
              <Kicker>{t(locale, "d.join.issuedTitle")}</Kicker>
              <p className="font-display text-[min(2.25rem,11vw)] leading-none tracking-[0.06em] tnum [overflow-wrap:anywhere]">{issued}</p>
              <p className="mt-2">{t(locale, "d.join.issuedBody", { org: orgName.trim() })}</p>
            </Card>
          )}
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
          onChange={(e) => (setOrgName(e.target.value), setRefused(null))}
          placeholder={lender ? "Lender A — Co-op Bank (demo)" : "Kundanvi Jewels (demo)"}
          required
        />
        {(known || refused) && (
          <Field
            id="join-code"
            label={t(locale, "d.join.label")}
            value={joinCode}
            onChange={(e) => (setJoinCode(e.target.value.toUpperCase()), setRefused(null))}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            className="font-semibold tracking-[0.08em]"
            hint={t(locale, "d.join.hint", { org: orgName.trim() })}
            aria-invalid={!!refused}
          />
        )}
        {refused && <Note tone="bad">{t(locale, `d.join.${refused}`, { org: orgName.trim() })}</Note>}
        {lender && <Field label={t(locale, "j.onboard.branch")} value={branch} onChange={(e) => setBranch(e.target.value)} />}
        <Note>{t(locale, "j.onboard.privacy")}</Note>
        {!existing && (
          <Link href="/demo" className="inline-flex min-h-12 items-center font-semibold underline decoration-2 underline-offset-4">
            {t(locale, "d.join.demoLink")}
          </Link>
        )}
      </form>
    </AppShell>
  );
}
