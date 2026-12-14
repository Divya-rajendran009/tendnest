import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hmacSha256(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

/** Constant-time comparison of two hex digests. */
export function safeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
}

/** Opaque bearer token. Only its SHA-256 hash is stored. */
export function newSessionToken(): string {
  return "tn_" + randomBytes(32).toString("base64url");
}

export function numericCode(length: number): string {
  let code = "";
  for (let i = 0; i < length; i += 1) code += String(randomInt(0, 10));
  return code;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I
export function jobCode(): string {
  let code = "";
  for (let i = 0; i < 7; i += 1) code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  return "TN-" + code;
}
