// Shared UI primitives. Screens compose these; they do not restyle them.
import type { CSSProperties, ReactNode } from "react";
import type { Outcome, Provenance } from "@/lib/types";

export const OUTCOME_STYLE: Record<
  Outcome,
  { base: string; ink: string; tint: string; glyph: string }
> = {
  consistent: { base: "var(--color-ok)", ink: "var(--color-ok-ink)", tint: "var(--color-ok-tint)", glyph: "✓" },
  plated: { base: "var(--color-plated)", ink: "var(--color-plated-ink)", tint: "var(--color-plated-tint)", glyph: "◐" },
  hollow: { base: "var(--color-hollow)", ink: "var(--color-hollow-ink)", tint: "var(--color-hollow-tint)", glyph: "◯" },
  not_gold: { base: "var(--color-notgold)", ink: "var(--color-notgold-ink)", tint: "var(--color-notgold-tint)", glyph: "✕" },
  abstain: { base: "var(--color-abstain)", ink: "var(--color-abstain-ink)", tint: "var(--color-abstain-tint)", glyph: "?" },
};

const PROVENANCE_GLYPH: Record<Provenance, string> = {
  read: "◉",
  typed: "✎",
  "read+typed": "◉✎",
  measured: "●",
  computed: "∑",
  simulated: "◇",
  assumed: "◌",
};

type PlateStyle = CSSProperties & { "--plate"?: string };

export function Card({ children, plate, tint, className = "" }: { children: ReactNode; plate?: string; tint?: string; className?: string }) {
  const style: PlateStyle = {};
  if (plate) style["--plate"] = plate;
  if (tint) style.background = tint;
  return (
    <div className={`card p-4 ${className}`} style={style}>
      {children}
    </div>
  );
}

export function Medallion({ children, size = 64, plate, className = "" }: { children: ReactNode; size?: number; plate?: string; className?: string }) {
  return (
    <div
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full bg-ink font-display text-cream ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.45, boxShadow: `${size > 80 ? 6 : 4}px ${size > 80 ? 6 : 4}px 0 ${plate ?? "var(--color-gold)"}` }}
    >
      {children}
    </div>
  );
}

/** Every number on screen sits next to one of these. Label text comes from i18n. */
export function ProvenanceBadge({ provenance, label }: { provenance: Provenance; label: string }) {
  const simulated = provenance === "simulated";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border-[1.5px] border-ink px-2 py-0.5 text-sm font-semibold ${simulated ? "bg-sand" : "bg-cream"}`}
    >
      <span aria-hidden>{PROVENANCE_GLYPH[provenance]}</span>
      {label}
    </span>
  );
}

export function StepHeader({ step, of, title, ofLabel }: { step: number; of: number; title: string; ofLabel: string }) {
  return (
    <header className="flex items-center gap-3">
      <Medallion size={52}>{step}</Medallion>
      <div className="min-w-0">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-ink-2">{ofLabel.replace("{n}", String(step)).replace("{total}", String(of))}</p>
        <h1 className="font-display text-[min(1.75rem,9.5vw)] leading-tight [overflow-wrap:anywhere]">{title}</h1>
      </div>
    </header>
  );
}
