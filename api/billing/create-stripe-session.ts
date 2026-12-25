import { requireAuth } from "../_lib/auth.js";
import { getPublicAppBaseUrl } from "../_lib/env.js";
import { HttpError } from "../_lib/errors.js";
import { getAdminDb } from "../_lib/firebaseAdmin.js";
import { createApiHandler } from "../_lib/http.js";
import { logger } from "../_lib/logger.js";
import { enforceRateLimit } from "../_lib/rateLimit.js";
import { createCheckoutSessionSchema, parseWithZod } from "../_lib/schemas.js";
import { getConfiguredPriceId, getStripeClient, SLYD_PLANS } from "../_lib/stripe.js";

export default createApiHandler(["POST"], async (req, res, { requestId }) => {
  const user = await requireAuth(req);
  await enforceRateLimit(req, res, {
    namespace: "billing_checkout_session",
    identifier: user.uid,
    limit: 10,
    windowMs: 60_000
  });

  // Never trust caller-supplied userId or originUrl
  const { planId } = parseWithZod(createCheckoutSessionSchema, req.body || {});
  const plan = SLYD_PLANS[planId];
  const baseUrl = getPublicAppBaseUrl();
  const stripe = getStripeClient();

  try {
    const db = getAdminDb();
    const privateRef = db.collection("users_private").doc(user.uid);
    const privateSnap = await privateRef.get();
    const existingCustomerId = privateSnap.data()?.stripeCustomerId;

    const configuredPriceId = getConfiguredPriceId(planId);
    const lineItem: any = configuredPriceId
      ? { price: configuredPriceId, quantity: 1 }
      : {
          price_data: {
            currency: "usd",
            unit_amount: Math.round(plan.price * 100),
            product_data: {
              name: plan.name,
              description: `Slyd+ Unlimited Membership (${plan.intervalLabel})`
            },
            recurring: {
              interval: plan.stripeInterval,
              interval_count: plan.stripeIntervalCount
            }
          },
          quantity: 1
        };

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      client_reference_id: user.uid,
      ...(typeof existingCustomerId === "string" && existingCustomerId
        ? { customer: existingCustomerId }
        : user.email
          ? { customer_email: user.email }
          : {}),
      line_items: [lineItem],
      success_url: `${baseUrl}/?stripe_success=1&plan=${encodeURIComponent(plan.id)}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/?stripe_canceled=1`,
      metadata: {
        uid: user.uid,
        planId: plan.id
      },
      subscription_data: {
        metadata: {
          uid: user.uid,
          planId: plan.id
        }
      }
    });

    if (!session.url) {
      throw new HttpError(502, "STRIPE_SESSION_INVALID", "Unable to initialize Stripe Checkout URL");
    }

    res.status(200).json({
      success: true,
      mode: "stripe_hosted",
      checkoutUrl: session.url,
      sessionId: session.id,
      planId: plan.id
    });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    logger.error("billing.create_session_failed", { requestId, uid: user.uid, error: err });
    throw new HttpError(502, "STRIPE_UNAVAILABLE", "Unable to initialize Stripe Checkout session");
  }
});
