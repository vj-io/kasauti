/** A verdict probability as a whole percent (no % sign; templates add it). A measurement model is never
 *  certain, so above 0.99 reads "> 99" and below 0.01 reads "< 1" (no-break space), never 100 or 0. */
export function probText(p: number): string {
  if (!Number.isFinite(p)) return "–";
  return p > 0.99 ? ">\u00a099" : p < 0.01 ? "<\u00a01" : String(Math.round(p * 100));
}
