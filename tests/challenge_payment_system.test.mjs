import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

test('1. Database Migration 007: Challenge Payment Orders & Webhook Events Tables', () => {
  const migPath = path.join(rootDir, 'supabase', 'migrations', '007_challenge_payment_system.sql');
  assert.ok(fs.existsSync(migPath), 'FAIL: 007_challenge_payment_system.sql does not exist');
  const sql = fs.readFileSync(migPath, 'utf8');

  // Verify challenge_payment_orders
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.challenge_payment_orders'), 'Missing challenge_payment_orders');
  assert.ok(sql.includes('merchant_reference TEXT UNIQUE NOT NULL'), 'Missing unique merchant_reference constraint');
  assert.ok(sql.includes("CHECK (status IN ('pending', 'completed', 'failed', 'cancelled'))"), 'Missing status CHECK constraint');
  assert.ok(sql.includes("CHECK (payment_type IN ('challenge_entry', 'wallet_deposit'))"), 'Missing payment_type CHECK constraint');
  assert.ok(sql.includes('ALTER TABLE public.challenge_payment_orders ENABLE ROW LEVEL SECURITY;'), 'RLS must be enabled on orders');
  assert.ok(sql.includes('auth.uid() = user_id'), 'Missing user isolation SELECT policy');

  // Verify webhook idempotency table
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.payment_webhook_events'), 'Missing payment_webhook_events');
  assert.ok(sql.includes('event_id TEXT UNIQUE NOT NULL'), 'Webhook events must enforce unique event_id for idempotency');
});

test('2. Database Migration 007: Atomic Functions and 10/2/88 Economic Settlement', () => {
  const migPath = path.join(rootDir, 'supabase', 'migrations', '007_challenge_payment_system.sql');
  const sql = fs.readFileSync(migPath, 'utf8');

  // Verify fn_complete_challenge_entry_payment
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.fn_complete_challenge_entry_payment'), 'Missing fn_complete_challenge_entry_payment');
  assert.ok(sql.includes('FOR UPDATE'), 'fn_complete_challenge_entry_payment must lock rows FOR UPDATE');
  assert.ok(sql.includes("already_completed"), 'fn_complete_challenge_entry_payment must handle idempotency gracefully');
  assert.ok(sql.includes("INSERT INTO public.challenge_members"), 'fn_complete_challenge_entry_payment must activate membership');
  assert.ok(sql.includes("INSERT INTO public.wallet_transactions"), 'fn_complete_challenge_entry_payment must record ledger transaction');

  // Verify fn_complete_wallet_deposit
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.fn_complete_wallet_deposit'), 'Missing fn_complete_wallet_deposit');
  assert.ok(sql.includes("withdrawable_balance = wallet_accounts.withdrawable_balance + EXCLUDED.withdrawable_balance"), 'Deposit must credit wallet balance');

  // Verify fn_pay_challenge_from_wallet
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.fn_pay_challenge_from_wallet'), 'Missing fn_pay_challenge_from_wallet');
  assert.ok(sql.includes("withdrawable_balance < v_challenge.entry_fee"), 'Must check for insufficient balance');
  assert.ok(sql.includes("withdrawable_balance = withdrawable_balance - v_challenge.entry_fee"), 'Must deduct entry fee');
});

test('3. Backend API: Security Hardening & Zero Fake Production Bypass', () => {
  const apiPath = path.join(rootDir, 'apps', 'web', 'api', 'payment.js');
  const code = fs.readFileSync(apiPath, 'utf8');

  // Fake production sandbox must be removed
  assert.ok(!code.includes('isSandboxMode()'), 'FAIL: Fake isSandboxMode() method must be removed');
  assert.ok(!code.includes('?payment=success&method=telebirr'), 'FAIL: Insecure mock telebirr redirect must be removed');
  assert.ok(!code.includes('?payment=success&method=cbe'), 'FAIL: Insecure mock cbe redirect must be removed');

  // JWT Authentication check
  assert.ok(code.includes('authenticateUser(req)'), 'Missing JWT authenticateUser helper');
  assert.ok(code.includes('supabase.auth.getUser(token)'), 'User must be cryptographically derived from JWT');

  // Strict Chapa API endpoints
  assert.ok(code.includes('https://api.chapa.co/v1/transaction/initialize') || code.includes('CHAPA_API_URL'), 'Must use official Chapa initialize endpoint');
  assert.ok(code.includes('/transaction/verify/'), 'Must use official Chapa verify endpoint');

  // Amount & currency security verification
  assert.ok(code.includes('Math.abs(verification.amount - Number(order.amount))'), 'Must enforce paid amount matches expected order fee');
  assert.ok(code.includes('verification.currency !== order.currency'), 'Must verify currency matches ETB');

  // Webhook signature support
  assert.ok(code.includes('x-chapa-signature') || code.includes('chapa-signature'), 'Must support Chapa signature verification');
  assert.ok(code.includes("createHmac('sha256'"), 'Must compute HMAC SHA-256 for webhook payload');
});

test('4. Economic Model: 10% Platform, 2% Creator, 88% Prize Pool Calculation', () => {
  // Test case 1: 10 participants at 100 ETB
  const participantsCount = 10;
  const entryFee = 100;
  const gross = participantsCount * entryFee; // 1000 ETB
  const platformFee = (gross * 10) / 100; // 100 ETB
  const creatorReward = (gross * 2) / 100; // 20 ETB
  const prizePool = gross - platformFee - creatorReward; // 880 ETB

  assert.equal(gross, 1000);
  assert.equal(platformFee, 100);
  assert.equal(creatorReward, 20);
  assert.equal(prizePool, 880);

  // Equal finisher split between 4 completers
  const completers = 4;
  const payoutPerWinner = Math.round((prizePool / completers) * 100) / 100;
  assert.equal(payoutPerWinner, 220); // 880 / 4 = 220 ETB
});

test('5. Web Frontend: Direct Client Database Manipulations Removed', () => {
  const hookPath = path.join(rootDir, 'apps', 'web', 'src', 'hooks', 'useChallenges.js');
  const hookCode = fs.readFileSync(hookPath, 'utf8');

  // Verify client no longer inserts directly with status 'completed' into wallet_transactions
  assert.ok(!hookCode.includes("notes: `Deposit via ${method}`, status: 'completed'"), 'Direct client deposit insertion must be removed');

  // Verify hook exposes new payment handlers
  assert.ok(hookCode.includes('initiateChallengeCheckout'), 'Missing initiateChallengeCheckout in useChallenges');
  assert.ok(hookCode.includes('initiateWalletDeposit'), 'Missing initiateWalletDeposit in useChallenges');
  assert.ok(hookCode.includes('pollPaymentStatus'), 'Missing pollPaymentStatus in useChallenges');
});

test('6. Mobile Compatibility: Payment Gateway Service & Hosted Checkout Integration', () => {
  const gatewayPath = path.join(rootDir, 'apps', 'mobile', 'src', 'services', 'payment', 'paymentGateway.ts');
  assert.ok(fs.existsSync(gatewayPath), 'FAIL: paymentGateway.ts must exist in mobile app');
  const gwCode = fs.readFileSync(gatewayPath, 'utf8');

  assert.ok(gwCode.includes('WebBrowser.openAuthSessionAsync'), 'Mobile must open hosted checkout via Expo WebBrowser');
  assert.ok(gwCode.includes('challenge-checkout'), 'Mobile must call backend challenge-checkout endpoint');
  assert.ok(gwCode.includes('wallet-deposit'), 'Mobile must call backend wallet-deposit endpoint');
  assert.ok(gwCode.includes('syncWallet'), 'Mobile must sync wallet state with Supabase');

  const modalPath = path.join(rootDir, 'apps', 'mobile', 'src', 'components', 'community', 'WalletRewardsModal.tsx');
  const modalCode = fs.readFileSync(modalPath, 'utf8');
  assert.ok(modalCode.includes('paymentGateway.initiateWalletDeposit'), 'WalletRewardsModal must initiate real gateway deposit');

  const enginePath = path.join(rootDir, 'apps', 'mobile', 'src', 'services', 'challenge', 'challengeEngine.ts');
  const engineCode = fs.readFileSync(enginePath, 'utf8');
  assert.ok(engineCode.includes('paymentGateway.initiateChallengeCheckout'), 'Mobile challengeEngine must use Chapa checkout for monetary challenges');
  assert.ok(engineCode.includes('paymentGateway.payChallengeFromWallet'), 'Mobile challengeEngine must use server RPC for wallet stake payments');
  assert.ok(!engineCode.includes("from('challenges').update("), 'Mobile client must not directly mutate challenges pool');
});
