# SLYD — Phase 1 Blockers & Required Owner Actions

**Last Updated:** 2026-12-24  
**Rule:** Any item requiring owner account access, production verification, secrets, or product approval is logged here instead of guessed or bypassed.

---

## Active External Blockers

| ID | Blocker | Impact | Required Action (Daniel) |
|---|---|---|---|
| `BLK-001` | **Stripe live secret key rotation unconfirmed (`DEC-016`)** | Critical P0 security exposure remains open until rotated & audited. | Rotate key in Stripe Dashboard, audit Logs/Events/Payments/Payouts since `57bc84a`. |
| `BLK-002` | **`danguero21` repository visibility unconfirmed (`DEC-016`)** | If public, committed keys may already be scraped. | Confirm Private in GitHub Settings, archive read-only, enable Secret Scanning & Push Protection. |
| `BLK-003` | **Staging Firebase project not confirmed (`DEC-015`)** | Blocks live staging integration testing. Note: `firebase projects:list` found `new-slyd`, which may or may not be intended for staging. | Create `slyd-staging` (recommended) OR confirm in writing whether `new-slyd` is approved as isolated staging; enable Auth, Firestore, Cloud Storage (Blaze). |
| `BLK-004` | **Production Firestore DB identity & inventory unconfirmed (`SEC-007`, `DEC-017`)** | Cannot finalize prod cutover/migration plan until confirmed. | Confirm in Firebase Console whether `ai-studio-1a120af6-ad01-4eba-8c7a-b0c7c2c16ac2` is the live DB and share read-only counts. |
| `BLK-005` | **No `.env.local` / Vercel staging env vars** | Blocks live Test Mode Stripe Checkout/webhook E2E & live staging Auth/Storage tests. | Configure staging-only env vars in Vercel Preview/Staging (and optionally local gitignored `.env.local`). Never paste secrets into chat or commit them. |
| `BLK-006` | **Authorized admin list not provided (`DEC-018`)** | Custom Claims bootstrap script cannot be executed; prod admin cutover must wait. | Provide exact authorized admin email(s)/UID(s) & confirm MFA requirement. |
| `BLK-007` | **Java (JDK) not installed locally** | Firebase Firestore/Storage Emulator (`@firebase/rules-unit-testing`) cannot run on this machine yet. | Install JDK 21 (e.g., Eclipse Temurin) locally OR rely on the updated GitHub Actions CI workflow (which installs JDK 21). |
| `BLK-008` | **No `gh` CLI / `vercel` CLI installed** | Cannot open GitHub PR automatically from CLI or inspect Vercel project links. | Branch will be pushed to GitHub; PR creation link will be provided if `gh` remains unavailable. |

---

## Deferred / Watch Items (Non-Blocking for Phase 1 Code)

- **Rate limiter backend for serverless prod:** In-memory rate limiting protects single instances only; for multi-instance Vercel Serverless production traffic, connect Upstash Redis (or Vercel KV) behind the `RateLimitStore` interface created in `api/_lib/rateLimit.ts`.
- **Legacy `users` collection cutover:** Production keeps `users/{uid}` and existing `firestore.rules` untouched in Phase 1. Phase 2 must deliver a backed-up, idempotent, reversible migration from `users` -> `users_public`/`users_private`/`users_verification` + Cloud Storage after `BLK-003` and `BLK-004` are resolved.
- **Dedicated liveness vendor (`DEC-004`):** Gemini is used strictly as an interim fail-closed comparison check in Phase 1 and is **never** represented as definitive liveness detection.
- **Legal review:** `public/privacy.html` and `public/terms.html` should receive formal counsel review before public launch.
