# SLYD — Phase 1 Implementation Status & Readiness Checklist

**Branch:** `phase-1/security-foundation` (branched from `docs/production-readiness-assessment` at `3c22aa5`)  
**Started:** 2026-12-24  
**Last Updated:** 2026-12-24  
**Production Touched:** **NO** (strictly prohibited during Phase 1)

---

## 1. Mandatory Prerequisite Verification (Milestone 0)

| # | Prerequisite | Status | Evidence | Owner / Next Step |
|---|---|---|---|---|
| 1 | Exposed Stripe secret key rotated (`DEC-016` / `SEC-001`) | **BLOCKED — Owner Action** | No Stripe CLI/Dashboard access. Key remains in `danguero21` git history (`bd95100`, `57bc84a`). Cannot confirm rotation remotely. | **Daniel:** Roll/revoke key in Stripe Dashboard & audit Stripe Logs/Events. |
| 2 | `danguero21` repo made private & secured (`DEC-016`) | **BLOCKED — Owner Action** | No `gh` CLI/GitHub admin access. Remote confirmed at `https://github.com/danguero21-ops/danguero21.git`; visibility cannot be confirmed locally. | **Daniel:** Verify Private visibility, archive read-only, enable Secret Scanning/Push Protection. |
| 3 | Separate staging Firebase project exists (`DEC-015`) | **BLOCKED — Needs Confirmation** | `firebase projects:list` shows `slyd-6a0a9` (`SlyD`), `new-slyd` (`New SlyD`), and 3 unrelated projects. No `slyd-staging` project exists; will **not** assume `new-slyd` is safe staging. | **Daniel:** Create `slyd-staging` (or confirm if `new-slyd` is unused/approved for staging). |
| 4 | Staging Firestore database configured | **BLOCKED — Depends on #3** | `.firebaserc` only maps `default -> slyd-6a0a9`. No staging alias configured. | **Daniel:** Enable Firestore in staging project (confirm named DB vs `(default)`). |
| 5 | Staging Cloud Storage available (`DEC-006`) | **BLOCKED — Depends on #3** | Cannot confirm Blaze plan or bucket existence without staging project selection. | **Daniel:** Enable Cloud Storage on staging project (requires Blaze plan). |
| 6 | Staging-only credentials via secure env vars | **BLOCKED — Missing** | Zero `.env` / `.env.local` / `.env.staging` files present locally. Only `.env.example` exists. | **Daniel:** Provide staging env vars securely in local `.env.local` (gitignored) & hosting dashboard. |
| 7 | Vercel staging / preview settings available (`DEC-001`) | **BLOCKED — Missing** | No `.vercel/` directory; `vercel` CLI not installed; cannot inspect Vercel dashboard. | **Daniel:** Link Vercel project & configure Preview/Staging env vars separately from Production. |
| 8 | Production Firestore database identity confirmed (`SEC-007`) | **BLOCKED — Needs Confirmation** | `firebase-applet-config.json:6` specifies `ai-studio-1a120af6-ad01-4eba-8c7a-b0c7c2c16ac2` in `slyd-6a0a9`, while `firebase.json` omits `"database"`. | **Daniel:** Confirm in Firebase Console which DB holds live prod data & provide read-only counts (`DEC-017`). |
| 9 | Authorized admin account list (`DEC-018`) | **BLOCKED — Owner Input** | Custom Claims middleware & CLI bootstrap script will be implemented, but no claim will be granted until Daniel provides authorized UIDs/emails. | **Daniel:** Confirm admin list + MFA policy before cutover. |
| 10 | Local Firebase Emulator runtime (`java`) | **BLOCKED — Missing Tool** | `java` not found on PATH (`firebase` CLI v installed, `node` v24.13.0, `npm` v11.6.2). Firestore/Storage emulator tests require JDK 11+/21 locally (configured to run in GitHub Actions CI too). | **Daniel / Dev Env:** Install JDK 21 (e.g., Temurin) to run emulator tests locally, or run in CI. |

---

## 2. Phase 1 Milestone Progress

| Milestone | Scope | Status | Verification |
|---|---|---|---|
| **M0 — Readiness & Prerequisites** | Branch created, prerequisite verification, `PHASE_1_STATUS.md`, `PHASE_1_BLOCKERS.md` | **Complete (external blockers logged)** | Read-only repo & CLI checks completed |
| **M1 — Backend Foundation** | Consolidate `api/` + thin `server.ts`, env validation, auth/admin/CORS/rate-limit/Zod/logger/errors, `api/health.ts`, `api/ai/chat.ts` (`DEC-011`) | **Complete (local code & unit tests)** | 8/8 `auth.test.ts` passed; 0 TS errors |
| **M2 — Database Security** | `firestore.v2.rules`, `storage.rules`, `firebase.staging.json`, emulator rules test suite, CI workflow | **Complete (code & CI ready); Emulator Run Blocked** | `npm run lint` passed; emulator requires JDK 21 (`BLK-007`) |
| **M3 — Privacy & Verification** | `api/_lib/locationPrivacy.ts`, `api/shield/verify.ts`, `ChatRoom.tsx` GPS fix, `SlyDShieldVerification.tsx` + `VerificationGate.tsx` fail-closed + consent, `OpenStreetMapLibreView.tsx` XSS + bundled `maplibre-gl` | **Complete (local code & unit tests)** | 8/8 `shieldVerify.test.ts` + XSS/location tests passed |
| **M4 — Billing & Account Mgmt** | Disable raw-card `/api/billing/checkout` & remove custom card UI, Stripe Hosted Checkout + Portal + signed idempotent webhook, `api/account/delete.ts`, `api/admin/chats.ts` (`DEC-012`) | **Complete (local code & unit tests); Live Test Mode Blocked** | 4/4 `stripeWebhook.test.ts` + deletion/admin tests passed (`BLK-005`) |
| **M5 — Integration & Regression** | `App.tsx` listener leak, client `isPremium` write removal, logout `localStorage` cleanup, security headers in `vercel.json`, typecheck + lint + Vitest + build | **Complete (with 5 pre-existing legacy TS errors documented)** | 25/25 unit tests, lint exit 0, build exit 0, secret scan clean |
| **M6 — Delivery** | Final docs, push `phase-1/security-foundation`, PR against `main` (do NOT merge or deploy) | **In Progress** | Pushing branch; PR creation URL provided (`gh` CLI unavailable — `BLK-008`) |

---

## 3. What Can Safely Proceed Now vs. What Waits

- **Proceeding now on `phase-1/security-foundation` (zero prod risk, reversible, unit-tested locally):**
  - All Milestone 1–5 code changes on the branch, keeping legacy `firestore.rules` and production config untouched.
  - Automated Vitest unit & regression tests running offline against mocks/fakes.
  - Authored `@firebase/rules-unit-testing` suite and GitHub Actions CI workflow (with JDK 21) so rules execute automatically in CI.
- **Strictly stopped until owner prerequisites/approvals complete:**
  - Any live staging/emulator execution against a real Firebase project or Stripe Test Mode endpoint.
  - Running `scripts/set-admin-claim.ts` (`DEC-018`).
  - Replacing production `firestore.rules`, migrating data/photos, or deploying to Vercel/Firebase.
