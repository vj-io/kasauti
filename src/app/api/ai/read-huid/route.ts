// POST /api/ai/read-huid (multipart, field "image": jpeg/png/webp ≤ 4 MB, operator token)
//   → { huid: string | null, bisLogo, purityMark, confidence, raw } | { error: "reader_unavailable" } 503
//   | { error: "unreadable", raw } 422.
// PRD P1-4. The UI always asks the operator to confirm or type the HUID, and says a HUID is not proof
// of purity (check it in the BIS Care app). Same upload + chat path and fallbacks as read-scale.
import { callAgent, LyzrError, lyzrReady, uploadAsset } from "@/lib/lyzr/client";
import { handle, httpError, json } from "@/lib/lyzr/http";
import { HUID_PROMPT, parseHuidReading } from "@/lib/lyzr/tasks";
import { requireOperator } from "@/lib/server/auth";

const MAX_BYTES = 4_000_000;

export const POST = handle(async (req) => {
  await requireOperator(req);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 10_000) throw httpError(413, "image over 4 MB");
  if (!lyzrReady("huid-reader")) return json({ error: "reader_unavailable" }, 503);
  const image = (await req.formData().catch(() => null))?.get("image");
  if (!(image instanceof Blob) || image.size === 0) throw httpError(400, "field 'image' (an image file) is required");
  if (image.size > MAX_BYTES) throw httpError(413, "image over 4 MB");
  if (!/^image\/(jpeg|png|webp)$/.test(image.type)) throw httpError(415, "image must be jpeg, png or webp");
  try {
    const asset = await uploadAsset(image, `closeup.${image.type.split("/")[1]}`);
    const raw = await callAgent("huid-reader", HUID_PROMPT, { assets: [asset] });
    const reading = parseHuidReading(raw);
    return reading ? json(reading) : json({ error: "unreadable", raw: raw.slice(0, 500) }, 422);
  } catch (e) {
    if (e instanceof LyzrError) return json({ error: "reader_unavailable" }, 503);
    throw e;
  }
});
