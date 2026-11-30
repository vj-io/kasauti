// POST /api/ai/read-scale (multipart, field "image": jpeg/png/webp ≤ 4 MB, operator token)
//   → { valueG, confidence, stable, raw } | { error: "reader_unavailable" } 503 | { error: "unreadable", raw } 422.
// The UI always asks the operator to confirm the value, and falls back to typing on any error.
// Image input uses Lyzr's asset upload + `assets` chat field, which is UNCONFIRMED (lyzr/README.md):
// if it fails live, this route answers reader_unavailable and nothing else breaks.
import { callAgent, LyzrError, lyzrReady, uploadAsset } from "@/lib/lyzr/client";
import { requireOperator } from "@/lib/lyzr/auth-stub"; // integration: "@/lib/server/auth"
import { handle, httpError, json } from "@/lib/lyzr/http";
import { parseScaleReading, SCALE_PROMPT } from "@/lib/lyzr/tasks";

const MAX_BYTES = 4_000_000;

export const POST = handle(async (req) => {
  await requireOperator(req);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 10_000) throw httpError(413, "image over 4 MB");
  if (!lyzrReady("scale-reader")) return json({ error: "reader_unavailable" }, 503);
  const image = (await req.formData().catch(() => null))?.get("image");
  if (!(image instanceof Blob) || image.size === 0) throw httpError(400, "field 'image' (an image file) is required");
  if (image.size > MAX_BYTES) throw httpError(413, "image over 4 MB");
  if (!/^image\/(jpeg|png|webp)$/.test(image.type)) throw httpError(415, "image must be jpeg, png or webp");
  try {
    const asset = await uploadAsset(image, `scale.${image.type.split("/")[1]}`);
    const raw = await callAgent("scale-reader", SCALE_PROMPT, { assets: [asset] });
    const reading = parseScaleReading(raw);
    return reading ? json(reading) : json({ error: "unreadable", raw: raw.slice(0, 500) }, 422);
  } catch (e) {
    if (e instanceof LyzrError) return json({ error: "reader_unavailable" }, 503);
    throw e;
  }
});
