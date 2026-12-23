# SLYD — Implementation Status Across All Repositories

**Assessment Date:** 2026-12-23  
**Mode:** Read-Only Analysis (no application code changed)

Status legend:
- **Complete (Needs Hardening):** Working end-to-end UX/code, but has security/architecture/testing gaps before production.
- **Partial / Incomplete:** Implemented partially or wired to stubs/mocks/client-only logic.
- **Broken / Unsafe:** Contains functional bugs, fail-open behavior, or critical security defects.
- **Missing:** Advertised, promised in legal docs, or required by PRD, but not implemented.
- **Unused / Dead / Duplicated:** Exists in repo but unreachable or superseded.

---

## 1. Feature-by-Feature Comparison & Status Matrix

| Feature Area | `slyd-pwa` (Primary) | `danguero21` (Secondary) | `Slyd-app` (Legacy Reference) | Production Status & Preservation Notes |
|---|---|---|---|---|
| **Email/Password Auth & Password Reset** | Firebase Auth (`AuthFlow.tsx`) | Older `AuthFlow.tsx` (duplicated in root & `components/`) | Stub REST client (`AuthContext.jsx`) | **Complete (Needs Hardening)** — preserve `slyd-pwa`; enforce email verification (`DEC-002`) & remove hardcoded admin email. |
| **Onboarding Cancellation Flow** | Implemented (`handleCancelSignUp` in `App.tsx`, `SlyDShieldVerification`, `MinimalProfileSetup`) | Missing | N/A | **Complete** — unique to `slyd-pwa`; preserve. |
| **SlyD Shield™ Mandatory Biometric Check** | `SlyDShieldVerification.tsx` (camera + gesture prompt + Gemini verify) | Older `VerificationGate.tsx` & `AntiCatfishModal.tsx` only | Missing | **Broken / Unsafe** — fails open on errors, bypasses check with no reference photo, mis-parses Gemini result, client writes `isShieldVerified`. Fix server-side & fail-closed. |
| **Daily 24-Hour Selfie Re-Verification** | `needsDailyVerification = false` hardcoded (`App.tsx:1383`) | `VerificationGate.tsx` & `AntiCatfishModal.tsx` | Missing | **Disabled / Dead** — decide cadence in `DEC-003`. |
| **Minimal Profile Setup (<60s)** | `MinimalProfileSetup.tsx` (active) | Missing | `Onboarding.jsx` (stub REST) | **Broken Type** — imports non-existent `Role` from `types.ts`; `'Vers Top'`/`'Vers Bottom'` mismatch. Preserve UX, fix schema. |
| **Full Profile Editing (`Onboarding.tsx`)** | `ProfileEdit.tsx` active; `Onboarding.tsx` unused | Both present | `EditProfile.jsx` (stub REST) | **Complete (Needs Storage)** — preserve `ProfileEdit.tsx`; move base64 photos to Cloud Storage; archive unused `Onboarding.tsx`. |
| **Public & Private Photo Vault** | `ProfileEdit.tsx` + `ProfilePanel.tsx` (`isPrivate`, `unlockedPrivateUsers`) | Present | `PhotoGallery.jsx` (public photos) | **Broken / Unsafe** — stored as base64 in publicly readable Firestore doc; anyone can add themselves to `unlockedPrivateUsers` via rules. Move to Storage + server-signed URLs. |
| **Session Intent Gatekeeper (NOW vs LATER)** | Modal on login + UI lock screen in `App.tsx` | Missing | `meeting_intent` dropdown filter only | **Partial** — UI-only lock; does NOT stop client subscribing to all users or enforce server-side availability filtering. Preserve UX, enforce server-side. |
| **Floating Host / Travel Toggles** | `FloatingStatusToggles.tsx` | Missing | Missing | **Complete (Needs Sync)** — unique to `slyd-pwa`; keep `hostTravel` and `sessionState` in sync via single schema. |
| **Reciprocal Ready Now Discovery** | **Not implemented** — client loads `limit(600)` raw docs, one-way filters only | Not implemented | **Partial** (bidirectional block query only; no mutual pref/distance/intent) | **Missing (Core PRD Req)** — build server-side reciprocal engine covering preferences, distance limits, availability, and bidirectional safety. |
| **Distance Limit Filter (`maxDistance`)** | **Missing** from `Filters` & `FilterDrawer.tsx` | Missing | Missing | **Missing** — required for reciprocal Ready Now discovery. |
| **Height Filter** | `App.tsx:603` `parseHeight()` returns `0` for blank heights | Same bug | N/A | **Broken** — silently hides profiles missing `height` against `[48, 96]`. |
| **Interactive Map Discovery** | `OpenStreetMapLibreView.tsx` (MapLibre GL via unpkg CDN + Carto/OSM) | Same | `NearbyMap.jsx` (React Leaflet, raw coords) | **Broken / Unsafe** — unescaped `innerHTML` Stored XSS in markers; client-side fuzzing only (real GPS leaked in Firestore); unpinned CDN script; missing SRI. |
| **Global Roam / Teleport** | UI drawer + state persisted in `teleportLocation` | Same | Missing | **Partial / Misleading** — does not actually re-query/filter profiles around teleport coordinates; review against reciprocal discovery (`DEC-009`). |
| **On-Demand Meetup Location Sharing** | `ChatRoom.tsx` confirmation modal + Google Maps link | Missing | Missing | **Partial / Buggy** — unique to `slyd-pwa`; preserve modal, **remove fallback** that shares the *other user's* coordinates if GPS fails! |
| **Google Places Venue Search** | `api/maps/places/search.ts` + `server.ts` | Present | Missing | **Unauthenticated** — endpoint exists with no UI integration seen in `ChatRoom` and no auth/rate limit. Decide keep/remove. |
| **Interest / Mutual Match / Super Like / Favorites** | `App.tsx`, `ProfilePanel.tsx`, `Inbox.tsx` | Same | `Favorites.jsx` (tabs: Favorites + Viewed Me) | **Unsafe** — cross-user array writes in Firestore rules allow spoofing likes/views/unlocks. Move to server `interactions` edges. |
| **Real-Time Messaging & Media** | `ChatRoom.tsx` + Firestore `chats/{id}/messages` | Same (without location pin) | `ChatRoom.jsx` (stub REST) | **Unsafe / Leaky** — nested `onSnapshot` listener leak (`App.tsx:511-548`), no bidirectional block check, `isRead`/edit rule flaws, base64 images in Firestore. |
| **Expiring Photos** | Client-side 10s reveal timer in `ChatRoom.tsx` | Same | Missing | **Partial** — client-only illusion (raw image stays in Firestore doc and downloadable); set honest UX & server-side TTL cleanup. |
| **Saved Quick Phrases & Private Notes** | `ChatRoom.tsx`, `ProfilePanel.tsx`, `App.tsx` | Same | Missing | **Complete (Needs Privacy)** — `profileNotes` are currently inside publicly readable `users/{uid}` doc! Move to `users_private`. |
| **AI Icebreakers** | `/api/ai/icebreakers` + `services/geminiService.ts` | Same (plus root dupes) | Missing | **Partial / Unauthenticated** — add auth, rate limiting, and prompt-injection hygiene. |
| **AI Simulated Chat (`/api/ai/chat`)** | Exists in `api/ai/chat.ts`, `server.ts`, `geminiService.ts` | Same | Missing | **Risky (`DEC-011`)** — simulates a real human user; recommend removing from real chats. |
| **Presence & Last Seen** | `src/lib/presence.ts` (heartbeat + TTL) | Same | `is_online` / `last_active` | **Partial / Fabricated** — fabricates fake fallback `lastSeen`, `distance`, and `race`! Also rules let any user mark others offline. |
| **Block & Report** | `ProfilePanel.tsx`, `ChatRoom.tsx`, `App.tsx` | Same | `ReportBlockModal.jsx` (structured enum reasons + bidirectional block) | **Partial** — blocks are unilateral in `slyd-pwa`! Adopt `Slyd-app` bidirectional blocks + report reason enum (`underage`, `harassment`, etc.). |
| **Visibility & Privacy Toggles** | `isIncognito`, `showOnlineStatus`, `showDistance`, `readReceipts`, `screenshotProtection` | Same | `visibility` enum, `show_age`, `stealth_mode`, per-category notif toggles | **Complete (Needs Enforcement)** — preserve `slyd-pwa` toggles; consider importing `show_age`, `visibility`, and granular notification settings from `Slyd-app`. |
| **Self-Service Delete Account** | **Missing** (promised in `privacy.html` & `terms.html`) | Missing | Present in `Settings.jsx` (`AlertDialog` UI) | **Missing (Legal Blocker)** — must implement full backend deletion flow + confirmation UI. |
| **Admin Dashboard** | `AdminDashboard.tsx` (2,468 lines) | Same | Missing | **Unsafe / Monolithic** — hardcoded admin email, creates fake Dicebear user docs, reads all private chats, client-side direct writes, no audit log. |
| **Stripe Billing & Subscriptions** | `PremiumPaywall.tsx` + `api/billing/*` + `server.ts` | Same **+ leaked live Stripe keys** | Fake `Premium.jsx` button | **Broken / Critical Security Risk** — raw card inputs (PCI scope), fake completed payments, no webhook handler, no Customer Portal, client writes `isPremium: true`. |
| **PWA Install & Offline Support** | `vite-plugin-pwa`, `usePWAInstall.ts`, `PWAInstallButton.tsx` | Same | None | **Complete (Needs Audit)** — verify SW cache doesn't cache authenticated API responses or private images. |
| **Legal Pages (`privacy.html`, `terms.html`)** | `public/privacy.html`, `public/terms.html` | Same | Missing | **Needs Legal Review** — promises account deletion, Stripe cancellation, privacy disclosures that do not yet match actual code behavior. |
| **CI/CD Pipeline** | `.github/workflows/deploy.yml` (Node 22 build only) | None | `.github/workflows/node.js.yml` | **Incomplete** — missing `npm ci` lockfile strictness, typecheck, lint, rules tests, unit tests, and staging deploy. |
| **Automated Tests** | **None** | **None** | **None** | **Missing** — zero unit, integration, security rules, or E2E tests. |

---

## 2. Unique Functionality to Preserve from Each Repository

### From `slyd-pwa` (Keep as Base)
- Mandatory `SlyDShieldVerification.tsx` onboarding UX & cancellation flow (`handleCancelSignUp`).
- Session Intent Gatekeeper modal (`NOW` vs `LATER`) + `FloatingStatusToggles.tsx` (Host / Travel).
- On-demand meetup location sharing confirmation modal in `ChatRoom.tsx` (after removing cross-user fallback bug).
- `MinimalProfileSetup.tsx`, `ProfileEdit.tsx` (public/private vault UX), `ProfilePanel.tsx`, `AppPreferencesDrawer.tsx`, `AdminDashboard.tsx` capabilities (re-architected securely).
- PWA manifest, icons, install prompt, offline indicator, and `public/privacy.html` + `public/terms.html`.
- Clean directory layout (no root duplicate clutter).
- Firebase Hosting config (`.firebaserc`, `firebase.json` — fix DB target!) + GitHub Actions workflow.

### From `danguero21`
- **No unique production features** — `slyd-pwa` already supersedes `danguero21` (verified via SHA-256 diff across all shared paths).
- Only historical artifact: `.aistudio/artifacts/.../implementation_plan.md` (explains prior header wordmark & daily verification decisions).
- **Do NOT copy:** root-level duplicate `.ts/.tsx` files, `download` files, `bun.lock`, or hardcoded Stripe keys.

### From `Slyd-app` (Reference for Porting Patterns)
- **Bidirectional block filtering** pattern (`Explore.jsx` queries both `blocker_email` and `blocked_email`).
- **Self-service Delete Account** confirmation flow (`Settings.jsx`).
- **Structured report reasons** enum (`spam`, `inappropriate`, `harassment`, `fake_profile`, `underage`, `other`) + `dismissed` status (`entities/Report`).
- **Granular privacy & notification controls:** `visibility` (`everyone` | `favorites_only` | `nobody`), `show_age`, `stealth_mode`, and per-category notification toggles (`notification_messages`, `notification_views`, `notification_favorites`).
- **Pull-to-refresh** interaction pattern on discovery grid (`Explore.jsx`).
- **Note:** Only `Favorites.jsx`'s clean Favorites / Viewed Me tabbed UI may be useful as inspiration; do **not** migrate the Base44/REST stub architecture or React 18/Radix duplication unless explicitly approved.

---

## 3. Stale, Duplicated, or Broken Items to Clean Up (Post-Approval)

- `slyd-pwa/Onboarding.tsx` (unreachable; replaced by `MinimalProfileSetup.tsx`).
- `slyd-pwa/components/VerificationGate.tsx` and `AntiCatfishModal.tsx` (consolidate with `SlyDShieldVerification.tsx`).
- `slyd-pwa/constants.tsx` `DISABLE_PHOTO_VERIFICATION = true` flag (dead/misleading).
- Duplicate backend logic between `slyd-pwa/server.ts` and `slyd-pwa/api/*.ts`.
- Unused map libraries in `package.json` (`@googlemaps/js-api-loader`, `@react-google-maps/api`, `leaflet`, `react-leaflet`).
- `@eslint/js` misplaced in `dependencies`; missing `eslint`, `@types/react`, `@types/react-dom`.
- Broken `Role` import in `MinimalProfileSetup.tsx`.
- Hardcoded `danguero21@gmail.com` across `App.tsx`, `types.ts`, `AdminDashboard.tsx`, `firestore.rules`.
- Fabricated fallback data in `src/lib/presence.ts` and `src/lib/distance.ts`.
