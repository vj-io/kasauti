"use client";
// Photo capture: live viewfinder (getUserMedia) when the phone allows it, the system camera
// (<input capture>) always, and in the judge demo the bundled sample photos. Every photo is
// downscaled, JPEG-encoded and passed through the quality gate before it is accepted.
import { useEffect, useId, useRef, useState } from "react";
import { SAMPLE_PHOTOS, type SampleName } from "@/app/demo/samples";
import { Note } from "@/components/jeweller/bits";
import { assessQuality, t } from "@/components/jeweller/deps";
import { hasLiveCamera, useCapability } from "@/components/jeweller/prefs";
import { SAMPLE_FILE_PREFIX } from "@/lib/offline/db";
import { useDemoSlot } from "@/lib/offline/demo";
import { warmUpEngine, type EngineState } from "@/lib/offline/engine";
import type { Locale } from "@/lib/types";

type Issue = "blurry" | "dark" | "bright";
const MAX_SIDE = 1280;
const MAX_BYTES = 560_000; // server cap is 600 KB per photo, ciphertext adds 16 bytes

const toBlob = (c: HTMLCanvasElement, q: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", q));

export async function prepPhoto(src: Blob): Promise<{ ok: true; jpeg: Blob } | { ok: false; issues: Issue[] }> {
  const bmp = await createImageBitmap(src);
  const s = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const q = assessQuality(ctx.getImageData(0, 0, c.width, c.height));
  if (!q.ok) return { ok: false, issues: q.issues.length ? q.issues : ["blurry"] };
  let quality = 0.85;
  let jpeg = await toBlob(c, quality);
  while (jpeg.size > MAX_BYTES && quality > 0.4) jpeg = await toBlob(c, (quality -= 0.15));
  return { ok: true, jpeg };
}

function Guide({ shape, locale }: { shape: "round" | "display"; locale: Locale }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
      {shape === "round" ? (
        <div className="aspect-square w-[62%] rounded-full border-[3px] border-dashed border-cream shadow-[0_0_0_3px_var(--color-ink)]" />
      ) : (
        <div className="aspect-[2.2/1] w-[78%] rounded-md border-[3px] border-dashed border-cream shadow-[0_0_0_3px_var(--color-ink)]" />
      )}
      <span className="absolute left-3 top-3 rounded-full border-[2px] border-ink bg-cream px-2.5 py-0.5 text-sm font-semibold text-ink">
        {t(locale, shape === "round" ? "j.cam.guideRound" : "j.cam.guideDisplay")}
      </span>
    </div>
  );
}

/** A bundled sample photo as a File: the name marks it, so a record made with it says DEMO SAMPLE (offline/db saveIssued). */
async function sampleFile(name: SampleName): Promise<File> {
  const res = await fetch(`/demo/${name}.jpg`);
  if (!res.ok) throw new Error(`sample ${name}: HTTP ${res.status}`);
  return new File([await res.blob()], `${SAMPLE_FILE_PREFIX}${name}.jpg`, { type: "image/jpeg" });
}

/** Judge demo only: tap a bundled sample instead of taking a photo. Shown on a sand ground with a DEMO tag. */
export function SamplePhotos({ names, locale, disabled, onPick }: { names: readonly SampleName[]; locale: Locale; disabled?: boolean; onPick: (f: File) => void }) {
  const id = useId();
  const rows = names.length <= 3 && names[0]?.startsWith("scale"); // long labels: one per row
  return (
    <section aria-labelledby={id} className="rounded-md border-[2.5px] border-dashed border-ink bg-sand p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full border-[2px] border-ink bg-cream px-2 text-[13px] font-bold tracking-[0.14em]">{t(locale, "d.band.label")}</span>
        <h2 id={id} className="font-semibold">
          {t(locale, "d.sample.title")}
        </h2>
      </div>
      <p className="mt-1 text-[15px] leading-snug">{t(locale, "d.sample.hint")}</p>
      <ul className={`mt-3 grid gap-2 ${rows ? "" : names.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
        {names.map((n) => (
          <li key={n}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => sampleFile(n).then(onPick, () => {})}
              className={`w-full overflow-hidden rounded-sm border-[2.5px] border-ink bg-cream text-left disabled:opacity-45 ${rows ? "flex min-h-14 items-center gap-3" : "block"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- small static thumbnail */}
              <img src={`/demo/thumb/${n}.jpg`} alt="" width={240} height={180} className={`aspect-[4/3] object-cover ${rows ? "w-24 shrink-0" : "w-full"}`} />
              <span className={`block font-semibold leading-tight ${rows ? "py-1 pr-2" : "px-1.5 py-1 text-[15px]"}`}>
                <span className="sr-only">{t(locale, "d.sample.badge")}: </span>
                {t(locale, `d.sample.${n}`)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const ENGINE_GLYPH: Record<EngineState | "loading", string> = { loading: "◌", "offline-ready": "✓", ready: "◐", unavailable: "!" };

/** The piece-fingerprint engine, loaded while the operator frames the shot; says whether it works offline. */
function EngineStatus({ locale }: { locale: Locale }) {
  const [state, setState] = useState<EngineState | "loading">("loading");
  useEffect(() => {
    let live = true;
    warmUpEngine().then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, []);
  return (
    <p role="status" className="flex items-start gap-2 text-[15px] leading-snug text-ink-2">
      <span aria-hidden className="font-bold text-ink">
        {ENGINE_GLYPH[state]}
      </span>
      {t(locale, `d.engine.${state}`)}
    </p>
  );
}

export function Camera({ shape, locale, onAccepted }: { shape: "round" | "display"; locale: Locale; onAccepted: (jpeg: Blob) => void | Promise<void> }) {
  const video = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const canLive = useCapability(hasLiveCamera);
  const [started, setLive] = useState<"starting" | "on" | "off">("starting");
  const live = canLive ? started : "off";
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<Issue | null>(null);
  const demo = useDemoSlot();

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    if (!canLive) return;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } }, audio: false })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((x) => x.stop());
        stream = s;
        if (video.current) video.current.srcObject = s;
        setLive("on");
      })
      .catch(() => setLive("off"));
    return () => {
      stopped = true;
      stream?.getTracks().forEach((x) => x.stop());
    };
  }, [canLive]);

  async function accept(src: Blob) {
    setBusy(true);
    try {
      const r = await prepPhoto(src);
      if (!r.ok) return setIssue(r.issues[0]);
      setIssue(null);
      // A sample keeps its marked name through the re-encode.
      await onAccepted(src instanceof File && src.name.startsWith(SAMPLE_FILE_PREFIX) ? new File([r.jpeg], src.name, { type: "image/jpeg" }) : r.jpeg);
    } catch {
      setIssue("blurry");
    } finally {
      setBusy(false);
    }
  }

  async function snap() {
    const v = video.current;
    if (!v || !v.videoWidth) return file.current?.click();
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    await accept(await toBlob(c, 0.92));
  }

  return (
    <div className="space-y-3">
      <div className="relative aspect-[4/3] overflow-hidden rounded-md border-[2.5px] border-ink bg-ink">
        <video ref={video} autoPlay playsInline muted hidden={live !== "on"} className="h-full w-full object-cover" />
        <Guide shape={shape} locale={locale} />
      </div>
      {issue && <Note tone="bad">{t(locale, `j.cam.retake.${issue}`)}</Note>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn flex-[2]" disabled={busy} onClick={live === "on" ? snap : () => file.current?.click()}>
          <span aria-hidden>◉</span>
          {busy ? t(locale, "j.cam.checking") : t(locale, issue ? "j.cam.retake" : "j.cam.take")}
        </button>
        {live === "on" && (
          <button type="button" className="btn btn-secondary flex-1" disabled={busy} onClick={() => file.current?.click()}>
            {t(locale, "j.cam.app")}
          </button>
        )}
      </div>
      {shape === "round" && <EngineStatus locale={locale} />}
      {demo && <SamplePhotos names={SAMPLE_PHOTOS[shape]} locale={locale} disabled={busy} onPick={accept} />}
      <input
        ref={file}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-label={t(locale, "j.cam.app")}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) accept(f);
        }}
      />
    </div>
  );
}
