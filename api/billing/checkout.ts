import { createApiHandler } from "../_lib/http.js";

/**
 * SEC-002 / SEC-003: Custom raw-card checkout is permanently disabled.
 * SLYD uses Stripe Hosted Checkout exclusively to avoid PCI SAQ D card handling.
 */
export default createApiHandler(["POST"], async (_req, res) => {
  res.status(410).json({
    error: "Direct card checkout is disabled. Please use Stripe Hosted Checkout via /api/billing/create-stripe-session.",
    code: "RAW_CARD_CHECKOUT_DISABLED"
  });
});
