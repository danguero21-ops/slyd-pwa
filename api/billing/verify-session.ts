import { requireAuth } from "../_lib/auth.js";
import { HttpError } from "../_lib/errors.js";
import { createApiHandler } from "../_lib/http.js";
import { logger } from "../_lib/logger.js";
import { enforceRateLimit } from "../_lib/rateLimit.js";
import { parseWithZod, verifySessionQuerySchema } from "../_lib/schemas.js";
import { getStripeClient } from "../_lib/stripe.js";

export type SessionRetriever = (sessionId: string) => Promise<any>;
let customSessionRetriever: SessionRetriever | null = null;

export function setSessionRetrieverForTests(fn: SessionRetriever | null): void {
  customSessionRetriever = fn;
}

/**
 * Read-only Stripe Checkout session status check.
 * Entitlements are granted strictly by the verified Stripe webhook (/api/webhooks/stripe).
 */
export default createApiHandler(["GET"], async (req, res, { requestId }) => {
  const user = await requireAuth(req);
  await enforceRateLimit(req, res, {
    namespace: "billing_verify_session",
    identifier: user.uid,
    limit: 30,
    windowMs: 60_000
  });

  const { session_id: sessionId } = parseWithZod(verifySessionQuerySchema, req.query || {});

  let session: any;
  try {
    session = customSessionRetriever
      ? await customSessionRetriever(sessionId)
      : await getStripeClient().checkout.sessions.retrieve(sessionId);
  } catch (err) {
    logger.warn("billing.verify_session_lookup_failed", { requestId, uid: user.uid, error: err });
    throw new HttpError(404, "SESSION_NOT_FOUND", "Checkout session could not be verified");
  }

  const ownerUid = session?.client_reference_id || session?.metadata?.uid;
  if (!ownerUid || ownerUid !== user.uid) {
    throw new HttpError(403, "SESSION_FORBIDDEN", "Checkout session does not belong to the signed-in user");
  }

  const paid = session.payment_status === "paid" || session.payment_status === "no_payment_required";
  res.status(200).json({
    verified: paid && session.status === "complete",
    status: session.status || "open",
    paymentStatus: session.payment_status || "unpaid",
    planId: session.metadata?.planId || null,
    // Entitlement activation happens asynchronously via signed webhook
    entitlementSource: "server_webhook"
  });
});
