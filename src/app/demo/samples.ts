// Judge demo: the seeded sample records, their public link keys, and the demo profiles.
// Shared by the /demo page (browser) and scripts/seed-demo.ts (server). Demo keys are public by
// construction (derived from the record id); never reuse this for real records.
import { sha256Hex } from "@/lib/records/canonical";
import { bytesToB64url } from "@/lib/records/crypto";
import type { Role } from "@/lib/types";

const hexBytes = (hex: string) => Uint8Array.from(hex.match(/../g)!, (b) => parseInt(b, 16));

/** The photo key in a seeded record's share link (#k=…). */
export const demoPhotoKey = (recordId: string) => bytesToB64url(hexBytes(sha256Hex(`kasauti-demo-photo-key:${recordId}`)));

/** The sample chain the /demo photos show: issued at Kundanvi, pledged (seeded) at Lender A. */
export const SAMPLE_RECORD_ID = "demo-chain-22k-sample";
export const SAMPLE_WEIGHT_G = 10.48;

/** Bundled sample photos (public/demo/<name>.jpg, thumbnails in thumb/), by capture screen. */
export const SAMPLE_PHOTOS = {
  round: ["angle-1", "angle-2", "angle-3", "angle-4", "closeup", "closeup-other"],
  display: ["scale-10.48", "scale-9.89", "scale-9.25"],
  closeup: ["closeup", "closeup-other"],
} as const;
export type SampleName = (typeof SAMPLE_PHOTOS)[keyof typeof SAMPLE_PHOTOS][number];

/** Put in every record that used a bundled sample photo, so it is never mistaken for a real piece. */
export const DEMO_SAMPLE_NOTE = "DEMO SAMPLE: made with the demo's sample photos, not a real piece.";

/** Seeded record ids, in the order /demo lists them; labels live in i18n (d.rec.<id>). */
export const SEEDED_RECORDS = [
  SAMPLE_RECORD_ID,
  "demo-ring-22k-genuine",
  "demo-chain-plated-brass",
  "demo-bangle-hollow-22k",
  "demo-coin-tungsten-core",
  "demo-ring-22k-too-light",
  "demo-pendant-18k-genuine",
] as const;

export type DemoSlot = "jeweller" | "lenderA" | "lenderB" | "risk";

export interface DemoProfile {
  slot: DemoSlot;
  name: string;
  role: Role;
  orgName: string;
  branch?: string;
  /** Public on purpose (shown on /demo); migration 0002 stores their hashes. */
  joinCode: string;
}

export const DEMO_PROFILES: DemoProfile[] = [
  { slot: "jeweller", name: "Kundanvi counter (demo)", role: "jeweller", orgName: "Kundanvi Jewels (demo)", joinCode: "KUNDANVI-DEMO" },
  { slot: "lenderA", name: "Appraiser, Lender A (demo)", role: "appraiser", orgName: "Lender A — Co-op Bank (demo)", branch: "Dharwad (demo)", joinCode: "LENDER-A-DEMO" },
  { slot: "lenderB", name: "Appraiser, Lender B (demo)", role: "appraiser", orgName: "Lender B — NBFC (demo)", branch: "Hubballi (demo)", joinCode: "LENDER-B-DEMO" },
  { slot: "risk", name: "Risk head, Lender A (demo)", role: "risk", orgName: "Lender A — Co-op Bank (demo)", joinCode: "LENDER-A-DEMO" },
];

/** Where a profile starts: its role's home. */
export const homeFor = (role: Role) => (role === "risk" ? "/lender/dashboard" : role === "appraiser" ? "/lender/pledge" : "/");
