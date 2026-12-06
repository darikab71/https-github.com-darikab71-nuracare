# NuraCare Financial System & Immutable Ledger

## 1. Currency & Design Principles

- **Settlement Currency:** Ethiopian Birr (`ETB`).
- **Zero Client Balance Mutations:** Frontend clients (`apps/web` and `apps/mobile`) have read-only access (`SELECT` own rows via RLS) to `wallet_accounts`, `wallet_transactions`, `challenge_payment_orders`, `payout_requests`, `financial_ledger`, and `user_subscriptions`.
- **Zero Fabricated Balances:** New `wallet_accounts` rows start at `0.00 ETB` withdrawable balance and `0` Nura Points (`ALTER COLUMN nura_points SET DEFAULT 0` in Migration 008). Guests have no monetary wallet.

## 2. Challenge Stake Economic Formula (10% / 2% / 88%)

Canonical implementation: `packages/shared/src/challengeEconomics.ts` and PostgreSQL `fn_settle_challenge` (`supabase/migrations/008_financial_ledger_and_security.sql`):

- **Gross Pool:** $\sum \text{entry\_fee}$ across active verified participants
- **Platform Maintenance Fee:** `10%` of gross pool
- **Creator Reward:** `2%` of gross pool (credited to `challenges.creator_id` upon verified finisher completion)
- **Finisher Prize Pool:** `88%` of gross pool, split equally across participants with `progress_percentage >= 100`
- **Zero-Finisher Refund Rule (`refund_all`):** If 0 participants reach 100% completion, `fn_settle_challenge` refunds `100%` of each participant's `stake_amount` back to `wallet_accounts.withdrawable_balance` without deducting platform or creator fees.

## 3. Immutable Ledger & Core Tables

Defined across `007_challenge_payment_system.sql` and `008_financial_ledger_and_security.sql`:

1. **`public.financial_ledger`:** Append-only financial audit table. Protected by trigger `trg_prevent_ledger_mutation` (`BEFORE UPDATE OR DELETE` raises exception). Records signed entries (`credit` / `debit`), `amount`, `balance_after`, unique `reference_id`, `provider_reference`, `challenge_id`, and `order_id`.
2. **`public.challenge_payment_orders`:** Tracks `challenge_entry`, `wallet_deposit`, and `subscription` checkouts across statuses `pending`, `completed`, `failed`, `cancelled`, `refunded`, `reversed`, `disputed`.
3. **`public.payout_requests`:** Tracks outward withdrawals (minimum `50 ETB`) across statuses `requested`, `pending_review`, `processing`, `completed`, `failed`, `rejected`, `reversed`.
4. **`public.subscription_plans` & `public.user_subscriptions`:** Server-authoritative ETB pricing (`basic: 0`, `plus: 150`, `premium: 300`) and subscription status/periods.

## 4. Atomic `SECURITY DEFINER` Stored Procedures

All money-moving stored procedures lock affected rows with `FOR UPDATE`, use `SET search_path = public, auth`, revoke `EXECUTE` from `PUBLIC, anon, authenticated`, and grant `EXECUTE` strictly to `service_role`:

- `fn_complete_challenge_entry_payment(p_order_id, p_provider_ref)` — Marks order `completed`, enrolls `challenge_members`, records negative debit `-v_order.amount` in `wallet_transactions`, inserts `stake_entry` in `financial_ledger`, updates `gross_pool` and `prize_pool`.
- `fn_complete_wallet_deposit(p_order_id, p_provider_ref)` — Credits `wallet_accounts.withdrawable_balance` and appends `deposit` ledger entry.
- `fn_pay_challenge_from_wallet(p_user_id, p_challenge_id)` — Atomically debits `withdrawable_balance` and enrolls participant.
- `fn_complete_subscription_payment(p_order_id, p_provider_ref)` — Activates `user_subscriptions` for 30 days and logs `subscription_payment`.
- `fn_settle_challenge(p_challenge_id)` — Idempotent (`IF v_challenge.status = 'completed'`) prize split or full refund.
- `fn_reserve_withdrawal(...)` & `fn_finalize_withdrawal(...)` — Reserves funds on transfer initiation and releases funds back (`withdrawal_release`) on transfer failure/reversal.
- `fn_reverse_completed_order(p_order_id, p_new_status, p_reason)` — Reverses completed deposits, challenge entries, or subscriptions upon post-settlement Chapa refund/reversal/dispute.
- `fn_award_challenge_xp(p_challenge_id, p_xp, p_points)` — Granted to `authenticated`; binds strictly to `auth.uid()`, requires active challenge membership, and caps per-call increments (`LEAST(..., 100)`).
