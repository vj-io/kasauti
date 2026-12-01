"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { demoPhotoKey, SAMPLE_PHOTOS, SAMPLE_RECORD_ID } from "@/app/demo/samples";
import { SamplePhotos } from "@/components/jeweller/camera";
import { Card } from "@/components/ui";
import type { CheckEvent, Locale, Operator, Role } from "@/lib/types";
import { DISPLAY } from "@/components/record/parts";
import { parseRecordLink } from "@/components/record/verify";
import { listRecords } from "@/lib/offline/db";
import { switchProfile, useDemoSlot } from "@/lib/offline/demo";
import { warmUpEngine } from "@/lib/offline/engine";
import { assessQuality, getOperator, logEvent, t, useLocale } from "./deps";

/** JSON call to our API with the operator's Bearer token. Throws the server's `{ error }` text. */
export async function api<T>(path: string, token: string | null, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...(body !== undefined && { "content-type": "application/json" }), ...(token && { authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data as { error?: string } | null)?.error ?? `HTTP ${res.status}`);
  return data as T;
}

/** On a step change (not the first render): scroll to the top and move focus to the new step's heading. */
export function useStepFocus(step: unknown) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    const h = document.querySelector<HTMLElement>("main h1");
    if (h) {
      h.tabIndex = -1;
      h.style.outline = "none";
      h.focus({ preventScroll: true });
    }
  }, [step]);
}

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export type Session = { operator: Operator; token: string };

/** Logs a pledge or release check through the phone's outbox: sent now when online, else kept until the network is back. */
export async function logCheck(e: CheckEvent): Promise<true | "queued" | string> {
  try {
    return (await logEvent(e)) === "sent" ? true : "queued";
  } catch (err) {
    return errText(err);
  }
}

const LENDER_TABS = [
  { href: "/lender/pledge", key: "lender.nav.pledge" },
  { href: "/lender/release", key: "lender.nav.release" },
  { href: "/lender/dashboard", key: "lender.nav.dashboard" },
  { href: "/ask", key: "lender.nav.ask" },
];

/** The app shell (lender tab) plus the four lender sections. */
export function Shell({ children }: { children: ReactNode }) {
  const { locale } = useLocale();
  const path = usePathname();
  return (
    <AppShell tab="lender">
      <nav aria-label={t(locale, "lender.nav.label")} className="mb-5 flex flex-wrap gap-1 rounded-md border-[2.5px] border-ink bg-cream p-1 print:hidden">
        {LENDER_TABS.map((x) => {
          const on = path === x.href;
          return (
            <Link
              key={x.href}
              href={x.href}
              aria-current={on ? "page" : undefined}
              className={`flex min-h-12 flex-auto items-center justify-center rounded-sm px-2 text-center text-[15px] leading-tight font-semibold ${on ? "bg-ink text-cream" : "text-ink"}`}
            >
              {t(locale, x.key)}
            </Link>
          );
        })}
      </nav>
      {children}
    </AppShell>
  );
}

/** Shown instead of a lender page to a jeweller's phone, rather than a 403 at the last step.
 *  In the judge demo it switches straight to the Lender B appraiser on the page asked for. */
function RoleGate({ locale }: { locale: Locale }) {
  const demo = useDemoSlot();
  const path = usePathname();
  return (
    <Card plate="var(--color-hollow)">
      <h1 className="text-xl font-bold">{t(locale, "d.gate.title")}</h1>
      <p className="mt-2">{t(locale, "d.gate.body")}</p>
      <div className="mt-4 grid gap-3">
        {demo ? (
          <button type="button" className="btn py-2" onClick={() => switchProfile("lenderB").then(() => window.location.assign(path), () => {})}>
            {t(locale, "d.gate.switch", { who: t(locale, "d.profile.lenderB") })}
          </button>
        ) : (
          <Link href="/demo" className="btn py-2">
            {t(locale, "d.gate.demo")}
          </Link>
        )}
        <Link href="/onboard" className="btn btn-secondary py-2">
          {t(locale, "d.gate.role")}
        </Link>
      </div>
    </Card>
  );
}

// Pledge, release and the dashboard log against a lender's branch; Ask is open to every role.
const LENDER_ROLES: Role[] = ["appraiser", "risk"];

/** Lender page frame: shell + the operator session gate. Children get the session and locale. */
export function LenderPage({ children }: { children: (s: Session, locale: Locale) => ReactNode }) {
  const { locale } = useLocale();
  const path = usePathname();
  const [session, setSession] = useState<Session | "pending" | null | undefined>(undefined);
  useEffect(() => {
    getOperator().then(
      (op) => setSession(op?.status === "registered" && op.token && op.operator ? { operator: op.operator, token: op.token } : op ? "pending" : null),
      () => setSession(null),
    );
  }, []);
  return (
    <Shell>
      {session === undefined ? (
        <p aria-live="polite">{t(locale, "lender.loading")}</p>
      ) : session === null || session === "pending" ? (
        <Card>
          <h1 className="text-xl font-bold">{t(locale, "lender.setup.title")}</h1>
          <p className="mt-2">{t(locale, session === "pending" ? "lender.setup.pending" : "lender.setup.body")}</p>
          <Link href="/onboard" className="btn mt-4">
            {t(locale, "lender.setup.action")}
          </Link>
        </Card>
      ) : path !== "/ask" && !LENDER_ROLES.includes(session.operator.role) ? (
        <RoleGate locale={locale} />
      ) : (
        children(session, locale)
      )}
    </Shell>
  );
}

export function PageTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-5">
      <h1 className={`${DISPLAY} text-[1.75rem] leading-tight`}>{title}</h1>
      {sub && <p className="mt-1 text-ink-2">{sub}</p>}
    </div>
  );
}

export function Notice({ tone = "neutral", children }: { tone?: "neutral" | "bad"; children: ReactNode }) {
  return (
    <p role={tone === "bad" ? "alert" : "status"} className={`rounded-sm border-2 border-ink p-3 font-semibold ${tone === "bad" ? "bg-notgold-tint" : "bg-sand"}`}>
      {children}
    </p>
  );
}

/** A file input that opens the rear camera, styled as a button. */
export function CameraButton({ label, onFile, secondary }: { label: string; onFile: (f: File) => void; secondary?: boolean }) {
  return (
    <label className={`btn w-full cursor-pointer has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-[3px] has-[:focus-visible]:outline-ink has-[:focus-visible]:outline-solid ${secondary ? "btn-secondary" : ""}`}>
      <span aria-hidden>◉</span>
      {label}
      <input
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onFile(f);
        }}
      />
    </label>
  );
}

async function toImageData(file: Blob, longSide = 640): Promise<ImageData> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, longSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return ctx.getImageData(0, 0, c.width, c.height);
}

export type Capture = { blob: Blob; url: string };

/** Close-up capture with the quality gate. Calls onChange(null) on retake. */
export function CloseupCapture({ locale, value, onChange }: { locale: Locale; value: Capture | null; onChange: (c: Capture | null) => void }) {
  const [issues, setIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const demo = useDemoSlot();
  useEffect(() => {
    warmUpEngine(); // load OpenCV while the photo is being framed (through the service worker's cache)
  }, []);
  async function take(f: File) {
    setBusy(true);
    setIssues([]);
    onChange(null);
    try {
      const q = assessQuality(await toImageData(f));
      if (!q.ok) setIssues(q.issues);
      else onChange({ blob: f, url: URL.createObjectURL(f) });
    } catch {
      setIssues(["unreadable"]);
    }
    setBusy(false);
  }
  // ponytail: blob URLs are not revoked (a few photos per session); the result screens keep showing them.
  return (
    <div className="space-y-3">
      <p>{t(locale, "lender.capture.help")}</p>
      {value && (
        // eslint-disable-next-line @next/next/no-img-element -- local blob: preview of the photo just taken
        <img src={value.url} alt={t(locale, "lender.capture.yours")} className="aspect-square w-full max-w-xs rounded-sm border-2 border-ink object-cover" />
      )}
      {issues.map((i) => (
        <Notice key={i} tone="bad">
          {t(locale, `lender.capture.issue.${i}`)}
        </Notice>
      ))}
      {busy ? (
        <p aria-live="polite">{t(locale, "lender.capture.checking")}</p>
      ) : (
        <CameraButton label={t(locale, value || issues.length ? "lender.capture.retake" : "lender.capture.take")} onFile={take} secondary={!!value} />
      )}
      {demo && <SamplePhotos names={SAMPLE_PHOTOS.closeup} locale={locale} disabled={busy} onPick={take} />}
    </div>
  );
}

/** Judge demo only: open the seeded sample chain, or the last record this phone issued, without a QR or a pasted link. */
function DemoRecordShortcuts({ locale, onPick }: { locale: Locale; onPick: (p: { id: string; key?: string }) => void }) {
  const [last, setLast] = useState<{ id: string; key: string } | null>(null);
  useEffect(() => {
    listRecords().then((rs) => rs[0] && setLast({ id: rs[0].recordId, key: rs[0].keyB64 }), () => {});
  }, []);
  return (
    <div className="space-y-2 rounded-md border-[2.5px] border-dashed border-ink bg-sand p-3">
      <p className="flex flex-wrap items-center gap-2 font-semibold">
        <span className="rounded-full border-[2px] border-ink bg-cream px-2 text-[13px] font-bold tracking-[0.14em]">{t(locale, "d.band.label")}</span>
        {t(locale, "d.pick.title")}
      </p>
      <button type="button" className="btn btn-secondary w-full" onClick={() => onPick({ id: SAMPLE_RECORD_ID, key: demoPhotoKey(SAMPLE_RECORD_ID) })}>
        {t(locale, "d.pick.sample")}
      </button>
      {last && (
        <button type="button" className="btn btn-secondary w-full" onClick={() => onPick(last)}>
          {t(locale, "d.pick.last")}
        </button>
      )}
    </div>
  );
}

type BarcodeDetectorCtor = new (o: { formats: string[] }) => { detect(src: ImageBitmapSource): Promise<{ rawValue: string }[]> };
const subscribeNever = () => () => {};

/** Open a record: QR photo (BarcodeDetector when the browser has it) or a pasted link / ID. */
export function RecordPicker({ locale, onPick }: { locale: Locale; onPick: (p: { id: string; key?: string }) => void }) {
  const hasDetector = useSyncExternalStore(subscribeNever, () => "BarcodeDetector" in window, () => true);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const demo = useDemoSlot();
  async function scan(f: File) {
    setError(null);
    try {
      const Detector = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
      const codes = await new Detector({ formats: ["qr_code"] }).detect(await createImageBitmap(f));
      const hit = codes.map((c) => parseRecordLink(c.rawValue)).find(Boolean);
      if (hit) onPick(hit);
      else setError(t(locale, "lender.pick.scanNone"));
    } catch {
      setError(t(locale, "lender.pick.scanNone"));
    }
  }
  return (
    <div className="space-y-4">
      {demo && <DemoRecordShortcuts locale={locale} onPick={onPick} />}
      {hasDetector ? (
        <div className="space-y-2">
          <CameraButton label={t(locale, "lender.pick.scan")} onFile={scan} />
          <p className="text-ink-2">{t(locale, "lender.pick.scanHelp")}</p>
        </div>
      ) : (
        <Notice>{t(locale, "lender.pick.noDetector")}</Notice>
      )}
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          const p = parseRecordLink(text);
          if (p) onPick(p);
          else setError(t(locale, "lender.pick.badLink"));
        }}
      >
        <label htmlFor={inputId} className="block font-semibold">
          {t(locale, "lender.pick.linkLabel")}
        </label>
        <input
          id={inputId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://…/r/…#k=…"
          className="min-h-14 w-full rounded-sm border-2 border-ink bg-cream px-3"
        />
        <button type="submit" className="btn btn-secondary w-full">
          {t(locale, "lender.pick.open")}
        </button>
      </form>
      {error && <Notice tone="bad">{error}</Notice>}
    </div>
  );
}

/** Links with #k seen on this device, so the release check can show the pledge photo. Device-local only. */
const LINKS = "kasauti.lender.keys";
export function rememberKey(id: string, key: string | undefined) {
  if (!key) return;
  try {
    localStorage.setItem(LINKS, JSON.stringify({ ...JSON.parse(localStorage.getItem(LINKS) ?? "{}"), [id]: key }));
  } catch {}
}
export function recallKey(id: string): string | undefined {
  try {
    return JSON.parse(localStorage.getItem(LINKS) ?? "{}")[id];
  } catch {
    return undefined;
  }
}
