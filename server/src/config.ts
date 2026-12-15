import { z } from "zod";

const bool = z
  .enum(["true", "false", "1", "0"])
  .transform((value) => value === "true" || value === "1");

const intInRange = (min: number, max: number, fallback: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: intInRange(1, 65535, 4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DATABASE_CA_CERT: z.string().default(""),
  OTP_SECRET: z.string().min(32, "OTP_SECRET must be at least 32 characters"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  TRUST_PROXY: bool.default(false),
  SMS_PROVIDER: z.enum(["console"]).default("console"),
  PAYMENT_PROVIDER: z.enum(["dev"]).default("dev"),
  DISPATCH_RADIUS_KM: z.coerce.number().min(0.5).max(50).default(5),
  HELPER_LOCATION_TTL_SECONDS: intInRange(30, 3600, 300),
  HELP_REQUEST_TTL_MINUTES: intInRange(5, 24 * 60, 30),
  INSTANT_TRAVEL_BUFFER_MINUTES: intInRange(0, 240, 30),
  PLATFORM_FEE_PERCENT: z.coerce.number().min(0).max(50).default(10),
  MIN_PLATFORM_FEE: intInRange(0, 100_000, 1000),
  BOOKING_CARE_FEE: intInRange(0, 100_000, 2500),
  HELPER_SHARE_PERCENT: z.coerce.number().min(1).max(100).default(80),
  ALLOW_FUEL_ERRANDS: bool.default(false),
  SESSION_TTL_DAYS: intInRange(1, 365, 30),
  OTP_TTL_SECONDS: intInRange(60, 900, 300),
  OTP_MAX_PER_PHONE_PER_HOUR: intInRange(1, 100, 5),
  AUTH_RATE_LIMIT_PER_15_MIN: intInRange(1, 100_000, 30),
  API_RATE_LIMIT_PER_MIN: intInRange(1, 1_000_000, 600),
});

export type Config = {
  nodeEnv: "development" | "test" | "production";
  isProduction: boolean;
  port: number;
  databaseUrl: string;
  /** Certificate authority of a managed database (PEM); undefined for a local one. */
  databaseCaCert: string | undefined;
  otpSecret: string;
  corsOrigins: string[];
  trustProxy: boolean;
  smsProvider: "console";
  paymentProvider: "dev";
  dispatchRadiusM: number;
  helperLocationTtlSeconds: number;
  helpRequestTtlMinutes: number;
  instantTravelBufferMinutes: number;
  platformFeePercent: number;
  minPlatformFee: number;
  bookingCareFee: number;
  helperSharePercent: number;
  allowFuelErrands: boolean;
  sessionTtlDays: number;
  otpTtlSeconds: number;
  otpMaxPerPhonePerHour: number;
  authRateLimitPer15Min: number;
  apiRateLimitPerMin: number;
};

export class ConfigError extends Error {}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new ConfigError("Invalid configuration:\n  " + problems.join("\n  "));
  }
  const e = parsed.data;
  const isProduction = e.NODE_ENV === "production";

  if (isProduction) {
    const problems: string[] = [];
    // These providers exist only so the app can be run and tested locally.
    if (e.SMS_PROVIDER === "console") problems.push("SMS_PROVIDER=console prints login codes to the log; configure a real SMS provider");
    if (e.PAYMENT_PROVIDER === "dev") problems.push("PAYMENT_PROVIDER=dev marks payments as paid without charging; configure a real payment provider");
    if (/replace-with|change-me|test-secret/i.test(e.OTP_SECRET)) problems.push("OTP_SECRET still has a placeholder value");
    if (problems.length) throw new ConfigError("Refusing to start in production:\n  " + problems.join("\n  "));
  }

  return {
    nodeEnv: e.NODE_ENV,
    isProduction,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    // Some hosts pass line breaks as the two characters \n.
    databaseCaCert: e.DATABASE_CA_CERT.replaceAll("\\n", "\n").trim() || undefined,
    otpSecret: e.OTP_SECRET,
    corsOrigins: e.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
    trustProxy: e.TRUST_PROXY,
    smsProvider: e.SMS_PROVIDER,
    paymentProvider: e.PAYMENT_PROVIDER,
    dispatchRadiusM: Math.round(e.DISPATCH_RADIUS_KM * 1000),
    helperLocationTtlSeconds: e.HELPER_LOCATION_TTL_SECONDS,
    helpRequestTtlMinutes: e.HELP_REQUEST_TTL_MINUTES,
    instantTravelBufferMinutes: e.INSTANT_TRAVEL_BUFFER_MINUTES,
    platformFeePercent: e.PLATFORM_FEE_PERCENT,
    minPlatformFee: e.MIN_PLATFORM_FEE,
    bookingCareFee: e.BOOKING_CARE_FEE,
    helperSharePercent: e.HELPER_SHARE_PERCENT,
    allowFuelErrands: e.ALLOW_FUEL_ERRANDS,
    sessionTtlDays: e.SESSION_TTL_DAYS,
    otpTtlSeconds: e.OTP_TTL_SECONDS,
    otpMaxPerPhonePerHour: e.OTP_MAX_PER_PHONE_PER_HOUR,
    authRateLimitPer15Min: e.AUTH_RATE_LIMIT_PER_15_MIN,
    apiRateLimitPerMin: e.API_RATE_LIMIT_PER_MIN,
  };
}
