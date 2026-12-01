"use client";
// Photo capture: live viewfinder (getUserMedia) when the phone allows it, the system camera
// (<input capture>) always. Every photo is downscaled, JPEG-encoded and passed through the
// quality gate before it is accepted.
import { useEffect, useRef, useState } from "react";
import { Note } from "@/components/jeweller/bits";
import { assessQuality, fingerprintClient, t } from "@/components/jeweller/deps";
import { hasLiveCamera, useCapability } from "@/components/jeweller/prefs";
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

export function Camera({ shape, locale, onAccepted }: { shape: "round" | "display"; locale: Locale; onAccepted: (jpeg: Blob) => void | Promise<void> }) {
  const video = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const canLive = useCapability(hasLiveCamera);
  const [started, setLive] = useState<"starting" | "on" | "off">("starting");
  const live = canLive ? started : "off";
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<Issue | null>(null);

  // Load OpenCV in the worker while the operator frames the shot, so issuing the record (and an
  // offline test later) does not wait for the 13 MB file. The service worker keeps it.
  useEffect(() => {
    if (shape === "round") fingerprintClient.warmUp().catch(() => {});
  }, [shape]);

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
      await onAccepted(r.jpeg);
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
