# SLYD — Architecture Assessment & Proposed Consolidation

**Status:** Proposal for Review (Pending Technical Director & Owner Approval)  
**Primary Foundation:** `slyd-pwa`

---

## 1. Current Architecture (As-Is)

### 1.1 Repository Comparison Matrix

| Dimension | `slyd-pwa` (Primary) | `danguero21` (Secondary) | `Slyd-app` (Legacy Reference) |
|---|---|---|---|
| Framework | React 19.2 + TypeScript 5.8 + Vite 6 | React 19.2 + TypeScript 5.8 + Vite 6 | React 18.2 + JSX + Vite 6 |
| Styling / UI | Tailwind CSS v4 + custom Lucide UI | Tailwind CSS v4 + custom Lucide UI | Tailwind CSS v3 + shadcn/ui (Radix) |
| State / Data | Local React state + direct Firestore SDK | Local React state + direct Firestore SDK | React Query + stub REST `apiClient.js` |
| Backend Runtime | **Dual/Duplicated:** Express 5 (`server.ts`) AND Vercel Serverless (`api/*.ts`) | **Dual/Duplicated:** Express 5 (`server.ts`) AND Vercel Serverless (`api/*.ts`) | None (expects unimplemented REST server) |
| Database / Auth | Firebase Auth + named Firestore DB (`ai-studio-1a120af6-ad01-4eba-8c7a-b0c7c2c16ac2`) in `slyd-6a0a9` | Same Firebase project/DB | None (schema JSON files in `entities/`) |
| Hosting Config | **Both** `firebase.json` (static Hosting only) AND `vercel.json` (SPA + `/api/`) | `vercel.json` only | `vercel.json` only |
| Maps | MapLibre GL JS (loaded from unpkg CDN) + Carto/OSM tiles | Same | React Leaflet + Carto dark tiles |
| Media Storage | Base64 data URLs stored directly inside Firestore docs | Same | Stub `POST /api/upload` returning `{ file_url }` |
| Payments | Broken raw-card `/api/billing/checkout` + partial Checkout Session | Same **+ hardcoded live Stripe keys** | Fake button setting `is_premium: true` |
| Biometric Shield | `SlyDShieldVerification.tsx` (mandatory flow, fail-open bugs) + `VerificationGate.tsx` + `AntiCatfishModal.tsx` | Older `VerificationGate.tsx` + `AntiCatfishModal.tsx` | None |
| CI/CD | `.github/workflows/deploy.yml` (build only on Node 22) | None | `.github/workflows/node.js.yml` (present) |
| Repo Hygiene | Clean structure; unused `Onboarding.tsx` | **Polluted** with ~30 duplicate root-level `.ts/.tsx` files, `download`, `.aistudio/` artifacts, `bun.lock` | Clean template structure |
| Tests | None | None | None |

### 1.2 Architectural Defects in Current `slyd-pwa`

1. **Direct client-to-database trust model:** Clients read all 600 raw `users` documents, write `isVerified`/`isShieldVerified`/`isPremium`, mutate other users' `likedByUsers`/`superLikedByUsers`/`viewedByUsers`, and compute discovery/distance/presence entirely client-side.
2. **Duplicated & mismatched backend targets:**
   - `server.ts` (Express 5) and `api/*.ts` (Vercel serverless) duplicate billing, AI, and Places logic verbatim — already drifting slightly (e.g., CORS/origin/status codes).
   - `firebase.json` only configures static Firebase Hosting (`dist`), so if deployed to Firebase Hosting, `/api/*` calls will **404** and fall back to `index.html`.
   - `firebase.json` omits `"database": "ai-studio-1a120af6-ad01-4eba-8c7a-b0c7c2c16ac2"`, risking rules deployment to `(default)` instead of the live named database.
3. **Oversized monolith components:**
   - `AdminDashboard.tsx`: 2,468 lines
   - `App.tsx`: 2,356 lines
   - `ProfilePanel.tsx`: 874 lines
   - `PremiumPaywall.tsx`: 849 lines
   - `ChatRoom.tsx`: 789 lines
   - `SlyDShieldVerification.tsx`: 772 lines
4. **No object storage / media pipeline:** Compressed base64 images are stored directly inside Firestore documents (`users/{uid}.imageUrl`, `photos[].url`, `referenceSelfieUrl`, `chats/{id}/messages[].imageUrl`), risking the 1 MiB Firestore document size limit, massive read egress, and inability to protect private vault photos.
5. **Listener leak causing quota exhaustion:** `App.tsx` lines 511–548 register nested `onSnapshot` listeners on `chats/{chatId}/messages` inside the outer `chats` snapshot callback without tracking or unsubscribing them. This likely triggered the aggressive `markQuotaExhausted()` -> `disableNetwork(db)` workaround.
6. **Stale / dead code:** `Onboarding.tsx` is unused (replaced by `MinimalProfileSetup.tsx`); `VerificationGate.tsx` and `AntiCatfishModal.tsx` overlap with `SlyDShieldVerification.tsx`; `constants.tsx` still has `DISABLE_PHOTO_VERIFICATION = true` (unused flag); `package.json` includes unused/legacy map packages (`@googlemaps/js-api-loader`, `@react-google-maps/api`, `leaflet`, `react-leaflet`) while actually loading `maplibre-gl` dynamically from unpkg CDN.
7. **Broken type reference:** `MinimalProfileSetup.tsx` imports `Role` from `../types`, which is not exported in `types.ts`, and offers `'Vers Top' | 'Vers Bottom'` values absent from `UserProfile['role']`.
8. **Hardcoded environment/config coupling:** `firebase-applet-config.json` is imported directly in `src/lib/firebase.ts` as a fallback, and `danguero21@gmail.com` is hardcoded in 6+ places across client code and Firestore rules.

---

## 2. Proposed Consolidated Architecture *(Recommendation — Pending Approval)*

### 2.1 High-Level Diagram

```mermaid
flowchart TD
  subgraph Client["SLYD PWA Client (slyd-pwa: React 19 + Vite 6 + TS)"]
    UI["Modular UI & Hooks (refactored from App.tsx)"]
    AuthSDK["Firebase Auth Client SDK"]
    FSClient["Firestore Client SDK (chats & own profile only)"]
    MapUI["MapLibre GL (bundled, safe DOM markers)"]
  end

  subgraph Edge["Single API Backend (Decision DEC-001: Vercel Functions OR Cloud Run/Functions)"]
    AuthMW["Firebase ID Token Verifier Middleware"]
    DiscoveryAPI["GET /api/discovery/ready-now (Reciprocal Engine)"]
    InteractAPI["POST /api/interactions/* (like, match, block, view, unlock)"]
    ShieldAPI["POST /api/shield/verify (Fail-Closed + Server Write)"]
    BillingAPI["POST /api/billing/checkout-session & /portal"]
    WebhookAPI["POST /api/webhooks/stripe (Signature Verified)"]
    PlacesAPI["GET /api/maps/places/search (Auth + Rate Limit)"]
    AIAPI["POST /api/ai/icebreakers (Auth + Rate Limit)"]
    AdminAPI["POST /api/admin/* (Custom Claim + Audit Log)"]
    AccountAPI["DELETE /api/account (Full Deletion)"]
  end

  subgraph Data["Firebase / Google Cloud Platform (slyd-6a0a9)"]
    FBAuth["Firebase Auth + Custom Claims"]
    DB["Firestore (Named DB: ai-studio-...)"]
    Storage["Cloud Storage (Signed URLs for private vault & chat media)"]
    Secrets["Secret Manager / Hosting Env Vars"]
  end

  subgraph Ext["External Services"]
    Stripe["Stripe (Hosted Checkout + Billing Portal + Webhooks)"]
    Gemini["Google Gemini API"]
    GMaps["Google Places API"]
  end

  UI --> AuthSDK --> FBAuth
  UI --> FSClient --> DB
  UI --> MapUI
  UI -->|"Bearer ID Token"| AuthMW
  AuthMW --> DiscoveryAPI --> DB
  AuthMW --> InteractAPI --> DB
  AuthMW --> ShieldAPI --> Gemini
  ShieldAPI --> DB
  AuthMW --> BillingAPI --> Stripe
  Stripe -->|"Webhook"| WebhookAPI --> DB
  AuthMW --> PlacesAPI --> GMaps
  AuthMW --> AIAPI --> Gemini
  AuthMW --> AdminAPI --> DB
  AuthMW --> AccountAPI --> FBAuth
  AccountAPI --> DB
  AccountAPI --> Storage
  AccountAPI --> Stripe
  UI -->|"Authorized Upload / Signed Read"| Storage
```

### 2.2 Single Source of Truth for Backend
- **Recommendation (see `DEC-001`):** Pick **one** production backend runtime (either Vercel Serverless Functions **or** Firebase Cloud Functions / Cloud Run) and remove the duplicate implementation. Have local dev wrap the **exact same** route handlers.
- Add `firebase-admin` (or dedicated server SDK) for privileged writes, ID token verification, custom claims, and Firestore transactions.

### 2.3 Proposed Data Model (Evolution from Current Schema)

Keep backward compatibility during migration, splitting sensitive fields out of publicly readable documents:

| Collection | Visibility | Owner / Writer | Contents |
|---|---|---|---|
| `users_public/{uid}` | Read: server API (or tightly scoped projection) | Server (plus safe allowlisted owner fields) | Public card data: `id`, `name`, `age`, `role`, `height`, `weight`, `bodyType`, `race`, `bio`, `interests`, `tribes`, `lookingFor`, `relationshipStatus`, `hostTravel`, `isVerified`, `isShieldVerified`, `isNewUser`, `publicPhotoUrls[]`, `coarseCell` / geohash bucket, `availabilityMode`, `lastActiveAt` (rounded if desired). **No email, no exact GPS, no selfies, no blocked lists, no payment fields.** |
| `users_private/{uid}` | Read: owner only (or Admin SDK) | Owner (safe prefs) / Server (trust & billing) | `email`, `exactLocation` (`lat`, `lng`, `geohash`), `discoveryPreferences` (`minAge`, `maxAge`, `maxDistanceMiles`, `roles`, `lookingFor`, `hostTravel`, `relationshipStatuses`, `races`, `heightRange`, `interests`, `verifiedOnly`, `onlineOnly`, `hasPhotosOnly`), `privacySettings`, `notificationSettings`, `stripeCustomerId`, `subscription` (`tier`, `status`, `planId`, `currentPeriodEnd`), `isAdmin` mirror, `isDisabled`, `messagingDisabled`, `mediaDisabled`, `isSelfieExempt`, `profileNotes`, `savedPhrases`. |
| `users_verification/{uid}` | Read/Write: **Server only** (never clients) | Server (`ShieldAPI`) | `referenceSelfieStoragePath`, `status`, `lastVerifiedAt`, `lastAttemptAt`, `attemptCount`, `provider`, `policyConsentAt`. |
| `blocks/{edgeId}` | Read: server / participants only | Server (`InteractAPI`) | `{ blockerId, blockedId, createdAt }` with deterministic ID `{blockerId}_{blockedId}` for O(1) bidirectional block lookups. |
| `interactions/{uid}_{targetId}` | Read: server / owner | Server (`InteractAPI`) | Like, superLike, notInterested, favorite, privateVaultGrant, profileView edges (eliminates cross-user array mutation!). |
| `matches/{matchId}` | Read: participants only | Server (`InteractAPI`) | `{ participants: [a, b], createdAt, active }` — deterministic sorted ID `{a}_{b}`. |
| `chats/{chatId}` & `messages/{msgId}` | Read/Write: participants (rules enforce no blocks, match/eligibility, valid schema) | Participants / Server | Chat metadata + messages referencing Cloud Storage media paths + optional on-demand `location` pin. |
| `payments/{eventId}` | Read: owner / admin; Write: **Server only** | Stripe Webhook | Immutable webhook/invoice ledger (no raw card data). |
| `reports/{reportId}` | Create: auth user (validated); Read/Update: admin server | Server / Admin | Structured moderation reports (`spam`, `inappropriate`, `harassment`, `fake_profile`, `underage`, `other`). |
| `audit_logs/{logId}` | Read: admin; Write: **Server only** | Admin/Security API | Immutable log of admin suspensions, feature locks, exemptions, deletions, and verification overrides. |
| `system/settings` | Read: auth users (non-sensitive flags); Write: admin server | Admin API | Global feature flags. |

*(Legacy `users/{uid}` stays intact during dual-read/migration phase until backfill & verification complete.)*

### 2.4 Reciprocal Ready Now Discovery Algorithm (Server-Side)

1. Caller hits `GET /api/discovery/ready-now?cursor=...&limit=...` with Firebase ID token.
2. Server loads caller `A`'s private prefs, location, verification status, block set (both directions), and session intent.
3. If `A` is disabled, unverified (and not exempt), or `availabilityMode !== 'right_now'`, return empty eligible set with structured status code (`NOT_READY_NOW`, `VERIFICATION_REQUIRED`, `ACCOUNT_DISABLED`).
4. Server queries candidate pool `B` using geohash bounding boxes matching `A.discoveryPreferences.maxDistanceMiles` filtered by `availabilityMode == 'right_now'`, `isDisabled == false`, `isIncognito == false`, `hiddenFromGrid == false`, `visibility != 'nobody'`, `isShieldVerified == true`, and active heartbeat TTL.
5. For every candidate `B`, server evaluates **both**:
   - `safetyClear(A, B)`: zero block edges in either direction; neither marked `notInterested` (per `DEC-008`).
   - `distanceMeters(A.loc, B.loc) <= A.maxDistanceMeters && distanceMeters(A.loc, B.loc) <= B.maxDistanceMeters`.
   - `matchesPrefs(B, A.discoveryPreferences) && matchesPrefs(A, B.discoveryPreferences)`.
6. Note: **No branch checks `isPremium` / `Slyd+` to skip any check above.**
7. Server projects eligible candidates to public card DTOs with **rounded/coarse distances** (and coarse jittered map coordinates if map view requested) — never raw `lat`/`lng`, email, or verification photos.

---

## 3. Target Repository Layout (Consolidation)

- **Active repo:** `slyd-pwa` (single source of truth).
- **Archive policy:** Once any reference notes are captured and secrets in `danguero21` are rotated/handled, mark `danguero21` and `Slyd-app` as **read-only reference/archive** (do not delete until owner approves and backups exist).
- **Key modules to add/refactor inside `slyd-pwa` (after approval):**
  - `shared/` — shared Zod schemas, types, constants, eligibility rules (used by both client and server).
  - `src/features/*` — split `App.tsx` and `AdminDashboard.tsx` into `auth`, `shield`, `discovery`, `map`, `messaging`, `billing`, `profile`, `safety`, `admin`.
  - `api/` (or `functions/`) — single unified authenticated backend.
  - `tests/` — Vitest unit tests (including exhaustive reciprocal discovery matrix), Firestore rules tests (`@firebase/rules-unit-testing`), and Playwright smoke E2E tests.

---

## 4. Required Dependencies, Integrations & Environment Variables

### 4.1 Dependencies Observed
- **Installed in `package.json` (`slyd-pwa`):** `react` 19, `react-dom` 19, `react-router-dom` 7, `firebase` 12, `express` 5, `@google/genai` 1.50, `lucide-react`, `motion`, `tailwindcss` 4, `vite` 6, `vite-plugin-pwa` 2, `tsx`, `typescript` 5.8, `@firebase/eslint-plugin-security-rules`.
- **Missing / misclassified dependencies:**
  - `eslint` itself is missing from `devDependencies` (while `@eslint/js` is mistakenly in `dependencies`).
  - `firebase-admin` (needed for server-side Auth token verification, Firestore Admin writes, custom claims, Storage signed URLs).
  - `stripe` official SDK (needed for Checkout Sessions, Portal, and Webhook signature verification).
  - `zod` (request/schema validation on client & server).
  - `maplibre-gl` (currently loaded from unpkg CDN without SRI; bundle via npm instead).
  - `@types/react`, `@types/react-dom` (missing from `devDependencies`).
  - Test tooling: `vitest`, `@firebase/rules-unit-testing`, `@playwright/test` (or equivalent).
- **Unused/redundant packages to audit for removal:** `@googlemaps/js-api-loader`, `@react-google-maps/api`, `leaflet`, `react-leaflet` (verify none are imported before removing).

### 4.2 External Integrations
- Firebase Auth, Cloud Firestore (named DB), Cloud Storage (to be enabled), Firebase Hosting (or Vercel).
- Stripe (Checkout, Subscriptions, Billing Portal, Webhooks).
- Google Gemini API (`gemini-2.5-flash` for icebreakers and interim verification; evaluate dedicated KYC/liveness vendor per `DEC-004`).
- Google Places API (optional venue search).
- Map tiles: Carto Dark Matter / OpenStreetMap (note OSM tile usage policy for production traffic — consider self-hosted/commercial tile provider before scale).

### 4.3 Environment Variables Inventory

| Variable | Scope | Current Status in `slyd-pwa` | Required For |
|---|---|---|---|
| `VITE_FIREBASE_API_KEY` | Client | In `.env.example` (fallback hardcoded in `firebase-applet-config.json`) | Firebase SDK |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client | In `.env.example` | Firebase Auth |
| `VITE_FIREBASE_PROJECT_ID` | Client | In `.env.example` | Firebase SDK |
| `VITE_FIREBASE_STORAGE_BUCKET` | Client | In `.env.example` | Firebase Storage |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client | In `.env.example` | Firebase SDK |
| `VITE_FIREBASE_APP_ID` | Client | In `.env.example` | Firebase SDK |
| `VITE_FIREBASE_FIRESTORE_DATABASE_ID` | Client | In `.env.example` | Named Firestore DB |
| `FIREBASE_SERVICE_ACCOUNT_JSON` (or ADC) | **Server only** | **Missing** | Firebase Admin SDK |
| `GEMINI_API_KEY` | **Server only** | In `.env.example` | AI icebreakers / verification |
| `GOOGLE_MAPS_API_KEY` | **Server only** | In `.env.example` | Places search proxy |
| `VITE_GOOGLE_MAPS_API_KEY` | Client | In `.env.example` (remove if Maps API stays server-proxied) | Legacy Google Maps |
| `STRIPE_SECRET_KEY` | **Server only** | In `.env.example` (**rotate leaked key from `danguero21`!**) | Stripe Checkout / Portal |
| `STRIPE_WEBHOOK_SECRET` | **Server only** | In `.env.example` (unused — no webhook route exists!) | Stripe webhook verification |
| `STRIPE_PUBLISHABLE_KEY` / `VITE_STRIPE_PUBLISHABLE_KEY` | Client/Server | In `.env.example` | Stripe.js (if Elements used) |
| `VITE_STRIPE_PAYMENT_LINK` | Client | In `.env.example` (optional; prefer Checkout Sessions) | Legacy Payment Link |
| `ALLOWED_ORIGINS` | **Server only** | **Missing** | Strict CORS & redirect URL allowlist |
| `ADMIN_BOOTSTRAP_EMAIL` (optional, one-time script) | **Server only** | **Missing** | Setting initial custom claim |
| `PORT` | Server | In `.env.example` | Express dev/server |

---

## 5. Migration Risks & Data-Loss Risks

| Risk | Likelihood | Impact | Mitigation Strategy |
|---|---|---|---|
| **Deploying Firestore rules to wrong database** (`(default)` instead of `ai-studio-1a120af6-ad01-4eba-8c7a-b0c7c2c16ac2`) | High | Critical | Specify exact `"database"` in `firebase.json`, test on staging DB/emulator first, never run blind deploys. |
| **Breaking existing user profiles during `users` -> `users_public`/`users_private`/`users_verification` split** | High | Critical | Back up Firestore via export before touching data; run idempotent dual-write + backfill script; keep legacy read fallback behind a flag until verified. |
| **Loss of base64 photos or Exceeding 1 MiB doc limit** | Medium | High | Write idempotent migration script copying base64 photos to Cloud Storage, verifying checksum/URL, keeping old fields until verified. |
| **Deleting/overwriting legacy `role` / `availabilityMode` / `hostTravel` values** | Medium | Medium | Normalize enum mappings explicitly (e.g., `'Vers Top'`, `'right_now'` vs `'NOW'`) with migration report logging unknown values. |
| **Active Stripe subscribers losing entitlement** | Medium | High | Import/reconcile active Stripe customers & subscriptions by `client_reference_id` / email before cutting over to webhook-only entitlements. |
| **Existing unverified/legacy accounts locked out immediately** | Medium | Medium | Define grace/re-verification UX rather than silent login failure; confirm `DEC-003`. |
| **Quota exhaustion during backfill/migration** | Medium | Medium | Fix chat listener leak first; run batched throttled migrations; verify Firebase billing plan (Blaze vs Spark). |
| **Git history leak of `danguero21` Stripe key** | Confirmed | Critical | Rotate immediately in Stripe Dashboard, audit Stripe logs for unauthorized charges/sessions, consider scrubbing git history and archiving repo private. |
