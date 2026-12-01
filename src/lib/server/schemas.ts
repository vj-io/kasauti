// zod schemas for API bodies. They validate shape only (no transforms): readJson() hands back the body
// as sent, so a signed payload is hashed exactly as the device signed it.
import { z } from "zod";

export const idSchema = z.string().regex(/^[A-Za-z0-9_-]{6,64}$/, "6-64 chars of A-Z a-z 0-9 _ -");
export const hex64 = z.string().regex(/^[0-9a-f]{64}$/, "64 lowercase hex chars");
const iso = z.iso.datetime({ offset: true });

export const pieceTypeSchema = z.enum(["chain", "ring", "bangle", "coin", "earring", "pendant", "bar", "other"]);
export const photoKindSchema = z.enum(["angle1", "angle2", "angle3", "angle4", "closeup", "scale_air", "scale_water"]);
const outcome = z.enum(["consistent", "plated", "hollow", "not_gold", "abstain"]);
const provenance = z.enum(["read", "typed", "read+typed", "measured", "computed", "simulated", "assumed"]);

// Every stored number carries its provenance (PRD P0-5): a reading without one is rejected.
const reading = z.object({ value: z.number(), unit: z.enum(["g", "degC", "g/cm3", "index", "INR/g"]), provenance, at: iso });

const payload = z.object({
  recordId: idSchema,
  version: z.int().min(1),
  prevHash: hex64.nullable(),
  createdAt: iso,
  shop: z.object({ orgId: z.string().min(1), name: z.string(), operatorName: z.string() }),
  declaration: z.object({
    karat: z.literal([24, 22, 20, 18, 14]),
    pieceType: pieceTypeSchema,
    hollowPossible: z.boolean(),
    hasStones: z.boolean(),
  }),
  measurement: z.object({
    weightAir: reading,
    weightWater: reading,
    waterTempC: reading,
    probe: z.object({ provenance: z.enum(["measured", "simulated"]) }).optional(),
    scaleResolutionG: z.number().positive(),
  }),
  verdict: z.object({ outcome, confidence: z.number().min(0).max(1), engineVersion: z.string() }),
  valuation: z.object({ ratePerGram24k: reading }).optional(),
  fingerprint: z
    .object({
      algo: z.literal("orb-v1"),
      width: z.int(),
      height: z.int(),
      keypoints: z.int(),
      data: z.string(),
      meanLab: z.tuple([z.number(), z.number(), z.number()]),
    })
    .optional(),
  photos: z.array(z.object({ id: idSchema, kind: photoKindSchema, sha256: hex64 })).max(20),
  consent: z.object({ at: iso, method: z.enum(["tap", "voice"]), locale: z.enum(["en", "hi", "kn"]), registry: z.boolean() }),
  huid: z.object({ value: z.string().regex(/^[A-Z0-9]{6}$/), provenance, photoId: idSchema.optional() }).optional(),
  note: z.string().max(2000).optional(),
});

/** Incoming SignedRecord; any serverSig/serverSignedAt sent by the client is ignored. */
export const signedRecordSchema = z.object({
  payload,
  payloadHash: hex64,
  deviceSig: z.string().regex(/^[0-9a-f]{128}$/, "128 lowercase hex chars"),
  devicePubKey: hex64,
});

export const operatorSchema = z.object({
  name: z.string().min(1).max(80),
  role: z.enum(["jeweller", "appraiser", "risk"]),
  orgName: z.string().min(2).max(120),
  orgKind: z.enum(["jeweller", "lender"]),
  branch: z.string().max(80).optional(),
  devicePubKey: hex64,
});

export const candidatesSchema = z.object({
  weightG: z.number().positive().max(5000),
  pieceType: pieceTypeSchema,
  excludeRecordId: idSchema.optional(),
});

export const checkEventSchema = z.object({
  id: idSchema,
  orgId: z.string().optional(), // ignored: the server uses the operator's org
  kind: z.enum(["test", "pledge", "release"]),
  recordId: idSchema.optional(),
  pieceWeightG: z.number().positive().optional(),
  result: z.enum(["pass", "fail", "flag", "uncertain", "consistent", "plated", "hollow", "not_gold", "abstain"]),
  detail: z.record(z.string(), z.unknown()).optional(),
  createdAt: iso,
});

export const photoMetaSchema = z.object({
  id: idSchema,
  recordId: idSchema,
  kind: photoKindSchema,
  iv: z.string().regex(/^[A-Za-z0-9_-]{16}$/, "12 bytes as base64url"),
});
