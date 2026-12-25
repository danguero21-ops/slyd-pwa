# SLYD — Phase 1 Changelog (`phase-1/security-foundation`)

**Branch:** `phase-1/security-foundation` (from `docs/production-readiness-assessment` @ `3c22aa5`)  
**Date:** 2026-12-24  
**Production Changes:** **NONE** (no deploy, no prod rules change, no prod DB write, no live Stripe change).

---

## Milestone 0 — Readiness & Documentation
- Created `PHASE_1_STATUS.md`, `PHASE_1_BLOCKERS.md`, `PHASE_1_CHANGELOG.md`, `PHASE_1_TEST_RESULTS.md`.
- Verified local tooling (`node` v24.13.0, `npm` v11.6.2, `firebase` CLI; missing `java`, `vercel`, `stripe`, `gh`).
- Ran read-only `firebase projects:list` — discovered `slyd-6a0a9` and `new-slyd`, logged staging confirmation blocker (`BLK-003`).
- Updated `.env.example` with separated server-only vs client `VITE_` variables (no secrets).

## Milestone 1 — Backend Consolidation & Auth Hardening (`DEC-001`, `DEC-011`, `DEC-018`)
- Added shared backend infrastructure under `api/_lib/`:
  - `errors.ts` — `HttpError` + safe JSON error responses (no stack/secret leaks)
  - `logger.ts` — structured JSON logger redacting tokens, keys, emails, card fields, base64 images
  - `env.ts` — Zod-validated env config + fail-closed helpers + non-prod safety guard rejecting `slyd-6a0a9`
  - `cors.ts` — strict `ALLOWED_ORIGINS` allowlist + security headers
  - `rateLimit.ts` — `RateLimitStore` interface + sliding-window in-memory store (`429` + `Retry-After`)
  - `http.ts` — shared Vercel handler wrapper + raw-body reader
  - `firebaseAdmin.ts` — lazy singleton Firebase Admin SDK supporting named DB & Storage bucket
  - `auth.ts` — `requireAuth` (Bearer ID token, `DEC-002` email verification enforcement) & `requireAdmin` (Custom Claims `role === 'admin'` strictly)
  - `stripe.ts` — official Stripe SDK client, authoritative plan metadata (`DEC-013`), webhook signature verification
  - `schemas.ts` — Zod request validation schemas
  - `locationPrivacy.ts` — server-side coarse grid snapping + HMAC-keyed jitter + reciprocal distance check + distance buckets
- Refactored `server.ts` into a **thin local dev wrapper** delegating directly to `api/**` handlers (zero duplicated business logic) with raw body preserved for `/api/webhooks/stripe`.
- Replaced `api/_billing-shared.ts` with a re-export of `api/_lib/stripe.ts`.
- Hardened `api/health.ts` (readiness booleans only), `api/ai/icebreakers.ts`, and `api/maps/places/search.ts` (`requireAuth`, rate limit, Zod, fail-closed errors).
- Disabled simulated AI impersonation in `api/ai/chat.ts` (`410 Gone`, `DEC-011`) and removed call in `components/ChatRoom.tsx` & `services/geminiService.ts`.
- Added `src/lib/authFetch.ts` for authenticated client API calls.
- Added `scripts/set-admin-claim.ts` CLI template (`DEC-018`; **not executed**).

## Milestone 2 — Database Security & CI (`SEC-006`, `SEC-007`, `DEC-006`, `DEC-012`)
- Created **`firestore.v2.rules`** (deny-by-default rules for `users_public`, `users_private`, `users_verification`, `blocks`, `interactions`, `matches`, `chats`/`messages`, `payments`, `stripe_events`, `reports`, `audit_logs`). Legacy `firestore.rules` left untouched for prod safety.
- Created **`storage.rules`** separating `public_photos/`, `private_vault/`, `chat_media/`, and server-only `verification/`.
- Created **`firebase.staging.json`** with explicit `"database"` placeholder and emulator ports.
- Added **`tests/rules/firestore.v2.rules.test.ts`** (`@firebase/rules-unit-testing@^5`).
- Updated **`.github/workflows/deploy.yml`** to install Node 22 + JDK 21 and run `tsc --noEmit`, `lint`, `vitest`, emulator rules tests, and `vite build`.

## Milestone 3 — Location Privacy, Shield Verification & XSS (`SEC-005`, `SEC-008`, `SEC-009`, `SEC-015`, `SEC-018`)
- Added **`src/lib/safeUrl.ts`** (`sanitizeImageUrl` + `createSafeProfileMarkerElement` with zero `innerHTML`).
- Updated **`components/OpenStreetMapLibreView.tsx`** to bundle `maplibre-gl` via npm (`DEC-014` / `SEC-018`), fix `StyleSpecification` literal types, and eliminate Stored XSS (`SEC-005`).
- Updated **`components/ChatRoom.tsx`** to remove wrong recipient `profile.coordinates` fallback (`SEC-015`) and show clear permission guidance.
- Added **`api/shield/verify.ts`** (and delegated `api/ai/verify.ts` to it): strict auth, rate limit, explicit consent, Zod response check, fail-closed on errors/missing ref/placeholder/`verified: false`/low confidence/ambiguous text, Admin SDK write only, honest `livenessGuarantee: false` (`DEC-004`).
- Updated **`components/SlyDShieldVerification.tsx`**, **`components/VerificationGate.tsx`** (removed second fail-open catch!), and **`components/AntiCatfishModal.tsx`** to fail closed, require explicit consent, and disclose Gemini API processing accurately (also updated `public/privacy.html`).

## Milestone 4 — Billing, Webhooks & Account Deletion (`SEC-002`, `SEC-003`, `SEC-013`, `DEC-012`)
- Permanently disabled raw-card checkout in **`api/billing/checkout.ts`** (`410 Gone`).
- Removed custom card form & raw PAN/expiry/CVC handling from **`components/PremiumPaywall.tsx`**; switched strictly to authenticated Stripe Hosted Checkout (`authFetch`).
- Hardened **`api/billing/create-stripe-session.ts`** (UID from token, server `PUBLIC_APP_URL`, existing prices preserved per `DEC-013`).
- Hardened **`api/billing/verify-session.ts`** (read-only status poll enforcing `client_reference_id === uid`).
- Added **`api/billing/portal-session.ts`** (Stripe Customer Portal).
- Added **`api/webhooks/stripe.ts`** (raw-body HMAC signature verification + idempotent `stripe_events/{event.id}` dedup + Admin SDK entitlement writes).
- Added **`api/account/delete.ts`** (explicit `"DELETE MY ACCOUNT"` confirmation, prod safety gate, cancels Stripe sub, deletes Storage prefixes & Firestore records, writes audit log, deletes Auth user).
- Added **`api/admin/chats.ts`** (`DEC-012`: Custom Claim admin only, requires valid `reportId` + `reason`, writes immutable `audit_logs` entry *before* returning messages).

## Milestone 5 — App Hardening & Security Headers (`SEC-003`, `SEC-011`, `SEC-016`, `SEC-019`, `SEC-022`)
- Updated **`App.tsx`**:
  - Removed client-side `isPremium: true` & `payments` writes (`stripe_success` handler & `onUpgrade`).
  - Removed hardcoded `danguero21@gmail.com` client auto-promotion.
  - Fixed nested `chats`/`messages` `onSnapshot` listener leak by tracking & unsubscribing listeners cleanly.
  - Cleared user-scoped `localStorage` (`slyd_blocked_users`, cached profile) on logout & sign-up cancellation.
- Updated **`src/lib/firebase.ts`** with staging safety guard refusing `slyd-6a0a9` when `VITE_APP_ENV=staging`.
- Updated **`vercel.json`** with `CSP`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security`, and `Permissions-Policy`.
- Added Vitest unit & regression suites under `tests/unit/` (25 tests).
