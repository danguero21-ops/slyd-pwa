import { requireAuth } from "../_lib/auth.js";
import { getPublicAppBaseUrl } from "../_lib/env.js";
import { HttpError } from "../_lib/errors.js";
import { getAdminDb } from "../_lib/firebaseAdmin.js";
import { createApiHandler } from "../_lib/http.js";
import { logger } from "../_lib/logger.js";
import { enforceRateLimit } from "../_lib/rateLimit.js";
import { getStripeClient } from "../_lib/stripe.js";

export default createApiHandler(["POST"], async (req, res, { requestId }) => {
  const user = await requireAuth(req);
  await enforceRateLimit(req, res, {
    namespace: "billing_portal",
    identifier: user.uid,
    limit: 10,
    windowMs: 60_000
  });

  const db = getAdminDb();
  const privateSnap = await db.collection("users_private").doc(user.uid).get();
  const customerId = privateSnap.data()?.stripeCustomerId;

  if (!customerId || typeof customerId !== "string") {
    throw new HttpError(404, "NO_SUBSCRIPTION_CUSTOMER", "No active billing profile found for this account");
  }

  try {
    const portal = await getStripeClient().billingPortal.sessions.create({
      customer: customerId,
      return_url: `${getPublicAppBaseUrl()}/?portal_return=1`
    });
    res.status(200).json({ url: portal.url });
  } catch (err) {
    logger.error("billing.portal_failed", { requestId, uid: user.uid, error: err });
    throw new HttpError(502, "STRIPE_UNAVAILABLE", "Unable to open billing management portal");
  }
});
