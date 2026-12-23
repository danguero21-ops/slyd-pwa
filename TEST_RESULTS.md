# SLYD — Test & Validation Results (Phase 0 Baseline)

**Assessment Date:** 2026-12-23  
**Environment:** Windows (PowerShell 5.1), Node.js `v24.13.0`, npm `11.6.2`  
**Mode:** Analysis Only — **no packages installed, no files modified**

---

## 1. Automated Test Inventory Across All Repositories

| Repository | Test Framework Configured | Test Files Found | `test` Script in `package.json` |
|---|---|---|---|
| `slyd-pwa` | None | 0 | Missing |
| `danguero21` | None | 0 | Missing |
| `Slyd-app` | None | 0 | Missing |

**Finding:** There are **zero** unit, integration, Firestore security rules, API, or end-to-end tests in any repository.

---

## 2. Baseline Command Execution Results

| Repository | Check | Command | Exit Code | Result & Notes |
|---|---|---|---|---|
| `slyd-pwa` | Dependencies installed? | `Test-Path node_modules` | — | `False` — not installed locally (skipped install during analysis-only phase). |
| `slyd-pwa` | TypeScript check | `npx --no-install tsc --noEmit` | `1` | **Blocked (no `node_modules`)** — npm attempted to resolve `tsc@2.0.4` and aborted. |
| `slyd-pwa` | Lint | `npm run lint` | `1` | **Blocked (no `node_modules`)** — `'eslint' is not recognized`. Also note: `eslint` is **missing** from `package.json` `devDependencies` (only `@eslint/js` is listed, mistakenly under `dependencies`). |
| `slyd-pwa` | Production build | `npm run build` | `1` | **Blocked (no `node_modules`)** — `'vite' is not recognized`. |
| `danguero21` | Dependencies installed? | `Test-Path node_modules` | — | `False` — not installed; not built. |
| `Slyd-app` | Dependencies installed? | `Test-Path node_modules` | — | `False` — not installed; not built. |

### Static Code Defect Found During Manual Inspection (Will Fail Typecheck)
- **`slyd-pwa/components/MinimalProfileSetup.tsx:2,12`:** Imports `Role` from `../types`, which is **not exported** from `slyd-pwa/types.ts`, and uses `'Vers Top'` / `'Vers Bottom'` values absent from `UserProfile['role']`.
- **`slyd-pwa/components/OpenStreetMapLibreView.tsx:599`:** Calls `onChat(selectedProfile)` without checking if optional prop `onChat` is defined.
- **`slyd-pwa/package.json`:** Node version mismatch between local environment (`v24.13.0`) and CI (`.github/workflows/deploy.yml` specifies Node `22`). Recommend pinning `.nvmrc` / `engines.node`.

---

## 3. Security Scan Summary (Static Pattern Check)

- **Secret scan (`sk_live_`, `pk_live_`, `AIza`):**
  - `slyd-pwa`: **No** Stripe secret/publishable keys in working tree or git history (`git log -S`). Contains `firebase-applet-config.json` (public Firebase client config).
  - `danguero21`: **CRITICAL** — live Stripe secret key and publishable key found hardcoded in `api/_billing-shared.ts`, `server.ts`, and publishable key in `components/PremiumPaywall.tsx`. Values redacted in `SECURITY_FINDINGS.md`.
- **XSS sink scan (`innerHTML`, `dangerouslySetInnerHTML`, `eval`):**
  - `slyd-pwa/components/OpenStreetMapLibreView.tsx:303,345`: Confirmed unescaped `innerHTML` interpolation of user-controlled `p.name` and `p.imageUrl`.
  - `Slyd-app/src/pages/NearbyMap.jsx:26-31`: Unescaped `innerHTML` interpolation of `avatarUrl`.
- **Hardcoded admin email scan:**
  - `danguero21@gmail.com` appears in `slyd-pwa` (`types.ts`, `App.tsx`, `AdminDashboard.tsx`, `firestore.rules`) and `danguero21` (`types.ts`, `App.tsx`).

---

## 4. Required Test Suite for Production Readiness (To Build in Phase 1–4)

Once dependencies and approvals are in place, the following test layers must pass in CI before launch:

1. **Unit Tests (Vitest):**
   - **Reciprocal Ready Now discovery matrix:** Exhaustive truth-table tests proving A sees B **iff** B sees A across: age ranges, roles, looking-for, host/travel, relationship status, height (including missing/blank!), race, interests, `maxDistance` (asymmetric limits!), `NOW` vs `LATER`, expired heartbeat, incognito, blocks (both directions), verification status, disabled accounts, and **`Slyd+` non-bypass invariants**.
   - Presence TTL & distance rounding (verifying zero fabricated data).
   - Input validation schemas (Zod).
2. **Firestore Security Rules Tests (`@firebase/rules-unit-testing` + Emulator):**
   - Default deny on unknown collections.
   - Cannot read another user's `users_private` or `users_verification`.
   - Cannot self-set `isVerified`, `isShieldVerified`, `isPremium`, `isAdmin`, `isSelfieExempt`, `isDisabled`.
   - Cannot mutate another user's likes, views, or `unlockedPrivateUsers`.
   - Cannot delete IDs `'1'`–`'5'` unauthenticated.
   - Cannot create chat or message when blocked in either direction.
   - Cannot alter message `text`, `senderId`, `receiverId`, or `timestamp`.
3. **API Integration Tests:**
   - All `/api/*` routes reject missing/invalid Firebase ID tokens (`401`).
   - `/api/shield/verify` fails closed on Gemini error, malformed JSON, missing reference, or `verified: false`.
   - `/api/webhooks/stripe` rejects invalid signatures (`400`), handles idempotency, activates/cancels/expires subscriptions accurately.
   - `/api/account` deletes Auth, Firestore docs, Storage objects, and cancels Stripe subscription.
4. **End-to-End Smoke Tests (Playwright):**
   - Signup → Shield check → Minimal setup → Intent Gatekeeper → Reciprocal Grid/Map → Mutual match → Chat → Block → Report → Delete Account.
   - Stripe test-mode Checkout → webhook → Slyd+ unlock → Customer Portal cancellation.
   - XSS payload in display name renders safely as text on Map & Grid.
5. **Manual QA Checklist:**
   - Mobile viewport (`100dvh`, iOS Safari & Android Chrome PWA install).
   - Camera permission granted / denied flows.
   - Geolocation granted / denied flows (no cross-user fallback!).
   - Accessibility (keyboard focus trap on modals, ARIA labels, contrast).
