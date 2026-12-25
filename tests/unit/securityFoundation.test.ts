import { describe, it, expect } from "vitest";
import {
  buildCoarseDiscoveryLocation,
  calculateDistanceMeters,
  coarsenCoordinatesServerSide,
  formatDistanceBucket
} from "../../api/_lib/locationPrivacy.js";
import { sanitizeImageUrl } from "../../src/lib/safeUrl.js";
import accountDeleteHandler, { setAccountDeletionAdapterForTests } from "../../api/account/delete.js";
import adminChatsHandler, { setAdminChatAdapterForTests } from "../../api/admin/chats.js";
import aiChatHandler from "../../api/ai/chat.js";
import { setTokenVerifierForTests } from "../../api/_lib/auth.js";
import { InMemoryRateLimitStore, setRateLimitStore } from "../../api/_lib/rateLimit.js";

function mockRes() {
  let statusCode = 200;
  let body: any = null;
  return {
    headersSent: false,
    setHeader() {},
    status(c: number) {
      statusCode = c;
      return this;
    },
    json(p: any) {
      body = p;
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

describe("Location Privacy, XSS Sanitization, Account Deletion, Admin Chat & AI Impersonation", () => {
  it("never returns exact GPS coordinates and enforces reciprocal distance limits", () => {
    const alice = { lat: 34.052235, lng: -118.243683 };
    const bob = { lat: 34.0837, lng: -118.2702 }; // ~2.6 miles away

    const coarse = coarsenCoordinatesServerSide(bob, {
      viewerUid: "alice",
      targetUid: "bob",
      secretSalt: "unit-test-salt"
    });
    expect(coarse.lat).not.toBe(bob.lat);
    expect(coarse.lng).not.toBe(bob.lng);
    expect(coarse.accuracyMeters).toBeGreaterThanOrEqual(1000);

    // Bob only wants 1 mile -> reciprocal check MUST exclude even if Alice allows 10 miles
    const excluded = buildCoarseDiscoveryLocation(alice, bob, 10, 1, {
      viewerUid: "alice",
      targetUid: "bob",
      secretSalt: "unit-test-salt"
    });
    expect(excluded.eligible).toBe(false);
    expect(excluded.coarseLocation).toBeUndefined();

    const included = buildCoarseDiscoveryLocation(alice, bob, 10, 5, {
      viewerUid: "alice",
      targetUid: "bob",
      secretSalt: "unit-test-salt"
    });
    expect(included.eligible).toBe(true);
    expect(included.coarseLocation?.lat).not.toBe(bob.lat);
    expect(formatDistanceBucket(calculateDistanceMeters(alice, bob))).toBe("~2–5 mi");
  });

  it("blocks javascript:, vbscript:, http:, and protocol-relative XSS URLs in map markers", () => {
    expect(sanitizeImageUrl('javascript:alert(1)')).toBe("/logo.png");
    expect(sanitizeImageUrl('vbscript:msgbox(1)')).toBe("/logo.png");
    expect(sanitizeImageUrl('//evil.example/x.png')).toBe("/logo.png");
    expect(sanitizeImageUrl('http://insecure.example/x.png')).toBe("/logo.png");
    expect(sanitizeImageUrl('https://cdn.example.com/avatar.jpg')).toBe("https://cdn.example.com/avatar.jpg");
    expect(sanitizeImageUrl('/logo.png')).toBe("/logo.png");
  });

  it("disables simulated AI user impersonation chat (DEC-011 -> 410)", async () => {
    const res = mockRes();
    await aiChatHandler({ method: "POST", headers: {}, body: { prompt: "hi" } }, res);
    expect(res.statusCode).toBe(410);
    expect(res.body.code).toBe("FEATURE_DISABLED");
  });

  it("executes account deletion in safe order only with explicit confirmation", async () => {
    process.env.APP_ENV = "staging";
    setRateLimitStore(new InMemoryRateLimitStore());
    setTokenVerifierForTests(async () => ({
      uid: "u_del",
      emailVerified: true,
      isAdmin: false,
      tokenClaims: {}
    }));

    const calls: string[] = [];
    setAccountDeletionAdapterForTests({
      async getStripeSubscriptionId() {
        calls.push("get_sub");
        return "sub_123";
      },
      async cancelStripeSubscription(id) {
        calls.push(`cancel_${id}`);
      },
      async deleteStorageMedia(uid) {
        calls.push(`storage_${uid}`);
      },
      async deleteFirestoreData(uid) {
        calls.push(`firestore_${uid}`);
      },
      async writeAuditLog(uid) {
        calls.push(`audit_${uid}`);
      },
      async deleteAuthAccount(uid) {
        calls.push(`auth_${uid}`);
      }
    });

    const badRes = mockRes();
    await accountDeleteHandler(
      { method: "DELETE", headers: { authorization: "Bearer ok" }, body: { confirmation: "yes" } },
      badRes
    );
    expect(badRes.statusCode).toBe(400);
    expect(calls).toHaveLength(0);

    const okRes = mockRes();
    await accountDeleteHandler(
      { method: "DELETE", headers: { authorization: "Bearer ok" }, body: { confirmation: "DELETE MY ACCOUNT" } },
      okRes
    );
    expect(okRes.statusCode).toBe(200);
    expect(calls).toEqual([
      "get_sub",
      "cancel_sub_123",
      "storage_u_del",
      "firestore_u_del",
      "audit_u_del",
      "auth_u_del"
    ]);
  });

  it("restricts admin chat inspection to reported chats with immutable audit log written first (DEC-012)", async () => {
    process.env.APP_ENV = "staging";
    setRateLimitStore(new InMemoryRateLimitStore());
    setTokenVerifierForTests(async () => ({
      uid: "admin_1",
      emailVerified: true,
      role: "admin",
      isAdmin: true,
      tokenClaims: { role: "admin" }
    }));

    const sequence: string[] = [];
    setAdminChatAdapterForTests({
      async getReport(id) {
        return id === "rep_1"
          ? { reporterId: "a", reportedUserId: "b", chatId: "chat_1", status: "pending" }
          : null;
      },
      async getChatParticipants() {
        return ["a", "b"];
      },
      async writeAuditLog() {
        sequence.push("audit_logged");
      },
      async getChatMessages() {
        sequence.push("messages_read");
        return [{ id: "m1", text: "evidence" }];
      }
    });

    const missingReason = mockRes();
    await adminChatsHandler(
      { method: "POST", headers: { authorization: "Bearer adm" }, body: { chatId: "chat_1", reportId: "rep_1", reason: "short" } },
      missingReason
    );
    expect(missingReason.statusCode).toBe(400);

    const okRes = mockRes();
    await adminChatsHandler(
      {
        method: "POST",
        headers: { authorization: "Bearer adm" },
        body: { chatId: "chat_1", reportId: "rep_1", reason: "Investigating harassment report #1" }
      },
      okRes
    );
    expect(okRes.statusCode).toBe(200);
    expect(sequence).toEqual(["audit_logged", "messages_read"]);
  });
});
