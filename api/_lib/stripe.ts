import Stripe from "stripe";
import { getServerEnv, requireEnv } from "./env.js";
import { HttpError } from "./errors.js";

export type PlanId = "weekly" | "monthly" | "quarterly" | "annual";

export interface PlanConfig {
  id: PlanId;
  name: string;
  price: number;
  durationDays: number;
  intervalLabel: string;
  stripeInterval: "week" | "month" | "year";
  stripeIntervalCount: number;
  priceEnvKey:
    | "STRIPE_PRICE_ID_WEEKLY"
    | "STRIPE_PRICE_ID_MONTHLY"
    | "STRIPE_PRICE_ID_QUARTERLY"
    | "STRIPE_PRICE_ID_ANNUAL";
}

/**
 * Preserves existing Slyd+ products/prices provisionally (DEC-013).
 * Never create or modify live Stripe products/prices automatically.
 */
export const SLYD_PLANS: Record<PlanId, PlanConfig> = {
  weekly: {
    id: "weekly",
    name: "Slyd+ Weekly Pass",
    price: 9.99,
    durationDays: 7,
    intervalLabel: "/week",
    stripeInterval: "week",
    stripeIntervalCount: 1,
    priceEnvKey: "STRIPE_PRICE_ID_WEEKLY"
  },
  monthly: {
    id: "monthly",
    name: "Slyd+ 1-Month Pass",
    price: 19.99,
    durationDays: 30,
    intervalLabel: "/month",
    stripeInterval: "month",
    stripeIntervalCount: 1,
    priceEnvKey: "STRIPE_PRICE_ID_MONTHLY"
  },
  quarterly: {
    id: "quarterly",
    name: "Slyd+ 3-Month Pass",
    price: 49.99,
    durationDays: 90,
    intervalLabel: "/3 mos",
    stripeInterval: "month",
    stripeIntervalCount: 3,
    priceEnvKey: "STRIPE_PRICE_ID_QUARTERLY"
  },
  annual: {
    id: "annual",
    name: "Slyd+ 12-Month VIP",
    price: 99.99,
    durationDays: 365,
    intervalLabel: "/year",
    stripeInterval: "year",
    stripeIntervalCount: 1,
    priceEnvKey: "STRIPE_PRICE_ID_ANNUAL"
  }
};

let stripeClient: Stripe | null = null;
let cachedKey = "";

export function getStripeClient(): Stripe {
  const secretKey = requireEnv("STRIPE_SECRET_KEY");
  if (!stripeClient || cachedKey !== secretKey) {
    cachedKey = secretKey;
    stripeClient = new Stripe(secretKey, {
      typescript: true
    });
  }
  return stripeClient;
}

export function getConfiguredPriceId(planId: PlanId): string | null {
  const env = getServerEnv();
  const plan = SLYD_PLANS[planId];
  const val = (env[plan.priceEnvKey] || "").trim();
  return val || null;
}

export function getStripeMode(): "live" | "test" | "unconfigured" {
  const env = getServerEnv();
  const secretKey = (env.STRIPE_SECRET_KEY || "").trim();
  const pubKey = (env.VITE_STRIPE_PUBLISHABLE_KEY || env.STRIPE_PUBLISHABLE_KEY || "").trim();
  if (!secretKey) return "unconfigured";
  if (secretKey.startsWith("sk_live_") || pubKey.startsWith("pk_live_")) return "live";
  return "test";
}

export function verifyStripeWebhookEvent(
  rawBody: Buffer,
  signatureHeader: string | string[] | undefined,
  webhookSecret?: string
): Stripe.Event {
  if (!signatureHeader || typeof signatureHeader !== "string") {
    throw new HttpError(400, "STRIPE_SIGNATURE_MISSING", "Missing Stripe-Signature header");
  }
  const secret = webhookSecret || requireEnv("STRIPE_WEBHOOK_SECRET");
  const stripe = getStripeClient();
  try {
    return stripe.webhooks.constructEvent(rawBody, signatureHeader, secret);
  } catch {
    throw new HttpError(400, "STRIPE_SIGNATURE_INVALID", "Invalid Stripe webhook signature");
  }
}

export function mapStripeSubscriptionStatus(status: string): "active" | "trialing" | "past_due" | "canceled" | "inactive" {
  switch (status) {
    case "active":
      return "active";
    case "trialing":
      return "trialing";
    case "past_due":
    case "unpaid":
    case "incomplete":
      return "past_due";
    case "canceled":
    case "incomplete_expired":
      return "canceled";
    default:
      return "inactive";
  }
}
