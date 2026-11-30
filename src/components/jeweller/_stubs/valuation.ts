// [stub] stands in for @/lib/valuation (W1). Remove at integration.
import type { Reading, Valuation } from "@/lib/types";

export function valuate(
  rate: Reading,
  netWeightG: number,
  karatRange: { low: number; high: number },
  deductions: { label: string; amountINR: number }[] = [],
): Valuation {
  const less = deductions.reduce((s, x) => s + x.amountINR, 0);
  const purityLow = karatRange.low / 24;
  const purityHigh = karatRange.high / 24;
  return {
    ratePerGram24k: rate,
    netWeightG,
    purityLow,
    purityHigh,
    valueLowINR: Math.round(rate.value * netWeightG * purityLow - less),
    valueHighINR: Math.round(rate.value * netWeightG * purityHigh - less),
    deductions,
  };
}
