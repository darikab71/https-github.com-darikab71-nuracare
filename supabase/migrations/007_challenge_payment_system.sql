-- 007_challenge_payment_system.sql
-- NuraCare Challenge Payment System & Secure Financial Settlement Gateway
-- Production-ready schema for Chapa hosted checkout, challenge entry stakes, and wallet deposits.

-- ─── 1. Challenge Payment Orders Table ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.challenge_payment_orders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  challenge_id UUID REFERENCES public.challenges(id) ON DELETE SET NULL,
  amount NUMERIC NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'ETB',
  payment_type TEXT NOT NULL CHECK (payment_type IN ('challenge_entry', 'wallet_deposit')),
  provider TEXT NOT NULL DEFAULT 'chapa',
  provider_reference TEXT,
  merchant_reference TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'cancelled')),
  checkout_url TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_user ON public.challenge_payment_orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_orders_merchant_ref ON public.challenge_payment_orders(merchant_reference);
CREATE INDEX IF NOT EXISTS idx_payment_orders_challenge ON public.challenge_payment_orders(challenge_id);
CREATE INDEX IF NOT EXISTS idx_payment_orders_status ON public.challenge_payment_orders(status);

ALTER TABLE public.challenge_payment_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own payment orders" ON public.challenge_payment_orders;
CREATE POLICY "Users can read own payment orders"
  ON public.challenge_payment_orders FOR SELECT
  USING (auth.uid() = user_id);

-- ─── 2. Payment Webhook Events Table ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'chapa',
  event_id TEXT UNIQUE NOT NULL,
  event_type TEXT,
  payload JSONB NOT NULL,
  processed_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_prov_id ON public.payment_webhook_events(provider, event_id);

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
-- No public policies; only accessible via service_role.

-- ─── 3. Atomic Function: Complete Challenge Entry Payment ────────────────────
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
  -- 1. Lock and retrieve order
  SELECT * INTO v_order
  FROM public.challenge_payment_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Payment order not found');
  END IF;

  -- Idempotency check: if already completed, exit cleanly
  IF v_order.status = 'completed' THEN
    RETURN jsonb_build_object('success', true, 'already_completed', true, 'order_id', v_order.id);
  END IF;

  IF v_order.status != 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Order is in non-payable state: ' || v_order.status);
  END IF;

  IF v_order.challenge_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Order is missing challenge_id');
  END IF;

  -- 2. Lock and retrieve challenge
  SELECT * INTO v_challenge
  FROM public.challenges
  WHERE id = v_order.challenge_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Associated challenge not found');
  END IF;

  -- 3. Mark order completed
  UPDATE public.challenge_payment_orders
  SET status = 'completed',
      provider_reference = COALESCE(p_provider_ref, provider_reference),
      verified_at = timezone('utc'::text, now()),
      updated_at = timezone('utc'::text, now())
  WHERE id = v_order.id;

  -- 4. Enroll or activate user in challenge_members
  INSERT INTO public.challenge_members (
    challenge_id,
    user_id,
    status,
    stake_amount,
    current_day,
    progress_percentage,
    last_activity_at
  )
  VALUES (
    v_order.challenge_id,
    v_order.user_id,
    'active',
    v_order.amount,
    1,
    0,
    timezone('utc'::text, now())
  )
  ON CONFLICT (challenge_id, user_id)
  DO UPDATE SET
    status = 'active',
    stake_amount = challenge_members.stake_amount + EXCLUDED.stake_amount,
    last_activity_at = timezone('utc'::text, now());

  -- 5. Record verified ledger entry in wallet_transactions
  INSERT INTO public.wallet_transactions (
    user_id,
    type,
    amount,
    currency,
    challenge_id,
    status,
    reference_id,
    notes,
    created_at
  )
  VALUES (
    v_order.user_id,
    'stake_entry',
    v_order.amount,
    v_order.currency,
    v_order.challenge_id,
    'completed',
    v_order.merchant_reference,
    'Verified challenge entry stake via Chapa',
    timezone('utc'::text, now())
  )
  ON CONFLICT (reference_id) DO NOTHING;

  -- 6. Recalculate economics (10% platform, 2% creator, 88% prize pool)
  v_new_gross := COALESCE(v_challenge.gross_pool, 0) + v_order.amount;
  v_platform_pct := COALESCE(v_challenge.platform_fee_pct, 10.0);
  v_creator_pct := COALESCE(v_challenge.creator_reward_pct, 2.0);
  v_prize_pool := v_new_gross - (v_new_gross * (v_platform_pct / 100.0)) - (v_new_gross * (v_creator_pct / 100.0));

  UPDATE public.challenges
  SET gross_pool = v_new_gross,
      prize_pool = ROUND(v_prize_pool, 2)
  WHERE id = v_order.challenge_id;

  -- 7. Add challenge activity event
  SELECT email INTO v_user_email FROM auth.users WHERE id = v_order.user_id;

  INSERT INTO public.challenge_events (
    challenge_id,
    user_id,
    user_name,
    event_type,
    title,
    details
  )
  VALUES (
    v_order.challenge_id,
    v_order.user_id,
    COALESCE(SPLIT_PART(v_user_email, '@', 1), 'Participant'),
    'join',
    'Joined challenge',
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

-- ─── 4. Atomic Function: Complete Wallet Deposit ─────────────────────────────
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
  -- 1. Lock and retrieve order
  SELECT * INTO v_order
  FROM public.challenge_payment_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Deposit order not found');
  END IF;

  -- Idempotency check
  IF v_order.status = 'completed' THEN
    RETURN jsonb_build_object('success', true, 'already_completed', true, 'order_id', v_order.id);
  END IF;

  IF v_order.status != 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Deposit is in non-payable state: ' || v_order.status);
  END IF;

  -- 2. Mark order completed
  UPDATE public.challenge_payment_orders
  SET status = 'completed',
      provider_reference = COALESCE(p_provider_ref, provider_reference),
      verified_at = timezone('utc'::text, now()),
      updated_at = timezone('utc'::text, now())
  WHERE id = v_order.id;

  -- 3. Upsert wallet_accounts
  INSERT INTO public.wallet_accounts (
    user_id,
    currency,
    withdrawable_balance,
    updated_at
  )
  VALUES (
    v_order.user_id,
    v_order.currency,
    v_order.amount,
    timezone('utc'::text, now())
  )
  ON CONFLICT (user_id)
  DO UPDATE SET
    withdrawable_balance = wallet_accounts.withdrawable_balance + EXCLUDED.withdrawable_balance,
    updated_at = timezone('utc'::text, now())
  RETURNING withdrawable_balance INTO v_new_balance;

  -- 4. Record wallet transaction
  INSERT INTO public.wallet_transactions (
    user_id,
    type,
    amount,
    currency,
    status,
    reference_id,
    notes,
    created_at
  )
  VALUES (
    v_order.user_id,
    'deposit',
    v_order.amount,
    v_order.currency,
    'completed',
    v_order.merchant_reference,
    'Verified wallet deposit via Chapa',
    timezone('utc'::text, now())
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

-- ─── 5. Atomic Function: Pay Challenge From Existing Wallet Balance ───────────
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
  v_new_gross NUMERIC;
  v_platform_pct NUMERIC;
  v_creator_pct NUMERIC;
  v_prize_pool NUMERIC;
  v_user_email TEXT;
BEGIN
  -- 1. Check challenge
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

  -- 2. Check existing membership
  SELECT * INTO v_existing_member
  FROM public.challenge_members
  WHERE challenge_id = p_challenge_id AND user_id = p_user_id;

  IF FOUND AND v_existing_member.status = 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'User is already an active member of this challenge');
  END IF;

  -- 3. Lock and verify wallet balance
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

  -- 4. Deduct balance from wallet
  UPDATE public.wallet_accounts
  SET withdrawable_balance = withdrawable_balance - v_challenge.entry_fee,
      updated_at = timezone('utc'::text, now())
  WHERE user_id = p_user_id;

  v_tx_ref := 'WAL-STAKE-' || EXTRACT(EPOCH FROM now())::BIGINT || '-' || SUBSTRING(gen_random_uuid()::text FROM 1 FOR 6);

  -- 5. Insert wallet transaction
  INSERT INTO public.wallet_transactions (
    user_id,
    type,
    amount,
    currency,
    challenge_id,
    status,
    reference_id,
    notes,
    created_at
  )
  VALUES (
    p_user_id,
    'stake_entry',
    -v_challenge.entry_fee,
    v_challenge.currency,
    p_challenge_id,
    'completed',
    v_tx_ref,
    'Challenge entry fee deducted from wallet: ' || v_challenge.title,
    timezone('utc'::text, now())
  );

  -- 6. Insert/Activate challenge membership
  INSERT INTO public.challenge_members (
    challenge_id,
    user_id,
    status,
    stake_amount,
    current_day,
    progress_percentage,
    last_activity_at
  )
  VALUES (
    p_challenge_id,
    p_user_id,
    'active',
    v_challenge.entry_fee,
    1,
    0,
    timezone('utc'::text, now())
  )
  ON CONFLICT (challenge_id, user_id)
  DO UPDATE SET
    status = 'active',
    stake_amount = challenge_members.stake_amount + EXCLUDED.stake_amount,
    last_activity_at = timezone('utc'::text, now());

  -- 7. Update challenge pool
  v_new_gross := COALESCE(v_challenge.gross_pool, 0) + v_challenge.entry_fee;
  v_platform_pct := COALESCE(v_challenge.platform_fee_pct, 10.0);
  v_creator_pct := COALESCE(v_challenge.creator_reward_pct, 2.0);
  v_prize_pool := v_new_gross - (v_new_gross * (v_platform_pct / 100.0)) - (v_new_gross * (v_creator_pct / 100.0));

  UPDATE public.challenges
  SET gross_pool = v_new_gross,
      prize_pool = ROUND(v_prize_pool, 2)
  WHERE id = p_challenge_id;

  -- 8. Add event
  SELECT email INTO v_user_email FROM auth.users WHERE id = p_user_id;

  INSERT INTO public.challenge_events (
    challenge_id,
    user_id,
    user_name,
    event_type,
    title,
    details
  )
  VALUES (
    p_challenge_id,
    p_user_id,
    COALESCE(SPLIT_PART(v_user_email, '@', 1), 'Participant'),
    'join',
    'Joined challenge',
    jsonb_build_object('stake', v_challenge.entry_fee, 'currency', v_challenge.currency, 'method', 'wallet_balance')
  );

  RETURN jsonb_build_object(
    'success', true,
    'challenge_id', p_challenge_id,
    'user_id', p_user_id,
    'entry_fee', v_challenge.entry_fee,
    'remaining_balance', v_wallet.withdrawable_balance - v_challenge.entry_fee,
    'gross_pool', v_new_gross,
    'prize_pool', ROUND(v_prize_pool, 2)
  );
END;
$$;
