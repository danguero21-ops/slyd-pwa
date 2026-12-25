import { describe, it, expect, beforeEach } from "vitest";
import webhookHandler, {
  processStripeEvent,
  setWebhookTestHooks,
  type WebhookPersistence
} from "../../api/webhooks/stripe.js";
import verifySessionHandler, { setSessionRetrieverForTests } from "../../api/billing/verify-session.js";
import checkoutDisabledHandler from "../../api/billing/checkout.js";
import { setTokenVerifierForTests } from "../../api/_lib/auth.js";
import { HttpError } from "../../api/_lib/errors.js";
import { InMemoryRateLimitStore, setRateLimitStore } from "../../api/_lib/rateLimit.js";

function mockRes() {
  let statusCode = 200;
  let body: any = null;
  const headers: Record<string, string> = {};
  return {
    headersSent: false,
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: any) {
      body = payload;
      this.headersSent = true;
      return this;
    },
    end() {
      this.headersSent = true;
      return this;
    },
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body;
    }
  };
}

function createFakePersistence() {
  const events = new Set<string>();
  const updates: any[] = [];
  const customers = new Map<string, string>();

  const persistence: WebhookPersistence = {
    async recordEventOnce(id) {
      if (events.has(id)) return false;
      events.add(id);
      return true;
    },
    async findUidByCustomerId(cid) {
      return customers.get(cid) || null;
    },
    async applySubscriptionUpdate(params) {
      if (params.customerId) customers.set(params.customerId, params.uid);
      updates.push(params);
    }
  };
  return { persistence, updates, customers };
}

describe("Stripe Billing, Webhooks & Entitlement Security", () => {
  beforeEach(() => {
    setRateLimitStore(new InMemoryRateLimitStore());
    setWebhookTestHooks({ verifier: null, persistence: null });
    setSessionRetrieverForTests(null);
    process.env.APP_ENV = "staging";
    process.env.ALLOWED_ORIGINS = "https://staging.slyd.online";
  });

  it("permanently disables raw card checkout endpoint (410)", async () => {
    const res = mockRes();
    await checkoutDisabledHandler({ method: "POST", headers: {}, body: { cardDetails: {} } }, res);
    expect(res.statusCode).toBe(410);
    expect(res.body.code).toBe("RAW_CARD_CHECKOUT_DISABLED");
  });

  it("rejects forged Stripe webhook signature (400)", async () => {
    setWebhookTestHooks({
      verifier: () => {
        throw new HttpError(400, "STRIPE_SIGNATURE_INVALID", "Invalid Stripe webhook signature");
      }
    });
    const res = mockRes();
    await webhookHandler(
      { method: "POST", headers: { "stripe-signature": "t=1,v1=forged" }, rawBody: Buffer.from("{}") },
      res
    );
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe("STRIPE_SIGNATURE_INVALID");
  });

  it("handles checkout.session.completed idempotently and revokes on subscription deletion", async () => {
    const { persistence, updates } = createFakePersistence();
    const completedEvent: any = {
      id: "evt_001",
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: "uid_alice",
          customer: "cus_alice",
          subscription: "sub_alice",
          payment_status: "paid",
          amount_total: 1999,
          currency: "usd",
          metadata: { planId: "monthly" }
        }
      }
    };

    const first = await processStripeEvent(completedEvent, persistence);
    const replay = await processStripeEvent(completedEvent, persistence);
    expect(first).toEqual({ handled: true, duplicate: false });
    expect(replay).toEqual({ handled: false, duplicate: true });
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ uid: "uid_alice", status: "active", planId: "monthly" });

    const cancelEvent: any = {
      id: "evt_002",
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_alice",
          customer: "cus_alice",
          status: "canceled",
          metadata: { uid: "uid_alice", planId: "monthly" }
        }
      }
    };
    const canceled = await processStripeEvent(cancelEvent, persistence);
    expect(canceled).toEqual({ handled: true, duplicate: false });
    expect(updates[1]).toMatchObject({ uid: "uid_alice", status: "canceled" });
  });

  it("blocks cross-user session verification (403)", async () => {
    setTokenVerifierForTests(async () => ({
      uid: "uid_bob",
      emailVerified: true,
      isAdmin: false,
      tokenClaims: {}
    }));
    setSessionRetrieverForTests(async () => ({
      id: "cs_test_123",
      client_reference_id: "uid_alice",
      status: "complete",
      payment_status: "paid"
    }));

    const res = mockRes();
    await verifySessionHandler(
      { method: "GET", headers: { authorization: "Bearer bob" }, query: { session_id: "cs_test_123" } },
      res
    );
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe("SESSION_FORBIDDEN");
  });
});
