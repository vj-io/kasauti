// STUB: `t` with English stand-ins for the keys W4 owns in common.ts / reasons.ts (outcome.*, reason.*, prov.*),
// so lender screens read correctly before those dictionaries land. Real dictionary entries win. Delete at integration.
import { t as realT } from "@/lib/i18n";
import type { Locale } from "@/lib/types";

const W4_EN: Record<string, string> = {
  "outcome.consistent": "Consistent with declared karat",
  "outcome.plated": "Likely plated",
  "outcome.hollow": "Likely hollow or filled",
  "outcome.not_gold": "Likely not gold",
  "outcome.abstain": "Can't judge: send to XRF",
  "outcome.consistent.meaning": "The density fits the karat the customer declared.",
  "outcome.plated.meaning": "Gold on the surface, a lighter metal inside.",
  "outcome.hollow.meaning": "Lighter than solid gold of this karat: hollow or filled.",
  "outcome.not_gold.meaning": "The density and probe point to a base metal.",
  "outcome.abstain.meaning": "The readings can't settle it. An XRF or assaying centre can.",
  "reason.density_in_range": "Density is inside the declared karat band.",
  "reason.density_below_range": "Density is below the declared karat band.",
  "reason.density_above_range": "Density is above the declared karat band.",
  "reason.density_base_metal": "Density is in the base-metal band (brass, copper, silver).",
  "reason.density_between": "Density sits between base metal and the declared karat.",
  "reason.probe_surface_gold": "Probe: the surface reads like gold.",
  "reason.probe_surface_not_gold": "Probe: the surface does not read like gold.",
  "reason.probe_depth_mismatch": "Probe: the core reads differently from the surface.",
  "reason.probe_ferromagnetic": "Probe: a magnetic core was detected.",
  "reason.stones_declared": "Stones declared: density can't judge this piece.",
  "reason.too_light": "Too light to weigh precisely.",
  "reason.uncertainty_wide": "The reading's error range is too wide to decide.",
  "reason.hollow_declared": "Declared as possibly hollow.",
  "reason.probe_simulated": "Probe reading is simulated.",
  "reason.weight_typed": "A weight was typed, not read from the scale photo.",
  "prov.read": "Read",
  "prov.typed": "Typed",
  "prov.read+typed": "Read + typed",
  "prov.measured": "Measured",
  "prov.computed": "Computed",
  "prov.simulated": "Simulated",
  "prov.assumed": "Assumed",
};

export function t(locale: Locale, key: string, params?: Record<string, string | number>): string {
  const s = realT(locale, key, params);
  return s === key && key in W4_EN ? fill(W4_EN[key], params) : s;
}

function fill(s: string, params?: Record<string, string | number>) {
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
