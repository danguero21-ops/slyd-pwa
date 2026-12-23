# AGENTS.md — Operating Guide for AI Implementation Agents

This file defines mandatory rules, workflow boundaries, and repository conventions for agents working on SLYD.

---

## 1. Project Governance

- **Project Owner (final decision-maker):** Daniel
- **Technical Director (architecture, security, PRD authority):** ChatGPT
- **Implementation Agent:** Antigravity (autonomous execution within approved scope)

Do **not** make major product, pricing, legal, vendor, database-schema, or architecture decisions without explicit approval recorded in `DECISIONS_NEEDED.md`.

---

## 2. Repository Roles

- **`slyd-pwa` (PRIMARY — active development):** All new code, tests, docs, and PRs go here.
- **`danguero21` (SECONDARY — read-only ancestor):** Do NOT edit or deploy. Contains a leaked live Stripe secret key (flagged in `SECURITY_FINDINGS.md` / `DECISIONS_NEEDED.md`) — **never copy keys or code verbatim** from this repo into `slyd-pwa`.
- **`Slyd-app` (LEGACY — read-only UI/feature reference):** Do NOT edit. Reference only for UX/safety patterns (bidirectional blocks, Delete Account dialog, report reason enums, visibility/notification toggles).

---

## 3. Hard Safety & Git Rules

1. **Never commit to `main`**, never force-push, never merge, never deploy to production, and never modify production Firebase/Stripe resources without explicit owner approval.
2. Always work on a dedicated feature branch (e.g., `feat/<topic>`, `fix/<topic>`, `docs/<topic>`).
3. **Never commit secrets**, service accounts, `.env` files, or real credit card/user data. Redact secrets if referencing incidents.
4. **Never write to production Firestore (`slyd-6a0a9` / `ai-studio-1a120af6-ad01-4eba-8c7a-b0c7c2c16ac2`)** during development or testing. Always use Firebase Emulator or an approved staging project.
5. **Preserve existing data:** Every schema migration must be backed up, idempotent, reversible, and tested on staging before touching production.

---

## 4. Non-Negotiable Product & Security Invariants

1. **Reciprocal Ready Now Discovery:** A user A may discover user B **if and only if** both satisfy each other's preferences, distance limits, active Ready Now status, and safety restrictions (blocks, bans, incognito, verification). **Premium (`Slyd+`) must never bypass eligibility requirements.**
2. **Server-side trust boundary:** Verification state (`isVerified`, `isShieldVerified`), admin roles (Custom Claims), subscription entitlements (`isPremium`, `subscription`), blocks, social graph edges, and discovery eligibility must be enforced server-side. Never trust client writes for security-sensitive fields.
3. **Fail closed:** Errors in auth, biometric verification, payments, webhooks, or authorization must deny access — never silently succeed.
4. **No raw card handling:** Never collect PAN/expiry/CVC in custom inputs; use Stripe Hosted Checkout or Stripe Elements exclusively.
5. **No raw GPS / PII leakage:** Never expose exact coordinates, emails, verification selfies, private vault URLs, or private notes to other clients.
6. **No XSS sinks:** Never interpolate user-controlled values into `innerHTML` or `dangerouslySetInnerHTML`.
7. **No fabricated user data:** Never invent fake distances, last-seen timestamps, or race values in production paths.

---

## 5. Required Documentation & Review Workflow

Keep these living documents in `slyd-pwa` updated as approved work progresses:
- `PROJECT_BRIEF.md` — scope & status summary
- `PRODUCT_REQUIREMENTS.md` — authoritative PRD
- `ARCHITECTURE.md` — system design, data model, env vars
- `DECISIONS_NEEDED.md` — open & resolved decisions (record approval date + decision)
- `IMPLEMENTATION_STATUS.md` — feature status tracker
- `SECURITY_FINDINGS.md` — vulnerabilities & remediation status
- `TEST_RESULTS.md` — verification results from each phase

Before finishing any implementation PR/phase:
1. Run typecheck (`tsc --noEmit`), lint, unit tests, Firestore rules tests, and production build.
2. Record exact command outputs in `TEST_RESULTS.md`.
3. Summarize changes, risks, and open questions cleanly — then stop for review if at a decision gate.

---

## 6. Environment Notes

- Local OS: Windows (PowerShell 5.1 — use `;` instead of `&&`, no POSIX flags).
- Target CI Node version: Node 22 (note local machine currently has Node 24; confirm `.nvmrc`).
- Always check `firebase.json` specifies the correct named Firestore database before running any emulator or deploy command.
