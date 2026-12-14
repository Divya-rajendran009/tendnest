/**
 * Normalises a phone number to E.164 (+<country><number>).
 * A bare 10-digit Indian mobile number (starting 6-9) gets +91.
 * Returns null when the input is not a plausible phone number.
 */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  if (!/^\+?[0-9 ()-]{8,24}$/.test(trimmed)) return null;
  const hasPlus = trimmed.startsWith("+");
  let digits = trimmed.replace(/\D/g, "");

  if (!hasPlus) {
    if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    if (digits.length === 10 && /^[6-9]/.test(digits)) return "+91" + digits;
    if (digits.length === 12 && digits.startsWith("91") && /^[6-9]/.test(digits.slice(2))) return "+" + digits;
    return null;
  }
  if (!/^[1-9][0-9]{7,14}$/.test(digits)) return null;
  if (digits.startsWith("91") && !/^91[6-9][0-9]{9}$/.test(digits)) return null;
  return "+" + digits;
}

/** "+919876543210" -> "+91******3210" for logs and support screens. */
export function maskPhone(phone: string): string {
  if (phone.length <= 7) return "***";
  return phone.slice(0, 3) + "*".repeat(phone.length - 7) + phone.slice(-4);
}
