import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp } from "firebase/firestore";

/**
 * Firestore v2 Security Rules Emulator Suite (Phase 1 — Workstream 3).
 *
 * Run via:
 *   npx firebase-tools emulators:exec --config firebase.staging.json --only firestore "npm run test:rules"
 *
 * Note: Requires Java (JDK 11+/21) locally or in GitHub Actions CI.
 */
let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const rules = readFileSync(path.resolve(process.cwd(), "firestore.v2.rules"), "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: "slyd-rules-test",
    firestore: { rules }
  });
});

afterAll(async () => {
  if (testEnv) await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users_public/alice"), {
      id: "alice",
      name: "Alice",
      age: 28,
      isVerified: false,
      isShieldVerified: false,
      isPremium: false,
      isAdmin: false
    });
    await setDoc(doc(db, "users_public/bob"), {
      id: "bob",
      name: "Bob",
      age: 30,
      isVerified: true,
      isShieldVerified: true,
      isPremium: false,
      isAdmin: false
    });
    await setDoc(doc(db, "users_private/alice"), {
      email: "alice@example.com",
      exactLocation: { lat: 34.0522, lng: -118.2437 },
      isPremium: false
    });
    await setDoc(doc(db, "users_private/bob"), {
      email: "bob@example.com",
      exactLocation: { lat: 34.0622, lng: -118.2537 },
      isPremium: false
    });
    await setDoc(doc(db, "users_verification/alice"), {
      status: "verified",
      provider: "gemini_interim_comparison"
    });
    await setDoc(doc(db, "chats/chat_ab"), {
      participants: ["alice", "bob"]
    });
    await setDoc(doc(db, "chats/chat_ab/messages/msg_1"), {
      senderId: "alice",
      receiverId: "bob",
      text: "Hey Bob",
      isRead: false,
      timestamp: new Date()
    });
  });
});

describe("firestore.v2.rules security invariants", () => {
  it("prevents users from self-verifying or granting themselves premium/admin", async () => {
    const alice = testEnv.authenticatedContext("alice", { email_verified: true }).firestore();
    await assertFails(updateDoc(doc(alice, "users_public/alice"), { isVerified: true }));
    await assertFails(updateDoc(doc(alice, "users_public/alice"), { isShieldVerified: true }));
    await assertFails(updateDoc(doc(alice, "users_public/alice"), { isPremium: true }));
    await assertFails(updateDoc(doc(alice, "users_public/alice"), { isAdmin: true }));
    await assertFails(updateDoc(doc(alice, "users_private/alice"), { isPremium: true }));
  });

  it("blocks access to another user's private info & all users_verification docs", async () => {
    const alice = testEnv.authenticatedContext("alice", { email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(alice, "users_private/alice")));
    await assertFails(getDoc(doc(alice, "users_private/bob")));
    await assertFails(getDoc(doc(alice, "users_verification/alice")));
  });

  it("forbids cross-user social/vault tampering and client-forged payments", async () => {
    const alice = testEnv.authenticatedContext("alice", { email_verified: true }).firestore();
    await assertFails(setDoc(doc(alice, "interactions/alice_bob"), { unlockedVault: true }));
    await assertFails(setDoc(doc(alice, "payments/fake_pay"), { userId: "alice", amount: 0, status: "paid" }));
  });

  it("forbids unauthenticated deletes and editing another user's message text", async () => {
    const unauth = testEnv.unauthenticatedContext().firestore();
    await assertFails(deleteDoc(doc(unauth, "users_public/1")));

    const bob = testEnv.authenticatedContext("bob", { email_verified: true }).firestore();
    await assertFails(updateDoc(doc(bob, "chats/chat_ab/messages/msg_1"), { text: "Tampered!" }));
    await assertSucceeds(updateDoc(doc(bob, "chats/chat_ab/messages/msg_1"), { isRead: true }));
  });

  it("enforces bidirectional blocks on chat creation & messaging", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "blocks/alice_bob"), {
        blockerId: "alice",
        blockedId: "bob"
      });
    });

    const bob = testEnv.authenticatedContext("bob", { email_verified: true }).firestore();
    await assertFails(
      setDoc(doc(bob, "chats/chat_ab/messages/msg_2"), {
        senderId: "bob",
        receiverId: "alice",
        text: "Still messaging after block",
        timestamp: serverTimestamp()
      })
    );
    await assertFails(getDoc(doc(bob, "users_public/alice")));
  });

  it("restricts admin access to reports/audit_logs to Custom Claim role=admin (not unrestricted chats)", async () => {
    const fakeAdmin = testEnv
      .authenticatedContext("fake", { email: "danguero21@gmail.com", email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(fakeAdmin, "audit_logs/log1")));

    const realAdmin = testEnv
      .authenticatedContext("real_admin", { role: "admin", email_verified: true })
      .firestore();
    // Admin may read audit logs, NOT arbitrarily browse non-reported private chats directly
    await assertFails(getDoc(doc(realAdmin, "chats/chat_ab")));
    await assertFails(setDoc(doc(realAdmin, "audit_logs/tamper"), { action: "fake" }));
  });
});
