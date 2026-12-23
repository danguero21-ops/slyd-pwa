# SLYD — Project Brief

**Status:** Phase 0 — Analysis & Assessment Only (No application code modified)  
**Assessment Date:** 2026-12-23  
**Branch:** `docs/production-readiness-assessment` (in `slyd-pwa`)

---

## 1. Mission & Product Summary

SLYD is an 18+ real-time, location-based social connection Progressive Web App (PWA) built around:

- **Verified authenticity (SlyD Shield™):** Mandatory live selfie verification designed to prevent bots and catfishing.
- **Zero-friction real-time intent:** Session-level **Ready Now** (`NOW`) vs. **Looking for Later** (`LATER`) check-in with live Host / Travel availability toggles.
- **Privacy-first discovery:** Approximate area indicators and on-demand meetup coordinate sharing instead of broadcasting exact user GPS coordinates.
- **Optional Slyd+ subscription:** Monetized via Stripe for convenience, privacy, and customization features (never to bypass safety or reciprocal discovery rules).

This coordinated production-readiness project consolidates three existing repositories into a single, secure, tested, production-ready codebase while preserving existing user accounts, Firebase data, and validated product features.

---

## 2. Governance & Roles

| Role | Party | Responsibilities |
|---|---|---|
| Project Owner / Final Decision-Maker | Daniel | Final approval on product scope, monetization, legal/privacy, infrastructure spend, and go-live decisions. |
| Technical Director / Architecture, Security & PRD Authority | ChatGPT | Reviews architecture proposals, security findings, PRDs, and approves implementation gates. |
| Autonomous Implementation Agent | Antigravity | Repository analysis, documentation, branch-based implementation (after approval), testing, and reporting. |

**Hard Rule:** No commits to `main`, no merges, no deploys, no production database or security rule changes, and no unapproved major product/architecture decisions.

---

## 3. Repository Landscape

| Repository | Role | Remote | Head Commit | Stack Summary |
|---|---|---|---|---|
| `slyd-pwa` | **Primary development foundation** | `https://github.com/danguero21-ops/slyd-pwa.git` | `ffae198` | React 19, Vite 6, TypeScript 5.8, Tailwind CSS v4, Firebase 12 (Auth + named Firestore DB), Express 5 (`server.ts`) + Vercel Serverless (`api/`), `vite-plugin-pwa`, MapLibre GL (CDN), Gemini (`@google/genai`). |
| `danguero21` | **Secondary source of existing functionality** | `https://github.com/danguero21-ops/danguero21.git` | `e7e65bc` | Earlier ancestor of `slyd-pwa`; identical core stack, **contains duplicated root-level uploaded files**, `.aistudio/` artifacts, **hardcoded live Stripe keys (P0 secret leak)**, and no Firebase Hosting / GitHub Actions config. |
| `Slyd-app` | **Legacy implementation & UI reference** | `https://github.com/danguero21-ops/Slyd-app.git` | `4434504` | React 18 (JSX), Vite 6, Tailwind v3, shadcn/ui + Radix primitives, React Query, Framer Motion, React Leaflet, REST stub client (`src/api/apiClient.js` targeting unimplemented `/api/auth/*`, `/api/entities/*`, `/api/upload`). |

---

## 4. Core Non-Negotiable Constraints

1. **Preserve existing product & data:** Keep existing Firebase Auth accounts, Firestore collections (especially named database `ai-studio-1a120af6-ad01-4eba-8c7a-b0c7c2c16ac2` in project `slyd-6a0a9`), user profiles, chats, reports, and payment history intact or safely migrated with zero data loss.
2. **Reciprocal Ready Now discovery:** Discovery must be strictly mutual — both users must independently satisfy each other's preferences, distance limits, availability status, and safety restrictions (blocks, bans, incognito, verification). **Premium (`Slyd+`) subscriptions must never bypass these eligibility requirements.**
3. **Security before launch:** Critical vulnerabilities — including the leaked live Stripe key in `danguero21`, client-side payment/verification/admin trust, raw card handling (PCI scope), Firestore rule holes, PII/GPS exposure, and MapLibre `innerHTML` XSS — must be resolved before production release.
4. **Honest runtime data:** Remove fabricated fallback distances, fake last-seen timestamps, and synthetic race assignments in production paths.

---

## 5. Key Findings Summary (At a Glance)

- **Foundation choice confirmed:** `slyd-pwa` is the cleanest and most advanced codebase. `danguero21` offers **zero unique production code** worth porting directly (all newer features exist in `slyd-pwa`), though its git history should be preserved privately only after secret rotation/scrubbing.
- **Legacy reference value:** `Slyd-app` contains several valuable **product/UX concepts** missing from `slyd-pwa`: bidirectional block filtering, self-service **Delete Account** UI, `visibility` (`everyone` / `favorites_only` / `nobody`), `show_age` toggle, per-category notification toggles, pull-to-refresh, and structured report reasons (`underage`, `harassment`, etc.).
- **Critical blockers (P0):**
  1. Hardcoded live Stripe secret & publishable keys committed in `danguero21` (must be rotated immediately in Stripe Dashboard).
  2. Firestore rules allow client-side privilege/verification/subscription/social-graph spoofing, expose all user PII + exact coordinates + reference selfies to every signed-in user, and allow unauthenticated deletion of IDs `'1'`–`'5'`.
  3. Backend API routes (`/api/billing/*`, `/api/ai/*`, `/api/maps/*`) have **no authentication**, accept raw card details (PCI-DSS SAQ D scope), return fake `status: "completed"` payments without Stripe confirmation, and have **no Stripe webhook handler**.
  4. SlyD Shield verification fails open on network errors, bypasses checks when no reference photo exists, and mis-checks Gemini confidence/boolean flags.
  5. `OpenStreetMapLibreView.tsx` has a Stored XSS vulnerability via unescaped `innerHTML` in map markers.
  6. Named Firestore database (`ai-studio-1a120af6-ad01-4eba-8c7a-b0c7c2c16ac2`) is missing from `firebase.json`, risking rules deployment to the wrong database `(default)`.
- **Build & test gap:** Zero automated unit/integration/rules/E2E tests exist in any repo. `node_modules` is not installed locally in any repo, so local TypeScript/lint/build verification could not be executed in this analysis-only pass. Note also `MinimalProfileSetup.tsx` imports a non-existent `Role` type from `types.ts`.

---

## 6. Deliverables Created in Phase 0

All assessment documents live at the root of `slyd-pwa` on branch `docs/production-readiness-assessment`:

- `PROJECT_BRIEF.md` (this file)
- `PRODUCT_REQUIREMENTS.md`
- `ARCHITECTURE.md`
- `DECISIONS_NEEDED.md`
- `IMPLEMENTATION_STATUS.md`
- `SECURITY_FINDINGS.md`
- `TEST_RESULTS.md`
- `AGENTS.md`

---

## 7. Next Step

Stop and await review and approvals from the Project Owner and Technical Director (ChatGPT) on `DECISIONS_NEEDED.md` and `SECURITY_FINDINGS.md` before beginning Phase 1 (secret rotation, dependency/tooling setup, security rules + backend auth foundation).
