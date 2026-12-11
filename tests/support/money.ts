// Money helpers for checkout tests. Amounts are handled as whole pence (cents)
// so sums and tax never go through floating-point arithmetic.

/**
 * Reads the amount from a price or label such as "$29.99" or "Tax: $2.40"
 * and returns it in pence (240). Throws if the text has no "$<pounds>.<pence>"
 * amount, so a changed label fails loudly instead of being read as 0.
 */
export function toPence(text: string): number {
  const match = text.match(/\$(\d+)\.(\d{2})\s*$/);
  if (!match) {
    throw new Error(`No "$0.00" amount at the end of: ${JSON.stringify(text)}`);
  }
  return Number(match[1]) * 100 + Number(match[2]);
}

/** Tax on an amount in pence, at a whole-number percentage, rounded to the nearest penny (half up). */
export function taxInPence(amountPence: number, ratePercent: number): number {
  // Integer-only half-up rounding: floor((amount * rate + 50) / 100).
  return Math.floor((amountPence * ratePercent + 50) / 100);
}
