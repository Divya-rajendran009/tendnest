/** Percentage of an amount in minor units, rounded half up to a whole minor unit. */
export function percentOf(amount: number, percent: number): number {
  return Math.round((amount * percent) / 100);
}

export function helpRequestPricing(offer: number, itemBudget: number, feePercent: number, minFee: number) {
  const platformFee = Math.max(minFee, percentOf(offer, feePercent));
  return {
    subtotal: offer,
    itemBudget,
    platformFee,
    total: offer + itemBudget + platformFee,
    // The helper keeps 100% of the customer's offer; the platform fee is charged on top.
    helperPayout: offer,
  };
}

export function bookingPricing(subtotal: number, careFee: number, helperSharePercent: number) {
  return {
    subtotal,
    itemBudget: 0,
    platformFee: careFee,
    total: subtotal + careFee,
    helperPayout: percentOf(subtotal, helperSharePercent),
  };
}

/** For notification text only, e.g. formatMoney(24900, "INR") -> "₹249". */
export function formatMoney(amount: number, currency: string): string {
  const major = amount / 100;
  if (currency === "INR") return "₹" + major.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  return currency + " " + major.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
