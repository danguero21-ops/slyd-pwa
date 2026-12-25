import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";

// Thin local development wrapper delegating strictly to Vercel API handlers (DEC-001).
// ZERO duplicated business, billing, AI, or verification logic lives in this file.
import healthHandler from "./api/health.js";
import aiChatHandler from "./api/ai/chat.js";
import aiIcebreakersHandler from "./api/ai/icebreakers.js";
import aiVerifyHandler from "./api/ai/verify.js";
import shieldVerifyHandler from "./api/shield/verify.js";
import placesSearchHandler from "./api/maps/places/search.js";
import billingConfigHandler from "./api/billing/config.js";
import billingCheckoutDisabledHandler from "./api/billing/checkout.js";
import createStripeSessionHandler from "./api/billing/create-stripe-session.js";
import verifyStripeSessionHandler from "./api/billing/verify-session.js";
import portalSessionHandler from "./api/billing/portal-session.js";
import stripeWebhookHandler from "./api/webhooks/stripe.js";
import accountDeleteHandler from "./api/account/delete.js";
import adminChatsHandler from "./api/admin/chats.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.disable("x-powered-by");

  // Preserve raw body strictly for Stripe webhook HMAC signature verification
  app.post(
    "/api/webhooks/stripe",
    express.raw({ type: "application/json", limit: "2mb" }),
    (req: any, res: any) => {
      req.rawBody = req.body;
      stripeWebhookHandler(req, res);
    }
  );

  app.use(express.json({ limit: "6mb" }));

  // Delegate every API route to the authoritative Vercel handler
  app.all("/api/health", healthHandler);
  app.all("/api/ai/chat", aiChatHandler);
  app.all("/api/ai/icebreakers", aiIcebreakersHandler);
  app.all("/api/ai/verify", aiVerifyHandler);
  app.all("/api/shield/verify", shieldVerifyHandler);
  app.all("/api/maps/places/search", placesSearchHandler);
  app.all("/api/billing/config", billingConfigHandler);
  app.all("/api/billing/checkout", billingCheckoutDisabledHandler);
  app.all("/api/billing/create-stripe-session", createStripeSessionHandler);
  app.all("/api/billing/verify-session", verifyStripeSessionHandler);
  app.all("/api/billing/portal-session", portalSessionHandler);
  app.all("/api/account/delete", accountDeleteHandler);
  app.all("/api/admin/chats", adminChatsHandler);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SLYD local server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start SLYD dev server:", err);
  process.exit(1);
});
