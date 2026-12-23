# SLYD — Product Requirements Document (PRD)

**Status:** Draft for Review (Pending Owner & Technical Director Approval)  
**Primary Foundation:** `slyd-pwa`  
**Secondary Reference:** `Slyd-app` (UX/safety features), `danguero21` (historical parity check)

---

## 1. Product Vision & Principles

SLYD is an 18+ real-time social connection PWA focused on authenticity, immediate intent, safety, and privacy.

1. **Real people only:** Verified via SlyD Shield™ before entering live discovery or messaging.
2. **Real-time intent integrity:** Discovery reflects genuinely available users, not stale profiles.
3. **Mutual eligibility first:** Every match/discovery surface obeys strict **reciprocal eligibility** — neither user sees or initiates discovery against someone who does not also qualify for them.
4. **Safety & privacy by default:** Exact GPS coordinates, email addresses, private photos, verification selfies, and internal moderation flags are never exposed to other users.
5. **Fair monetization:** Slyd+ enhances convenience, privacy, and reach **within** the pool of mutually eligible users. **Paid tiers must never bypass discovery eligibility, availability, preferences, distance limits, or safety restrictions.**

---

## 2. Core Functional Requirements

### 2.1 Authentication & Account Lifecycle
- **FR-AUTH-01 (Sign up / Login / Password Reset):** Email/password auth via Firebase Auth. Must validate email verification policy (see Decision `DEC-002`).
- **FR-AUTH-02 (Age 18+ Gate):** Enforce age ≥ 18 at signup, profile edit, and server validation.
- **FR-AUTH-03 (Cancellation Flow):** Preserve `slyd-pwa`'s onboarding/verification cancel flow (signs out and returns cleanly to splash/landing).
- **FR-AUTH-04 (Self-Service Account Deletion):** Required to fulfill promises already published in `public/privacy.html` and `public/terms.html` (UX pattern referenced from `Slyd-app/src/pages/Settings.jsx`). Must delete/anonymize Auth user, profile, private media, chats/messages per retention policy, and cancel active Stripe subscriptions.
- **FR-AUTH-05 (Suspended / Disabled Accounts):** Disabled accounts (`isDisabled === true`) must be blocked at both API/Firestore rules and UI layers with an appeal contact.
- **FR-AUTH-06 (Admin Access):** Admin privileges must be granted strictly via server-managed Firebase Custom Claims (not hardcoded email strings in client code or security rules).

### 2.2 SlyD Shield™ Verification
- **FR-SHIELD-01 (Mandatory Onboarding Check):** New non-exempt users must pass SlyD Shield™ biometric liveness/likeness verification before appearing in discovery or sending messages.
- **FR-SHIELD-02 (Server-Enforced State):** `isShieldVerified`, `isVerified`, `shieldVerifiedAt`, `lastVerifiedAt`, and verification attempt counters must be written **only by a trusted server** after successful verification — never directly by client Firestore writes.
- **FR-SHIELD-03 (Fail-Closed Behavior):** Network failures, AI errors, malformed AI responses, or missing reference photos must **never** auto-verify a user.
- **FR-SHIELD-04 (Daily Re-Verification Policy):** Re-enable or formally configure the 24-hour verification cadence and 1-attempt-per-day cooldown (`DEC-003`).
- **FR-SHIELD-05 (Biometric Data Privacy & Legal Compliance):** Verification selfies must **never** be stored on public `users/{uid}` documents or exposed to other users. Update privacy disclosures to accurately state how images are processed via AI/third-party providers (BIPA/GDPR/CCPA compliance — see `DEC-004`).

### 2.3 Profile Setup & Media Management
- **FR-PROF-01 (Minimal Profile Setup):** Preserve fast <60-second setup (`MinimalProfileSetup.tsx`) with display name, age (18+), role (harmonized enum — see `DEC-005`), height, weight, and short bio.
- **FR-PROF-02 (Rich Profile Editing):** Preserve full profile editing (`ProfileEdit.tsx`): bio, physical stats, role, race/ethnicity, relationship status, tribes, interests, looking-for tags, host/travel status.
- **FR-PROF-03 (Public & Private Photo Vault):** Store photos in Cloud Storage (not base64 strings inside Firestore documents — see `DEC-006`). Enforce server/storage-level access control on private vault photos so only the owner and explicitly authorized recipients (`unlockedPrivateUsers`) can access signed URLs.
- **FR-PROF-04 (No Fabricated Attributes):** Missing `race`, `distance`, or `lastSeen` values must display honest empty/unknown states ("Not specified", "Location unavailable", etc.) rather than deterministic fake values.
- **FR-PROF-05 (Privacy Visibility Toggles):** Preserve `showOnlineStatus`, `showDistance`, `isIncognito`, `readReceipts`, `screenshotProtection`. Consider adopting `Slyd-app`'s `showAge` toggle and `visibility` enum (`everyone` | `favorites_only` | `nobody`).

### 2.4 Session Intent Gatekeeper & Host/Travel Status
- **FR-INTENT-01 (Session Check-In):** On each session start, users choose **Ready Now (`right_now` / `NOW`)** or **Looking for Later (`later` / `LATER`)**.
- **FR-INTENT-02 (True Server-Side Enforcement of `LATER` Mode):** Selecting `LATER` must hide the user from other users' live discovery **and** stop the client from subscribing to or receiving live discovery data (not merely overlaying a UI lock screen).
- **FR-INTENT-03 (Floating Host / Travel Toggles):** Preserve `FloatingStatusToggles.tsx` for real-time toggling of `isHosting` and `isTraveling` (Host, Travel, Both, Ask).
- **FR-INTENT-04 (Honest Presence Heartbeat):** Presence expires automatically via server-verified heartbeat TTL; remove client ability to mark *other* users offline.

### 2.5 Reciprocal Ready Now Discovery *(CORE REQUIREMENT)*

> **CRITICAL PRODUCT INVARIANT:** Discovery between User A and User B is **strictly reciprocal (bidirectional)**. User A may discover User B **if and only if** User B is simultaneously eligible to discover User A. **No subscription tier (`Slyd+`, boosts, teleport, or paid feature) may ever bypass any eligibility condition below.**

For any pair `(A, B)` with `A.id != B.id`, discovery eligibility `canDiscover(A, B)` is `true` **if and only if ALL** of the following hold:

1. **Account & Safety Restrictions (Bidirectional):**
   - Neither `A` nor `B` is disabled (`isDisabled == false`), suspended, or soft-deleted.
   - Neither `A` nor `B` is hidden from discovery (`hiddenFromGrid == false`, `visibility != 'nobody'`, and if `visibility == 'favorites_only'`, each viewer is authorized).
   - Neither `A` nor `B` is in `isIncognito` / `stealth_mode` (pending `DEC-007` on incognito messaging rules).
   - **No block in either direction:** `B` is NOT in `A.blockedUsers` **AND** `A` is NOT in `B.blockedUsers` (and equivalent block edge collection check).
   - Both `A` and `B` satisfy active SlyD Shield verification requirements (unless explicitly server-exempt).
   - Neither user has marked the other as `notInterested` (if Not Interested excludes from discovery — see `DEC-008`).

2. **Availability Status (Both Users Ready Now):**
   - Both `A` and `B` have an active, non-expired `right_now` / `NOW` availability session (`availabilityMode == 'right_now'` and heartbeat within TTL).
   - Neither user is in `LATER` mode.
   - Users outside the `Ready Now` pool must not appear in live Ready Now grid or map views.

3. **Distance Limits (Mutual):**
   - Both `A` and `B` have valid location coordinates (server-evaluated; raw coordinates never sent to clients).
   - Computed distance `d(A, B)` satisfies **BOTH**:
     - `d(A, B) <= A.discoveryPreferences.maxDistance` **AND**
     - `d(A, B) <= B.discoveryPreferences.maxDistance`
   - *Note:* Distance limits must be explicitly added to user preferences and `FilterDrawer` (currently missing in `slyd-pwa`!).
   - *Note on Global Roam / Teleport:* See `DEC-009` — must decide whether Teleport sets a disclosed search anchor while still respecting mutual distance/eligibility, or is removed/restricted so it cannot spoof proximity.

4. **Reciprocal Preferences (Mutual Satisfaction):**
   - `B`'s profile attributes satisfy **all active eligibility preferences set by `A`** (e.g., age range `[A.minAge, A.maxAge]`, roles, looking-for intent, host/travel compatibility, relationship status, race/ethnicity, height range, interests, verified-only, online-only, has-photos-only).
   - **AND** `A`'s profile attributes satisfy **all active eligibility preferences set by `B`** (e.g., age range `[B.minAge, B.maxAge]`, roles, looking-for intent, host/travel compatibility, relationship status, race/ethnicity, height range, interests, verified-only, online-only, has-photos-only).
   - *Missing attribute handling:* Decide explicit behavior when a user leaves an optional field blank (e.g., height) — blank attributes must **not** silently break discovery as `parseHeight() === 0` currently does in `slyd-pwa`.

5. **Non-Bypass Guarantee for Premium (`Slyd+`):**
   - Premium users **must NOT** appear to users whose age, role, intent, distance, availability, or safety rules exclude them.
   - Premium users **must NOT** view users who excluded them via preferences, distance, `LATER` mode, or blocks.
   - Premium **filters** (if kept monetized) narrow a user's *own* reciprocal criteria — they must never override another user's restrictions or safety boundaries.
   - Direct messaging bypass for Slyd+ (currently in `App.tsx` line 1054) must be explicitly approved or aligned with reciprocal eligibility (`DEC-010`).

6. **Server-Side Enforcement:**
   - Reciprocal discovery queries **must be computed server-side** (Cloud Functions / API backend) and return **only** sanitized public card projections with coarse/bucketed distances.
   - Clients must never download all 600 raw user documents and filter locally.

### 2.6 Location Privacy & Map Discovery
- **FR-LOC-01 (No Raw GPS Exposure):** Exact `lat`/`lng` must live in a private server-only collection (e.g., `user_locations/{uid}` or private subcollection) unreadable by other users.
- **FR-LOC-02 (Server-Side Fuzzing & Bucketed Distance):** Other users receive only coarse area coordinates (or geohash cell / ~500m–1km jittered zone with trilateration mitigation) and rounded distance strings.
- **FR-LOC-03 (Map Security):** Map markers must render via safe DOM APIs (no `innerHTML` with user-controlled strings) and pinned/bundled assets (no unverified unpkg CDN scripts).
- **FR-LOC-04 (On-Demand Meetup Location Sharing):** Preserve `slyd-pwa`'s explicit confirmation modal in `ChatRoom.tsx` before sending a meetup coordinate pin inside a 1:1 chat. Remove fallback to another user's coordinates when GPS fails (show an explicit error instead!).

### 2.7 Messaging, Matches & Interest
- **FR-MSG-01 (Interest & Mutual Match):** Preserve "I'm Interested" / "Not Interested" / Super Like / Favorites and Inbox sections (Mutual Matches, Incoming Interest, Active Chats).
- **FR-MSG-02 (Chat Eligibility & Block Enforcement):** Server/rules must reject creating chats or sending messages if either participant blocked the other, is suspended, or does not satisfy messaging eligibility (`DEC-010`).
- **FR-MSG-03 (Real-Time Messaging & Media):** Support text messages, photo attachments (via Cloud Storage), expiring view-once photos (with honest UX copy regarding screenshot limits), saved quick phrases, and on-demand location pins.
- **FR-MSG-04 (Message Integrity):** Senders may not edit others' messages or forge `senderId`/`timestamp`. Unsend/delete must verify ownership and update chat `lastMessage` consistently.
- **FR-MSG-05 (Remove Simulated AI Replies from Real Chats):** Audit/restrict `/api/ai/chat` so AI-simulated responses never impersonate real human users (`DEC-011`). AI icebreakers (`/api/ai/icebreakers`) may remain as an optional helper with auth + rate limits.

### 2.8 Safety, Moderation & Admin Operations
- **FR-SAFE-01 (Block & Report):** Preserve in-app block + report flows from `ProfilePanel.tsx` and `ChatRoom.tsx`. Adopt `Slyd-app`'s structured reason taxonomy (`spam`, `inappropriate`, `harassment`, `fake_profile`, `underage`, `other`) plus `dismissed` status.
- **FR-SAFE-02 (Admin Console):** Preserve user search, status filtering, suspension/unsuspension with reason, feature locks (`messagingDisabled`, `mediaDisabled`, `hiddenFromGrid`), verification cooldown reset, report review queue, and global system settings.
- **FR-SAFE-03 (Admin Audit & Privacy):** Admin actions must be logged in an immutable `audit_logs` collection and executed via authenticated server endpoints (not unchecked client writes). Direct admin reading of all private chats requires explicit policy/legal decision (`DEC-012`).
- **FR-SAFE-04 (Remove Synthetic Admin User Creation):** Remove or gate behind dev-only flags the `AdminDashboard` feature that inserts fake Firestore user documents with Dicebear avatars and random LA coordinates.

### 2.9 Billing & Slyd+ Subscriptions (Stripe)
- **FR-BILL-01 (Official Stripe Checkout Only):** Use **Stripe Hosted Checkout** (and/or Stripe Elements/Payment Element). **Never** collect, transmit, or log raw card numbers, expiration dates, or CVC codes in application code or `/api/billing/checkout`.
- **FR-BILL-02 (Webhook-Driven Fulfillment):** Provision, renew, downgrade, and expire `Slyd+` entitlements **solely** via signature-verified Stripe webhooks (`checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`) writing to Firestore via Firebase Admin SDK.
- **FR-BILL-03 (Stripe Customer Portal):** Provide a self-service billing portal link so subscribers can cancel, update cards, or view invoices (fulfilling `terms.html` promise).
- **FR-BILL-04 (Unified Pricing & Tier Definition):** Confirm authoritative pricing and plan list (`slyd-pwa` $9.99/wk, $19.99/mo, $49.99/3mo, $99.99/yr vs. legacy `Slyd-app` $9.99/mo, $23.99/3mo, $59.99/yr — see `DEC-013`).
- **FR-BILL-05 (No Free-to-Paid Eligibility Bypass):** Confirm final Slyd+ feature matrix (see `DEC-010` and `DEC-013`) ensuring every paid feature complies with Section 2.5.

---

## 3. Non-Functional Requirements

- **Security:** OWASP ASVS Level 2 baseline for auth, authorization, input validation, API security, secret management, and CSP/security headers.
- **Privacy:** GDPR/CCPA data minimization, explicit consent for geolocation/biometrics, working account deletion, zero PII leakage in discovery responses.
- **Performance & Cost:** Eliminate full-collection `limit(600)` listeners and chat listener leaks; paginate discovery feeds; target low Firestore read/write amplification.
- **Reliability:** Graceful offline/degraded states without silently disabling Firestore networking permanently on transient errors.
- **Observability:** Structured server logging (redacting PII/tokens/images), error tracking, Stripe webhook audit trail, and CI checks (typecheck, lint, security-rules tests, build).
- **Accessibility & UX:** Mobile-first PWA (`100dvh`, safe-area insets), keyboard/ARIA compliance on modals and toggles, clear error states.

---

## 4. Explicit Out-of-Scope (Until Approved)

- Native iOS/Android App Store wrappers (Capacitor/React Native).
- Multi-language (i18n) localization beyond English.
- Group chats, video/audio calling, or third-party ad networks.
- Migrating off Firebase/GCP to a SQL backend (unless selected in `DEC-001`).
