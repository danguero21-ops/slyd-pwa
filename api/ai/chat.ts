import { createApiHandler } from "../_lib/http.js";

/**
 * DEC-011: Simulated AI impersonation of real SLYD users in conversations is disabled.
 * AI assistance may only be used when clearly identified as AI (e.g., /api/ai/icebreakers).
 */
export default createApiHandler(["POST"], async (_req, res) => {
  return res.status(410).json({
    error: "Simulated AI user chat is permanently disabled. Use clearly labeled AI icebreakers instead.",
    code: "FEATURE_DISABLED"
  });
});
