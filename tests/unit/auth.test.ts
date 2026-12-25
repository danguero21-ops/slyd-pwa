import { describe, it, expect, beforeEach } from "vitest";
import { requireAuth, requireAdmin, setTokenVerifierForTests } from "../../api/_lib/auth.js";
import { InMemoryRateLimitStore, setRateLimitStore, enforceRateLimit } from "../../api/_lib/rateLimit.js";
import { isOriginAllowed } from "../../api/_lib/cors.js";
import { redactForLog } from "../../api/_lib/logger.js";

function createMockRes() {
  const headers: Record<string, string> = {};
  return {
    headers,
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v;
    }
  };
}

describe("Auth, Admin, CORS, Rate Limit & Logging Redaction", () => {
  beforeEach(() => {
    setTokenVerifierForTests(null);
    process.env.APP_ENV = "staging";
    process.env.ALLOWED_ORIGINS = "https://staging.slyd.online";
    process.env.REQUIRE_EMAIL_VERIFICATION = "true";
  });

  it("rejects requests with missing bearer token (401)", async () => {
    await expect(requireAuth({ headers: {} })).rejects.toMatchObject({ statusCode: 401, code: "AUTH_REQUIRED" });
  });

  it("rejects invalid/expired token (401)", async () => {
    setTokenVerifierForTests(async () => {
      throw new Error("expired");
    });
    await expect(
      requireAuth({ headers: { authorization: "Bearer bad.token" } })
    ).rejects.toMatchObject({ statusCode: 401, code: "AUTH_INVALID" });
  });

  it("rejects unverified email when DEC-002 enforced (403)", async () => {
    setTokenVerifierForTests(async () => ({
      uid: "u1",
      email: "a@example.com",
      emailVerified: false,
      isAdmin: false,
      tokenClaims: {}
    }));
    await expect(
      requireAuth({ headers: { authorization: "Bearer valid.token" } })
    ).rejects.toMatchObject({ statusCode: 403, code: "EMAIL_NOT_VERIFIED" });
  });

  it("ignores hardcoded email and requires Custom Claim role=admin (403)", async () => {
    setTokenVerifierForTests(async () => ({
      uid: "u_owner_no_claim",
      email: "danguero21@gmail.com",
      emailVerified: true,
      isAdmin: false,
      tokenClaims: {}
    }));
    await expect(
      requireAdmin({ headers: { authorization: "Bearer valid.token" } })
    ).rejects.toMatchObject({ statusCode: 403, code: "ADMIN_REQUIRED" });
  });

  it("allows verified user with Custom Claim role=admin", async () => {
    setTokenVerifierForTests(async () => ({
      uid: "admin_1",
      email: "admin@example.com",
      emailVerified: true,
      role: "admin",
      isAdmin: true,
      tokenClaims: { role: "admin" }
    }));
    const user = await requireAdmin({ headers: { authorization: "Bearer admin.token" } });
    expect(user.uid).toBe("admin_1");
    expect(user.isAdmin).toBe(true);
  });

  it("strictly enforces CORS origin allowlist", () => {
    expect(isOriginAllowed({ headers: { origin: "https://staging.slyd.online" } })).toBe(true);
    expect(isOriginAllowed({ headers: { origin: "https://evil.example" } })).toBe(false);
    expect(isOriginAllowed({ headers: {} })).toBe(true);
  });

  it("returns 429 when rate limit is exceeded", async () => {
    const store = new InMemoryRateLimitStore();
    setRateLimitStore(store);
    const res = createMockRes();
    await enforceRateLimit({}, res, { namespace: "test", identifier: "u1", limit: 2, windowMs: 60_000 });
    await enforceRateLimit({}, res, { namespace: "test", identifier: "u1", limit: 2, windowMs: 60_000 });
    await expect(
      enforceRateLimit({}, res, { namespace: "test", identifier: "u1", limit: 2, windowMs: 60_000 })
    ).rejects.toMatchObject({ statusCode: 429, code: "RATE_LIMITED" });
    expect(res.headers["retry-after"]).toBeDefined();
  });

  it("redacts secrets, tokens, emails, and base64 images from structured logs", () => {
    const redacted = redactForLog({
      authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.abc.def",
      note: "key=sk_live_1234567890abcdef12345",
      email: "user@example.com",
      selfieImage: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD"
    }) as Record<string, unknown>;
    expect(redacted.authorization).toBe("[REDACTED]");
    expect(redacted.email).toBe("[REDACTED]");
    expect(redacted.selfieImage).toBe("[REDACTED]");
    expect(String(redacted.note)).toContain("sk_live_[REDACTED]");
    expect(String(redacted.note)).not.toContain("1234567890abcdef");
  });
});
