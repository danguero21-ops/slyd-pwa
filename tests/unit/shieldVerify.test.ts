import { describe, it, expect, beforeEach } from "vitest";
import shieldHandler, {
  evaluateShieldComparisonStrict,
  setShieldTestHooks
} from "../../api/shield/verify.js";
import { setTokenVerifierForTests } from "../../api/_lib/auth.js";
import { InMemoryRateLimitStore, setRateLimitStore } from "../../api/_lib/rateLimit.js";

function mockRes() {
  let statusCode = 200;
  let body: any = null;
  const headers: Record<string, string> = {};
  return {
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: any) {
      body = payload;
      return this;
    },
    end() {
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

const VALID_IMG = `data:image/jpeg;base64,${"A".repeat(160)}`;

describe("SlyD Shield Verification (Fail-Closed)", () => {
  beforeEach(() => {
    setRateLimitStore(new InMemoryRateLimitStore());
    process.env.APP_ENV = "staging";
    process.env.ALLOWED_ORIGINS = "https://staging.slyd.online";
    setTokenVerifierForTests(async () => ({
      uid: "user_shield",
      emailVerified: true,
      isAdmin: false,
      tokenClaims: {}
    }));
  });

  it("rejects empty, malformed, and ambiguous 'not verified' strings", () => {
    expect(evaluateShieldComparisonStrict("").verified).toBe(false);
    expect(evaluateShieldComparisonStrict("Sorry, this image is not verified.").verified).toBe(false);
    expect(evaluateShieldComparisonStrict('{"verified": "true", "confidence": 0.99}').verified).toBe(false);
  });

  it("rejects verified=false even when confidence is 0.99", () => {
    const res = evaluateShieldComparisonStrict(
      JSON.stringify({ verified: false, confidence: 0.99, reason: "Different person" }),
      0.75
    );
    expect(res.verified).toBe(false);
  });

  it("rejects verified=true when confidence is below threshold", () => {
    const res = evaluateShieldComparisonStrict(
      JSON.stringify({ verified: true, confidence: 0.52, reason: "Blurry" }),
      0.75
    );
    expect(res.verified).toBe(false);
  });

  it("accepts strictly valid verified=true above threshold", () => {
    const res = evaluateShieldComparisonStrict(
      JSON.stringify({ verified: true, confidence: 0.88, reason: "Matched adult face" }),
      0.75
    );
    expect(res.verified).toBe(true);
    expect(res.confidence).toBe(0.88);
  });

  it("fails closed when provider throws error (503, verified=false, nothing persisted)", async () => {
    let persisted = false;
    setShieldTestHooks({
      comparator: async () => {
        throw new Error("Gemini timeout");
      },
      persistence: async () => {
        persisted = true;
      }
    });

    const res = mockRes();
    await shieldHandler(
      {
        method: "POST",
        headers: { authorization: "Bearer ok" },
        body: { profileImage: VALID_IMG, selfieImage: VALID_IMG, biometricConsentAccepted: true }
      },
      res
    );

    expect(res.statusCode).toBe(503);
    expect(res.body.verified).toBe(false);
    expect(res.body.livenessGuarantee).toBe(false);
    expect(persisted).toBe(false);
  });

  it("rejects missing biometric consent (400)", async () => {
    const res = mockRes();
    await shieldHandler(
      {
        method: "POST",
        headers: { authorization: "Bearer ok" },
        body: { profileImage: VALID_IMG, selfieImage: VALID_IMG, biometricConsentAccepted: false }
      },
      res
    );
    expect(res.statusCode).toBe(400);
  });

  it("rejects /logo.png placeholder reference photo (400)", async () => {
    const res = mockRes();
    await shieldHandler(
      {
        method: "POST",
        headers: { authorization: "Bearer ok" },
        body: { profileImage: "/logo.png", selfieImage: VALID_IMG, biometricConsentAccepted: true }
      },
      res
    );
    expect(res.statusCode).toBe(400);
  });

  it("persists verified=true via server adapter using verified token UID only", async () => {
    let savedUid = "";
    let savedVerified = false;
    setShieldTestHooks({
      comparator: async () => JSON.stringify({ verified: true, confidence: 0.91, reason: "Match" }),
      persistence: async (uid, rec) => {
        savedUid = uid;
        savedVerified = rec.verified;
      }
    });

    const res = mockRes();
    await shieldHandler(
      {
        method: "POST",
        headers: { authorization: "Bearer ok" },
        body: {
          userId: "attacker_spoofed_uid",
          profileImage: VALID_IMG,
          selfieImage: VALID_IMG,
          biometricConsentAccepted: true
        }
      },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.body.verified).toBe(true);
    expect(res.body.livenessGuarantee).toBe(false);
    expect(savedUid).toBe("user_shield");
    expect(savedVerified).toBe(true);
  });
});
