import { z } from "zod";
import { HttpError } from "./errors.js";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).optional().default("development"),
  APP_ENV: z.enum(["local", "staging", "production"]).optional(),
  PORT: z.string().optional(),
  ALLOWED_ORIGINS: z.string().optional(),
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_FIRESTORE_DATABASE_ID: z.string().optional(),
  FIREBASE_STORAGE_BUCKET: z.string().optional(),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PUBLISHABLE_KEY: z.string().optional(),
  VITE_STRIPE_PUBLISHABLE_KEY: z.string().optional(),
  STRIPE_PRICE_ID_WEEKLY: z.string().optional(),
  STRIPE_PRICE_ID_MONTHLY: z.string().optional(),
  STRIPE_PRICE_ID_QUARTERLY: z.string().optional(),
  STRIPE_PRICE_ID_ANNUAL: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GOOGLE_MAPS_API_KEY: z.string().optional(),
  SHIELD_VERIFY_MIN_CONFIDENCE: z.string().optional(),
  ALLOW_ACCOUNT_DELETION_IN_PROD: z.string().optional(),
  REQUIRE_EMAIL_VERIFICATION: z.string().optional(),
  PUBLIC_APP_URL: z.string().optional()
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export const PRODUCTION_FIREBASE_PROJECT_ID = "slyd-6a0a9";

export function getServerEnv(): ServerEnv {
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new HttpError(503, "CONFIG_INVALID", "Server environment configuration is invalid");
  }
  return parsed.data;
}

export function getAppEnvironment(): "local" | "staging" | "production" {
  const env = getServerEnv();
  if (env.APP_ENV) return env.APP_ENV;
  if (env.NODE_ENV === "production") return "production";
  return "local";
}

export function isProductionEnv(): boolean {
  return getAppEnvironment() === "production";
}

export function requireEnv(key: keyof ServerEnv): string {
  const value = (getServerEnv()[key] || "").trim();
  if (!value) {
    throw new HttpError(503, "SERVICE_NOT_CONFIGURED", `Required server configuration (${String(key)}) is missing`);
  }
  return value;
}

export function getAllowedOrigins(): string[] {
  const env = getServerEnv();
  const raw = (env.ALLOWED_ORIGINS || "").trim();
  if (raw) {
    return raw
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, ""))
      .filter(Boolean);
  }
  // Safe default: only provisional slyd.online domain in prod; localhost in dev/test
  if (isProductionEnv()) {
    return ["https://www.slyd.online", "https://slyd.online"];
  }
  return [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173"
  ];
}

export function getPublicAppBaseUrl(): string {
  const env = getServerEnv();
  const configured = (env.PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "https:" || (!isProductionEnv() && parsed.protocol === "http:")) {
        return parsed.origin;
      }
    } catch {
      throw new HttpError(503, "CONFIG_INVALID", "PUBLIC_APP_URL is not a valid URL");
    }
  }
  const origins = getAllowedOrigins();
  if (origins.length > 0) return origins[0];
  return "https://www.slyd.online";
}

export function isEmailVerificationEnforced(): boolean {
  const env = getServerEnv();
  // DEC-002 default: required unless explicitly disabled in non-production test/local env
  if (env.REQUIRE_EMAIL_VERIFICATION === "false" && !isProductionEnv()) {
    return false;
  }
  return true;
}

export function getShieldMinConfidence(): number {
  const raw = Number(getServerEnv().SHIELD_VERIFY_MIN_CONFIDENCE || "0.75");
  if (!Number.isFinite(raw) || raw < 0.5 || raw > 1) return 0.75;
  return raw;
}

export function assertNotProductionInNonProdMode(projectId?: string): void {
  if (!isProductionEnv() && projectId === PRODUCTION_FIREBASE_PROJECT_ID) {
    throw new HttpError(
      503,
      "UNSAFE_ENVIRONMENT",
      "Refusing to target production Firebase project from a non-production environment"
    );
  }
}
