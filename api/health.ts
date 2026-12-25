import { getAppEnvironment, getServerEnv } from "./_lib/env.js";
import { createApiHandler } from "./_lib/http.js";
import { getStripeMode } from "./_lib/stripe.js";

export default createApiHandler(["GET"], async (_req, res) => {
  const env = getServerEnv();
  return res.status(200).json({
    status: "ok",
    environment: getAppEnvironment(),
    time: new Date().toISOString(),
    readiness: {
      firebaseConfigured: Boolean(env.FIREBASE_SERVICE_ACCOUNT_JSON || env.FIREBASE_PROJECT_ID),
      stripeMode: getStripeMode(),
      stripeWebhookConfigured: Boolean(env.STRIPE_WEBHOOK_SECRET),
      geminiConfigured: Boolean(env.GEMINI_API_KEY),
      placesConfigured: Boolean(env.GOOGLE_MAPS_API_KEY)
    }
  });
});
