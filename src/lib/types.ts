// Shared contract for every Kasauti module. Change only with the orchestrator:
// engine, fingerprint, records, AI and UI workers all compile against it.

export type Locale = "en" | "hi" | "kn";

/** How a number was obtained. Every number shown or stored carries one. */
export type Provenance =
  | "read" // read from a photo by the display reader, accepted by the operator
  | "typed" // typed by the operator
  | "read+typed" // reader and operator agree
  | "measured" // from an instrument (probe, thermometer)
  | "computed" // derived by deterministic code from other values
  | "simulated" // simulated reading; must be labelled on screen and in the record
  | "assumed"; // default value (e.g. water at 25 °C when not measured)

export interface Reading {
  value: number;
  unit: "g" | "degC" | "g/cm3" | "index" | "INR/g";
  provenance: Provenance;
  at: string; // ISO timestamp
  /** Display-reader confidence 0..1, photo id, agent name; optional. */
  source?: { photoId?: string; confidence?: number; agent?: string; raw?: string };
}

export type PieceType = "chain" | "ring" | "bangle" | "coin" | "earring" | "pendant" | "bar" | "other";

export type Karat = 24 | 22 | 20 | 18 | 14;

export interface Declaration {
  karat: Karat;
  pieceType: PieceType;
  /** Customer or jeweller says the piece may be hollow (common in bangles, some chains). */
  hollowPossible: boolean;
  /** Stones, enamel, lac, wax or any non-metal part. */
  hasStones: boolean;
}

/** One eddy-current probe reading, normalised against the start-up calibration coupons. */
export interface ProbeReading {
  /** High-frequency (surface) conductivity index: copper coupon = 1.0, air = 0. */
  surfaceIndex: number;
  /** Low-frequency (depth) conductivity index on the same scale. */
  depthIndex: number;
  /** Ferromagnetic response detected (nickel/iron/tungsten-alloy cores). */
  ferromagnetic: boolean;
  provenance: "measured" | "simulated";
  calibratedAt: string;
  deviceId?: string;
}

export interface Measurement {
  weightAir: Reading; // grams
  weightWater: Reading; // grams (apparent weight while submerged)
  waterTempC: Reading; // degC
  probe?: ProbeReading;
  /** Scale resolution in grams; 0.01 for the BIS-required balance. */
  scaleResolutionG: number;
}

export interface DensityResult {
  value: number; // g/cm3
  low: number; // value - uncertainty (1 sigma scaled to ~95%)
  high: number;
  sigma: number; // standard uncertainty, g/cm3
  waterDensity: number; // g/cm3 at waterTempC
}

export type Outcome = "consistent" | "plated" | "hollow" | "not_gold" | "abstain";

/** A machine-readable reason. Text is produced from templates (i18n), never free-written. */
export interface Reason {
  code:
    | "density_in_range"
    | "density_below_range"
    | "density_above_range"
    | "density_base_metal"
    | "density_between"
    | "probe_surface_gold"
    | "probe_surface_not_gold"
    | "probe_depth_mismatch"
    | "probe_ferromagnetic"
    | "stones_declared"
    | "too_light"
    | "uncertainty_wide"
    | "hollow_declared"
    | "probe_simulated"
    | "weight_typed";
  /** Numbers the template interpolates. Keep units in the key name, e.g. densityGcm3. */
  params?: Record<string, number | string>;
  weight: number; // contribution to the decision, 0..1, for ordering
}

export interface Verdict {
  outcome: Outcome;
  /** Probability of the chosen outcome under the measurement model, 0..1. */
  confidence: number;
  probabilities: Record<Outcome, number>;
  reasons: Reason[]; // ordered, most important first
  density: DensityResult;
  /** Karat range consistent with the density, or null when the density is outside every gold alloy. */
  karatRange: { low: number; high: number } | null;
  declared: Declaration;
  engineVersion: string;
}

export interface Valuation {
  ratePerGram24k: Reading; // INR per gram of 24K, provenance typed or read
  netWeightG: number;
  purityLow: number; // fraction 0..1
  purityHigh: number;
  valueLowINR: number;
  valueHighINR: number;
  deductions: { label: string; amountINR: number }[];
}

/** Compact local-feature fingerprint of one close-up photo. */
export interface Fingerprint {
  algo: "orb-v1";
  width: number; // normalised image size the keypoints refer to
  height: number;
  keypoints: number; // count
  /** Base64 of packed keypoint coords (float32 x,y) + descriptors (uint8 32 bytes each). */
  data: string;
  /** Mean colour in Lab, cheap prefilter. */
  meanLab: [number, number, number];
}

export interface MatchResult {
  score: number; // 0..1
  inliers: number;
  decision: "same" | "different" | "uncertain";
}

export type PhotoKind = "angle1" | "angle2" | "angle3" | "angle4" | "closeup" | "scale_air" | "scale_water";

/** The signed, canonical body of a record version. Photos are referenced, never embedded. */
export interface RecordPayload {
  recordId: string;
  version: number;
  prevHash: string | null; // sha256 hex of the previous version's canonical payload
  createdAt: string;
  shop: { orgId: string; name: string; operatorName: string };
  declaration: Declaration;
  measurement: Measurement;
  verdict: Verdict;
  valuation?: Valuation;
  fingerprint?: Fingerprint;
  photos: { id: string; kind: PhotoKind; sha256: string }[]; // sha256 of the ciphertext
  consent: { at: string; method: "tap" | "voice"; locale: Locale; registry: boolean };
  /** BIS hallmark HUID read from the close-up (6 uppercase letters/digits); never proof of purity by itself. */
  huid?: { value: string; provenance: Provenance; photoId?: string };
  note?: string;
}

export interface SignedRecord {
  payload: RecordPayload;
  payloadHash: string; // sha256 hex of canonical JSON
  deviceSig: string; // ed25519, hex, by the operator's device key
  devicePubKey: string; // hex
  serverSig?: string; // ed25519 countersignature after sync
  serverSignedAt?: string;
}

export type Role = "jeweller" | "appraiser" | "risk";

export interface Operator {
  id: string;
  orgId: string;
  orgName: string;
  orgKind: "jeweller" | "lender";
  branch?: string;
  name: string;
  role: Role;
  devicePubKey: string;
}

export type CheckKind = "test" | "pledge" | "release";

export interface CheckEvent {
  id: string;
  orgId: string;
  kind: CheckKind;
  recordId?: string;
  pieceWeightG?: number;
  result: "pass" | "fail" | "flag" | "uncertain" | Outcome;
  detail?: Record<string, unknown>;
  createdAt: string;
}
