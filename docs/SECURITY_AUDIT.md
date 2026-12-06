# NuraCare Security Audit & Verification Report

## 1. Threat Model & Resolved Vulnerabilities

| Area | Prior Risk | Implemented Mitigation | Verified Location |
|---|---|---|---|
| **Database Financial RPCs** | `SECURITY DEFINER` RPCs in `007` lacked `REVOKE ALL`, allowing authenticated/anon direct calls; `fn_pay_challenge_from_wallet` accepted arbitrary `p_user_id`. | Migration `008` revokes execution from `PUBLIC, anon, authenticated` and restricts to `service_role`; `fn_award_challenge_xp` derives identity strictly from `auth.uid()`. | `supabase/migrations/008_financial_ledger_and_security.sql` |
| **Ledger Tampering & Accounting** | Missing append-only audit log; Chapa `stake_entry` logged positive amount. | `financial_ledger` blocks `UPDATE`/`DELETE` via trigger; Chapa stake debit uses `-v_order.amount`; `fn_reverse_completed_order` atomically unwinds chargebacks/refunds. | `supabase/migrations/008_financial_ledger_and_security.sql` |
| **Payment API Bypass & Open Redirects** | Client-supplied `returnUrl` forwarded unvalidated; `checkRateLimit` defined but uncalled; live keys lacked explicit approval check. | `sanitizeReturnUrl` restricts redirects to allowlisted origins & mobile schemes; per-action `checkRateLimit` enforced in `handler`; `checkComplianceGate` gates live keys; `subscription_plans` priced server-side. | `apps/web/api/payment.js` |
| **Webhook Forgery & Dropped Retries** | Non-timing-safe comparison; failed settlements permanently ignored on retry. | `timingSafeEqualHex` on HMAC-SHA256 signatures; `payment_webhook_events.status` tracks `received` / `processed` / `failed`. | `apps/web/api/payment.js` |
| **Admin & Cron Auth** | Optional/empty secret checks risked bypass when env vars unset. | Mandatory non-empty timing-safe secret comparison in `/api/admin`, `/api/payment` settlement, and `/api/cron-sync`. | `apps/web/api/admin.js`, `apps/web/api/payment.js`, `apps/web/api/cron-sync.js` |
| **Account Erasure & PHI Redaction** | Mobile delete screen had simulated deletion; Discord alert leaked patient name & summary. | Authenticated `POST /api/delete-account` checks in-flight `payout_requests`, clears user health tables while preserving anonymized `financial_ledger`, and removes auth user. Emergency alerts omit PII/PHI. | `apps/web/api/admin.js`, `apps/web/api/chat.js`, `apps/mobile/app/delete-account.tsx` |
| **Shared Session & Wearable RLS** | Overly broad `share_token IS NOT NULL` select policy; IDOR risks. | Locked `get_shared_session(TEXT)` RPC with revoked public execution; Bearer JWT ownership verification in `wearables.js` & `memory`. | `supabase/schema.sql`, `apps/web/api/wearables.js` |
| **Fake Client Financials & Telemetry** | Hardcoded balances (`4,250 ETB`, `420 ETB`, `250 pts`), mock push tokens, fake wearable readings on mobile. | Zeroed defaults, real wallet sync in `ChallengesHub.tsx` and `WalletRewardsModal.tsx`, real OAuth in `devices.tsx`, null-safe push check in `notifications.ts`. | `apps/mobile/src/components/community/ChallengesHub.tsx`, `apps/mobile/app/devices.tsx`, `apps/mobile/src/utils/notifications.ts` |

## 2. Residual Operational Notes

- **In-Memory Rate Limiter Scope:** `rateBuckets` in `apps/web/api/payment.js` runs per serverless instance; for sustained high-volume abuse across distributed Vercel edges, back with Upstash Redis or Vercel WAF rules.
- **Database Migration Prerequisite:** Migration `008_financial_ledger_and_security.sql` must be applied to the production Supabase database before enabling live Chapa transactions.
- **Compliance Approval Gate:** Live Chapa processing requires `CHAPA_COMPLIANCE_APPROVED=true` and `CHAPA_WEBHOOK_SECRET` set in Vercel environment variables.
