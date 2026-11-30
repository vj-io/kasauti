// Small helpers shared by the API route handlers. Server-only.
import { unstable_rethrow } from "next/navigation";
import type { ZodType } from "zod";

/** Thrown inside a handler wrapped by route(); becomes `{ error, ...extra }` with this status. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** JSON response that no cache or proxy may store. */
export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

/** Wraps a handler so HttpError (incl. AuthError) maps to its status and anything else to a logged 500.
 *  Next's own control-flow errors (e.g. connection() during the build's prerender pass) are rethrown. */
export function route<C>(fn: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status);
      unstable_rethrow(e);
      console.error(e);
      return json({ error: "internal error" }, 500);
    }
  };
}

/** Reads the body (≤ maxBytes), parses JSON and validates it. Returns the body as sent, not zod's copy,
 *  so nothing is stripped from what a signature covers. */
export async function readJson<T>(req: Request, schema: ZodType<T>, maxBytes = 256_000): Promise<T> {
  const bytes = await readBody(req, maxBytes);
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new HttpError(400, "body is not valid JSON");
  }
  const r = schema.safeParse(body);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new HttpError(400, `invalid body: ${i.path.join(".") || "(root)"}: ${i.message}`);
  }
  return body as T;
}

export async function readBody(req: Request, maxBytes: number): Promise<Uint8Array> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw new HttpError(413, `body over ${maxBytes} bytes`);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > maxBytes) throw new HttpError(413, `body over ${maxBytes} bytes`);
  return bytes;
}
