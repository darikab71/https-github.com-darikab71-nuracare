-- Phase 4 & 7: Server-Authoritative Challenge Verification & Financial Ledger

-- 1. Challenges Table
CREATE TABLE IF NOT EXISTS public.challenges (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Wellness',
  objective_type TEXT NOT NULL DEFAULT 'count',
  target_value NUMERIC NOT NULL DEFAULT 1,
  target_unit TEXT NOT NULL DEFAULT 'session',
  allowed_verification_methods TEXT[] NOT NULL DEFAULT ARRAY['evidence', 'self_reported']::TEXT[],
  requires_financial_stake BOOLEAN NOT NULL DEFAULT FALSE,
  entry_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (entry_fee_cents >= 0),
  prize_pool_cents INTEGER NOT NULL DEFAULT 0 CHECK (prize_pool_cents >= 0),
  xp_reward INTEGER NOT NULL DEFAULT 50 CHECK (xp_reward >= 0),
  nura_points_reward INTEGER NOT NULL DEFAULT 10 CHECK (nura_points_reward >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'paused', 'completed', 'cancelled')),
  creator_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  geofence_lat DOUBLE PRECISION,
  geofence_lng DOUBLE PRECISION,
  geofence_radius_m INTEGER DEFAULT 250,
  starts_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()),
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.challenges ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read active challenges."
  ON public.challenges FOR SELECT TO authenticated USING (true);

-- 2. Challenge Members
CREATE TABLE IF NOT EXISTS public.challenge_members (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  challenge_id UUID REFERENCES public.challenges(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role TEXT NOT NULL DEFAULT 'participant' CHECK (role IN ('participant', 'reviewer', 'creator')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'withdrawn')),
  joined_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE (challenge_id, user_id)
);

ALTER TABLE public.challenge_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view challenge memberships."
  ON public.challenge_members FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can join challenges as participant only."
  ON public.challenge_members FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND role = 'participant');

-- 3. Challenge Sessions (Server-Authoritative State Machine)
CREATE TABLE IF NOT EXISTS public.challenge_sessions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  challenge_id UUID REFERENCES public.challenges(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  verification_method TEXT NOT NULL CHECK (
    verification_method IN ('evidence', 'camera_pose', 'device_health', 'location_checkin', 'self_reported')
  ),
  status TEXT NOT NULL DEFAULT 'created' CHECK (
    status IN (
      'created', 'ready', 'live', 'paused', 'submitted',
      'pending_review', 'approved', 'rejected', 'needs_more_evidence', 'failed', 'cancelled'
    )
  ),
  measurement_value NUMERIC DEFAULT 0,
  measurement_unit TEXT,
  started_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  reviewer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_reason TEXT,
  idempotency_key TEXT UNIQUE,
  reward_settled BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.challenge_sessions ENABLE ROW LEVEL SECURITY;

-- Users can read their own sessions; reviewers can read sessions pending review
CREATE POLICY "Users read own sessions or reviewers read pending."
  ON public.challenge_sessions FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.challenge_members cm
      WHERE cm.challenge_id = challenge_sessions.challenge_id
        AND cm.user_id = auth.uid()
        AND cm.role IN ('reviewer', 'creator')
    )
  );

-- No direct client UPDATE on status/approved/reward_settled: transitions go through RPCs

-- 4. Challenge Evidence
CREATE TABLE IF NOT EXISTS public.challenge_evidence (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID REFERENCES public.challenge_sessions(id) ON DELETE CASCADE NOT NULL,
  challenge_id UUID REFERENCES public.challenges(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  storage_path TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video')),
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL CHECK (file_size > 0),
  submitted_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.challenge_evidence ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners and reviewers can view challenge evidence."
  ON public.challenge_evidence FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.challenge_members cm
      WHERE cm.challenge_id = challenge_evidence.challenge_id
        AND cm.user_id = auth.uid()
        AND cm.role IN ('reviewer', 'creator')
    )
  );

-- 5. Challenge Events (Audit Trail)
CREATE TABLE IF NOT EXISTS public.challenge_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID REFERENCES public.challenge_sessions(id) ON DELETE CASCADE NOT NULL,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.challenge_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own challenge session events."
  ON public.challenge_events FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.challenge_sessions cs
      WHERE cs.id = challenge_events.session_id
        AND (cs.user_id = auth.uid() OR cs.reviewer_id = auth.uid())
    )
  );

-- 6. Wallet Accounts, Transactions & Financial Ledger (Server-Authoritative)
CREATE TABLE IF NOT EXISTS public.wallet_accounts (
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  available_cents BIGINT NOT NULL DEFAULT 0 CHECK (available_cents >= 0),
  pending_cents BIGINT NOT NULL DEFAULT 0 CHECK (pending_cents >= 0),
  xp_total BIGINT NOT NULL DEFAULT 0 CHECK (xp_total >= 0),
  nura_points BIGINT NOT NULL DEFAULT 0 CHECK (nura_points >= 0),
  updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.wallet_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can only read their own wallet account."
  ON public.wallet_accounts FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  session_id UUID REFERENCES public.challenge_sessions(id) ON DELETE SET NULL,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('deposit', 'withdrawal', 'challenge_prize', 'entry_fee', 'xp_credit')),
  amount_cents BIGINT NOT NULL DEFAULT 0,
  xp_delta INTEGER NOT NULL DEFAULT 0,
  nura_points_delta INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending', 'confirmed', 'failed', 'reversed')),
  idempotency_key TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can only read their own wallet transactions."
  ON public.wallet_transactions FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.financial_ledger (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  challenge_id UUID REFERENCES public.challenges(id) ON DELETE SET NULL,
  session_id UUID REFERENCES public.challenge_sessions(id) ON DELETE SET NULL,
  beneficiary_type TEXT NOT NULL CHECK (beneficiary_type IN ('platform', 'creator', 'prize_winner')),
  beneficiary_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
  share_bps INTEGER NOT NULL CHECK (share_bps IN (1000, 200, 8800)), -- 10%, 2%, 88%
  idempotency_key TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.financial_ledger ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read their own ledger entries."
  ON public.financial_ledger FOR SELECT TO authenticated
  USING (auth.uid() = beneficiary_user_id);

-- 7. Private Storage Bucket: challenge-evidence
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'challenge-evidence',
  'challenge-evidence',
  false,
  52428800,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'video/mp4', 'video/quicktime', 'video/webm']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Users upload own challenge evidence" ON storage.objects;
CREATE POLICY "Users upload own challenge evidence"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'challenge-evidence'
    AND (storage.foldername(name))[1] = 'users'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND (storage.foldername(name))[3] = 'challenge-evidence'
  );

DROP POLICY IF EXISTS "Owners read own challenge evidence" ON storage.objects;
CREATE POLICY "Owners read own challenge evidence"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'challenge-evidence'
    AND (storage.foldername(name))[1] = 'users'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

-- 8. Server-Authoritative RPCs
CREATE OR REPLACE FUNCTION public.start_challenge_session(
  p_challenge_id UUID,
  p_verification_method TEXT,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.challenge_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_challenge public.challenges%ROWTYPE;
  v_existing public.challenge_sessions%ROWTYPE;
  v_session public.challenge_sessions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.challenge_sessions
    WHERE idempotency_key = p_idempotency_key AND user_id = v_uid;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  SELECT * INTO v_challenge FROM public.challenges WHERE id = p_challenge_id;
  IF NOT FOUND OR v_challenge.status <> 'active' THEN
    RAISE EXCEPTION 'Challenge is not active';
  END IF;

  IF NOT (p_verification_method = ANY(v_challenge.allowed_verification_methods)) THEN
    RAISE EXCEPTION 'Verification method % is not allowed for this challenge', p_verification_method;
  END IF;

  IF p_verification_method IN ('camera_pose', 'device_health') THEN
    RAISE EXCEPTION 'Verification method % is currently unavailable', p_verification_method;
  END IF;

  IF v_challenge.requires_financial_stake AND p_verification_method = 'self_reported' THEN
    RAISE EXCEPTION 'Self-reported verification cannot be used for financial challenges';
  END IF;

  -- Ensure membership
  INSERT INTO public.challenge_members (challenge_id, user_id, role)
  VALUES (p_challenge_id, v_uid, 'participant')
  ON CONFLICT (challenge_id, user_id) DO NOTHING;

  INSERT INTO public.challenge_sessions (
    challenge_id, user_id, verification_method, status,
    measurement_unit, started_at, idempotency_key
  ) VALUES (
    p_challenge_id, v_uid, p_verification_method, 'live',
    v_challenge.target_unit, now(), p_idempotency_key
  )
  RETURNING * INTO v_session;

  INSERT INTO public.challenge_events (session_id, actor_id, from_status, to_status, reason)
  VALUES (v_session.id, v_uid, NULL, 'live', 'Session started');

  RETURN v_session;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.start_challenge_session(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_challenge_session(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_challenge_session(
  p_session_id UUID,
  p_measurement_value NUMERIC,
  p_evidence_path TEXT DEFAULT NULL,
  p_evidence_mime TEXT DEFAULT NULL,
  p_evidence_size BIGINT DEFAULT NULL,
  p_location_lat DOUBLE PRECISION DEFAULT NULL,
  p_location_lng DOUBLE PRECISION DEFAULT NULL,
  p_location_accuracy DOUBLE PRECISION DEFAULT NULL
)
RETURNS public.challenge_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_session public.challenge_sessions%ROWTYPE;
  v_challenge public.challenges%ROWTYPE;
  v_next_status TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_session FROM public.challenge_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.user_id <> v_uid THEN
    RAISE EXCEPTION 'Session not found or access denied';
  END IF;

  IF v_session.status NOT IN ('live', 'paused', 'needs_more_evidence') THEN
    RAISE EXCEPTION 'Session in status % cannot be submitted', v_session.status;
  END IF;

  SELECT * INTO v_challenge FROM public.challenges WHERE id = v_session.challenge_id;

  IF v_session.verification_method = 'evidence' THEN
    IF p_evidence_path IS NULL OR p_evidence_path NOT LIKE ('users/' || v_uid::text || '/challenge-evidence/' || p_session_id::text || '/%') THEN
      RAISE EXCEPTION 'Valid owned evidence file is required for evidence verification';
    END IF;
    INSERT INTO public.challenge_evidence (
      session_id, challenge_id, user_id, storage_path, media_type, mime_type, file_size
    ) VALUES (
      p_session_id, v_session.challenge_id, v_uid, p_evidence_path,
      CASE WHEN COALESCE(p_evidence_mime, '') LIKE 'video/%' THEN 'video' ELSE 'image' END,
      COALESCE(p_evidence_mime, 'image/jpeg'),
      GREATEST(1, COALESCE(p_evidence_size, 1))
    );
    v_next_status := 'pending_review';
  ELSIF v_session.verification_method = 'location_checkin' THEN
    IF p_location_lat IS NULL OR p_location_lng IS NULL OR COALESCE(p_location_accuracy, 9999) > 150 THEN
      RAISE EXCEPTION 'Accurate location check-in (<= 150m) is required';
    END IF;
    v_next_status := 'pending_review';
  ELSIF v_session.verification_method = 'self_reported' THEN
    IF v_challenge.requires_financial_stake THEN
      RAISE EXCEPTION 'Self-reported sessions are not allowed for financial challenges';
    END IF;
    v_next_status := 'submitted';
  ELSE
    RAISE EXCEPTION 'Unsupported verification method';
  END IF;

  UPDATE public.challenge_sessions
  SET status = v_next_status,
      measurement_value = COALESCE(p_measurement_value, 0),
      submitted_at = now(),
      updated_at = now(),
      metadata = metadata || jsonb_build_object(
        'location_lat', p_location_lat,
        'location_lng', p_location_lng,
        'location_accuracy', p_location_accuracy
      )
  WHERE id = p_session_id
  RETURNING * INTO v_session;

  INSERT INTO public.challenge_events (session_id, actor_id, from_status, to_status, reason)
  VALUES (p_session_id, v_uid, 'live', v_next_status, 'Session submitted for verification');

  RETURN v_session;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.submit_challenge_session(UUID, NUMERIC, TEXT, TEXT, BIGINT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_challenge_session(UUID, NUMERIC, TEXT, TEXT, BIGINT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_challenge_session(
  p_session_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS public.challenge_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reviewer UUID := auth.uid();
  v_session public.challenge_sessions%ROWTYPE;
  v_is_reviewer BOOLEAN;
BEGIN
  IF v_reviewer IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected', 'needs_more_evidence') THEN
    RAISE EXCEPTION 'Invalid review decision';
  END IF;

  SELECT * INTO v_session FROM public.challenge_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found';
  END IF;

  IF v_session.user_id = v_reviewer THEN
    RAISE EXCEPTION 'Submitters cannot review or approve their own evidence';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.challenge_members
    WHERE challenge_id = v_session.challenge_id
      AND user_id = v_reviewer
      AND role IN ('reviewer', 'creator')
  ) INTO v_is_reviewer;

  IF NOT v_is_reviewer THEN
    RAISE EXCEPTION 'Caller is not an authorized reviewer for this challenge';
  END IF;

  IF v_session.status NOT IN ('submitted', 'pending_review') THEN
    RAISE EXCEPTION 'Session in status % cannot be reviewed', v_session.status;
  END IF;

  UPDATE public.challenge_sessions
  SET status = p_decision,
      reviewer_id = v_reviewer,
      reviewed_at = now(),
      review_reason = p_reason,
      completed_at = CASE WHEN p_decision = 'approved' THEN now() ELSE completed_at END,
      updated_at = now()
  WHERE id = p_session_id
  RETURNING * INTO v_session;

  INSERT INTO public.challenge_events (session_id, actor_id, from_status, to_status, reason)
  VALUES (p_session_id, v_reviewer, 'pending_review', p_decision, p_reason);

  RETURN v_session;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.review_challenge_session(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_challenge_session(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.settle_challenge_reward(
  p_session_id UUID,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_session public.challenge_sessions%ROWTYPE;
  v_challenge public.challenges%ROWTYPE;
  v_platform_cents BIGINT;
  v_creator_cents BIGINT;
  v_prize_cents BIGINT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_session FROM public.challenge_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found';
  END IF;

  IF v_session.reward_settled THEN
    RETURN jsonb_build_object('settled', true, 'duplicate', true, 'session_id', p_session_id);
  END IF;

  IF v_session.status <> 'approved' THEN
    RAISE EXCEPTION 'Only approved sessions can be settled (current status: %)', v_session.status;
  END IF;

  SELECT * INTO v_challenge FROM public.challenges WHERE id = v_session.challenge_id;

  INSERT INTO public.wallet_accounts (user_id) VALUES (v_session.user_id) ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.wallet_accounts
  SET xp_total = xp_total + v_challenge.xp_reward,
      nura_points = nura_points + v_challenge.nura_points_reward,
      updated_at = now()
  WHERE user_id = v_session.user_id;

  INSERT INTO public.wallet_transactions (
    user_id, session_id, tx_type, amount_cents, xp_delta, nura_points_delta, idempotency_key
  ) VALUES (
    v_session.user_id, p_session_id, 'xp_credit', 0, v_challenge.xp_reward, v_challenge.nura_points_reward, p_idempotency_key || ':xp'
  ) ON CONFLICT (idempotency_key) DO NOTHING;

  IF v_challenge.requires_financial_stake AND v_challenge.prize_pool_cents > 0 THEN
    v_platform_cents := FLOOR(v_challenge.prize_pool_cents * 0.10);
    v_creator_cents := FLOOR(v_challenge.prize_pool_cents * 0.02);
    v_prize_cents := v_challenge.prize_pool_cents - v_platform_cents - v_creator_cents;

    INSERT INTO public.financial_ledger (challenge_id, session_id, beneficiary_type, beneficiary_user_id, amount_cents, share_bps, idempotency_key)
    VALUES
      (v_challenge.id, p_session_id, 'platform', NULL, v_platform_cents, 1000, p_idempotency_key || ':platform'),
      (v_challenge.id, p_session_id, 'creator', v_challenge.creator_id, v_creator_cents, 200, p_idempotency_key || ':creator'),
      (v_challenge.id, p_session_id, 'prize_winner', v_session.user_id, v_prize_cents, 8800, p_idempotency_key || ':winner')
    ON CONFLICT (idempotency_key) DO NOTHING;

    UPDATE public.wallet_accounts
    SET available_cents = available_cents + v_prize_cents, updated_at = now()
    WHERE user_id = v_session.user_id;
  END IF;

  UPDATE public.challenge_sessions SET reward_settled = TRUE, updated_at = now() WHERE id = p_session_id;

  RETURN jsonb_build_object('settled', true, 'duplicate', false, 'session_id', p_session_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.settle_challenge_reward(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.settle_challenge_reward(UUID, TEXT) TO authenticated;
