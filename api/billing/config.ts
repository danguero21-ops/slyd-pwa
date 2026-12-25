import { getServerEnv } from "../_lib/env.js";
import { createApiHandler } from "../_lib/http.js";
import { getStripeMode, SLYD_PLANS } from "../_lib/stripe.js";

export default createApiHandler(["GET"], async (_req, res) => {
  const env = getServerEnv();
  const mode = getStripeMode();
  const publishableKey = (env.VITE_STRIPE_PUBLISHABLE_KEY || env.STRIPE_PUBLISHABLE_KEY || "").trim();

  res.status(200).json({
    plans: Object.values(SLYD_PLANS).map(({ priceEnvKey: _omit, ...safePlan }) => safePlan),
    stripeConfigured: mode !== "unconfigured",
    stripeMode: mode,
    checkoutMode: "stripe_hosted",
    // Never expose secret keys; publishable key is public by design
    stripePublishableKey: publishableKey
  });
});
