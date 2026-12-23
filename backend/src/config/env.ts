import dotenv from "dotenv";

dotenv.config();

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const INSECURE_DEFAULTS = new Set(["dev-secret-change-me", "change-me"]);

function requiredSecret(name: string): string {
  const value = required(name);
  if (INSECURE_DEFAULTS.has(value)) {
    // These placeholder values are documented in .env.example for local dev only.
    // Refusing to boot with them in a real deployment prevents an accidentally
    // unset/misconfigured secret from silently degrading to a publicly known
    // value that lets anyone forge JWTs.
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        `Environment variable ${name} is set to a known insecure placeholder value. Set a real secret before running in production.`,
      );
    }
  }
  return value;
}

export const env = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: requiredSecret("JWT_SECRET"),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  uploadsDir: process.env.UPLOADS_DIR ?? "uploads",
  corsOrigin: required("CORS_ORIGIN"),
  /** Monthly fee of arenas that sign up on their own. 0 turns billing off for them. */
  saasMonthlyFee: Number(process.env.SAAS_MONTHLY_FEE ?? 0),
  /** Where arenas pay Arena180 (Pix key or bank details), shown on their billing screen. */
  saasPaymentInstructions: process.env.SAAS_PAYMENT_INSTRUCTIONS ?? "",
  /** Lets anyone create an arena at /cadastro. Off unless set to "true". */
  publicSignup: process.env.PUBLIC_SIGNUP === "true",
};
