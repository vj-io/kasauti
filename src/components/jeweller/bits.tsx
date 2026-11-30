"use client";
// Small pieces shared by the jeweller screens. Styling comes from globals.css tokens and ui.tsx.
import type { InputHTMLAttributes, ReactNode } from "react";

/** A toggle chip (≥ 48 px). Selected = ink fill + check, so the state never relies on colour. */
export function Choice({ on, onClick, children, className = "" }: { on: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex min-h-12 items-center justify-center gap-1.5 rounded-md border-[2.5px] border-ink px-3 py-1.5 font-semibold ${on ? "bg-ink text-cream" : "bg-cream text-ink"} ${className}`}
    >
      {on && <span aria-hidden>✓</span>}
      {children}
    </button>
  );
}

export function Field({ label, hint, ...input }: { label: string; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1 block font-semibold">{label}</span>
      <input
        {...input}
        className={`min-h-14 w-full rounded-md border-[2.5px] border-ink bg-cream px-3 text-xl ${input.className ?? ""}`}
      />
      {hint && <span className="mt-1 block text-ink-2">{hint}</span>}
    </label>
  );
}

/** Back + primary action, laid out for the thumb zone. Wraps at large text sizes. */
export function Actions({ back, next }: { back?: { label: string; onClick: () => void }; next?: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-3">
      {back && (
        <button type="button" className="btn btn-secondary min-w-[7rem] flex-1" onClick={back.onClick}>
          <span aria-hidden>←</span>
          {back.label}
        </button>
      )}
      {next && <div className="flex min-w-[10rem] flex-[2] [&>*]:w-full">{next}</div>}
    </div>
  );
}

/** A plain message line with a glyph; tone picks a verdict tint ground (ink text only). */
export function Note({ tone = "info", children }: { tone?: "info" | "warn" | "bad"; children: ReactNode }) {
  const bg = tone === "bad" ? "bg-notgold-tint" : tone === "warn" ? "bg-plated-tint" : "bg-sand";
  const glyph = tone === "info" ? "ℹ" : "!";
  return (
    <p role={tone === "info" ? undefined : "alert"} className={`flex gap-2 rounded-md border-[2px] border-ink px-3 py-2 ${bg}`}>
      <span aria-hidden className="font-bold">
        {glyph}
      </span>
      <span>{children}</span>
    </p>
  );
}

/** Small uppercase label above a group, deck-style. */
export function Kicker({ children }: { children: ReactNode }) {
  return <p className="mb-2 text-sm font-semibold uppercase tracking-[0.14em] text-ink-2">{children}</p>;
}
