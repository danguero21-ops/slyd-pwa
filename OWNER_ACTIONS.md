# SLYD — Project Owner Actions Required (Daniel)

**Date:** 2026-12-24  
**Purpose:** Concise checklist of every external action, credential step, and product approval Daniel must complete before Phase 1 implementation can begin. The implementation agent cannot perform these steps (they require owner accounts, billing authority, or product/legal judgment).

---

## A. Immediate Security Actions (Do Today — Independent of Coding)

- [ ] **1. Rotate exposed Stripe live keys (`SEC-001` / `DEC-016`)**
  - Log into Stripe Dashboard → Developers → API keys.
  - Roll/revoke the live secret key exposed in `danguero21` (`api/_billing-shared.ts`, `server.ts`). *(Roll with immediate expiry if nothing legitimate depends on it, or shortest safe window while updating any live deployment.)*
  - Also review whether the live publishable key needs rotation (secret key is the urgent risk).
- [ ] **2. Audit Stripe account activity**
  - Review **Logs**, **Events**, **Payments**, **Refunds**, **Customers**, **Subscriptions**, and **Payouts** for unexpected API calls or changes since commit `57bc84a` in `danguero21`.
  - Confirm whether any unknown bank accounts, webhooks, or team members were added.
- [ ] **3. Protect and archive `danguero21` repository**
  - Open `https://github.com/danguero21-ops/danguero21` settings:
    - Confirm visibility is **Private** (if it was Public, treat the key as compromised immediately).
    - Archive it (read-only) once any needed references are saved.
    - Enable **GitHub Secret Scanning** and **Push Protection** on `slyd-pwa` (and org/account if available).
  - Decide whether to approve rewriting `danguero21` git history (`git filter-repo`) to remove commits `bd95100` and `57bc84a`.
- [ ] **4. Check other API keys & set spending caps**
  - In Google AI Studio / GCP Console (`GEMINI_API_KEY`, `GOOGLE_MAPS_API_KEY`), confirm whether keys were ever committed/shared, add HTTP/API restrictions, and configure **budget alerts** (protects against abuse while `SEC-004` remains open).
- [ ] **5. Verify current production database rules (`SEC-006` / `SEC-007`)**
  - In Firebase Console (`slyd-6a0a9`), check which Firestore database holds live data (`ai-studio-1a120af6-ad01-4eba-8c7a-b0c7c2c16ac2` vs `(default)`) and confirm whether the current rules match `slyd-pwa/firestore.rules`.
  - **Record basic read-only counts (`DEC-017`):** approx. user docs, test/fake docs, active chats, whether any suspicious `isPremium: true` or `payments` records exist. Do **not** edit prod data yet.

---

## B. External Service Setup (Required Before Phase 1 Execution)

- [ ] **1. Firebase Staging Project (`DEC-015`)**
  - Create a dedicated staging project (e.g., `slyd-staging`).
  - Enable **Firebase Auth** (Email/Password + any planned providers).
  - Create **Cloud Firestore** (confirm whether matching named DB ID or `(default)`).
  - Enable **Firebase Cloud Storage** (`DEC-006`) — requires **Blaze (pay-as-you-go)** billing plan.
  - Confirm `slyd-6a0a9` billing plan (Blaze required for Cloud Storage / Cloud Functions / backups).
  - Generate a **staging-only** service account credential (or Workload Identity/OIDC) and store **only** in staging host env vars (never commit or paste into chat).
- [ ] **2. Hosting / Backend Environment Setup (`DEC-001`)**
  - **If Vercel (Option A):** Confirm Vercel project linked to `slyd-pwa`, configure **Preview/Staging** env vars separately from **Production** env vars (Firebase web config, `FIREBASE_SERVICE_ACCOUNT_JSON`, Stripe Test keys, `GEMINI_API_KEY`, `GOOGLE_MAPS_API_KEY`, `ALLOWED_ORIGINS`).
  - **If Firebase / GCP (Option B):** Enable Cloud Functions / Cloud Run + Secret Manager in both staging and prod projects.
- [ ] **3. Stripe Test Mode & Billing Config (`DEC-013`)**
  - Enable **Test Mode** in Stripe Dashboard and create Slyd+ Products/Prices matching approved pricing (`DEC-013`).
  - Configure **Customer Portal** (plan change, cancellation, payment method updates).
  - Prepare to register a staging webhook endpoint (`POST /api/webhooks/stripe`) and add `STRIPE_WEBHOOK_SECRET` to staging env vars. *(Later mirror in Live Mode after Phase 1 sign-off.)*
- [ ] **4. GitHub Branch Protection & CI Secrets**
  - Enable branch protection on `main` in `slyd-pwa` (require PR + passing CI checks, block force pushes).
  - Add any needed staging CI secrets to GitHub Actions (only after `DEC-001` & `DEC-015` are finalized).
- [ ] **5. Canonical Domain & Support Emails (`DEC-019`)**
  - Confirm canonical production domain (`slyd.app` vs `slyd.online`), DNS ownership, and monitored `support@` and `privacy@` mailboxes.
- [ ] **6. Legal / Policy Sign-Off (Before Public Launch)**
  - Have legal counsel review updated `privacy.html` / `terms.html` for biometric verification disclosures (BIPA/CCPA/GDPR), account deletion flow, admin chat moderation access (`DEC-012`), and Stripe refund/cancellation terms.

---

## C. Product Decisions Requiring Owner Sign-Off

Full options & recommendations live in [DECISIONS_NEEDED.md](./DECISIONS_NEEDED.md). Summary grouped by urgency:

### Must Approve Before Starting Phase 1
- **`DEC-016`** — Stripe key rotation & `danguero21` private/archive + optional history rewrite.
- **`DEC-001`** — Single production hosting & backend runtime (Vercel Functions vs Firebase Functions/Cloud Run).
- **`DEC-015`** — Firebase staging project creation & named DB target decision.
- **`DEC-006`** — Confirm Firebase Cloud Storage for public/private photos & selfies (vs base64 in Firestore).
- **`DEC-018`** — Authorized admin account emails/UIDs + MFA policy (replaces hardcoded `danguero21@gmail.com`).
- **`DEC-013`** — Final Slyd+ pricing SKUs & free-tier limits (`slyd-pwa` vs `Slyd-app` prices currently conflict).
- **`DEC-019`** — Canonical domain & support/privacy email addresses.

### Needed During Phase 1 (Before Specific Sub-Tasks)
- **`DEC-002`** — Email verification gate timing (strict before discovery/chat vs before checkout).
- **`DEC-003`** — SlyD Shield™ re-verification cadence & grace window for existing users.
- **`DEC-004`** — Keep Gemini fail-closed as interim stopgap vs procure dedicated liveness/KYC vendor now.
- **`DEC-011`** — Remove `/api/ai/chat` simulated user roleplay from real user chats.
- **`DEC-012`** — Admin access to private chats (reported threads + audit log vs full access).
- **`DEC-017`** — Read-only production Firestore inventory counts.

### Can Wait Until Phase 2 (Discovery & Polish)
- **`DEC-005`** — Canonical profile taxonomy (`Role` enum).
- **`DEC-007`** — Incognito mode behavior with reciprocal discovery.
- **`DEC-008`** — "Not Interested" effect (one-way vs mutual exclusion).
- **`DEC-009`** — Global Roam / Teleport compatibility with reciprocal discovery.
- **`DEC-010`** — Slyd+ first-message rule within eligible reciprocal pool.
- **`DEC-014`** — Commercial production map tile provider.

---

## D. Estimated Third-Party Costs (Staging / Early Launch)

> [!NOTE]
> **Cost Label Key:**
> - **Confirmed (pricing model):** Standard published vendor fee/plan structure (verify exact current rates in each vendor's billing dashboard before committing).
> - **Estimate:** Projected low-scale monthly spend for **staging + early launch (~500–2,000 MAU)** — actual costs scale with traffic, media volume, verification volume, and map loads.

| Service | Pricing Model *(Confirmed Structure)* | Est. Staging / Dev | Est. Early Launch (500–2k MAU) | Notes / Cost Drivers |
|---|---|---|---|---|
| **Firebase (Auth, Firestore, Storage)** | Spark (free, limited — **no Cloud Storage**) vs **Blaze** (pay-as-you-go with free monthly quotas) | **\$0–\$5/mo** *(Estimate)* | **\$10–\$50/mo** *(Estimate)* | Fixing listener leak (`SEC-019`) & moving base64 photos out of Firestore dramatically reduces Firestore read/egress costs. Automated backups add small storage cost. |
| **Vercel** *(if `DEC-001` Option A)* | Hobby (free, non-commercial/limited) vs **Pro** (\$20/seat/mo standard published rate) | **\$0** (Hobby) or **\$20/mo** (Pro) | **\$20+/mo** *(Confirmed base seat rate + overages)* | Commercial SaaS apps generally require Pro. Bandwidth & function duration drive overages. |
| **Stripe** | Pay-per-transaction (no fixed monthly base for standard Checkout; typical US card rate ~2.9% + \$0.30/tx, plus Billing % if applicable — **verify in Dashboard**) | **\$0** (Test Mode) | **Variable (% of revenue)** | Stripe Billing / Tax add small % fees on recurring subscriptions if enabled. |
| **Google Gemini API** *(interim AI Shield & icebreakers)* | Pay-per-token / free tier limited | **\$0–\$5/mo** *(Estimate)* | **\$5–\$30/mo** *(Estimate)* | Scales with daily signups/re-verifications (`DEC-003`) and icebreaker usage. |
| **Dedicated Liveness / KYC Vendor** *(only if `DEC-004` Option B)* | Per-verification check or monthly minimum (varies widely by vendor) | **\$0** (sandbox) | **\$50–\$500+/mo** *(Estimate — quote required)* | Examples: AWS Rekognition Face Liveness, Persona, Veriff, Onfido. Strongly evaluate quotes before launch. |
| **Google Places API** *(optional venue search)* | Pay-per-request with monthly free credit/tier | **\$0–\$5/mo** *(Estimate)* | **\$0–\$30/mo** *(Estimate)* | Set hard daily quota caps; disable if unused. |
| **Map Tiles** *(if `DEC-014` commercial provider)* | Free tiers available for low traffic; paid tiers above threshold | **\$0** | **\$0–\$50/mo** *(Estimate)* | MapTiler / Stadia / Carto / Mapbox — avoid relying on public OSM tile servers for production scale. |
| **Domain & Email** | Annual domain + transactional email mailbox | **~\$1–\$10/mo** *(Estimate)* | **~\$1–\$15/mo** *(Estimate)* | Confirm existing ownership for `slyd.app` / `slyd.online`. |
| **Legal Review** *(privacy/biometric/BIPA/terms)* | One-time flat/hourly fee | N/A | **Vendor quote required** *(Estimate: varies widely)* | Recommended before opening public registration in regulated states/jurisdictions. |

**Bottom-line estimate (excluding legal & dedicated KYC vendor):** roughly **\$20–\$150/month** during staging and early launch *(Estimate — verify current vendor pricing in dashboards)*.
