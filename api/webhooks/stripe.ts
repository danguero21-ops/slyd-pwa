import type Stripe from "stripe";
import { getAdminDb } from "../_lib/firebaseAdmin.js";
import { createApiHandler, readRawBody } from "../_lib/http.js";
import { logger } from "../_lib/logger.js";
import { mapStripeSubscriptionStatus, verifyStripeWebhookEvent } from "../_lib/stripe.js";

export interface WebhookPersistence {
  recordEventOnce(eventId: string, eventType: string, createdAt: number): Promise<boolean>;
  applySubscriptionUpdate(params: {
    uid: string;
    customerId?: string;
    subscriptionId?: string;
    planId?: string;
    status: "active" | "trialing" | "past_due" | "canceled" | "inactive";
    currentPeriodEndMs?: number | null;
    eventId: string;
    eventType: string;
    amountCents?: number;
    currency?: string;
  }): Promise<void>;
  findUidByCustomerId(customerId: string): Promise<string | null>;
}

export type WebhookEventVerifier = (rawBody: Buffer, sig: string | string[] | undefined) => Stripe.Event;

let testVerifier: WebhookEventVerifier | null = null;
let testPersistence: WebhookPersistence | null = null;

export function setWebhookTestHooks(hooks: {
  verifier?: WebhookEventVerifier | null;
  persistence?: WebhookPersistence | null;
}): void {
  if (hooks.verifier !== undefined) testVerifier = hooks.verifier;
  if (hooks.persistence !== undefined) testPersistence = hooks.persistence;
}

const defaultPersistence: WebhookPersistence = {
  async recordEventOnce(eventId, eventType, createdAt) {
    const db = getAdminDb();
    const ref = db.collection("stripe_events").doc(eventId);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) return false;
      tx.set(ref, {
        eventId,
        type: eventType,
        processedAt: createdAt
      });
      return true;
    });
  },
  async findUidByCustomerId(customerId) {
    const db = getAdminDb();
    const snap = await db
      .collection("users_private")
      .where("stripeCustomerId", "==", customerId)
      .limit(1)
      .get();
    return snap.empty ? null : snap.docs[0].id;
  },
  async applySubscriptionUpdate(params) {
    const db = getAdminDb();
    const isEntitled = params.status === "active" || params.status === "trialing";
    const now = Date.now();
    const batch = db.batch();

    batch.set(
      db.collection("users_private").doc(params.uid),
      {
        isPremium: isEntitled,
        ...(params.customerId ? { stripeCustomerId: params.customerId } : {}),
        subscription: {
          tier: isEntitled ? "plus" : "free",
          status: params.status,
          stripeSubscriptionId: params.subscriptionId || null,
          planId: params.planId || null,
          currentPeriodEnd: params.currentPeriodEndMs || null,
          updatedAt: now
        }
      },
      { merge: true }
    );

    // Immutable ledger record for audit/reconciliation (never writable by clients)
    batch.set(
      db.collection("payments").doc(params.eventId),
      {
        userId: params.uid,
        stripeEventId: params.eventId,
        eventType: params.eventType,
        subscriptionId: params.subscriptionId || null,
        planId: params.planId || null,
        status: params.status,
        amount: typeof params.amountCents === "number" ? params.amountCents / 100 : null,
        currency: (params.currency || "usd").toUpperCase(),
        createdAt: now
      },
      { merge: false }
    );

    await batch.commit();
  }
};

export async function processStripeEvent(
  event: Stripe.Event,
  persistence: WebhookPersistence
): Promise<{ handled: boolean; duplicate: boolean }> {
  const isNew = await persistence.recordEventOnce(event.id, event.type, Date.now());
  if (!isNew) {
    return { handled: false, duplicate: true };
  }

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const uid = session.client_reference_id || session.metadata?.uid;
      if (!uid) return { handled: false, duplicate: false };
      const customerId = typeof session.customer === "string" ? session.customer : undefined;
      const subscriptionId = typeof session.subscription === "string" ? session.subscription : undefined;
      const paid = session.payment_status === "paid" || session.payment_status === "no_payment_required";

      await persistence.applySubscriptionUpdate({
        uid,
        customerId,
        subscriptionId,
        planId: session.metadata?.planId,
        status: paid ? "active" : "past_due",
        eventId: event.id,
        eventType: event.type,
        amountCents: session.amount_total ?? undefined,
        currency: session.currency ?? undefined
      });
      return { handled: true, duplicate: false };
    }

    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      const customerId = typeof sub.customer === "string" ? sub.customer : undefined;
      let uid = sub.metadata?.uid || null;
      if (!uid && customerId) {
        uid = await persistence.findUidByCustomerId(customerId);
      }
      if (!uid) return { handled: false, duplicate: false };

      const periodEndSec = (sub as any).current_period_end;
      const currentPeriodEndMs =
        typeof periodEndSec === "number" ? periodEndSec * 1000 : null;
      const mappedStatus =
        event.type === "customer.subscription.deleted"
          ? "canceled"
          : mapStripeSubscriptionStatus(sub.status);

      await persistence.applySubscriptionUpdate({
        uid,
        customerId,
        subscriptionId: sub.id,
        planId: sub.metadata?.planId,
        status: mappedStatus,
        currentPeriodEndMs,
        eventId: event.id,
        eventType: event.type
      });
      return { handled: true, duplicate: false };
    }

    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      const customerId = typeof invoice.customer === "string" ? invoice.customer : undefined;
      if (!customerId) return { handled: false, duplicate: false };
      const uid = await persistence.findUidByCustomerId(customerId);
      if (!uid) return { handled: false, duplicate: false };
      const subRef = (invoice as any).subscription;
      await persistence.applySubscriptionUpdate({
        uid,
        customerId,
        subscriptionId: typeof subRef === "string" ? subRef : undefined,
        status: "past_due",
        eventId: event.id,
        eventType: event.type,
        amountCents: invoice.amount_due,
        currency: invoice.currency
      });
      return { handled: true, duplicate: false };
    }

    default:
      return { handled: false, duplicate: false };
  }
}

// Disable Vercel automatic body parsing so raw payload is preserved for HMAC signature verification
export const config = {
  api: {
    bodyParser: false
  }
};

export default createApiHandler(["POST"], async (req, res, { requestId }) => {
  const rawBody = await readRawBody(req);
  const sig = req.headers?.["stripe-signature"];

  const event = testVerifier
    ? testVerifier(rawBody, sig)
    : verifyStripeWebhookEvent(rawBody, sig);

  const persistence = testPersistence || defaultPersistence;
  const result = await processStripeEvent(event, persistence);

  logger.info("stripe.webhook_processed", {
    requestId,
    eventId: event.id,
    eventType: event.type,
    handled: result.handled,
    duplicate: result.duplicate
  });

  res.status(200).json({ received: true, ...result });
});
