// Valuation slip: net weight × purity range × the day's 24K rate, minus every listed deduction.
// Always a low–high range (purity = karat / 24 at each end of the karat range), rounded outward to
// whole rupees, floored at zero. The rate is whatever the operator typed or read; its provenance
// travels with it.
import type { Reading, Valuation } from "@/lib/types";

export function valuate(
  rate: Reading,
  netWeightG: number,
  karatRange: { low: number; high: number },
  deductions: { label: string; amountINR: number }[] = [],
): Valuation {
  if (!(rate.value > 0)) throw new RangeError(`rate must be > 0 INR/g (got ${rate.value})`);
  if (!(netWeightG > 0)) throw new RangeError(`net weight must be > 0 g (got ${netWeightG})`);
  if (!(karatRange.low >= 0 && karatRange.low <= karatRange.high && karatRange.high <= 24))
    throw new RangeError(`karat range ${karatRange.low}–${karatRange.high} is not within 0–24`);
  if (deductions.some((d) => !(d.amountINR >= 0))) throw new RangeError("deductions must be ≥ 0 INR");

  const purityLow = karatRange.low / 24;
  const purityHigh = karatRange.high / 24;
  const deducted = deductions.reduce((sum, d) => sum + d.amountINR, 0);
  // Round to paise before flooring/ceiling so float noise (71499.99999…) cannot move a rupee.
  const inr = (purity: number) => Math.round((netWeightG * purity * rate.value - deducted) * 100) / 100;
  return {
    ratePerGram24k: rate,
    netWeightG,
    purityLow,
    purityHigh,
    valueLowINR: Math.max(0, Math.floor(inr(purityLow))),
    valueHighINR: Math.max(0, Math.ceil(inr(purityHigh))),
    deductions,
  };
}
