# SLYD — Phase 1 Implementation Plan (Security & Foundation)

**Status:** **PLANNING ONLY — NOT AUTHORIZED FOR IMPLEMENTATION**  
**Date:** 2026-12-24  
**Goal:** Eliminate all P0 critical security exposures and establish a safe staging environment, single trusted backend, locked Firestore rules, private data/location boundaries, fail-closed verification, and PCI-compliant Stripe billing before building Phase 2 product features (Reciprocal Ready Now discovery engine, UI refactor, etc.).

> [!IMPORTANT]
> **Hard Gate:** Do not begin any Phase 1 code changes until **Item 1 (Credential Rotation)** is complete and Daniel signs off on blocking decisions (`DEC-001`, `DEC-006`, `DEC-013`, `DEC-015`, `DEC-016`, `DEC-018`, `DEC-019`). All development and testing during Phase 1 must target **Firebase Emulator / staging** — never production (`slyd-6a0a9`).

---

## Recommended Execution Order

1. **Credential rotation & secret remediation** *(immediate — Owner)*
2. **Staging environment setup** *(prerequisite for all testing)*
3. **Single backend runtime & eliminate duplicate backend logic** *(foundation for items 4, 7, 8)*
4. **Authentication & authorization hardening** *(prerequisite for items 5–8 + fixes `SEC-004`, `SEC-005`)*
5. **Firestore security architecture & rules** *(locks down `SEC-006`, `SEC-007`, `SEC-011`, `SEC-017`)*
6. **Protection of private profile information & location data** *(fixes `SEC-010`, `SEC-015`, prepares `DEC-006` Storage)*
7. **Secure server-side verification architecture** *(fixes `SEC-008`, `SEC-009`)*
8. **Secure Stripe checkout, webhooks & subscription entitlements** *(fixes `SEC-002`, `SEC-003`)*

---

## 1. Credential Rotation & Remediation of Exposed Secrets
- **Addresses:** `SEC-001`, `DEC-016`
- **Priority:** **P0 — Immediate (Before any coding)**
- **What Needs to Change:**
  - Revoke/roll the exposed live Stripe secret key (`sk_live_...`) found in `danguero21` and inspect Stripe logs/events/webhooks/charges/refunds for unauthorized activity.
  - Verify GitHub visibility of `danguero21-ops/danguero21`; make it private and archive it (read-only).
  - Verify whether `GEMINI_API_KEY`, `GOOGLE_MAPS_API_KEY`, or any other secrets exist in Vercel/Firebase/local `.env` files and apply API restrictions + spending alerts (rotate if ever shared).
  - If approved by Daniel, rewrite `danguero21` git history (`git filter-repo`) to purge commits `bd95100` and `57bc84a` (note: rotation is the real fix; history rewrite is defense-in-depth).
  - Add secret-scanning protection (GitHub Secret Scanning / Push Protection and/or CI check such as `gitleaks`).
- **Files / Services Involved:**
  - External: **Stripe Dashboard**, **GitHub** (`danguero21-ops/danguero21`), **Google Cloud / AI Studio** (API keys), **Vercel** (env vars).
  - Repo (`slyd-pwa`): `.github/workflows/` (add secret scan step); do **not** edit `danguero21` unless explicitly authorized for history rewrite.
- **Dependencies & Prerequisites:** Owner access to Stripe, GitHub, GCP, and Vercel.
- **Completion Tests:**
  - Confirm old Stripe key returns `401 Unauthorized` against Stripe API (tested safely by Owner or via Stripe Dashboard showing revoked status).
  - Secret scanner reports **0 real secrets** in `slyd-pwa` HEAD and git history.
  - `danguero21` confirmed private/archived.
- **Risks to Existing Functionality / Data:**
  - Rotating the live Stripe key will immediately break any running service still using the old key (including `danguero21` deployments). Update production environment variables cleanly if any live app is currently accepting payments.

---

## 2. Staging Environment Setup
- **Addresses:** `SEC-007`, `DEC-015`, `DEC-017`
- **Priority:** **P0 — Prerequisite for all code/rules testing**
- **What Needs to Change:**
  - Create a dedicated Firebase **staging** project (separate from `slyd-6a0a9`), enable Firebase Auth, Cloud Firestore (matching the intended DB topology — confirm named DB vs `(default)`), and Cloud Storage (`DEC-006`).
  - Configure `slyd-pwa/firebase.json` with the explicit `"database"` ID and add staging/prod project aliases to `.firebaserc` (no blind default deploys!).
  - Remove direct runtime fallback import of production `firebase-applet-config.json` in `src/lib/firebase.ts` so staging builds cannot accidentally connect to production (`SEC-023`).
  - Set up staging hosting environment variables (Vercel Preview/Staging OR Firebase staging) with **Stripe Test Mode** keys only.
  - Document and script local **Firebase Emulator Suite** startup (`auth`, `firestore`, `storage`).
  - Take a **read-only backup/export** inventory of production `slyd-6a0a9` Firestore (`DEC-017`) before designing any Phase 2 migration.
- **Files / Services Involved:**
  - `slyd-pwa/firebase.json`, `.firebaserc`, `.env.example`, `src/lib/firebase.ts`, `.github/workflows/`.
  - External: **Firebase Console** (new staging project + prod DB confirmation), **Vercel** (staging env vars), **Stripe Test Mode**.
- **Dependencies & Prerequisites:** Item 1 complete; Owner approves `DEC-001`, `DEC-015`, `DEC-006`, and provides `DEC-017` counts.
- **Completion Tests:**
  - Firebase Emulator boots cleanly with Auth, Firestore, and Storage.
  - Staging app connects strictly to staging Firebase project ID and Stripe Test Mode (verified via health endpoint & network check showing zero calls to `slyd-6a0a9`).
  - `firebase deploy --dry-run` (or staging deploy) targets the intended database name explicitly.
- **Risks to Existing Functionality / Data:**
  - Low if isolated properly. Main risk is misconfigured env vars pointing staging back to production `slyd-6a0a9` — mitigate with runtime startup assertion rejecting prod project ID in non-prod builds.

---

## 3. Single Backend Runtime & Elimination of Duplicate Backend Logic
- **Addresses:** `SEC-004`, `ARCHITECTURE.md §2.2`, `DEC-001`
- **Priority:** **P0 — Foundation**
- **What Needs to Change:**
  - Implement the single chosen runtime from `DEC-001`:
    - **If Option A (Vercel Functions + Firebase):** Keep `api/*` as the sole backend; refactor `server.ts` into a thin local dev server wrapping the exact same route handlers (or switch dev to `vercel dev`). Remove duplicate business logic from `server.ts`.
    - **If Option B (Firebase Cloud Functions / Cloud Run):** Move all handlers into `functions/` and remove `api/*` and duplicate `server.ts` routes; update `firebase.json` rewrites.
  - Install official SDKs: `firebase-admin`, `stripe`, `zod` (and move `@eslint/js` to `devDependencies`, install `eslint`, `@types/react`, `@types/react-dom` per `SEC-024`).
  - Create shared modules (`shared/` or `api/_lib/`) for env config validation (fail fast on missing secrets in prod), error handling, CORS allowlist (`ALLOWED_ORIGINS`), and structured logging (redacting tokens/PII).
  - Remove or disable `/api/ai/chat` simulated user roleplay pending `DEC-011`.
- **Files / Services Involved:**
  - `slyd-pwa/package.json`, `server.ts`, `api/**/*.ts`, `vercel.json` or `firebase.json`, `tsconfig.json`.
  - External: Hosting provider chosen in `DEC-001`, server service account / ADC credential.
- **Dependencies & Prerequisites:** `DEC-001` approved; Item 2 staging credentials available.
- **Completion Tests:**
  - Single source of truth: zero duplicate billing/AI/maps handlers remain.
  - Local dev, staging preview, and build (`tsc --noEmit`, `vite build`, lint) all pass on Node 22.
  - `/api/health` returns environment name (non-secret) without leaking keys or stack traces.
  - Missing required env vars fail closed at startup / return `503` (never silently fabricate success).
- **Risks to Existing Functionality / Data:**
  - Temporary route path drift if frontend calls change — mitigate by preserving stable `/api/*` contract paths during consolidation.

---

## 4. Authentication & Authorization Hardening
- **Addresses:** `SEC-004`, `SEC-005` (co-located XSS fix), `SEC-016`, `SEC-018`, `SEC-022`, `DEC-002`, `DEC-018`
- **Priority:** **P0**
- **What Needs to Change:**
  - Build shared server middleware `requireAuth(req)` verifying `Authorization: Bearer <Firebase ID token>` via `firebase-admin` (`verifyIdToken(..., checkRevoked)` for sensitive actions). Derive `uid` exclusively from the verified token — ignore caller-supplied `userId`.
  - Add `requireAdmin(req)` checking Firebase Auth **Custom Claim** (`role === 'admin'`), and write a one-time server bootstrap script using `DEC-018` admin list (with MFA enforcement policy).
  - Remove hardcoded `danguero21@gmail.com` checks and client auto-promotion from `App.tsx`, `types.ts`, `AdminDashboard.tsx`, and `firestore.rules`.
  - Enforce `email_verified` policy per `DEC-002`.
  - Add per-user/IP rate limiting on AI, Places, billing, and verification endpoints.
  - Add strict Zod validation & CORS allowlist (`DEC-019` canonical domain).
  - **Quick P0/P2 client hardening bundled here:**
    - Fix Stored XSS in `components/OpenStreetMapLibreView.tsx:347-365` (replace `el.innerHTML` with safe `document.createElement` / `textContent` / validated `img.src`).
    - Bundle `maplibre-gl` via npm instead of unpkg CDN (`SEC-018`) and add HTTP security headers / CSP (`SEC-022`).
    - Clear user-scoped `localStorage` keys (e.g., `slyd_blocked_users`, cached profile) on logout.
- **Files / Services Involved:**
  - Backend middleware (`api/_lib/auth.ts`, `rateLimit.ts`, `cors.ts`), all API routes.
  - Client: `src/lib/authFetch.ts` (attach ID token), `App.tsx`, `types.ts`, `AdminDashboard.tsx`, `components/OpenStreetMapLibreView.tsx`, `vercel.json` / `firebase.json` (headers).
  - External: Firebase Auth (Custom Claims script).
- **Dependencies & Prerequisites:** Item 3 complete; `DEC-002`, `DEC-018`, `DEC-019` approved.
- **Completion Tests:**
  - Automated API tests confirm **every** non-webhook endpoint returns `401` with no/invalid/expired token and `403` when non-admin calls admin routes.
  - Spoofing `body.userId` in request payload has zero effect.
  - XSS payload (`<img src=x onerror=alert(1)>`) rendered as plain text in MapLibre marker (verified via unit/E2E test).
  - Security headers (`CSP`, `X-Frame-Options`, `Strict-Transport-Security`, `Referrer-Policy`) present on staging responses.
- **Risks to Existing Functionality / Data:**
  - Existing admin (`danguero21@gmail.com`) will lose dashboard access if Custom Claim is not set *before* removing hardcoded email check — run bootstrap script on staging first, and prepare explicit cutover checklist for prod.

---

## 5. Firestore Security Architecture & Rules
- **Addresses:** `SEC-006`, `SEC-007`, `SEC-011`, `SEC-014`, `SEC-017`, `SEC-019`
- **Priority:** **P0**
- **What Needs to Change:**
  - Replace permissive `firestore.rules` with strict **deny-by-default** rules matching the proposed schema (`users_public`, `users_private`, `users_verification`, `blocks`, `interactions`, `matches`, `chats`/`messages`, `payments`, `reports`, `audit_logs`):
    - **Close `isBiometricVerificationUpdate` (`SEC-006`/`SEC-008`):** Verification fields writable by Admin SDK only.
    - **Close `isSocialInteractionUpdate` (`SEC-006`):** Eliminate cross-user writes (`likedByUsers`, `superLikedByUsers`, **`unlockedPrivateUsers`**, etc.); route through authenticated server endpoints writing `interactions` edges.
    - **Lock entitlement & moderation fields:** `isPremium`, `premiumPlan`, `premiumExpiresAt`, `subscription`, `isAdmin`, `isSelfieExempt`, `isDisabled`, `messagingDisabled`, `mediaDisabled` writable by Admin SDK only.
    - **Fix `users` delete bug:** Remove unauthenticated `userId in ['1','2','3','4','5']` delete rule.
    - **Remove `isExpiredSessionCleanup` (`SEC-017`):** No cross-user offline status writes.
    - **Harden `chats` & `messages` (`SEC-006`/`SEC-011`):** Check bidirectional block edges (`!exists(blocks/{a}_{b}) && !exists(blocks/{b}_{a})`), remove `resource == null` `get` loophole, forbid editing another user's message `text`/`imageUrl`/`location` (allow `isRead` only by receiver), validate schema/length/timestamp.
    - **Lock `payments` (`SEC-003`):** Read own/admin only; writes by Admin SDK only.
    - **Restrict `admins` & `reports`:** Stop leaking admin UIDs via `get`; validate `reports` reason enum (from `Slyd-app` pattern).
    - **Admin chat access (`DEC-012`):** Scope rules/endpoints to approved policy (recommended: reported threads + immutable `audit_logs`).
    - **Switch `isAdmin()`** strictly to `request.auth.token.role == 'admin'`.
  - Add Cloud Storage security rules (`storage.rules`) defaulting to deny, with owner-only private upload prefixes and server-signed URLs for private vault & verification selfies (`DEC-006`).
  - Fix nested `onSnapshot` listener leak in `App.tsx:514-558` (`SEC-019`) so client doesn't self-DoS on staging/prod.
  - Build comprehensive `@firebase/rules-unit-testing` suite running in CI against the Firestore emulator.
- **Files / Services Involved:**
  - `slyd-pwa/firestore.rules`, `storage.rules` (new), `firebase.json`, `tests/rules/*.test.ts`, server endpoints for interactions/blocks/admin, `App.tsx` (chat listener fix).
  - External: Firebase staging & CI runner.
- **Dependencies & Prerequisites:** Items 2–4 complete; `DEC-006`, `DEC-012`, `DEC-018` approved.
- **Completion Tests:**
  - Emulator rules test suite covers allow & deny cases for: self-verification, self-premium, cross-user `unlockedPrivateUsers` / likes, reading another user's `users_private` / `users_verification`, unauth delete of IDs `'1'`–`'5'`, editing another user's message, blocked user creating chat/sending message, forging `payments`, non-admin reading `reports`/`audit_logs`, admin claim vs non-admin.
  - 100% of security rules tests pass in CI (`npm run test:rules`).
- **Risks to Existing Functionality / Data:**
  - **High breakage risk** if hardened rules are deployed to production *before* the client switches to server endpoints and split collections. Mitigate with full staging rollout and an idempotent dual-write / backfill plan in Phase 2.

---

## 6. Protection of Private Profile Information & Location Data
- **Addresses:** `SEC-006` (PII), `SEC-010`, `SEC-013` (private media/deletion foundation), `SEC-015`, `DEC-006`
- **Priority:** **P0 / P1**
- **What Needs to Change:**
  - Split profile DTOs and Firestore storage:
    - **`users_public/{uid}`:** Non-sensitive discovery fields only (no `email`, exact `coordinates`, `referenceSelfieUrl`, `blockedUsers`, `profileNotes`, `paymentMethod`, `isDisabled`).
    - **`users_private/{uid}`:** `email`, exact `location` (`lat`, `lng`, `geohash`), `discoveryPreferences`, `privacySettings`, `blocked` metadata, `profileNotes`, `savedPhrases`, `stripeCustomerId`, `subscription`.
    - **`users_verification/{uid}`:** Server-only verification state & Storage path.
  - Replace client-side `geoPrivacy.ts` fuzzing of raw coords (`SEC-010`) with **server-side** coarse location projection (geohash cell / randomized area pin per session + bucketed distance string — never raw `lat`/`lng` to other clients).
  - Fix `ChatRoom.tsx:108-145` (`SEC-015`) — remove fallback that shares the *recipient's* `profile.coordinates` when GPS fails.
  - Implement Cloud Storage upload pipeline (`DEC-006`) for public photos, **private vault photos** (served only via short-lived server-signed URLs after checking owner or server `interactions` grant), and verification selfies (server-only prefix).
  - Implement `DELETE /api/account` (`SEC-013` foundation) deleting Auth account, Firestore docs, Storage objects, and canceling Stripe subscription.
  - *(Note: Legacy `users/{uid}` migration & full reciprocal discovery query happen in Phase 2 after staging validation & `DEC-017` inventory.)*
- **Files / Services Involved:**
  - `shared/types.ts`, `src/lib/geoPrivacy.ts`, `components/ChatRoom.tsx`, `components/ProfileEdit.tsx`, `components/ProfilePanel.tsx`, server endpoints (`api/profile/*`, `api/media/*`, `api/account.ts`), `storage.rules`.
  - External: Firebase Cloud Storage bucket (staging first).
- **Dependencies & Prerequisites:** Items 2–5 complete; `DEC-006` approved.
- **Completion Tests:**
  - Network payload inspection confirms **zero** exact `lat`/`lng`, `email`, `referenceSelfieUrl`, `blockedUsers`, or `profileNotes` returned for other users.
  - Private vault photo URL returns `403`/fails for unauthorized users and works only via short-lived signed URL for authorized recipients.
  - Denied GPS in ChatRoom shows permission error and never sends recipient's coordinates.
  - Account deletion test on staging wipes Auth user, profile docs, Storage files, and test subscription cleanly.
- **Risks to Existing Functionality / Data:**
  - Moving base64 photos to Cloud Storage requires a careful, backed-up, idempotent migration script in Phase 2 so existing photos are never lost or broken.

---

## 7. Secure Server-Side Verification Architecture
- **Addresses:** `SEC-008`, `SEC-009`, `DEC-003`, `DEC-004`
- **Priority:** **P0 / P1**
- **What Needs to Change:**
  - Replace `/api/ai/verify` with authenticated `POST /api/shield/verify`:
    - Upload selfie directly to private server-only Storage path (or transmit securely server-side without saving base64 to `users`).
    - Enforce **fail-closed** validation: require non-placeholder reference photo, strict Zod parsing of AI/provider output, require `verified === true && confidence >= CONFIGURED_THRESHOLD`. Any network error, malformed JSON, timeout, or ambiguous string (`"not verified"`) returns `verified: false`.
    - Add rate limiting & retry cooldowns (prevent brute-force retries and AI cost abuse).
    - Write `isVerified`, `isShieldVerified`, `shieldVerifiedAt`, and verification audit record strictly via Admin SDK into `users_verification/{uid}` and public boolean projection into `users_public/{uid}`.
  - Remove client-side direct verification write path and fail-open `catch` in `components/SlyDShieldVerification.tsx:295-322` (and consolidate/retire duplicate legacy `VerificationGate.tsx` & `AntiCatfishModal.tsx`).
  - Update `SlyDShieldVerification.tsx:596` and `public/privacy.html:79` to accurately disclose AI/verification vendor processing and obtain explicit biometric consent before capture.
  - Design provider adapter interface so dedicated liveness SDK (`DEC-004` Option B) can replace Gemini cleanly before public launch.
- **Files / Services Involved:**
  - `api/shield/verify.ts` (replacing `api/ai/verify.ts`), `components/SlyDShieldVerification.tsx`, `public/privacy.html`, `firestore.rules`, `storage.rules`.
  - External: Google Gemini API (interim) or chosen liveness vendor (`DEC-004`), Firebase Storage.
- **Dependencies & Prerequisites:** Items 3–6 complete; `DEC-003` and `DEC-004` approved (interim vs vendor).
- **Completion Tests:**
  - Unit + integration tests confirm:
    - Network/timeout/API error -> `verified: false`, DB unchanged.
    - `{ verified: false, confidence: 0.95 }` -> **rejected**.
    - Malformed text containing `"not verified"` -> **rejected**.
    - Missing or `/logo.png` reference photo -> **rejected** (`400`).
    - Valid mock match above threshold -> server updates `users_public.isShieldVerified = true` and client cannot modify it directly.
  - Consent checkbox required before camera/selfie submission.
- **Risks to Existing Functionality / Data:**
  - Fail-closed threshold may increase false rejections for real users on poor lighting/cameras — tune carefully on staging and provide clear retake UX and human-reviewed appeal/support workflow (audited via Admin API).
  - Existing users lacking `isShieldVerified` must follow the approved grace period (`DEC-003`) rather than silent lockout.

---

## 8. Secure Stripe Checkout, Webhooks & Subscription Entitlements
- **Addresses:** `SEC-002`, `SEC-003`, `DEC-013`, `DEC-019`
- **Priority:** **P0**
- **What Needs to Change:**
  - **Delete** custom card input UI from `components/PremiumPaywall.tsx:332-409` and **delete** `/api/billing/checkout` entirely from backend.
  - Implement official `stripe` SDK server endpoints (authenticated via `requireAuth`):
    - `POST /api/billing/checkout-session`: creates Stripe **Hosted Checkout** Session using server-side authoritative Stripe `priceId` map (`DEC-013`), `client_reference_id = req.user.uid`, strict server-configured `success_url`/`cancel_url` (`DEC-019`, never trusting client `originUrl`), reusing stored `stripeCustomerId`.
    - `POST /api/billing/portal-session`: creates Stripe **Customer Portal** session for cancellation / payment updates.
    - `POST /api/webhooks/stripe`: **raw-body** handler verifying `Stripe-Signature` header with `STRIPE_WEBHOOK_SECRET`. Handles idempotently (dedup by `event.id` in `payments/{eventId}` or `stripe_events/{eventId}`):
      - `checkout.session.completed`
      - `customer.subscription.created` / `updated` / `deleted`
      - `invoice.paid` / `invoice.payment_failed`
      Updates `users_private/{uid}.subscription` (and safe public/non-sensitive flags if needed) strictly via Admin SDK.
    - Keep `GET /api/billing/verify-session` strictly as a **read-only status poll** checking `session.client_reference_id === req.user.uid` (never granting entitlement from client).
  - Remove client writes to `users.isPremium` and `payments` in `App.tsx:235-269` and `:2312-2349`.
  - Ensure **no** entitlement code bypasses Reciprocal Ready Now safety/eligibility rules.
- **Files / Services Involved:**
  - `components/PremiumPaywall.tsx`, `App.tsx`, `api/billing/*` (replace with `checkout-session.ts`, `portal-session.ts`, `verify-session.ts`), `api/webhooks/stripe.ts`, `api/_lib/stripe.ts`, `firestore.rules`.
  - External: **Stripe Dashboard** (Test Mode products/prices, webhook endpoint, Customer Portal config; later Live Mode mirror).
- **Dependencies & Prerequisites:** Items 1–5 complete; `DEC-013` and `DEC-019` approved.
- **Completion Tests:**
  - Automated tests using Stripe CLI / signed test payloads:
    - Invalid webhook signature -> `400`, no DB write.
    - Replayed duplicate `event.id` -> idempotent `200`, no double state change.
    - Successful Test Mode checkout -> webhook activates entitlement server-side; client reflects Slyd+.
    - Canceled / payment-failed subscription -> webhook revokes entitlement cleanly.
    - Calling `verify-session` with another user's `session_id` -> `403`.
    - Client attempting direct `updateDoc` with `isPremium: true` -> denied by Firestore rules.
  - Repo search confirms zero custom card number/CVC inputs and zero calls to `api.stripe.com/v1/payment_methods`.
- **Risks to Existing Functionality / Data:**
  - Active live subscribers must be reconciled from Stripe into `users_private.subscription` **before** cutting over production to webhook-only entitlements so paying users don't lose access.
  - Hosting platforms sometimes parse JSON bodies before webhook handlers run — verify raw body signature check works on the *actual deployed staging runtime* (not just unit tests).

---

## Phase 1 Exit Criteria (Gate Before Phase 2)

Phase 1 is complete only when **all** of the following pass on **staging**:
- [ ] Old `danguero21` Stripe key rotated, Stripe logs audited, `danguero21` private/archived.
- [ ] Separate staging Firebase project + Stripe Test Mode running with zero connections to `slyd-6a0a9`.
- [ ] Single backend runtime active; duplicate logic removed.
- [ ] All non-webhook API routes require verified Firebase ID tokens & pass rate-limit/auth tests.
- [ ] MapLibre Stored XSS fixed & bundled cleanly; security headers/CSP live.
- [ ] Hardened `firestore.rules` (with explicit DB ID in `firebase.json`) and `storage.rules` pass 100% of emulator unit tests.
- [ ] Zero exact GPS / email / selfie / private note leakage to other clients; ChatRoom GPS fallback bug fixed.
- [ ] Fail-closed server-side SlyD Shield™ live on staging; privacy copy accurate.
- [ ] Custom card form deleted; Stripe Hosted Checkout + signed webhook + Portal verified end-to-end in Test Mode.
- [ ] `tsc --noEmit`, lint, unit tests, rules tests, and production build pass; results recorded in `TEST_RESULTS.md`.
