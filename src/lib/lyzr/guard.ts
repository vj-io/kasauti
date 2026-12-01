// Guards on language-model output. Pure functions, no I/O.
//
// Number guard (ARCHITECTURE §1.1, §3 W4): a model may rephrase, never add a number. Every number
// token in the output must come from the exact input text the model was sent:
//   - an integer must equal an input number exactly ("18" is NOT allowed from 17.82, so a rounded
//     input cannot turn into an exact-karat claim);
//   - a decimal with d places must equal some input number rounded to d places (17.8 from 17.82).
// Devanagari and Kannada digits are read as Latin first, so a model cannot slip numbers past in
// another script. ponytail: number words ("twenty-two", "बाईस") are not caught; the prompts forbid
// them and the template fallback is one bad answer away.

const NATIVE_ZERO = [0x0966, 0x0ce6]; // Devanagari ०, Kannada ೦

function latinDigits(s: string): string {
  return s.replace(/[०-९೦-೯]/g, (c) => {
    const cp = c.codePointAt(0)!;
    const zero = NATIVE_ZERO.find((z) => cp >= z && cp <= z + 9)!;
    return String(cp - zero);
  });
}

/** Number tokens in reading order (digits glued to a letter, as in "cm3", are units, not numbers), commas of digit grouping removed ("1,25,000" → "125000"). */
export function extractNumbers(text: string): string[] {
  return (latinDigits(text).match(/(?<![A-Za-z\d.,])\d+(?:,\d{2,3})*(?:\.\d+)?/g) ?? []).map((t) => t.replaceAll(",", ""));
}

/** Number tokens in `output` that the input does not license. Empty array = output passes. */
export function introducedNumbers(output: string, input: string): string[] {
  const allowed = extractNumbers(input).map(Number);
  return extractNumbers(output).filter((tok) => {
    const v = Number(tok);
    const places = tok.includes(".") ? tok.split(".")[1].length : 0;
    if (places === 0) return !allowed.some((n) => n === v);
    return !allowed.some((n) => n.toFixed(places) === v.toFixed(places));
  });
}

/** First JSON object in a model reply (bare, inside a ``` fence, or the first element of an array of
 *  objects, which Gemini sometimes returns); null if none parses. */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1];
  const candidate = (fenced ?? text).trim();
  if (candidate.startsWith("[")) {
    try {
      const first = (JSON.parse(candidate) as unknown[])[0];
      return first && typeof first === "object" && !Array.isArray(first) ? (first as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    const v = JSON.parse(candidate.slice(start, end + 1));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
