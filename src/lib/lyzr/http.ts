// Tiny route helpers for /api/ai/*. Any thrown error with a numeric `status` (W3's AuthError and
// HttpError carry one) becomes `{ error }` with that status. ponytail: duplicates W3's
// src/lib/server/http.ts route()/readJson(); switch to those at integration.
import type { ZodType } from "zod";

export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });

export const httpError = (status: number, message: string) => Object.assign(new Error(message), { status });

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    try {
      return await fn(req);
    } catch (e) {
      const status = (e as { status?: unknown }).status;
      if (typeof status === "number") return json({ error: (e as Error).message }, status);
      console.error(e);
      return json({ error: "internal error" }, 500);
    }
  };
}

export async function readJsonBody<T>(req: Request, schema: ZodType<T>, maxBytes: number): Promise<T> {
  const text = await req.text();
  if (text.length > maxBytes) throw httpError(413, `body over ${maxBytes} bytes`);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw httpError(400, "body is not valid JSON");
  }
  const r = schema.safeParse(body);
  if (!r.success) {
    const i = r.error.issues[0];
    throw httpError(400, `invalid body: ${i.path.join(".") || "(root)"}: ${i.message}`);
  }
  return r.data;
}
