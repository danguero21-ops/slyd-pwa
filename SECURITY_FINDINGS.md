# SLYD — Security & Privacy Findings

**Initial Assessment Date:** 2026-12-23  
**Follow-Up Validation Date:** 2026-12-24  
**Scope:** Static security review & targeted P0/critical validation of `slyd-pwa`, `danguero21`, and `Slyd-app` (no application code, rules, or cloud resources modified).  
**Note:** All secret values discovered during inspection are **redacted** in this document. No claim of active exploitation is made — Stripe/Firebase/GitHub logs were not accessed and require Project Owner review.

---

## Severity Summary (Initial Assessment — Preserved)

| Severity | Count | Key Themes |
|---|---|---|
| **P0 — Critical** | 7 | Leaked live Stripe secret key, unauthenticated API + raw card handling (PCI), fake payments, Firestore privilege/verification/subscription/data-exposure rules, MapLibre Stored XSS, wrong Firestore DB target |
| **P1 — High** | 8 | Fail-open SlyD Shield verification, biometric data privacy mismatch, client-side PII/exact GPS exposure, unilateral blocks, missing server-side discovery eligibility, client-only `LATER` gate, missing Delete Account, admin chat access |
| **P2 — Medium** | 6 | Hardcoded admin email, cross-user offline spoof rule, unpinned unpkg CDN script (no SRI), listener leak / quota DoS, fake location/distance/race fallback, simulated AI chat |
| **P3 — Low / Hygiene** | 3 | Unused legacy deps, `firebase-applet-config.json` committed fallback, missing CSP/security headers |

---

## Follow-Up Validation Summary (2026-12-24)

### Phase 1 Remediation Status (`phase-1/security-foundation` — 2026-12-24)

*(Production remains untouched — fixes below are implemented on `phase-1/security-foundation` and await staging/owner sign-off before deployment.)*

- **`SEC-001` (Leaked Stripe key in `danguero21`):** **OPEN — Owner Action Required (`BLK-001`, `BLK-002`).** Cannot be rotated from repo code.
- **`SEC-002` (Raw card collection):** **Remediated in branch** (custom card UI deleted; `/api/billing/checkout` returns `410`; Hosted Checkout only).
- **`SEC-003` (Forged payments / client Slyd+):** **Remediated in branch** (signed idempotent `/api/webhooks/stripe`, read-only `verify-session` ownership check, client `isPremium` writes removed, locked in `firestore.v2.rules`). Live Test Mode E2E pending (`BLK-005`).
- **`SEC-004` (Unauthenticated APIs):** **Remediated in branch** (Firebase ID token middleware, Zod validation, CORS allowlist, rate limiting, thin `server.ts` delegation).
- **`SEC-005` (Map marker Stored XSS):** **Remediated in branch** (`createSafeProfileMarkerElement` + `sanitizeImageUrl` in `src/lib/safeUrl.ts`, zero `innerHTML`).
- **`SEC-006` (Firestore rules):** **v2 rules authored in branch** (`firestore.v2.rules`, `storage.rules`, `tests/rules/firestore.v2.rules.test.ts`). Legacy prod `firestore.rules` untouched pending Phase 2 migration; emulator run blocked locally (`BLK-007`).
- **`SEC-007` (`firebase.json` DB target):** **Partially remediated** (`firebase.staging.json` template added with explicit `"database"` placeholder); prod DB confirmation pending (`BLK-004`).
- **`SEC-008` (Fail-open SlyD Shield):** **Remediated in branch** (`api/shield/verify.ts`, strict fail-closed parsing, `SlyDShieldVerification.tsx` + `VerificationGate.tsx` fail closed, Admin SDK writes only).
- **`SEC-009` (Biometric disclosure mismatch):** **Remediated in branch** (explicit consent checkbox, accurate Gemini disclosure, `livenessGuarantee: false`, `public/privacy.html` updated). Formal legal review recommended before launch.
- **`SEC-010` / `SEC-015` (Exact GPS exposure & wrong-user fallback):** **Remediated in branch** (`api/_lib/locationPrivacy.ts` server-side coarse/HMAC projection; `ChatRoom.tsx` recipient fallback removed). Full server-side discovery cutover in Phase 2.
- **`SEC-011` (Unilateral blocks & logout leak):** **Partially remediated in branch** (bidirectional block checks in `firestore.v2.rules` + `localStorage` cleared on logout). Server-side block edge API in Phase 2.
- **`SEC-013` (Account deletion & private media):** **Remediated in branch** (`api/account/delete.ts` with prod safety gate + `storage.rules` private vault separation). Tested via unit mocks; live staging test pending (`BLK-003`).
- **`SEC-014` (Unrestricted admin chat access):** **Remediated in branch** (`api/admin/chats.ts` restricted to reported threads + immutable `audit_logs` written before read; unrestricted direct admin chat read removed from `firestore.v2.rules`).
- **`SEC-016` (Hardcoded admin email):** **Remediated in branch** (`requireAdmin` uses Custom Claims strictly; `App.tsx` auto-promotion removed; `scripts/set-admin-claim.ts` ready pending `DEC-018` admin list).
- **`SEC-017` (Cross-user offline spoof):** **Removed in `firestore.v2.rules`.**
- **`SEC-018` (Unpinned unpkg CDN MapLibre):** **Remediated in branch** (`maplibre-gl` bundled via npm).
- **`SEC-019` (Chat listener leak):** **Remediated in branch** (`App.tsx` tracks & unsubscribes per-chat listeners).
- **`SEC-021` (Simulated AI impersonation):** **Disabled in branch** (`api/ai/chat.ts` returns `410`; removed call in `ChatRoom.tsx`).
- **`SEC-022` (HTTP security headers / CSP):** **Remediated in branch** (`vercel.json` headers configured).
- **`SEC-023` (Staging prod fallback guard):** **Partially remediated** (`src/lib/firebase.ts` throws if `VITE_APP_ENV=staging` targets `slyd-6a0a9`).
- **`SEC-024` (Dependency hygiene):** **Partially remediated** (`@eslint/js` moved to `devDependencies`; `eslint`, `vitest`, `@types/react`, `@types/react-dom` installed).

Confidence legend:
- **Confirmed:** Directly verified in current source code and/or local git history.
- **Probable:** Strong static evidence, though exact exposure scope depends on external config or runtime state.
- **Requires Runtime Verification:** Cannot be proven from static code alone (requires deployed rules/env/vendor dashboard check).

| ID | Focus Area | Confidence | External Account Action Required? | Exploitation Evidence? |
|---|---|---|---|---|
| `SEC-001` | Exposed Stripe live credentials & Git history (`danguero21`) | **Confirmed** (code & local git history); **Requires Runtime Verification** (GitHub repo visibility & key validity/usage) | **Yes** — Stripe (rotate & audit), GitHub (visibility/protection/rewrite) | None observed locally; Stripe logs not inspected |
| `SEC-002` | Raw card collection & transmission (PCI SAQ D scope) | **Confirmed** | **No** for code removal; **Yes** (Stripe Dashboard for Hosted Checkout setup) | None observed |
| `SEC-003` | Forged payments, missing webhook & client-controlled Slyd+ | **Confirmed** (code & rules); **Requires Runtime Verification** (live DB rules state & any existing forged records) | **Yes** — Stripe (webhook secret), Firebase (audit existing `payments`/`users` & deploy rules) | None observed |
| `SEC-004` | Unauthenticated backend API endpoints | **Confirmed** (code); **Requires Runtime Verification** (deployed host & rate limits) | **Yes** — Vercel / GCP (env vars, billing alerts, API key restrictions) | None observed |
| `SEC-005` | Stored XSS in MapLibre map markers | **Confirmed** | **No** (code fix only) | None observed |
| `SEC-006` | Firestore rules: PII exposure, self-verification, vault bypass, cross-user edits, chat auth, payments | **Confirmed** (local `firestore.rules`); **Requires Runtime Verification** (rules currently deployed in named DB) | **Yes** — Firebase (confirm deployed rules, deploy hardened rules to named DB) | None observed |
| `SEC-007` | `firebase.json` omits named Firestore database ID | **Confirmed** (config mismatch); **Requires Runtime Verification** (which DB holds live prod rules) | **Yes** — Firebase Console (verify rules on named DB vs `(default)`) | N/A (deployment misconfig) |
| `SEC-008` | Fail-open & client-controlled SlyD Shield™ verification | **Confirmed** | **No** for fail-closed fix; **Yes** if selecting external liveness vendor (`DEC-004`) | None observed |
| `SEC-010` / `SEC-015` | Exact GPS / location exposure & wrong-user fallback | **Confirmed** | **No** for code/schema fix; **Yes** — Firebase (backfill/rules for `users_private`) | None observed |
| `SEC-011` | Chat authorization & unilateral blocking | **Confirmed** | **Yes** — Firebase (rules & server-side block edges) | None observed |
| `SEC-013` / `SEC-006` | Account deletion & private media vault access | **Confirmed** | **Yes** — Firebase (Cloud Storage enablement, Admin SDK deletion), Stripe (subscription cancellation) | None observed |

### Corrections Recorded During 2026-12-24 Validation

1. **`SEC-001` line refinement:** `danguero21/server.ts:55` is only a `.startsWith("sk_live_")` check, **not** a hardcoded key. Actual hardcoded keys (99 chars after prefix) are at `danguero21/api/_billing-shared.ts:2,5`, `danguero21/server.ts:29,31`, and `danguero21/components/PremiumPaywall.tsx:192,218`.
2. **`SEC-001` `slyd-pwa` git history clarification:** `git log -S "sk_live_"` in `slyd-pwa` matches commits `d29ec50` and `d7b4fe5` **only** because of `.startsWith("sk_live_")` / `.startsWith("pk_live_")` checks (`api/billing/config.ts:16`, `server.ts:53`) and documentation text (`DECISIONS_NEEDED.md`, `SECURITY_FINDINGS.md`, `TEST_RESULTS.md`). No live key value was found in `slyd-pwa` HEAD or history.
3. **`SEC-005` scope clarification:** `OpenStreetMapLibreView.tsx:303-310` (current user pulse marker) uses static HTML in `el.innerHTML` with no user-controlled interpolation. The actual Stored XSS sink is the profile marker loop at lines **`347-365`**, specifically line **`353`** interpolating `p.imageUrl` and `p.name`.
4. **`SEC-008` line correction:** In `slyd-pwa/components/SlyDShieldVerification.tsx`, `handleSubmitVerification` fail-open logic is at lines **`295-322`** (previously noted as `231-258`). In `slyd-pwa/server.ts`, `/api/ai/verify` is at lines **`378-449`** (previously `392-406`).
5. **`SEC-009` line correction:** The `"Your biometric baseline has been securely encrypted"` text is at `SlyDShieldVerification.tsx:596` (previously `582`). `public/privacy.html:79` lists only Google Firebase and Stripe as third-party providers and omits Google Gemini API.
6. **`SEC-013` wording clarification:** `public/privacy.html:89-90` states users have *"the right to request deletion of your account and personal data at any time"* rather than explicitly promising an automated in-app button, though there is no self-service delete flow in the UI and `AdminDashboard.tsx:683` deletes only the Firestore `users/{id}` document (leaving Firebase Auth, Storage/media, chats, and Stripe subscriptions intact).
7. **`SEC-002` line refinement:** In `slyd-pwa/components/PremiumPaywall.tsx`, the raw card submission handler is lines **`332-409`**; in `slyd-pwa/server.ts`, `/api/billing/checkout` is lines **`198-278`**.

---

## P0 — Critical Findings (Validated)

### `SEC-001` — Live Stripe Secret Key Committed in `danguero21`
- **Confidence:** **Confirmed** (source & local git history); **Requires Runtime Verification** (GitHub repo visibility & whether the key is still active/used).
- **External Account Action:** **Yes** — Stripe Dashboard (revoke/rotate keys, inspect Logs/Events/Charges/Refunds/Customers) and GitHub (verify repo visibility, restrict/archive `danguero21`, approve any history rewrite).
- **Location:**
  - `danguero21/api/_billing-shared.ts:2` (`[REDACTED — pk_live_...], len=99`), `:5` (`[REDACTED — sk_live_...], len=99`)
  - `danguero21/server.ts:29` (`[REDACTED — pk_live_...], len=99`), `:31` (`[REDACTED — sk_live_...], len=99`)
  - `danguero21/components/PremiumPaywall.tsx:192` (`[REDACTED — pk_live_...], len=99`), `:218` (`[REDACTED — pk_live_...], len=99`)
  - Local git history commits touching `sk_live_` in `danguero21`: `bd95100`, `57bc84a` (remote: `https://github.com/danguero21-ops/danguero21.git`).
  - Verified **no** real Stripe keys in `slyd-pwa` HEAD or history (only `.startsWith(...)` checks at `api/billing/config.ts:16` and `server.ts:53`, plus docs).
- **Finding:** Hardcoded live-format Stripe secret key and publishable key are committed in source code and git history in `danguero21`.
- **Plain-Language Impact:** Anyone with read access to `danguero21` (or its git history) could impersonate the business in Stripe — reading customer details, issuing refunds, changing subscriptions, or triggering fraudulent charges. If the repo is public, automated scrapers commonly find and abuse live keys within minutes. No evidence of exploitation was inspected locally; Stripe activity logs must be audited.
- **Remediation:** Immediately roll/revoke the Stripe secret key in Stripe Dashboard, audit Stripe logs/events/webhooks for unauthorized activity, ensure `danguero21` is private and archived, confirm no production service still reads hardcoded keys, and scrub git history only if approved (`DEC-016`).

### `SEC-002` — Raw Credit Card Collection & Transmission (PCI-DSS SAQ D Scope)
- **Confidence:** **Confirmed**
- **External Account Action:** **No** to delete the unsafe code; **Yes** (Stripe Dashboard) to configure Hosted Checkout / Billing Portal properly.
- **Location:** `slyd-pwa/components/PremiumPaywall.tsx:332-409`, `slyd-pwa/api/billing/checkout.ts:29-45`, `slyd-pwa/server.ts:198-278` (and `danguero21` equivalents).
- **Finding:** Custom card form collects card number, expiry, and CVC in React state, sends them directly to `https://api.stripe.com/v1/payment_methods` via `fetch`, and on failure (or missing publishable key) **falls through** to POST raw card details (`cardDetails.cardNumber`, `expiry`, `cvc`) to `/api/billing/checkout`.
- **Plain-Language Impact:** Handling raw credit card numbers directly on SLYD's frontend and backend puts the company under the strictest credit-card compliance rules (PCI-DSS SAQ D). Combined with the map XSS bug (`SEC-005`), an attacker could silently steal customers' credit card numbers as they type them — risking fraud liability, fines, and Stripe account termination.
- **Remediation:** Remove the custom card form and delete `/api/billing/checkout` from both `api/` and `server.ts`. Use **Stripe Hosted Checkout** exclusively (or Stripe Elements only if explicitly approved later).

### `SEC-003` — Forged / Unverified Subscription Payments, Missing Webhooks & Client-Controlled Slyd+
- **Confidence:** **Confirmed** (source & rules); **Requires Runtime Verification** (whether any existing accounts/payments in live Firestore were granted this way).
- **External Account Action:** **Yes** — Stripe (create webhook endpoint & signing secret, reconcile active customers) and Firebase (deploy locked rules, audit existing `isPremium` / `payments` records).
- **Location:**
  - `slyd-pwa/api/billing/checkout.ts:48-107` (unconfirmed PaymentIntent when `paymentMethodId` omitted; fake `pi_stripe_...` fallback when `STRIPE_SECRET_KEY` missing; returns `{ success: true, status: "completed" }` even on Stripe API errors without `paymentMethodId`)
  - `slyd-pwa/api/billing/verify-session.ts:13-59` (no caller authentication, no `session.client_reference_id === uid` check, trusts `status === "complete"` even if unpaid)
  - `slyd-pwa/api/billing/create-stripe-session.ts:14-90` (no auth, trusts caller-supplied `userId` and `originUrl`)
  - `slyd-pwa/server.ts:198-278` (duplicated checkout logic)
  - `slyd-pwa/App.tsx:235-269` (redirect handler writes `isPremium: true` directly from browser) and `:2312-2349` (`onUpgrade` writes `isPremium: true` and creates `payments` docs directly from browser)
  - `slyd-pwa/firestore.rules:48-54` (`trustFieldsUnchanged()` omits `isPremium`, `premiumPlan`, `premiumSince`, `premiumExpiresAt`, `paymentMethod`, `lastPaymentId`, `subscription`, `isDisabled`, `messagingDisabled`, `mediaDisabled`) and `:142-153` (`payments` `allow create` accepts arbitrary `amount`/`status`/`transactionId`)
  - Verified **zero** Stripe webhook route exists anywhere in `slyd-pwa` (only `.env.example:6` `STRIPE_WEBHOOK_SECRET=`).
- **Plain-Language Impact:** Any logged-in user can give themselves free lifetime Slyd+ without paying — either by writing `isPremium: true` directly to their profile in Firestore, calling the checkout API without a real payment, or reusing someone else's Checkout session ID. They can also create fake payment receipt records.
- **Remediation:** Move all subscription and payment writes exclusively to the server (Admin SDK). Implement signature-verified `POST /api/webhooks/stripe` using the official `stripe` SDK with idempotent event handling. Remove client writes to `payments` and lock all entitlement/moderation fields in Firestore rules. Reconcile active Stripe subscribers before cutover.

### `SEC-004` — Unauthenticated Backend API Endpoints
- **Confidence:** **Confirmed** (code); **Requires Runtime Verification** (deployed host protections / upstream API key restrictions).
- **External Account Action:** **Yes** — Vercel / GCP (configure billing budgets/alerts, restrict API keys, supply Firebase Admin credentials).
- **Location:** All handlers under `slyd-pwa/api/` (`ai/chat.ts`, `ai/icebreakers.ts`, `ai/verify.ts`, `billing/checkout.ts`, `billing/create-stripe-session.ts`, `billing/verify-session.ts`, `maps/places/search.ts`) and duplicated routes in `slyd-pwa/server.ts`. Verified zero references to `authorization`, `verifyIdToken`, or `firebase-admin` in `api/` or `server.ts`.
- **Plain-Language Impact:** Anyone on the internet can call SLYD's backend endpoints without logging in. Attackers can run up massive Google Gemini, Google Places, or Stripe bills (denial-of-wallet), create Checkout sessions for any user ID, or abuse endpoints for spam.
- **Remediation:** Consolidate to one backend runtime, add mandatory Firebase ID token verification middleware (`Authorization: Bearer <token>`), derive `uid` strictly from the verified token (never request body), enforce strict CORS allowlists, validate request bodies with Zod, and add rate limits.

### `SEC-005` — Stored XSS via Unescaped `innerHTML` in Map Markers
- **Confidence:** **Confirmed**
- **External Account Action:** **No** (code fix only).
- **Location:** `slyd-pwa/components/OpenStreetMapLibreView.tsx:347-365` (specifically line **`353`**: `<img src="${p.imageUrl}" alt="${p.name}" ... />`). *(Note: `OpenStreetMapLibreView.tsx:303-310` user pulse marker uses static HTML only and is not user-controlled.)* Also noted previously in `danguero21` and `Slyd-app/src/pages/NearbyMap.jsx:26-31`.
- **Plain-Language Impact:** If an attacker puts malicious code in their display name or image URL, that code runs automatically in the browser of every other user who opens the map. In this app, that could hijack accounts (steal login tokens), read private messages, or capture credit card numbers on the paywall.
- **Remediation:** Build map marker DOM nodes strictly with `document.createElement`, `textContent` / `img.alt = p.name`, and validate `p.imageUrl` to allow only `https:` (or trusted Storage URLs). Pair with Content Security Policy (`SEC-022`).

### `SEC-006` — Critical Firestore Security Rules Vulnerabilities
- **Confidence:** **Confirmed** (local `slyd-pwa/firestore.rules`); **Requires Runtime Verification** (whether these exact rules are currently live on the named DB).
- **External Account Action:** **Yes** — Firebase Console (confirm deployed rules on `ai-studio-1a120af6-ad01-4eba-8c7a-b0c7c2c16ac2`, deploy hardened rules after staging tests).
- **Location:** `slyd-pwa/firestore.rules:25-153`:
  1. **Self-verification bypass (`isBiometricVerificationUpdate`, lines `71-77`):** Owners can directly write `isVerified: true`, `isShieldVerified: true`, `shieldVerifiedAt`, and `referenceSelfieUrl` — bypassing `trustFieldsUnchanged()`.
  2. **Cross-user social graph & private vault tampering (`isSocialInteractionUpdate`, lines `65-69`):** Any signed-in user can overwrite `likedByUsers`, `superLikedByUsers`, **`unlockedPrivateUsers`**, `viewedByUsers`, `likedUsers`, and `superLikedUsers` on **any other user's** document. Combined with `components/ProfilePanel.tsx:134`, an attacker can grant themselves access to anyone's private photos.
  3. **Broad exposure of private user information (`allow get, list: if isSignedIn()`, lines `79-80`):** Every signed-in user can download full `users/{uid}` documents of all other users, including `email`, exact `coordinates`, `referenceSelfieUrl`, `blockedUsers`, `profileNotes`, `paymentMethod`, `isDisabled`, etc.
  4. **Unauthenticated delete of IDs `'1'`–`'5'` (line `86`):** `allow delete: if isAdmin() || userId in ['1', '2', '3', '4', '5'];` omits `isSignedIn()`.
  5. **Self-granted Slyd+ & moderation field tampering (`trustFieldsUnchanged`, lines `48-54`):** Fails to lock `isPremium`, `premiumPlan`, `premiumSince`, `premiumExpiresAt`, `paymentMethod`, `lastPaymentId`, `subscription`, `isDisabled`, `messagingDisabled`, `mediaDisabled`.
  6. **Chat authorization, message tampering & missing block enforcement (lines `89-121`):** `chats` `allow create` does not check blocks or eligibility; `messages` `allow update` (lines `114-119`) allows *either* participant to rewrite `text`, `imageUrl`, or `location` on the other person's message; `chats` `allow get` permits `resource == null` for any signed-in user.
  7. **Arbitrary `payments` creation (lines `142-153`):** Clients can forge payment docs with arbitrary amounts/statuses.
  8. **Unchecked `reports` payload & `admins` metadata leakage (lines `127-140`):** Any signed-in user can `get /admins/{adminId}` to probe who is an admin.
  9. **Admin check relies on hardcoded email & mutable user doc (lines `25-32`):** Hardcodes `danguero21@gmail.com` and reads `users/{uid}.isAdmin`.
- **Plain-Language Impact:** Because rules are the real lock on the database, any technically savvy user can bypass the app screen and read every other user's private info (email, exact location, verification selfie, private notes), unlock anyone's private photos, mark themselves verified or Slyd+ for free, edit other people's chat messages, and message users who blocked them.
- **Remediation:** Split `users` into `users_public`, `users_private`, and server-only `users_verification`; move privileged writes (verification, billing, social/vault edges, blocks, admin) to Admin SDK endpoints; strictly allowlist editable fields; enforce participant/block/sender rules on chats and messages; migrate admin check to Firebase Auth Custom Claims; add automated `@firebase/rules-unit-testing` tests in CI.

### `SEC-007` — `firebase.json` Omits Named Firestore Database ID
- **Confidence:** **Confirmed** (config mismatch); **Requires Runtime Verification** (actual rules deployed on `(default)` vs named DB in Firebase Console).
- **External Account Action:** **Yes** — Firebase Console (confirm active database & existing rules before any deploy).
- **Location:** `slyd-pwa/firebase.json:2-4` vs `slyd-pwa/firebase-applet-config.json:6` (`"firestoreDatabaseId": "ai-studio-1a120af6-ad01-4eba-8c7a-b0c7c2c16ac2"`).
- **Finding:** `firebase.json` only defines `"firestore": { "rules": "firestore.rules" }` without `"database"`.
- **Plain-Language Impact:** Deploying Firestore security rules with the Firebase CLI would quietly update the *wrong* database (`(default)`), leaving the real production database with old, unprotected rules.
- **Remediation:** Confirm target DB (`DEC-015`) and explicitly set `"database"` in `firebase.json` (plus separate staging project target in `.firebaserc`).

---

## P1 — High Findings (Validated Focus Items)

### `SEC-008` — Fail-Open & Client-Controlled SlyD Shield™ Verification Logic
- **Confidence:** **Confirmed**
- **External Account Action:** **No** for immediate fail-closed server fix; **Yes** if choosing a dedicated liveness vendor (`DEC-004`).
- **Location:** `slyd-pwa/components/SlyDShieldVerification.tsx:295-322`, `slyd-pwa/firestore.rules:71-77`, `slyd-pwa/api/ai/verify.ts:66-76`, `slyd-pwa/server.ts:427-438` (plus `VerificationGate.tsx:125-146` legacy component).
- **Findings:**
  - Client `catch` block (`SlyDShieldVerification.tsx:314-316`) leaves `aiMatchSuccess = true` and marks the user verified if the AI call fails.
  - Condition `if (!verifyRes.verified && verifyRes.confidence < 0.6)` (`:310`) passes whenever `verified: false` and `confidence >= 0.6`.
  - If `referencePhoto` is missing or `/logo.png` (`:307`), AI verification is skipped entirely and any image passes.
  - Server `/api/ai/verify` initializes fallback to `{ verified: true, confidence: 0.95 }` and uses `lower.includes("verified")` (which matches `"not verified"`!).
  - Firestore rules (`:71-77`) allow owners to write `isVerified`/`isShieldVerified` directly without calling any server check.
- **Plain-Language Impact:** Anyone can bypass SlyD Shield™ — either automatically during an AI outage or deliberately by writing `isShieldVerified: true` to their own profile — undermining the platform's anti-catfish safety guarantee.
- **Remediation:** Enforce strict fail-closed verification strictly server-side (`verified === true && confidence >= threshold`), reject missing references or invalid JSON, store selfies privately, and write verification fields via Admin SDK only.

### `SEC-009` — Biometric Privacy & Third-Party Disclosure Mismatch
- **Confidence:** **Confirmed** (code/copy mismatch); legal exposure requires legal counsel review.
- **External Account Action:** **Yes** — legal/policy review & Firebase Storage setup (`DEC-004`, `DEC-006`).
- **Location:** `slyd-pwa/components/SlyDShieldVerification.tsx:596`, `slyd-pwa/public/privacy.html:79`, `slyd-pwa/api/ai/verify.ts:31-63`.
- **Finding:** UI states *"Your biometric baseline has been securely encrypted"*, yet base64 selfies are sent to Google Gemini API (undisclosed in `privacy.html:79`) and stored inside `users/{uid}.referenceSelfieUrl` (readable by all signed-in users via `SEC-006`).
- **Plain-Language Impact:** Misleading users about where face selfies go creates privacy/regulatory risk (e.g., BIPA, CCPA, GDPR) and exposes verification selfies to other users until `SEC-006` is fixed.
- **Remediation:** Move selfies to locked server-only Cloud Storage with retention/deletion policy, add explicit biometric consent, disclose AI/verification vendors accurately, and evaluate dedicated liveness providers (`DEC-004`).

### `SEC-010` — Exact GPS Coordinates Exposed to All Users (Client-Side Fuzzing)
- **Confidence:** **Confirmed**
- **External Account Action:** **Yes** — Firebase (data split & migration to `users_private`).
- **Location:** `slyd-pwa/src/lib/geoPrivacy.ts:36-76`, `slyd-pwa/App.tsx:485-511`, `slyd-pwa/firestore.rules:79-80`.
- **Finding:** `geoPrivacy.ts` only offsets coordinates *inside the viewer's browser* after downloading every user's **exact** `coordinates.lat` / `coordinates.lng` from Firestore. Deterministic daily jitter also risks narrowing a user's location over time.
- **Plain-Language Impact:** Any user inspecting network traffic or database responses can see the **exact GPS coordinates** (home/work location) of other users — a severe physical safety and stalking risk.
- **Remediation:** Store exact GPS strictly in server-only `users_private` / `user_locations`. Never send raw coordinates to other clients; return only server-coarsened map zones and bucketed distances.

### `SEC-011` — Unilateral Blocks & Missing Message Safety Enforcement
- **Confidence:** **Confirmed**
- **External Account Action:** **Yes** — Firebase (server-side bidirectional block edges & rules).
- **Location:** `slyd-pwa/App.tsx:909-937` (and `localStorage` cache lines `271-278`), `slyd-pwa/firestore.rules:89-121`.
- **Finding:** Blocking only appends to the blocker's own `blockedUsers` array and local browser cache (`slyd_blocked_users`, not cleared on logout). The blocked user can still see the blocker and still create chats or send messages.
- **Plain-Language Impact:** If user A blocks user B for harassment, user B can still see user A and keep messaging them directly. On a shared device, one account's block cache can bleed into another account.
- **Remediation:** Enforce bidirectional block edges server-side (`blocks/{blockerId}_{blockedId}`), exclude blocked pairs in both directions in discovery and chat creation/send rules, and clear user-scoped `localStorage` on logout.

### `SEC-012` — No Server-Side Reciprocal Discovery / `LATER` Mode Enforcement
- **Location:** `slyd-pwa/App.tsx:485-511` (`limit(600)` raw `users` subscription).
- **Finding:** Selecting `LATER` only renders a UI overlay; the client still downloads 600 profiles with no reciprocal preference, distance, or availability enforcement.
- **Remediation:** Implement server-side Reciprocal Ready Now discovery endpoint (`ARCHITECTURE.md §2.4`).

### `SEC-013` — Missing Self-Service Account Deletion & Incomplete Media Cleanup
- **Confidence:** **Confirmed**
- **External Account Action:** **Yes** — Firebase Auth/Firestore/Storage deletion + Stripe subscription cancellation.
- **Location:** `slyd-pwa/public/privacy.html:89-90` (states *"right to request deletion"*); grep verified no `deleteUser` / self-service delete flow exists anywhere in UI; `slyd-pwa/components/AdminDashboard.tsx:683` deletes only the `users/{id}` Firestore doc (leaving Auth account, messages, and Stripe subscription intact).
- **Finding:** Users have no in-app way to delete their account, and private/public photos remain embedded as base64 strings inside publicly readable Firestore docs (`SEC-006`).
- **Plain-Language Impact:** Users cannot cleanly erase their personal data, verification selfies, or active subscriptions themselves — creating legal/app-store compliance risk and orphaned billing/data.
- **Remediation:** Implement `DELETE /api/account` (deletes Auth account, Firestore profile/edges/messages per retention policy, Cloud Storage media including private vault & verification selfies, and cancels active Stripe subscriptions) plus confirmation dialog UX (inspired by `Slyd-app/src/pages/Settings.jsx`).

### `SEC-014` — Unrestricted Admin Read Access to All Private Chats
- **Location:** `slyd-pwa/components/AdminDashboard.tsx:365-417`, `slyd-pwa/firestore.rules:93-112`.
- **Finding:** Any admin can browse all private messages across the platform with no user report, justification, or audit trail.
- **Remediation:** Implement `DEC-012` (restrict to reported threads + immutable `audit_logs` + update privacy policy).

### `SEC-015` — On-Demand Location Sharing Fallback Leaks Other User's Coordinates
- **Confidence:** **Confirmed**
- **External Account Action:** **No** (code fix only).
- **Location:** `slyd-pwa/components/ChatRoom.tsx:108-145`.
- **Finding:** When browser geolocation fails/is denied, `handleConfirmShareLocation` silently falls back to `profile.coordinates` (the *recipient's* profile coordinates!) and sends them as `"Shared Meetup Point"`.
- **Plain-Language Impact:** If a user denies GPS permission while sharing a meetup pin, the app accidentally sends the *other person's* coordinates back into the chat — confusing users and potentially leaking location data.
- **Remediation:** Never fall back to another user's coordinates; show a clear permission error and allow manual venue selection instead.

---

## P2 — Medium Findings (Preserved from Initial Assessment)

### `SEC-016` — Hardcoded Admin Email & Client Auto-Promotion
- **Location:** `types.ts:214-215`, `App.tsx:302,464-475,1140,1221`, `AdminDashboard.tsx:458,855`, `firestore.rules:27`.
- **Remediation:** Migrate admin authorization exclusively to Firebase Auth Custom Claims (`DEC-018`).

### `SEC-017` — Cross-User Offline Status Manipulation in Firestore Rules
- **Location:** `slyd-pwa/firestore.rules:56-63` (`isExpiredSessionCleanup`).
- **Finding:** Lets any signed-in user mutate another user's `status`, `isSignedIn`, `sessionExpiresAt`, `lastSeen` when `sessionExpiresAt` is absent/expired.
- **Remediation:** Remove rule; compute expiration dynamically on read (or via server cron/TTL).

### `SEC-018` — Unpinned CDN Script Without SRI
- **Location:** `slyd-pwa/components/OpenStreetMapLibreView.tsx:96-109`.
- **Finding:** Injects `https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js` and CSS without Subresource Integrity (`integrity`).
- **Remediation:** Install and bundle `maplibre-gl` via npm.

### `SEC-019` — Nested Firestore Listener Leak (Self-DoS / Quota Exhaustion)
- **Location:** `slyd-pwa/App.tsx:514-558`.
- **Finding:** Every `chats` snapshot spawns new `onSnapshot` listeners for every chat's `messages` without unsubscribing old ones, multiplying reads and memory usage.
- **Remediation:** Track and unsubscribe per-chat listeners cleanly, paginate messages, and remove permanent `disableNetwork(db)` suppression on transient errors.

### `SEC-020` — Fabricated Presence, Distance, and Race Attributes
- **Location:** `slyd-pwa/src/lib/presence.ts:154-174,347-357`, `src/lib/distance.ts:81-98`.
- **Finding:** Generates fake deterministic "last seen", "150 ft – 3.9 mi" distances, and random `race` values when real data is absent.
- **Remediation:** Return honest unknown/empty values when real data is missing.

### `SEC-021` — Simulated AI Chat Roleplay (`/api/ai/chat`)
- **Location:** `slyd-pwa/api/ai/chat.ts`, `server.ts:276-306`, `ChatRoom.tsx`.
- **Finding:** Endpoint impersonates real users ("You are acting as `${profileName}`").
- **Remediation:** Remove from real user conversations (`DEC-011`).

---

## P3 — Low / Hygiene Findings (Preserved from Initial Assessment)

- **`SEC-022` — Missing HTTP Security Headers / CSP:** No `Content-Security-Policy`, `X-Frame-Options`, `Strict-Transport-Security`, or `Referrer-Policy` configured in `vercel.json`, `firebase.json`, or `server.ts`.
- **`SEC-023` — Committed Config Fallback:** `firebase-applet-config.json` is imported as a runtime fallback in `src/lib/firebase.ts` (note: Firebase web API keys are public identifiers, NOT secrets, but committing staging/prod config together makes env mistakes easy and exposes `oAuthClientId` / named DB ID).
- **`SEC-024` — Dependency Hygiene:** `@eslint/js` in `dependencies` instead of `devDependencies`, `eslint` missing, unused legacy map libs, and no `npm audit` / Dependabot gate in CI.
