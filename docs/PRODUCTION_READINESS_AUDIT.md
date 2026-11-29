# NuraCare Production Readiness Audit

**Date:** 2026-11-29  
**Branch:** `feat/production-transformation`  
**Scope:** Full monorepo audit across `apps/web`, `apps/mobile`, `packages/shared`, `supabase/migrations`, `.github/workflows`, and `tests/`.

---

## Executive Summary

NuraCare has a working monorepo foundation (React + Vite web app, Expo + React Native mobile app, Supabase backend, Vercel serverless APIs, and Expo EAS OTA updates), but it is **not production-ready** in its current state due to:
1. **Fake financial balances and simulated transactions** in mobile (`WalletRewardsModal.tsx`, `challengeEngine.ts`) and guest/client-mutated withdrawals in web (`useChallenges.js`).
2. **Unrestricted `SECURITY DEFINER` financial RPCs** in `007_challenge_payment_system.sql` callable by `PUBLIC`/`anon`/`authenticated`.
3. **Legacy payment gateways** (Stripe, Telebirr, CBE Birr selectors) and **insecure subscription endpoints** (`payment.js`, `stripe-webhook.js`, `Subscription.jsx`, `subscription.tsx`).
4. **Weak webhook & settlement logic** in `apps/web/api/payment.js` (non-timing-safe signature check that logs and proceeds on mismatch; non-atomic `runSettlement` loop; anon-key fallback).
5. **Placeholder Supabase credential fallbacks** in `apps/web/src/lib/supabase.js` and `apps/mobile/src/services/supabase/client.ts`.
6. **Product UI emojis & AI-template copy** across 31 web/mobile files instead of `lucide-react` / `lucide-react-native` icons and a unified design system.

---

## Critical Findings

### C1. Hardcoded Fake Wallet Balances, Sample Transactions & `user_me` Identity
- **Affected Files:**
  - `apps/mobile/src/components/community/WalletRewardsModal.tsx` (lines 43–53, 63, 82, 86–123)
  - `apps/mobile/src/services/challenge/challengeEngine.ts` (lines 523–543)
  - `apps/mobile/src/components/community/ActiveChallengeSessionModal.tsx` (lines 73, 161)
- **Root Cause:** `DEFAULT_WALLET` and `challengeEngine.getWallet()` initialize every user with `420.00 ETB` withdrawable balance (`350.00` winnings, `70.00` creator rewards, `100.00` pending) and `WalletRewardsModal` injects 3 fabricated completed transactions (`tx_1`, `tx_2`, `tx_3`) under `userId: 'user_me'`.
- **Risk:** New/unfunded users see fake money in production; violates zero-fake-financial-activity rule and misleads users.
- **Correction:** Remove all hardcoded balances (`420`, `350`, `70`, `100`), sample transactions, and `'user_me'`. Initialize authenticated wallets from Supabase `wallet_accounts` / `wallet_transactions` (defaulting to `0.00 ETB` when no row exists). Guests have no real-money wallet.

### C2. Unrestricted `SECURITY DEFINER` Financial Functions in PostgreSQL
- **Affected Files:**
  - `supabase/migrations/007_challenge_payment_system.sql` (`fn_complete_challenge_entry_payment`, `fn_complete_wallet_deposit`, `fn_pay_challenge_from_wallet`)
- **Root Cause:** Functions use `SECURITY DEFINER` without `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated`. Additionally, `fn_pay_challenge_from_wallet` accepts an arbitrary `p_user_id` parameter.
- **Risk:** Any authenticated or anonymous client can invoke `supabase.rpc('fn_complete_wallet_deposit', ...)` or `supabase.rpc('fn_pay_challenge_from_wallet', { p_user_id: '<victim>' })` directly, bypassing Chapa payment verification and stealing/minting funds.
- **Correction:** Add a new migration (`008_financial_ledger_and_security.sql`) that revokes execution from `PUBLIC`, `anon`, and `authenticated`, grants `EXECUTE` only to `service_role`, binds user-facing actions to `auth.uid()`, and introduces an immutable `financial_ledger` table.

### C3. Chapa Webhook Signature Bypass & Premature Idempotency Recording
- **Affected Files:**
  - `apps/web/api/payment.js` (`handleChapaWebhook`, lines 557–613)
- **Root Cause:**
  1. Uses `computedSignature !== signature` (not timing-safe) and only logs `console.warn` on mismatch without rejecting!
  2. Inserts into `payment_webhook_events` **before** `verifyAndSettleOrder` succeeds; if settlement fails transiently, retries hit `23505` unique violation and return `200 OK` ("Event already processed") without settling.
- **Risk:** Forged webhook requests can trigger verification attempts, and failed settlements are permanently dropped on Chapa retry.
- **Correction:** Enforce `crypto.timingSafeEqual` on raw request body HMAC-SHA256 when `CHAPA_WEBHOOK_SECRET` is set (reject `401` on missing/invalid signature in production), and only mark webhook events `processed` after settlement succeeds.

### C4. Insecure Subscription Checkout & Fake Hardcoded Checkout URLs
- **Affected Files:**
  - `apps/mobile/app/subscription.tsx` (lines 9–18, hardcoded `CHAPA_URL` & `STRIPE_URL`)
  - `apps/web/src/pages/Subscription.jsx` (lines 10–38, trusts client `amount`, `email`, `planName`)
  - `apps/web/api/payment.js` (`handleChapaSubscriptionCheckout`, `handleChapaSubscriptionVerify`, `handleStripeCheckout`)
  - `apps/web/api/stripe-webhook.js` (line 28: `Simulated webhook processed`)
- **Root Cause:** Mobile uses hardcoded dummy URLs; web sends client-controlled `amount` and unauthenticated `email`; `handleChapaSubscriptionVerify` grants `is_premium = true` by email without order/amount verification; `stripe-webhook.js` returns simulated 200 OK.
- **Risk:** Attackers can buy Premium for `1 ETB`, activate another user's email, or use dead/test Stripe links.
- **Correction:** Remove Stripe completely (`stripe-webhook.js`, `stripe` npm dependency, `handleStripeCheckout`, UI buttons). Implement server-authoritative `subscription_checkout` in `payment.js` backed by `challenge_payment_orders` / `subscription_plans` with JWT auth and server-side plan pricing.

### C5. Simulated / Client-Direct Withdrawals & Non-Atomic Prize Settlement
- **Affected Files:**
  - `apps/web/src/hooks/useChallenges.js` (`withdrawFunds`, lines 696–728)
  - `apps/mobile/src/components/community/WalletRewardsModal.tsx` (simulated `Alert.alert` withdrawal)
  - `apps/web/api/payment.js` (`runSettlement`, lines 721–834)
- **Root Cause:**
  - Web `withdrawFunds` attempts direct client-side `wallet_transactions` insert + `wallet_accounts` update as `'completed'`.
  - Mobile `WalletRewardsModal` has no real withdrawal API.
  - `runSettlement` loops in JS without DB row locking or idempotency guard on `challenge.status === 'completed'`, and its refund path (`upsert({ user_id, withdrawable_balance: m.stake_amount })`) overwrites existing balances instead of incrementing. Also `adminKey !== (env1 || env2)` evaluates `undefined !== undefined` → `false` if secrets are unset!
- **Risk:** Double-payouts, lost balances on refund, unauthorized settlement if admin secret env var is missing, and fake "completed" withdrawals with no bank/Chapa transfer.
- **Correction:** Move prize settlement into an atomic, idempotent PostgreSQL function (`fn_settle_challenge`) called only after strict non-empty `NURACARE_ADMIN_SECRET` verification. Implement real `payout_requests` state machine + Chapa Transfers API (`/v1/transfers`) gated by explicit merchant transfer capability flag (`CHAPA_TRANSFERS_ENABLED=true`).

---

## High Findings

### H1. Legacy Payment Providers Still Exposed (Telebirr, CBE Birr, Stripe)
- **Affected Files:** `apps/web/src/components/community/ChallengesSection.jsx`, `apps/mobile/src/components/community/WalletRewardsModal.tsx`, `apps/web/src/pages/Subscription.jsx`, `apps/mobile/app/subscription.tsx`, `apps/web/api/payment.js`, `apps/web/api/stripe-webhook.js`, `apps/web/vercel.json`, `apps/web/package.json`.
- **Correction:** Remove all Telebirr, CBE Birr, and Stripe selectors/handlers/routes/dependencies. Use Chapa as the sole external payment gateway.

### H2. Supabase Anon-Key Fallback in Backend & Placeholder Credentials in Clients
- **Affected Files:**
  - `apps/web/api/payment.js` (line 8: falls back to `VITE_SUPABASE_ANON_KEY`)
  - `apps/web/src/lib/supabase.js` (falls back to `'https://placeholder.supabase.co'`)
  - `apps/mobile/src/services/supabase/client.ts` (falls back to `'https://placeholder.supabase.co'`)
- **Correction:** Require `SUPABASE_SERVICE_ROLE_KEY` in `payment.js` (throw/500 if missing); remove silent placeholder fallbacks in production client builds (warn/throw clearly when env vars are missing).

### H3. CORS Wildcard & Missing Request Validation on Payment/Health APIs
- **Affected Files:** `apps/web/api/payment.js` (`Access-Control-Allow-Origin: *`), `apps/web/api/*.js`
- **Correction:** Restrict browser CORS origins to NuraCare domains (`nuracare.pro.et`, `nuracare.vercel.app`, `localhost` in dev) while still supporting native mobile `Authorization: Bearer` requests without Origin. Add strict amount bounds and input validation.

### H4. Fake Simulation Features in Production UI
- **Affected Files:**
  - `apps/web/src/pages/Lifestyle.jsx` (`alert('Watch simulated! Sets loaded.')`)
  - `apps/mobile/app/delete-account.tsx` (`// Simulated cloud purge + local clean`)
  - `apps/mobile/src/services/challenge/challengeEngine.ts` (fallback mock leaderboard participants `Michael T.` / `p_you` in production)
- **Correction:** Implement real account deletion via authenticated backend endpoint; remove simulated watch alert and mock leaderboard fallbacks in production.

---

## Medium Findings

### M1. Decorative Unicode Emojis Across Product UI (31 Files)
- **Affected Files:** 13 files in `apps/web/src`, 15 files in `apps/mobile/src`, 3 files in `apps/mobile/app`.
- **Correction:** Replace all product-owned UI emojis with consistent `lucide-react` (web) and `lucide-react-native` (mobile) icons. Preserve user-generated content emojis.

### M2. Generic AI-Template Marketing Copy & Design Polish
- **Affected Files:** `apps/web/src/styles/index.css`, `apps/web/src/pages/Home.jsx`, `apps/web/src/pages/Subscription.jsx`, `apps/mobile/app/subscription.tsx`, `apps/mobile/app/(auth)/onboarding/*`.
- **Correction:** Establish a unified refined wellness design system (deep forest green `#14532D` / `#166534`, muted emerald `#15803D`, warm neutral surfaces, crisp borders, restrained motion respecting `prefers-reduced-motion`) and rewrite generic AI copy.

### M3. Missing Automated Tests for Chapa Webhook, Security, & Wallet Ledger
- **Affected Files:** `tests/challenge_payment_system.test.mjs`, `tests/audit_verification.test.mjs`
- **Correction:** Expand test suite to cover webhook HMAC verification, amount/currency mismatch rejection, idempotency, unauthorized RPC protection, withdrawal state machine, and Chapa-only enforcement.

---

## Low Findings

### L1. Outdated Documentation & Root Clutter
- **Affected Files:** `README.md` (references old hackathon repo & localStorage-only architecture), `docs/PRODUCTION_*.md` missing.
- **Correction:** Produce all 7 required production deliverables in `docs/` (`PRODUCT_DESIGN_SYSTEM.md`, `PRODUCTION_READINESS_AUDIT.md`, `FINANCIAL_SYSTEM.md`, `CHAPA_INTEGRATION.md`, `SECURITY_AUDIT.md`, `PRODUCTION_TEST_REPORT.md`, `PRODUCTION_DEPLOYMENT.md`).
