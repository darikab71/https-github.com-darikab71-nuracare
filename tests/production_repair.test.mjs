import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// Helper to import TypeScript modules via Node 24's built-in type stripping
const oauthMod = await import('../apps/mobile/src/services/auth/oauthCallback.ts');
const verifMod = await import('../packages/shared/src/verificationEngine.ts');

test('Auth 1: parseOAuthCallbackUrl extracts PKCE code and error params', () => {
  const pkce = oauthMod.parseOAuthCallbackUrl('nuracare://auth/callback?code=pkce_12345&state=abc');
  assert.equal(pkce.code, 'pkce_12345');
  assert.equal(pkce.error, null);

  const denied = oauthMod.parseOAuthCallbackUrl(
    'nuracare://auth/callback?error=access_denied&error_description=User+cancelled+login'
  );
  assert.equal(denied.error, 'access_denied');
  assert.equal(denied.errorDescription, 'User cancelled login');
});

test('Auth 2: completeSupabaseOAuthCallback exchanges PKCE code and verifies session', async () => {
  let exchangedCode = null;
  const mockClient = {
    auth: {
      exchangeCodeForSession: async (code) => {
        exchangedCode = code;
        return { data: { session: { user: { id: 'u-1' }, access_token: 'tok' } }, error: null };
      },
      setSession: async () => {
        throw new Error('Should not use setSession when PKCE code is present');
      },
      getSession: async () => ({ data: { session: null }, error: null }),
    },
  };

  const session = await oauthMod.completeSupabaseOAuthCallback(
    'nuracare://auth/callback?code=valid_pkce_code',
    mockClient
  );
  assert.equal(exchangedCode, 'valid_pkce_code');
  assert.equal(session.user.id, 'u-1');
});

test('Auth 3: completeSupabaseOAuthCallback rejects expired code, missing code, and provider errors', async () => {
  const expiredClient = {
    auth: {
      exchangeCodeForSession: async () => ({
        data: { session: null },
        error: { message: 'Authorization code expired' },
      }),
      setSession: async () => ({ data: { session: null }, error: null }),
      getSession: async () => ({ data: { session: null }, error: null }),
    },
  };

  await assert.rejects(
    () => oauthMod.completeSupabaseOAuthCallback('nuracare://auth/callback?code=old_code', expiredClient),
    /expired/i
  );

  await assert.rejects(
    () => oauthMod.completeSupabaseOAuthCallback('nuracare://auth/callback', expiredClient),
    /missing an authorization code/i
  );

  await assert.rejects(
    () => oauthMod.completeSupabaseOAuthCallback('nuracare://auth/callback?error=access_denied', expiredClient),
    /access_denied/i
  );
});

test('Verification 1: Client cannot transition session to approved, rejected, or failed', () => {
  assert.equal(verifMod.canTransitionVerificationState('created', 'ready', 'client'), true);
  assert.equal(verifMod.canTransitionVerificationState('live', 'paused', 'client'), true);
  assert.equal(verifMod.canTransitionVerificationState('paused', 'live', 'client'), true);
  assert.equal(verifMod.canTransitionVerificationState('live', 'submitted', 'client'), true);

  assert.equal(verifMod.canTransitionVerificationState('live', 'approved', 'client'), false);
  assert.equal(verifMod.canTransitionVerificationState('submitted', 'approved', 'client'), false);
  assert.equal(verifMod.canTransitionVerificationState('pending_review', 'approved', 'client'), false);
  assert.equal(verifMod.canTransitionVerificationState('pending_review', 'rejected', 'client'), false);

  assert.equal(verifMod.canTransitionVerificationState('pending_review', 'approved', 'reviewer'), true);
  assert.equal(verifMod.canTransitionVerificationState('pending_review', 'rejected', 'reviewer'), true);
});

test('Verification 2: Disabled methods and self-reported financial challenges are blocked', () => {
  const cam = verifMod.isMethodAllowedForChallenge({
    method: 'camera_pose',
    allowedMethods: ['camera_pose', 'evidence'],
    hasFinancialReward: false,
  });
  assert.equal(cam.ok, false);

  const selfFin = verifMod.isMethodAllowedForChallenge({
    method: 'self_reported',
    allowedMethods: ['self_reported', 'evidence'],
    hasFinancialReward: true,
  });
  assert.equal(selfFin.ok, false);

  const evFin = verifMod.isMethodAllowedForChallenge({
    method: 'evidence',
    allowedMethods: ['evidence'],
    hasFinancialReward: true,
  });
  assert.equal(evFin.ok, true);
});

test('Verification 3: Financial ledger split preserves 10% platform, 2% creator, 88% prize', () => {
  const split = verifMod.calculateChallengePrizeSplit(10000);
  assert.equal(split.platformFeeCents, 1000);
  assert.equal(split.creatorFeeCents, 200);
  assert.equal(split.prizePoolCents, 8800);
  assert.equal(split.platformFeeCents + split.creatorFeeCents + split.prizePoolCents, 10000);
});

test('Migrations: Challenge RPCs enforce anti-self-approval, search_path, and REVOKE FROM PUBLIC', () => {
  const sql = fs.readFileSync(
    path.join(rootDir, 'supabase', 'migrations', '202612130002_challenges_verification_and_ledger.sql'),
    'utf8'
  );
  assert.ok(sql.includes('IF v_session.user_id = v_reviewer THEN'));
  assert.ok(sql.includes('SET search_path = public'));
  assert.ok(sql.includes('REVOKE EXECUTE ON FUNCTION public.review_challenge_session'));
  assert.ok(sql.includes('REVOKE EXECUTE ON FUNCTION public.settle_challenge_reward'));
  assert.ok(sql.includes('CREATE POLICY "Users read own sessions or reviewers read pending."'));
});

test('Notifications: Stub mock-push-token removed and migration defines RLS + event_id dedup', () => {
  const notifUtil = fs.readFileSync(
    path.join(rootDir, 'apps', 'mobile', 'src', 'utils', 'notifications.ts'),
    'utf8'
  );
  assert.ok(!notifUtil.includes('mock-push-token'));

  const notifSql = fs.readFileSync(
    path.join(rootDir, 'supabase', 'migrations', '202612130003_notifications_and_push_tokens.sql'),
    'utf8'
  );
  assert.ok(notifSql.includes('UNIQUE (user_id, event_id)'));
  assert.ok(notifSql.includes('ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;'));
  assert.ok(notifSql.includes('ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;'));
});

test('Challenge Modal & Media Upload: Simulated pose/distance and local URI fallback removed', () => {
  const modalCode = fs.readFileSync(
    path.join(rootDir, 'apps', 'mobile', 'src', 'components', 'community', 'ActiveChallengeSessionModal.tsx'),
    'utf8'
  );
  assert.ok(!modalCode.includes('AI Pose Tracking Activated'));
  assert.ok(!modalCode.includes('handlePerformRep'));
  assert.ok(!modalCode.includes('setDistanceKm'));

  const uploadCode = fs.readFileSync(
    path.join(rootDir, 'apps', 'mobile', 'src', 'services', 'community', 'mediaUpload.ts'),
    'utf8'
  );
  assert.ok(!uploadCode.includes('return media.uri;'));
  assert.ok(uploadCode.includes('validateMediaAsset'));
});
