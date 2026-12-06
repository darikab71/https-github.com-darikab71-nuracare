-- 008_financial_ledger_and_security.sql
-- NuraCare Immutable Financial Ledger, Withdrawal State Machine, Subscription Records,
-- Atomic Settlement, and SECURITY DEFINER Hardening.

-- ─── 1. Expand challenge_payment_orders states & types ────────────────────────
ALTER TABLE public.challenge_payment_orders
  DROP CONSTRAINT IF EXISTS challenge_payment_orders_payment_type_check;

ALTER TABLE public.challenge_payment_orders
  ADD CONSTRAINT challenge_payment_orders_payment_type_check
  CHECK (payment_type IN ('challenge_entry', 'wallet_deposit', 'subscription'));

ALTER TABLE public.challenge_payment_orders
  DROP CONSTRAINT IF EXISTS challenge_payment_orders_status_check;

ALTER TABLE public.challenge_payment_orders
  ADD CONSTRAINT challenge_payment_orders_status_check
  CHECK (status IN ('pending', 'completed', 'failed', 'cancelled', 'refunded', 'reversed', 'disputed'));

-- ─── 2. Track webhook processing state safely for retries ────────────────────
ALTER TABLE public.payment_webhook_events
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'processed', 'failed', 'ignored')),
  ADD COLUMN IF NOT EXISTS error_message TEXT;

-- ─── 3. Immutable Financial Ledger ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.financial_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Keep immutable user UUID reference without RESTRICT FK so user PII/auth deletion can proceed
  -- while retaining anonymized financial audit rows as legally required.
  user_id UUID NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN (
    'deposit',
    'stake_entry',
    'prize_payout',
    'creator_reward',
    'platform_fee',
    'refund',
    'withdrawal_reserve',
    'withdrawal_complete',
    'withdrawal_release',
    'reversal',
    'subscription_payment'
  )),
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  fee_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'ETB' CHECK (currency IN ('ETB')),
  balance_after NUMERIC(12, 2),
  reference_id TEXT UNIQUE NOT NULL,
  provider_reference TEXT,
  challenge_id UUID REFERENCES public.challenges(id) ON DELETE SET NULL,
  order_id UUID REFERENCES public.challenge_payment_orders(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_financial_ledger_user ON public.financial_ledger(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_financial_ledger_order ON public.financial_ledger(order_id);

ALTER TABLE public.financial_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own ledger" ON public.financial_ledger;
CREATE POLICY "Users can read own ledger"
  ON public.financial_ledger FOR SELECT
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.fn_prevent_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'financial_ledger is immutable; UPDATE and DELETE are prohibited';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_ledger_mutation ON public.financial_ledger;
CREATE TRIGGER trg_prevent_ledger_mutation
  BEFORE UPDATE OR DELETE ON public.financial_ledger
  FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_ledger_mutation();

-- ─── 4. Payout / Withdrawal Requests State Machine ───────────────────────────
CREATE TABLE IF NOT EXISTS public.payout_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 50),
  currency TEXT NOT NULL DEFAULT 'ETB' CHECK (currency IN ('ETB')),
  bank_code TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  account_name TEXT NOT NULL,
  reference TEXT UNIQUE NOT NULL,
  chapa_transfer_id TEXT,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN (
    'requested',
    'pending_review',
    'processing',
    'completed',
    'failed',
    'rejected',
    'reversed'
  )),
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_payout_requests_user ON public.payout_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payout_requests_status ON public.payout_requests(status);

ALTER TABLE public.payout_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own payout requests" ON public.payout_requests;
CREATE POLICY "Users can read own payout requests"
  ON public.payout_requests FOR SELECT
  USING (auth.uid() = user_id);

-- ─── 5. Authoritative User Subscriptions & Plans Tables ───────────────────────
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id TEXT PRIMARY KEY CHECK (id IN ('basic', 'plus', 'premium')),
  name TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'ETB' CHECK (currency IN ('ETB')),
  duration_days INTEGER NOT NULL DEFAULT 30 CHECK (duration_days > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read active subscription plans" ON public.subscription_plans;
CREATE POLICY "Public can read active subscription plans"
  ON public.subscription_plans FOR SELECT
  USING (is_active = TRUE);

INSERT INTO public.subscription_plans (id, name, amount, currency, duration_days, is_active)
VALUES
  ('basic', 'Basic', 0.00, 'ETB', 30, TRUE),
  ('plus', 'Plus', 150.00, 'ETB', 30, TRUE),
  ('premium', 'Premium', 300.00, 'ETB', 30, TRUE)
ON CONFLICT (id) DO NOTHING;

-- Ensure new DB wallet accounts start at 0 loyalty points (no invented balances)
ALTER TABLE public.wallet_accounts
  ALTER COLUMN nura_points SET DEFAULT 0;

-- Accept both 'self_report' and 'self_reported' in challenge_sessions to keep web/mobile aligned
ALTER TABLE public.challenge_sessions
  DROP CONSTRAINT IF EXISTS challenge_sessions_verification_method_check;

ALTER TABLE public.challenge_sessions
  ADD CONSTRAINT challenge_sessions_verification_method_check
  CHECK (verification_method IN ('device', 'camera', 'location', 'mutual', 'evidence', 'self_report', 'self_reported'));

ALTER TABLE public.challenge_sessions
  DROP CONSTRAINT IF EXISTS challenge_sessions_verification_strength_check;

ALTER TABLE public.challenge_sessions
  ADD CONSTRAINT challenge_sessions_verification_strength_check
  CHECK (verification_strength IN ('device', 'camera', 'location', 'mutual', 'evidence', 'self_report', 'self_reported'));

CREATE TABLE IF NOT EXISTS public.user_subscriptions (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL CHECK (plan_id IN ('basic', 'plus', 'premium')),
  status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'cancelled', 'past_due')),
  order_id UUID REFERENCES public.challenge_payment_orders(id) ON DELETE SET NULL,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own subscription" ON public.user_subscriptions;
CREATE POLICY "Users can read own subscription"
  ON public.user_subscriptions FOR SELECT
  USING (auth.uid() = user_id);

-- ─── 6. Upgrade Entry / Deposit / Wallet RPCs to Record Immutable Ledger & Restrict Access ──
CREATE OR REPLACE FUNCTION public.fn_complete_challenge_entry_payment(
  p_order_id UUID,
  p_provider_ref TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_order RECORD;
  v_challenge RECORD;
  v_new_gross NUMERIC;
  v_platform_pct NUMERIC;
  v_creator_pct NUMERIC;
  v_prize_pool NUMERIC;
  v_user_email TEXT;
BEGIN
  SELECT * INTO v_order
  FROM public.challenge_payment_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payment order not found');
  END IF;

  IF v_order.status = 'completed' THEN
    RETURN jsonb_build_object('success', true, 'already_completed', true, 'order_id', v_order.id);
  END IF;

  IF v_order.status != 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Order is in non-payable state: ' || v_order.status);
  END IF;

  IF v_order.challenge_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Order is missing challenge_id');
  END IF;

  SELECT * INTO v_challenge
  FROM public.challenges
  WHERE id = v_order.challenge_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Associated challenge not found');
  END IF;

  UPDATE public.challenge_payment_orders
  SET status = 'completed',
      provider_reference = COALESCE(p_provider_ref, provider_reference),
      verified_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  WHERE id = v_order.id;

  INSERT INTO public.challenge_members (
    challenge_id, user_id, status, stake_amount, current_day, progress_percentage, last_activity_at
  )
  VALUES (
    v_order.challenge_id, v_order.user_id, 'active', v_order.amount, 1, 0, timezone('utc', now())
  )
  ON CONFLICT (challenge_id, user_id)
  DO UPDATE SET
    status = 'active',
    stake_amount = challenge_members.stake_amount + EXCLUDED.stake_amount,
    last_activity_at = timezone('utc', now());

  INSERT INTO public.wallet_transactions (
    user_id, type, amount, currency, challenge_id, status, reference_id, notes, created_at
  )
  VALUES (
    v_order.user_id, 'stake_entry', -v_order.amount, v_order.currency,
    v_order.challenge_id, 'completed', v_order.merchant_reference,
    'Verified challenge entry stake via Chapa', timezone('utc', now())
  )
  ON CONFLICT (reference_id) DO NOTHING;

  INSERT INTO public.financial_ledger (
    user_id, entry_type, direction, amount, currency, reference_id, provider_reference, challenge_id, order_id, metadata
  )
  VALUES (
    v_order.user_id, 'stake_entry', 'debit', v_order.amount, 'ETB',
    v_order.merchant_reference, p_provider_ref, v_order.challenge_id, v_order.id,
    jsonb_build_object('source', 'chapa_checkout')
  )
  ON CONFLICT (reference_id) DO NOTHING;

  v_new_gross := COALESCE(v_challenge.gross_pool, 0) + v_order.amount;
  v_platform_pct := COALESCE(v_challenge.platform_fee_pct, 10.0);
  v_creator_pct := COALESCE(v_challenge.creator_reward_pct, 2.0);
  v_prize_pool := v_new_gross - (v_new_gross * (v_platform_pct / 100.0)) - (v_new_gross * (v_creator_pct / 100.0));

  UPDATE public.challenges
  SET gross_pool = v_new_gross,
      prize_pool = ROUND(v_prize_pool, 2)
  WHERE id = v_order.challenge_id;

  SELECT email INTO v_user_email FROM auth.users WHERE id = v_order.user_id;

  INSERT INTO public.challenge_events (
    challenge_id, user_id, user_name, event_type, title, details
  )
  VALUES (
    v_order.challenge_id, v_order.user_id,
    COALESCE(SPLIT_PART(v_user_email, '@', 1), 'Participant'),
    'join', 'Joined challenge',
    jsonb_build_object('stake', v_order.amount, 'currency', v_order.currency, 'method', 'chapa')
  );

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_order.id,
    'challenge_id', v_order.challenge_id,
    'user_id', v_order.user_id,
    'amount', v_order.amount,
    'gross_pool', v_new_gross,
    'prize_pool', ROUND(v_prize_pool, 2)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_complete_wallet_deposit(
  p_order_id UUID,
  p_provider_ref TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_order RECORD;
  v_new_balance NUMERIC;
BEGIN
  SELECT * INTO v_order
  FROM public.challenge_payment_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Deposit order not found');
  END IF;

  IF v_order.status = 'completed' THEN
    RETURN jsonb_build_object('success', true, 'already_completed', true, 'order_id', v_order.id);
  END IF;

  IF v_order.status != 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Deposit is in non-payable state: ' || v_order.status);
  END IF;

  UPDATE public.challenge_payment_orders
  SET status = 'completed',
      provider_reference = COALESCE(p_provider_ref, provider_reference),
      verified_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  WHERE id = v_order.id;

  INSERT INTO public.wallet_accounts (user_id, currency, withdrawable_balance, updated_at)
  VALUES (v_order.user_id, v_order.currency, v_order.amount, timezone('utc', now()))
  ON CONFLICT (user_id)
  DO UPDATE SET
    withdrawable_balance = wallet_accounts.withdrawable_balance + EXCLUDED.withdrawable_balance,
    updated_at = timezone('utc', now())
  RETURNING withdrawable_balance INTO v_new_balance;

  INSERT INTO public.wallet_transactions (
    user_id, type, amount, currency, status, reference_id, notes, created_at
  )
  VALUES (
    v_order.user_id, 'deposit', v_order.amount, v_order.currency,
    'completed', v_order.merchant_reference, 'Verified wallet deposit via Chapa', timezone('utc', now())
  )
  ON CONFLICT (reference_id) DO NOTHING;

  INSERT INTO public.financial_ledger (
    user_id, entry_type, direction, amount, currency, balance_after, reference_id, provider_reference, order_id, metadata
  )
  VALUES (
    v_order.user_id, 'deposit', 'credit', v_order.amount, 'ETB',
    v_new_balance, v_order.merchant_reference, p_provider_ref, v_order.id,
    jsonb_build_object('source', 'chapa_checkout')
  )
  ON CONFLICT (reference_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_order.id,
    'user_id', v_order.user_id,
    'amount', v_order.amount,
    'new_balance', v_new_balance
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_pay_challenge_from_wallet(
  p_user_id UUID,
  p_challenge_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_wallet RECORD;
  v_challenge RECORD;
  v_existing_member RECORD;
  v_tx_ref TEXT;
  v_new_balance NUMERIC;
  v_new_gross NUMERIC;
  v_platform_pct NUMERIC;
  v_creator_pct NUMERIC;
  v_prize_pool NUMERIC;
  v_user_email TEXT;
BEGIN
  SELECT * INTO v_challenge
  FROM public.challenges
  WHERE id = p_challenge_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Challenge not found');
  END IF;

  IF NOT v_challenge.is_monetary OR v_challenge.entry_fee <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Challenge does not require entry fee');
  END IF;

  SELECT * INTO v_existing_member
  FROM public.challenge_members
  WHERE challenge_id = p_challenge_id AND user_id = p_user_id;

  IF FOUND AND v_existing_member.status = 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'User is already an active member of this challenge');
  END IF;

  SELECT * INTO v_wallet
  FROM public.wallet_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND OR v_wallet.withdrawable_balance < v_challenge.entry_fee THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient wallet balance',
      'balance', COALESCE(v_wallet.withdrawable_balance, 0),
      'required', v_challenge.entry_fee
    );
  END IF;

  UPDATE public.wallet_accounts
  SET withdrawable_balance = withdrawable_balance - v_challenge.entry_fee,
      updated_at = timezone('utc', now())
  WHERE user_id = p_user_id
  RETURNING withdrawable_balance INTO v_new_balance;

  v_tx_ref := 'WAL-STAKE-' || EXTRACT(EPOCH FROM now())::BIGINT || '-' || SUBSTRING(gen_random_uuid()::text FROM 1 FOR 6);

  INSERT INTO public.wallet_transactions (
    user_id, type, amount, currency, challenge_id, status, reference_id, notes, created_at
  )
  VALUES (
    p_user_id, 'stake_entry', -v_challenge.entry_fee, v_challenge.currency,
    p_challenge_id, 'completed', v_tx_ref,
    'Challenge entry fee deducted from wallet: ' || v_challenge.title, timezone('utc', now())
  );

  INSERT INTO public.financial_ledger (
    user_id, entry_type, direction, amount, currency, balance_after, reference_id, challenge_id, metadata
  )
  VALUES (
    p_user_id, 'stake_entry', 'debit', v_challenge.entry_fee, 'ETB',
    v_new_balance, v_tx_ref, p_challenge_id,
    jsonb_build_object('source', 'wallet_balance')
  )
  ON CONFLICT (reference_id) DO NOTHING;

  INSERT INTO public.challenge_members (
    challenge_id, user_id, status, stake_amount, current_day, progress_percentage, last_activity_at
  )
  VALUES (
    p_challenge_id, p_user_id, 'active', v_challenge.entry_fee, 1, 0, timezone('utc', now())
  )
  ON CONFLICT (challenge_id, user_id)
  DO UPDATE SET
    status = 'active',
    stake_amount = challenge_members.stake_amount + EXCLUDED.stake_amount,
    last_activity_at = timezone('utc', now());

  v_new_gross := COALESCE(v_challenge.gross_pool, 0) + v_challenge.entry_fee;
  v_platform_pct := COALESCE(v_challenge.platform_fee_pct, 10.0);
  v_creator_pct := COALESCE(v_challenge.creator_reward_pct, 2.0);
  v_prize_pool := v_new_gross - (v_new_gross * (v_platform_pct / 100.0)) - (v_new_gross * (v_creator_pct / 100.0));

  UPDATE public.challenges
  SET gross_pool = v_new_gross,
      prize_pool = ROUND(v_prize_pool, 2)
  WHERE id = p_challenge_id;

  SELECT email INTO v_user_email FROM auth.users WHERE id = p_user_id;

  INSERT INTO public.challenge_events (
    challenge_id, user_id, user_name, event_type, title, details
  )
  VALUES (
    p_challenge_id, p_user_id,
    COALESCE(SPLIT_PART(v_user_email, '@', 1), 'Participant'),
    'join', 'Joined challenge',
    jsonb_build_object('stake', v_challenge.entry_fee, 'currency', v_challenge.currency, 'method', 'wallet_balance')
  );

  RETURN jsonb_build_object(
    'success', true,
    'challenge_id', p_challenge_id,
    'user_id', p_user_id,
    'entry_fee', v_challenge.entry_fee,
    'remaining_balance', v_new_balance,
    'gross_pool', v_new_gross,
    'prize_pool', ROUND(v_prize_pool, 2)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_complete_challenge_entry_payment(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_complete_wallet_deposit(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_pay_challenge_from_wallet(UUID, UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.fn_complete_challenge_entry_payment(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_complete_wallet_deposit(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_pay_challenge_from_wallet(UUID, UUID) TO service_role;

-- ─── 7. Atomic Subscription Settlement Function ──────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_complete_subscription_payment(
  p_order_id UUID,
  p_provider_ref TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_order RECORD;
  v_plan_id TEXT;
  v_period_end TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_order
  FROM public.challenge_payment_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Subscription order not found');
  END IF;

  IF v_order.status = 'completed' THEN
    RETURN jsonb_build_object('success', true, 'already_completed', true, 'order_id', v_order.id);
  END IF;

  IF v_order.status != 'pending' OR v_order.payment_type != 'subscription' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid subscription order state');
  END IF;

  v_plan_id := COALESCE(v_order.metadata->>'plan_id', 'premium');
  IF v_plan_id NOT IN ('plus', 'premium') THEN
    v_plan_id := 'premium';
  END IF;
  v_period_end := timezone('utc', now()) + INTERVAL '30 days';

  UPDATE public.challenge_payment_orders
  SET status = 'completed',
      provider_reference = COALESCE(p_provider_ref, provider_reference),
      verified_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  WHERE id = v_order.id;

  INSERT INTO public.user_subscriptions (
    user_id, plan_id, status, order_id, current_period_start, current_period_end, updated_at
  )
  VALUES (
    v_order.user_id, v_plan_id, 'active', v_order.id, timezone('utc', now()), v_period_end, timezone('utc', now())
  )
  ON CONFLICT (user_id) DO UPDATE SET
    plan_id = EXCLUDED.plan_id,
    status = 'active',
    order_id = EXCLUDED.order_id,
    current_period_start = EXCLUDED.current_period_start,
    current_period_end = EXCLUDED.current_period_end,
    updated_at = timezone('utc', now());

  INSERT INTO public.financial_ledger (
    user_id, entry_type, direction, amount, currency, reference_id, provider_reference, order_id, metadata
  )
  VALUES (
    v_order.user_id, 'subscription_payment', 'debit', v_order.amount, v_order.currency,
    v_order.merchant_reference, p_provider_ref, v_order.id,
    jsonb_build_object('plan_id', v_plan_id, 'period_end', v_period_end)
  )
  ON CONFLICT (reference_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_order.id,
    'user_id', v_order.user_id,
    'plan_id', v_plan_id,
    'period_end', v_period_end
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_complete_subscription_payment(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_complete_subscription_payment(UUID, TEXT) TO service_role;

-- ─── 8. Atomic & Idempotent Challenge Settlement (10% / 2% / 88%) ────────────
CREATE OR REPLACE FUNCTION public.fn_settle_challenge(
  p_challenge_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_challenge RECORD;
  v_completer_count INTEGER;
  v_payout_per_winner NUMERIC(12, 2);
  v_creator_reward NUMERIC(12, 2);
  v_platform_fee NUMERIC(12, 2);
  v_member RECORD;
  v_new_balance NUMERIC(12, 2);
  v_ref TEXT;
BEGIN
  SELECT * INTO v_challenge
  FROM public.challenges
  WHERE id = p_challenge_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Challenge not found');
  END IF;

  IF v_challenge.status = 'completed' THEN
    RETURN jsonb_build_object('success', true, 'already_settled', true, 'challenge_id', p_challenge_id);
  END IF;

  IF NOT v_challenge.is_monetary OR COALESCE(v_challenge.gross_pool, 0) <= 0 THEN
    UPDATE public.challenges SET status = 'completed' WHERE id = p_challenge_id;
    RETURN jsonb_build_object('success', true, 'type', 'non_monetary_completed', 'challenge_id', p_challenge_id);
  END IF;

  SELECT COUNT(*) INTO v_completer_count
  FROM public.challenge_members
  WHERE challenge_id = p_challenge_id AND progress_percentage >= 100;

  IF v_completer_count = 0 THEN
    -- No verified finishers: refund each active participant's stake safely
    FOR v_member IN
      SELECT user_id, stake_amount
      FROM public.challenge_members
      WHERE challenge_id = p_challenge_id AND stake_amount > 0
    LOOP
      v_ref := 'REFUND-' || p_challenge_id::text || '-' || v_member.user_id::text;

      INSERT INTO public.wallet_accounts (user_id, currency, withdrawable_balance, updated_at)
      VALUES (v_member.user_id, COALESCE(v_challenge.currency, 'ETB'), v_member.stake_amount, timezone('utc', now()))
      ON CONFLICT (user_id) DO UPDATE SET
        withdrawable_balance = wallet_accounts.withdrawable_balance + EXCLUDED.withdrawable_balance,
        updated_at = timezone('utc', now())
      RETURNING withdrawable_balance INTO v_new_balance;

      INSERT INTO public.wallet_transactions (user_id, type, amount, currency, challenge_id, status, reference_id, notes)
      VALUES (v_member.user_id, 'refund', v_member.stake_amount, COALESCE(v_challenge.currency, 'ETB'),
              p_challenge_id, 'completed', v_ref, 'Refund: no verified finishers for "' || v_challenge.title || '"')
      ON CONFLICT (reference_id) DO NOTHING;

      INSERT INTO public.financial_ledger (user_id, entry_type, direction, amount, currency, balance_after, reference_id, challenge_id)
      VALUES (v_member.user_id, 'refund', 'credit', v_member.stake_amount, COALESCE(v_challenge.currency, 'ETB'),
              v_new_balance, v_ref, p_challenge_id)
      ON CONFLICT (reference_id) DO NOTHING;
    END LOOP;

    UPDATE public.challenges SET status = 'completed' WHERE id = p_challenge_id;
    RETURN jsonb_build_object('success', true, 'type', 'refund_all', 'completers', 0);
  END IF;

  -- Distribute 88% prize pool to verified finishers + 2% creator reward
  v_payout_per_winner := ROUND(COALESCE(v_challenge.prize_pool, 0) / v_completer_count, 2);
  v_creator_reward := ROUND(COALESCE(v_challenge.gross_pool, 0) * (COALESCE(v_challenge.creator_reward_pct, 2.0) / 100.0), 2);
  v_platform_fee := ROUND(COALESCE(v_challenge.gross_pool, 0) * (COALESCE(v_challenge.platform_fee_pct, 10.0) / 100.0), 2);

  FOR v_member IN
    SELECT user_id
    FROM public.challenge_members
    WHERE challenge_id = p_challenge_id AND progress_percentage >= 100
  LOOP
    IF v_payout_per_winner > 0 THEN
      v_ref := 'WIN-' || p_challenge_id::text || '-' || v_member.user_id::text;

      INSERT INTO public.wallet_accounts (user_id, currency, withdrawable_balance, challenge_winnings, updated_at)
      VALUES (v_member.user_id, COALESCE(v_challenge.currency, 'ETB'), v_payout_per_winner, v_payout_per_winner, timezone('utc', now()))
      ON CONFLICT (user_id) DO UPDATE SET
        withdrawable_balance = wallet_accounts.withdrawable_balance + EXCLUDED.withdrawable_balance,
        challenge_winnings = COALESCE(wallet_accounts.challenge_winnings, 0) + EXCLUDED.challenge_winnings,
        updated_at = timezone('utc', now())
      RETURNING withdrawable_balance INTO v_new_balance;

      INSERT INTO public.wallet_transactions (user_id, type, amount, currency, challenge_id, status, reference_id, notes)
      VALUES (v_member.user_id, 'prize_payout', v_payout_per_winner, COALESCE(v_challenge.currency, 'ETB'),
              p_challenge_id, 'completed', v_ref, 'Prize: "' || v_challenge.title || '"')
      ON CONFLICT (reference_id) DO NOTHING;

      INSERT INTO public.financial_ledger (user_id, entry_type, direction, amount, currency, balance_after, reference_id, challenge_id)
      VALUES (v_member.user_id, 'prize_payout', 'credit', v_payout_per_winner, COALESCE(v_challenge.currency, 'ETB'),
              v_new_balance, v_ref, p_challenge_id)
      ON CONFLICT (reference_id) DO NOTHING;
    END IF;
  END LOOP;

  IF v_creator_reward > 0 AND v_challenge.creator_id IS NOT NULL THEN
    v_ref := 'CREATOR-' || p_challenge_id::text || '-' || v_challenge.creator_id::text;

    INSERT INTO public.wallet_accounts (user_id, currency, withdrawable_balance, creator_rewards, updated_at)
    VALUES (v_challenge.creator_id, COALESCE(v_challenge.currency, 'ETB'), v_creator_reward, v_creator_reward, timezone('utc', now()))
    ON CONFLICT (user_id) DO UPDATE SET
      withdrawable_balance = wallet_accounts.withdrawable_balance + EXCLUDED.withdrawable_balance,
      creator_rewards = COALESCE(wallet_accounts.creator_rewards, 0) + EXCLUDED.creator_rewards,
      updated_at = timezone('utc', now())
    RETURNING withdrawable_balance INTO v_new_balance;

    INSERT INTO public.wallet_transactions (user_id, type, amount, currency, challenge_id, status, reference_id, notes)
    VALUES (v_challenge.creator_id, 'creator_reward', v_creator_reward, COALESCE(v_challenge.currency, 'ETB'),
            p_challenge_id, 'completed', v_ref, 'Creator reward: "' || v_challenge.title || '"')
    ON CONFLICT (reference_id) DO NOTHING;

    INSERT INTO public.financial_ledger (user_id, entry_type, direction, amount, currency, balance_after, reference_id, challenge_id)
    VALUES (v_challenge.creator_id, 'creator_reward', 'credit', v_creator_reward, COALESCE(v_challenge.currency, 'ETB'),
            v_new_balance, v_ref, p_challenge_id)
    ON CONFLICT (reference_id) DO NOTHING;
  END IF;

  UPDATE public.challenges SET status = 'completed' WHERE id = p_challenge_id;

  RETURN jsonb_build_object(
    'success', true,
    'type', 'split_all_verified_completers',
    'completers', v_completer_count,
    'payout_per_winner', v_payout_per_winner,
    'creator_reward', v_creator_reward,
    'platform_fee', v_platform_fee
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_settle_challenge(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_settle_challenge(UUID) TO service_role;

-- ─── 9. Atomic Withdrawal Reserve & Release Functions ────────────────────────
CREATE OR REPLACE FUNCTION public.fn_reserve_withdrawal(
  p_user_id UUID,
  p_amount NUMERIC,
  p_bank_code TEXT,
  p_bank_name TEXT,
  p_account_number TEXT,
  p_account_name TEXT,
  p_reference TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_wallet RECORD;
  v_payout_id UUID;
  v_new_balance NUMERIC(12, 2);
BEGIN
  IF p_amount < 50 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Minimum withdrawal is 50 ETB');
  END IF;

  SELECT * INTO v_wallet
  FROM public.wallet_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND OR v_wallet.withdrawable_balance < p_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient withdrawable balance',
      'available', COALESCE(v_wallet.withdrawable_balance, 0)
    );
  END IF;

  UPDATE public.wallet_accounts
  SET withdrawable_balance = withdrawable_balance - p_amount,
      updated_at = timezone('utc', now())
  WHERE user_id = p_user_id
  RETURNING withdrawable_balance INTO v_new_balance;

  INSERT INTO public.payout_requests (
    user_id, amount, currency, bank_code, bank_name, account_number, account_name, reference, status
  )
  VALUES (
    p_user_id, p_amount, 'ETB', p_bank_code, p_bank_name, p_account_number, p_account_name, p_reference, 'processing'
  )
  RETURNING id INTO v_payout_id;

  INSERT INTO public.wallet_transactions (user_id, type, amount, currency, status, reference_id, notes)
  VALUES (p_user_id, 'withdrawal', -p_amount, 'ETB', 'pending', p_reference, 'Withdrawal reserved to ' || p_bank_name);

  INSERT INTO public.financial_ledger (user_id, entry_type, direction, amount, currency, balance_after, reference_id, metadata)
  VALUES (p_user_id, 'withdrawal_reserve', 'debit', p_amount, 'ETB', v_new_balance, p_reference,
          jsonb_build_object('payout_id', v_payout_id, 'bank_code', p_bank_code));

  RETURN jsonb_build_object('success', true, 'payout_id', v_payout_id, 'new_balance', v_new_balance);
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_finalize_withdrawal(
  p_payout_id UUID,
  p_new_status TEXT,
  p_chapa_transfer_id TEXT DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_payout RECORD;
  v_new_balance NUMERIC(12, 2);
BEGIN
  SELECT * INTO v_payout
  FROM public.payout_requests
  WHERE id = p_payout_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payout request not found');
  END IF;

  IF v_payout.status IN ('completed', 'failed', 'rejected', 'reversed') THEN
    RETURN jsonb_build_object('success', true, 'already_finalized', true, 'status', v_payout.status);
  END IF;

  UPDATE public.payout_requests
  SET status = p_new_status,
      chapa_transfer_id = COALESCE(p_chapa_transfer_id, chapa_transfer_id),
      failure_reason = p_reason,
      updated_at = timezone('utc', now())
  WHERE id = p_payout_id;

  IF p_new_status = 'completed' THEN
    UPDATE public.wallet_transactions
    SET status = 'completed', notes = 'Completed bank transfer via Chapa (' || COALESCE(p_chapa_transfer_id, v_payout.reference) || ')'
    WHERE reference_id = v_payout.reference;

    RETURN jsonb_build_object('success', true, 'status', 'completed');
  ELSIF p_new_status IN ('failed', 'rejected', 'reversed') THEN
    -- Release reserved funds back to user wallet
    UPDATE public.wallet_accounts
    SET withdrawable_balance = withdrawable_balance + v_payout.amount,
        updated_at = timezone('utc', now())
    WHERE user_id = v_payout.user_id
    RETURNING withdrawable_balance INTO v_new_balance;

    UPDATE public.wallet_transactions
    SET status = 'failed', notes = 'Withdrawal failed/released: ' || COALESCE(p_reason, 'Transfer declined')
    WHERE reference_id = v_payout.reference;

    INSERT INTO public.financial_ledger (user_id, entry_type, direction, amount, currency, balance_after, reference_id, metadata)
    VALUES (v_payout.user_id, 'withdrawal_release', 'credit', v_payout.amount, 'ETB', v_new_balance,
            'REL-' || v_payout.reference, jsonb_build_object('payout_id', p_payout_id, 'reason', p_reason))
    ON CONFLICT (reference_id) DO NOTHING;

    RETURN jsonb_build_object('success', true, 'status', p_new_status, 'released_balance', v_new_balance);
  END IF;

  RETURN jsonb_build_object('success', true, 'status', p_new_status);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_reserve_withdrawal(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_reserve_withdrawal(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.fn_finalize_withdrawal(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_finalize_withdrawal(UUID, TEXT, TEXT, TEXT) TO service_role;

-- ─── 10. Atomic Post-Completion Refund / Reversal / Dispute Settlement ────────
CREATE OR REPLACE FUNCTION public.fn_reverse_completed_order(
  p_order_id UUID,
  p_new_status TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_order RECORD;
  v_wallet RECORD;
  v_new_balance NUMERIC(12, 2);
  v_challenge RECORD;
  v_new_gross NUMERIC(12, 2);
  v_prize_pool NUMERIC(12, 2);
  v_platform_pct NUMERIC;
  v_creator_pct NUMERIC;
  v_rev_ref TEXT;
BEGIN
  IF p_new_status NOT IN ('refunded', 'reversed', 'disputed') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid reversal status: ' || p_new_status);
  END IF;

  SELECT * INTO v_order
  FROM public.challenge_payment_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Order not found');
  END IF;

  IF v_order.status = p_new_status THEN
    RETURN jsonb_build_object('success', true, 'already_reversed', true, 'status', v_order.status);
  END IF;

  IF v_order.status != 'completed' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only completed orders can be reversed from status: ' || v_order.status);
  END IF;

  v_rev_ref := 'REV-' || v_order.merchant_reference;

  UPDATE public.challenge_payment_orders
  SET status = p_new_status,
      metadata = v_order.metadata || jsonb_build_object(
        'reversal_status', p_new_status,
        'reversal_reason', COALESCE(p_reason, 'Provider ' || p_new_status),
        'reversed_at', timezone('utc', now())
      ),
      updated_at = timezone('utc', now())
  WHERE id = v_order.id;

  IF v_order.payment_type = 'wallet_deposit' THEN
    SELECT * INTO v_wallet
    FROM public.wallet_accounts
    WHERE user_id = v_order.user_id
    FOR UPDATE;

    IF FOUND THEN
      v_new_balance := GREATEST(0, v_wallet.withdrawable_balance - v_order.amount);
      UPDATE public.wallet_accounts
      SET withdrawable_balance = v_new_balance,
          updated_at = timezone('utc', now())
      WHERE user_id = v_order.user_id;
    ELSE
      v_new_balance := 0;
    END IF;

    UPDATE public.wallet_transactions
    SET status = p_new_status,
        notes = COALESCE(p_reason, 'Deposit ' || p_new_status || ' by payment provider')
    WHERE reference_id = v_order.merchant_reference;

    INSERT INTO public.financial_ledger (
      user_id, entry_type, direction, amount, currency, balance_after, reference_id, provider_reference, order_id, metadata
    )
    VALUES (
      v_order.user_id, 'reversal', 'debit', v_order.amount, v_order.currency,
      v_new_balance, v_rev_ref, v_order.provider_reference, v_order.id,
      jsonb_build_object('status', p_new_status, 'reason', p_reason)
    )
    ON CONFLICT (reference_id) DO NOTHING;

  ELSIF v_order.payment_type = 'challenge_entry' THEN
    IF v_order.challenge_id IS NOT NULL THEN
      SELECT * INTO v_challenge
      FROM public.challenges
      WHERE id = v_order.challenge_id
      FOR UPDATE;

      IF FOUND THEN
        v_new_gross := GREATEST(0, COALESCE(v_challenge.gross_pool, 0) - v_order.amount);
        v_platform_pct := COALESCE(v_challenge.platform_fee_pct, 10.0);
        v_creator_pct := COALESCE(v_challenge.creator_reward_pct, 2.0);
        v_prize_pool := GREATEST(0, v_new_gross - (v_new_gross * (v_platform_pct / 100.0)) - (v_new_gross * (v_creator_pct / 100.0)));

        UPDATE public.challenges
        SET gross_pool = v_new_gross,
            prize_pool = ROUND(v_prize_pool, 2)
        WHERE id = v_order.challenge_id;
      END IF;

      UPDATE public.challenge_members
      SET status = 'disqualified',
          stake_amount = GREATEST(0, stake_amount - v_order.amount)
      WHERE challenge_id = v_order.challenge_id AND user_id = v_order.user_id;
    END IF;

    UPDATE public.wallet_transactions
    SET status = p_new_status,
        notes = COALESCE(p_reason, 'Challenge stake ' || p_new_status)
    WHERE reference_id = v_order.merchant_reference;

    INSERT INTO public.financial_ledger (
      user_id, entry_type, direction, amount, currency, reference_id, provider_reference, challenge_id, order_id, metadata
    )
    VALUES (
      v_order.user_id, 'reversal', 'credit', v_order.amount, v_order.currency,
      v_rev_ref, v_order.provider_reference, v_order.challenge_id, v_order.id,
      jsonb_build_object('status', p_new_status, 'reason', p_reason)
    )
    ON CONFLICT (reference_id) DO NOTHING;

  ELSIF v_order.payment_type = 'subscription' THEN
    UPDATE public.user_subscriptions
    SET status = 'cancelled',
        updated_at = timezone('utc', now())
    WHERE user_id = v_order.user_id AND order_id = v_order.id;

    INSERT INTO public.financial_ledger (
      user_id, entry_type, direction, amount, currency, reference_id, provider_reference, order_id, metadata
    )
    VALUES (
      v_order.user_id, 'reversal', 'credit', v_order.amount, v_order.currency,
      v_rev_ref, v_order.provider_reference, v_order.id,
      jsonb_build_object('status', p_new_status, 'reason', p_reason)
    )
    ON CONFLICT (reference_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object('success', true, 'order_id', v_order.id, 'status', p_new_status, 'reference', v_rev_ref);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_reverse_completed_order(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_reverse_completed_order(UUID, TEXT, TEXT) TO service_role;

-- ─── 11. Authenticated Non-Monetary Challenge XP Progression RPC ─────────────
CREATE OR REPLACE FUNCTION public.fn_award_challenge_xp(
  p_challenge_id UUID,
  p_xp INTEGER DEFAULT 25,
  p_points INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID;
  v_new_xp INTEGER;
  v_new_pts INTEGER;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Authentication required');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.challenge_members
    WHERE challenge_id = p_challenge_id AND user_id = v_uid AND status = 'active'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not an active member of this challenge');
  END IF;

  INSERT INTO public.wallet_accounts (user_id, currency, nura_points, xp, updated_at)
  VALUES (v_uid, 'ETB', GREATEST(0, LEAST(p_points, 100)), GREATEST(0, LEAST(p_xp, 100)), timezone('utc', now()))
  ON CONFLICT (user_id) DO UPDATE SET
    nura_points = wallet_accounts.nura_points + GREATEST(0, LEAST(p_points, 100)),
    xp = wallet_accounts.xp + GREATEST(0, LEAST(p_xp, 100)),
    updated_at = timezone('utc', now())
  RETURNING xp, nura_points INTO v_new_xp, v_new_pts;

  RETURN jsonb_build_object('success', true, 'xp', v_new_xp, 'nura_points', v_new_pts);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_award_challenge_xp(UUID, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_award_challenge_xp(UUID, INTEGER, INTEGER) TO authenticated, service_role;
