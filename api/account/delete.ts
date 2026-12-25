import { requireAuth } from "../_lib/auth.js";
import { getServerEnv, isProductionEnv } from "../_lib/env.js";
import { HttpError } from "../_lib/errors.js";
import { getAdminAuth, getAdminDb, getAdminStorage } from "../_lib/firebaseAdmin.js";
import { createApiHandler } from "../_lib/http.js";
import { logger } from "../_lib/logger.js";
import { enforceRateLimit } from "../_lib/rateLimit.js";
import { accountDeleteSchema, parseWithZod } from "../_lib/schemas.js";
import { getStripeClient } from "../_lib/stripe.js";

export interface AccountDeletionAdapter {
  getStripeSubscriptionId(uid: string): Promise<string | null>;
  cancelStripeSubscription(subscriptionId: string): Promise<void>;
  deleteStorageMedia(uid: string): Promise<void>;
  deleteFirestoreData(uid: string): Promise<void>;
  deleteAuthAccount(uid: string): Promise<void>;
  writeAuditLog(uid: string, reason?: string): Promise<void>;
}

let testAdapter: AccountDeletionAdapter | null = null;
export function setAccountDeletionAdapterForTests(adapter: AccountDeletionAdapter | null): void {
  testAdapter = adapter;
}

const defaultAdapter: AccountDeletionAdapter = {
  async getStripeSubscriptionId(uid) {
    const snap = await getAdminDb().collection("users_private").doc(uid).get();
    const subId = snap.data()?.subscription?.stripeSubscriptionId;
    return typeof subId === "string" && subId ? subId : null;
  },
  async cancelStripeSubscription(subscriptionId) {
    await getStripeClient().subscriptions.cancel(subscriptionId);
  },
  async deleteStorageMedia(uid) {
    const bucket = getAdminStorage().bucket();
    const prefixes = [
      `public_photos/${uid}/`,
      `private_vault/${uid}/`,
      `verification/${uid}/`
    ];
    for (const prefix of prefixes) {
      await bucket.deleteFiles({ prefix, force: true });
    }
  },
  async deleteFirestoreData(uid) {
    const db = getAdminDb();
    const batch = db.batch();
    batch.delete(db.collection("users_public").doc(uid));
    batch.delete(db.collection("users_private").doc(uid));
    batch.delete(db.collection("users_verification").doc(uid));
    await batch.commit();

    // Clean up block edges authored by or targeting the deleted user
    const [asBlocker, asBlocked, matchesSnap] = await Promise.all([
      db.collection("blocks").where("blockerId", "==", uid).get(),
      db.collection("blocks").where("blockedId", "==", uid).get(),
      db.collection("matches").where("participants", "array-contains", uid).get()
    ]);

    const cleanupBatch = db.batch();
    asBlocker.docs.forEach((d) => cleanupBatch.delete(d.ref));
    asBlocked.docs.forEach((d) => cleanupBatch.delete(d.ref));
    matchesSnap.docs.forEach((d) =>
      cleanupBatch.set(d.ref, { active: false, endedReason: "account_deleted", endedAt: Date.now() }, { merge: true })
    );
    await cleanupBatch.commit();
  },
  async deleteAuthAccount(uid) {
    await getAdminAuth().deleteUser(uid);
  },
  async writeAuditLog(uid, reason) {
    await getAdminDb().collection("audit_logs").add({
      action: "account_deleted_self_service",
      subjectUid: uid,
      reason: reason || "user_requested",
      createdAt: Date.now()
    });
  }
};

/**
 * Self-service account deletion (SEC-013).
 * Safety guard: refused in production until explicitly enabled post-staging verification.
 */
export default createApiHandler(["DELETE", "POST"], async (req, res, { requestId }) => {
  const user = await requireAuth(req, { checkRevoked: true, requireEmailVerified: false });
  await enforceRateLimit(req, res, {
    namespace: "account_delete",
    identifier: user.uid,
    limit: 3,
    windowMs: 60 * 60_000
  });

  const payload = parseWithZod(accountDeleteSchema, req.body || {});

  // Hard production safety gate during Phase 1
  const env = getServerEnv();
  if (isProductionEnv() && env.ALLOW_ACCOUNT_DELETION_IN_PROD !== "true") {
    throw new HttpError(
      503,
      "DELETION_GATED",
      "Self-service account deletion is awaiting production release approval."
    );
  }

  const adapter = testAdapter || defaultAdapter;

  // Cancel active subscription first so user is never billed after deletion
  const subId = await adapter.getStripeSubscriptionId(user.uid);
  if (subId) {
    await adapter.cancelStripeSubscription(subId);
  }

  await adapter.deleteStorageMedia(user.uid);
  await adapter.deleteFirestoreData(user.uid);
  await adapter.writeAuditLog(user.uid, payload.reason);
  await adapter.deleteAuthAccount(user.uid);

  logger.info("account.deleted", { requestId, uid: user.uid });
  res.status(200).json({ deleted: true });
});
