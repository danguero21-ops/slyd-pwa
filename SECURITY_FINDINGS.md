# SLYD — Security & Privacy Findings

**Assessment Date:** 2026-12-23  
**Scope:** Static security review of `slyd-pwa`, `danguero21`, and `Slyd-app` (no code modified).  
**Note:** All secret values discovered during inspection are **redacted** in this document.

---

## Severity Summary

| Severity | Count | Key Themes |
|---|---|---|
| **P0 — Critical** | 7 | Leaked live Stripe secret key, unauthenticated API + raw card handling (PCI), fake payments, Firestore privilege/verification/subscription/data-exposure rules, MapLibre Stored XSS, wrong Firestore DB target |
| **P1 — High** | 8 | Fail-open SlyD Shield verification, biometric data privacy mismatch, client-side PII/exact GPS exposure, unilateral blocks, missing server-side discovery eligibility, client-only `LATER` gate, missing Delete Account, admin chat access |
| **P2 — Medium** | 6 | Hardcoded admin email, cross-user offline spoof rule, unpinned unpkg CDN script (no SRI), listener leak / quota DoS, fake location/distance/race fallback, simulated AI chat |
| **P3 — Low / Hygiene** | 3 | Unused legacy deps, `firebase-applet-config.json` committed fallback, missing CSP/security headers |

---

## P0 — Critical Findings

### `SEC-001` — Live Stripe Secret Key Committed in `danguero21`
- **Location:** `danguero21/api/_billing-shared.ts:2,5`, `danguero21/server.ts:29,31`, `danguero21/components/PremiumPaywall.tsx:192,218`
- **Finding:** Hardcoded live Stripe secret key (`[REDACTED — sk_live_...]`) and live publishable key (`[REDACTED — pk_live_...]`) are committed in git history in `danguero21`. (Verified **not** present in `slyd-pwa` git history via `git log -S`.)
- **Impact:** Anyone with read access to `danguero21` can issue refunds, read customer PII, manipulate subscriptions, or execute fraudulent Stripe API operations.
- **Remediation:** Immediately roll/revoke the Stripe secret key in Stripe Dashboard, audit Stripe logs/events for unauthorized activity, restrict/archive `danguero21` as private, and scrub git history if approved (`DEC-016`).

### `SEC-002` — Raw Credit Card Collection & Transmission (PCI-DSS SAQ D Scope)
- **Location:** `slyd-pwa/components/PremiumPaywall.tsx:318-378`, `slyd-pwa/api/billing/checkout.ts:29-45`, `slyd-pwa/server.ts:196-214` (and `danguero21` equivalents)
- **Finding:** Custom card input collects PAN, expiry, and CVC directly in React state, sends it directly to `https://api.stripe.com/v1/payment_methods` via fetch, and **falls through** to POST raw card details (`cardDetails.cardNumber`, `expiry`, `cvc`) to `/api/billing/checkout` on failure or unconditionally.
- **Impact:** Severe PCI-DSS compliance violation, high exposure to card-skimming (especially combined with XSS `SEC-005` and unpinned CDN `SEC-017`), and potential liability/account termination by Stripe.
- **Remediation:** Remove custom card form & `/api/billing/checkout` raw-card handler completely. Use **Stripe Hosted Checkout** (or Stripe Elements / Payment Element).

### `SEC-003` — Forged / Unverified Subscription Payments & Missing Webhooks
- **Location:** `slyd-pwa/api/billing/checkout.ts:48-107`, `slyd-pwa/api/billing/verify-session.ts`, `slyd-pwa/server.ts`, `slyd-pwa/App.tsx:222-255,2315-2346`
- **Finding:**
  1. If `paymentMethodId` is omitted, `/api/billing/checkout` creates an *unconfirmed* PaymentIntent and still returns `{ success: true, status: "completed" }`.
  2. If `STRIPE_SECRET_KEY` is missing, it generates a random `pi_stripe_...` ID and returns `{ success: true, status: "completed" }`.
  3. No Stripe webhook handler exists anywhere (despite `STRIPE_WEBHOOK_SECRET` in `.env.example`).
  4. `verify-session` does not verify that `session.client_reference_id` belongs to the authenticated caller.
  5. Both `App.tsx` redirect handler and `PremiumPaywall` `onUpgrade` write `isPremium: true` directly from the client.
  6. `firestore.rules` does **not** protect `isPremium`, `premiumPlan`, `premiumExpiresAt`, `subscription`, or `paymentMethod` in `trustFieldsUnchanged()` — any user can grant themselves lifetime Slyd+ directly!
  7. `payments/{paymentId}` allows authenticated clients to create arbitrary payment records.
- **Impact:** Complete revenue bypass; anyone can become Slyd+ for free or forge payment records.
- **Remediation:** Lock all subscription/payment fields to Admin SDK only; implement signature-verified `POST /api/webhooks/stripe`; revoke client writes to `payments` and entitlement fields.

### `SEC-004` — Unauthenticated Backend API Endpoints
- **Location:** `slyd-pwa/api/**/*.ts`, `slyd-pwa/server.ts`
- **Finding:** **Every** backend endpoint (`/api/billing/create-stripe-session`, `/api/billing/verify-session`, `/api/billing/checkout`, `/api/ai/verify`, `/api/ai/chat`, `/api/ai/icebreakers`, `/api/maps/places/search`) accepts requests with **no Firebase ID token verification**, no caller authorization check, no rate limiting, and trusts caller-supplied `userId`.
- **Impact:** Abuse of paid Gemini/Google Places/Stripe APIs (financial DoS), unauthorized session creation/verification on behalf of arbitrary `userId`s.
- **Remediation:** Add shared auth middleware verifying `Authorization: Bearer <Firebase ID token>`, bind operations to `req.user.uid`, enforce CORS allowlist and per-user/IP rate limits.

### `SEC-005` — Stored XSS via Unescaped `innerHTML` in Map Markers
- **Location:** `slyd-pwa/components/OpenStreetMapLibreView.tsx:303-360` (also `danguero21` and `Slyd-app/src/pages/NearbyMap.jsx:26-31`)
- **Finding:** Profile `p.name` and `p.imageUrl` are interpolated directly into `el.innerHTML` template literals when rendering MapLibre markers.
- **Impact:** Any attacker registering a display name like `<img src=x onerror="...">` executes arbitrary JavaScript in the browser of every user viewing the Map — capable of stealing Firebase auth tokens, reading chats, and skimming card inputs (`SEC-002`)!
- **Remediation:** Build marker DOM elements exclusively with `document.createElement`, `textContent`, and validated `img.src` URLs (`https:` or safe Storage URLs only).

### `SEC-006` — Critical Firestore Security Rules Vulnerabilities
- **Location:** `slyd-pwa/firestore.rules` (lines 25–153)
- **Findings:**
  1. **Self-verification bypass (`isBiometricVerificationUpdate`, lines 71–77):** Owners can directly write `isVerified: true`, `isShieldVerified: true`, `shieldVerifiedAt`, and `referenceSelfieUrl` — completely bypassing `trustFieldsUnchanged()`.
  2. **Cross-user social graph tampering (`isSocialInteractionUpdate`, lines 65–69):** ANY signed-in user can overwrite `likedByUsers`, `superLikedByUsers`, **`unlockedPrivateUsers`**, `viewedByUsers`, `likedUsers`, and `superLikedUsers` on **any other user's** document — allowing an attacker to unlock anyone's private photo vault or wipe all their likes!
  3. **All user PII readable (`allow get, list: if isSignedIn()`, lines 79–80):** Every signed-in user can list/read full `users/{uid}` documents including `email`, exact `coordinates`, `referenceSelfieUrl`, `blockedUsers`, `profileNotes`, `paymentMethod`, `isDisabled`, etc.
  4. **Unauthenticated delete of IDs `'1'`–`'5'` (line 86):** `allow delete: if isAdmin() || userId in ['1', '2', '3', '4', '5'];` omits `isSignedIn()`.
  5. **Self-granted Slyd+ (`trustFieldsUnchanged`, lines 48–54):** Does not lock `isPremium`, `premiumPlan`, `premiumSince`, `premiumExpiresAt`, `paymentMethod`, `lastPaymentId`, `subscription`, `isDisabled`, `messagingDisabled`, `mediaDisabled`.
  6. **Message tampering & missing block enforcement (lines 89–122):** `messages` `allow update` allows *either* participant to modify `text`, `imageUrl`, or `location`; `chats` `allow create` does not check blocks or eligibility.
  7. **Arbitrary `payments` creation (lines 141–152):** Clients can create payment docs with arbitrary amounts/statuses.
  8. **Unchecked `reports` payload & `admins` metadata leakage (lines 128–139).**
  9. **Admin check relies on user doc & hardcoded email (lines 25–31).**
- **Impact:** Full account/data exposure, vault breach, spoofing of verification/premium/likes, message tampering.
- **Remediation:** Split public/private/verification collections, move privileged writes to Admin SDK endpoints, strictly allowlist client fields, enforce block/eligibility checks, and add `@firebase/rules-unit-testing` CI tests.

### `SEC-007` — `firebase.json` Omits Named Firestore Database ID
- **Location:** `slyd-pwa/firebase.json:2-4` vs `slyd-pwa/firebase-applet-config.json:6`
- **Finding:** Client connects to named database `"ai-studio-1a120af6-ad01-4eba-8c7a-b0c7c2c16ac2"`, while `firebase.json` only sets `"firestore": { "rules": "firestore.rules" }` without `"database"`.
- **Impact:** Running `firebase deploy --only firestore:rules` deploys rules to `(default)` instead of the active named DB, leaving production either unprotected or mismatched.
- **Remediation:** Confirm target DB (`DEC-015`) and explicitly configure `"database"` in `firebase.json`.

---

## P1 — High Findings

### `SEC-008` — Fail-Open SlyD Shield™ Verification Logic
- **Location:** `slyd-pwa/components/SlyDShieldVerification.tsx:231-258`, `VerificationGate.tsx:125-146`, `api/ai/verify.ts:62-75`, `server.ts:392-406`
- **Findings:**
  - Network/AI error in `catch` leaves `aiMatchSuccess = true` and marks the user verified!
  - Condition `if (!verifyRes.verified && verifyRes.confidence < 0.6)` passes when `verified: false, confidence: 0.7`.
  - If `referencePhoto` is missing or `/logo.png`, skips AI entirely and passes any uploaded image (no gesture or human check!).
  - Backend `/api/ai/verify` defaults fallback result to `{ verified: true, confidence: 0.95 }` and checks `lower.includes("verified")` (matches `"not verified"`!).
- **Remediation:** Enforce strict fail-closed verification on the server; require `verified === true && confidence >= threshold`; reject missing references/malformed outputs; write state via Admin SDK only.

### `SEC-009` — Biometric Privacy & Third-Party Disclosure Mismatch
- **Location:** `slyd-pwa/components/SlyDShieldVerification.tsx:582`, `public/privacy.html`
- **Finding:** UI states *"Biometrics are encrypted & never shared with third parties"*, yet base64 selfies are sent to Google Gemini API (`gemini-2.5-flash`) and stored as raw base64 inside publicly readable `users/{uid}.referenceSelfieUrl`.
- **Impact:** Legal/regulatory exposure (BIPA, CCPA, GDPR biometric data rules) and user deception.
- **Remediation:** Move selfies to locked server-only Cloud Storage with retention/deletion policy, obtain explicit biometric consent, accurately disclose AI/vendor processing, and evaluate dedicated liveness providers (`DEC-004`).

### `SEC-010` — Exact GPS Coordinates Exposed to All Users (Fake Fuzzing)
- **Location:** `slyd-pwa/src/lib/geoPrivacy.ts`, `App.tsx:480-508`, `OpenStreetMapLibreView.tsx`
- **Finding:** `geoPrivacy.ts` only fuzzes coordinates on the *receiver's browser* after downloading every user's **exact** `coordinates.lat` / `coordinates.lng` from Firestore! Furthermore, deterministic day-bucketed jitter allows trilateration over time.
- **Impact:** Serious physical safety/stalking risk for LGBTQ+ users and other members.
- **Remediation:** Store exact GPS in server-only `users_private` / `user_locations`; return only coarse geohash/cell or server-fuzzed area pins and bucketed distances.

### `SEC-011` — Unilateral Blocks & Missing Message Safety Enforcement
- **Location:** `slyd-pwa/App.tsx:565,914-942`
- **Finding:** Blocking only hides the blocked user on the *blocker's* client. The blocked user still sees the blocker in Grid/Map and can still create chats/send messages. Also `blockedUserIds` is cached in `localStorage` and can leak across accounts on a shared device.
- **Remediation:** Store bidirectional block edges server-side; exclude in both directions in discovery API and chat creation/send rules; clear user-specific `localStorage` on logout.

### `SEC-012` — No Server-Side Reciprocal Discovery / `LATER` Mode Enforcement
- **Location:** `slyd-pwa/App.tsx:480-615`
- **Finding:** Selecting `LATER` only renders a UI overlay; the client still downloads 600 profiles and can inspect network responses. No reciprocal preference, distance, or availability enforcement exists.
- **Remediation:** Implement server-side Reciprocal Ready Now discovery endpoint (`ARCHITECTURE.md §2.4`).

### `SEC-013` — Missing Self-Service Account Deletion
- **Location:** `slyd-pwa/public/privacy.html:85-87`, `slyd-pwa/public/terms.html:80-81` vs UI (no button exists)
- **Finding:** Legal policies promise self-service account deletion, but only `AdminDashboard` can delete profiles.
- **Remediation:** Port confirmation UX pattern from `Slyd-app/src/pages/Settings.jsx` backed by `DELETE /api/account` (deletes Auth, Firestore data, Storage media, cancels Stripe subscription).

### `SEC-014` — Unrestricted Admin Read Access to All Private Chats
- **Location:** `slyd-pwa/components/AdminDashboard.tsx:365-417`, `slyd-pwa/firestore.rules:95-115`
- **Finding:** Any admin can browse and read all private messages across the platform with no user report, justification, or audit trail.
- **Remediation:** Implement `DEC-012` (restrict to reported threads + immutable `audit_logs` + update privacy policy).

### `SEC-015` — On-Demand Location Sharing Fallback Leaks Other User's Coordinates
- **Location:** `slyd-pwa/components/ChatRoom.tsx:108-145`
- **Finding:** When browser geolocation fails/is denied, `handleConfirmShareLocation` silently falls back to `profile.coordinates` (the *recipient's* profile coordinates!) and sends them as "Shared Meetup Point".
- **Impact:** Misleading/confusing meetup location and potential unintended leakage of coordinates.
- **Remediation:** Never fall back to another user's coordinates; show a clear permission error and allow manual venue selection instead.

---

## P2 — Medium Findings

### `SEC-016` — Hardcoded Admin Email & Client Auto-Promotion
- **Location:** `types.ts:214-215`, `App.tsx:302,464-472,1140,1221`, `AdminDashboard.tsx:458,855`, `firestore.rules:27`
- **Remediation:** Migrate admin authorization exclusively to Firebase Auth Custom Claims (`DEC-018`).

### `SEC-017` — Cross-User Offline Status Manipulation in Firestore Rules
- **Location:** `slyd-pwa/firestore.rules:56-63` (`isExpiredSessionCleanup`)
- **Finding:** Lets any signed-in user mutate another user's `status`, `isSignedIn`, `sessionExpiresAt`, `lastSeen` when `sessionExpiresAt` is absent/expired.
- **Remediation:** Remove rule; compute expiration dynamically on read (or via server cron/TTL).

### `SEC-018` — Unpinned CDN Script Without SRI
- **Location:** `slyd-pwa/components/OpenStreetMapLibreView.tsx:96-109`
- **Finding:** Injects `https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js` and CSS without Subresource Integrity (`integrity`).
- **Remediation:** Install and bundle `maplibre-gl` via npm.

### `SEC-019` — Nested Firestore Listener Leak (Self-DoS / Quota Exhaustion)
- **Location:** `slyd-pwa/App.tsx:511-548`
- **Finding:** Every `chats` snapshot spawns new `onSnapshot` listeners for every chat's `messages` without unsubscribing old ones, multiplying reads and memory usage.
- **Remediation:** Track and unsubscribe per-chat listeners cleanly, paginate messages, and remove permanent `disableNetwork(db)` suppression on transient errors.

### `SEC-020` — Fabricated Presence, Distance, and Race Attributes
- **Location:** `slyd-pwa/src/lib/presence.ts:154-174,347-357`, `src/lib/distance.ts:81-98`
- **Finding:** Generates fake deterministic "last seen", "150 ft – 3.9 mi" distances, and random `race` values when real data is absent.
- **Impact:** Misleads users about proximity, activity, and demographics (trust & safety risk).
- **Remediation:** Return honest unknown/empty values when real data is missing.

### `SEC-021` — Simulated AI Chat Roleplay (`/api/ai/chat`)
- **Location:** `slyd-pwa/api/ai/chat.ts`, `server.ts:276-306`, `ChatRoom.tsx`
- **Finding:** Endpoint impersonates real users ("You are acting as `${profileName}`").
- **Remediation:** Remove from real user conversations (`DEC-011`).

---

## P3 — Low / Hygiene Findings

- **`SEC-022` — Missing HTTP Security Headers / CSP:** No `Content-Security-Policy`, `X-Frame-Options`, `Strict-Transport-Security`, or `Referrer-Policy` configured in `vercel.json`, `firebase.json`, or `server.ts`.
- **`SEC-023` — Committed Config Fallback:** `firebase-applet-config.json` is imported as a runtime fallback in `src/lib/firebase.ts` (note: Firebase web API keys are public identifiers, NOT secrets, but committing staging/prod config together makes env mistakes easy and exposes `oAuthClientId` / named DB ID).
- **`SEC-024` — Dependency Hygiene:** `@eslint/js` in `dependencies` instead of `devDependencies`, `eslint` missing, unused legacy map libs, and no `npm audit` / Dependabot gate in CI.
