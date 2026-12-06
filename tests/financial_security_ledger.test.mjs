import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import paymentHandler, {
  __setTestDeps,
  __resetTestDeps,
  checkRateLimit,
  sanitizeReturnUrl,
  timingSafeEqualHex,
} from '../apps/web/api/payment.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function createMockRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    body: null,
    redirectUrl: null,
    headers,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
    redirect(code, url) {
      res.statusCode = code;
      res.redirectUrl = url;
      return res;
    },
    end() {
      return res;
    },
  };
  return res;
}

test('1. Return URL sanitizer rejects open redirects and allows trusted web & deep-link schemes', () => {
  const fallback = 'https://nuracare.pro.et/?default=1';
  assert.equal(sanitizeReturnUrl('https://evil.example/phish', fallback), fallback);
  assert.equal(sanitizeReturnUrl('javascript:alert(1)', fallback), fallback);
  assert.equal(sanitizeReturnUrl('http://nuracare.pro.et/insecure', fallback), fallback);
  assert.equal(sanitizeReturnUrl('https://nuracare.pro.et/?challenge_payment=verifying', fallback), 'https://nuracare.pro.et/?challenge_payment=verifying');
  assert.equal(sanitizeReturnUrl('https://nuracare.vercel.app/done', fallback), 'https://nuracare.vercel.app/done');
  assert.equal(sanitizeReturnUrl('http://localhost:5173/return', fallback), 'http://localhost:5173/return');
  assert.equal(sanitizeReturnUrl('nuracare://payment-return', fallback), 'nuracare://payment-return');
  assert.equal(sanitizeReturnUrl('exp://127.0.0.1:8081/--/wallet-return', fallback), 'exp://127.0.0.1:8081/--/wallet-return');
});

test('2. Rate limiter and timingSafeEqualHex enforce strict request bounds & constant-time matching', () => {
  __resetTestDeps();
  const reqA = { headers: { 'x-forwarded-for': '198.51.100.10' }, socket: {} };
  const reqB = { headers: { 'x-forwarded-for': '198.51.100.11' }, socket: {} };

  assert.equal(checkRateLimit(reqA, 'checkout', 2, 60_000), true);
  assert.equal(checkRateLimit(reqA, 'checkout', 2, 60_000), true);
  assert.equal(checkRateLimit(reqA, 'checkout', 2, 60_000), false);
  // Separate IP has independent bucket
  assert.equal(checkRateLimit(reqB, 'checkout', 2, 60_000), true);

  assert.equal(timingSafeEqualHex('abcdef1234', 'abcdef1234'), true);
  assert.equal(timingSafeEqualHex('abcdef1234', 'abcdef1235'), false);
  assert.equal(timingSafeEqualHex('short', 'muchlonger'), false);
  assert.equal(timingSafeEqualHex('', 'nonempty'), false);
});

test('3. Payment API enforces JWT authentication, compliance gate, and server-side plan validation', async () => {
  const prevSecret = process.env.CHAPA_SECRET_KEY;
  const prevApproved = process.env.CHAPA_COMPLIANCE_APPROVED;

  try {
    __resetTestDeps();
    process.env.CHAPA_SECRET_KEY = 'CHASECK_LIVE-testonly';
    delete process.env.CHAPA_COMPLIANCE_APPROVED;

    const liveBlockedRes = createMockRes();
    await paymentHandler(
      { method: 'POST', query: { action: 'chapa-checkout' }, headers: { host: 'nuracare.pro.et' }, body: { planId: 'premium' } },
      liveBlockedRes
    );
    assert.equal(liveBlockedRes.statusCode, 403);
    assert.match(liveBlockedRes.body.error, /CHAPA_COMPLIANCE_APPROVED/);

    process.env.CHAPA_SECRET_KEY = 'CHASECK_TEST-sandboxkey';
    __setTestDeps({
      getSupabase: () => ({
        auth: { getUser: async () => ({ data: { user: null }, error: new Error('Invalid JWT') }) },
      }),
    });

    const unauthRes = createMockRes();
    await paymentHandler(
      { method: 'POST', query: { action: 'challenge-checkout' }, headers: { host: 'nuracare.pro.et' }, body: { challengeId: 'ch-1' } },
      unauthRes
    );
    assert.equal(unauthRes.statusCode, 401);

    // Valid authenticated user but tampered/unknown plan ID
    const mockSupabase = {
      auth: { getUser: async () => ({ data: { user: { id: 'user-123', email: 'test@nuracare.pro.et' } }, error: null }) },
      from(table) {
        return {
          select() { return this; },
          eq() { return this; },
          async maybeSingle() {
            if (table === 'subscription_plans') return { data: null, error: null };
            return { data: null, error: null };
          },
        };
      },
    };
    __setTestDeps({ getSupabase: () => mockSupabase });

    const invalidPlanRes = createMockRes();
    await paymentHandler(
      {
        method: 'POST',
        query: { action: 'chapa-checkout' },
        headers: { host: 'nuracare.pro.et', authorization: 'Bearer valid-jwt' },
        body: { planId: 'basic', amount: 1 },
      },
      invalidPlanRes
    );
    assert.equal(invalidPlanRes.statusCode, 400);
  } finally {
    __resetTestDeps();
    if (prevSecret === undefined) delete process.env.CHAPA_SECRET_KEY; else process.env.CHAPA_SECRET_KEY = prevSecret;
    if (prevApproved === undefined) delete process.env.CHAPA_COMPLIANCE_APPROVED; else process.env.CHAPA_COMPLIANCE_APPROVED = prevApproved;
  }
});

test('4. Chapa webhook verifies HMAC-SHA256 signature, rejects amount mismatch, and triggers atomic reversal', async () => {
  const prevSecret = process.env.CHAPA_SECRET_KEY;
  const prevWebhookSecret = process.env.CHAPA_WEBHOOK_SECRET;

  try {
    __resetTestDeps();
    process.env.CHAPA_SECRET_KEY = 'CHASECK_TEST-sandboxkey';
    process.env.CHAPA_WEBHOOK_SECRET = 'whsec_super_secret_123';

    const rpcCalls = [];
    const updatedOrders = [];
    let currentOrder = {
      id: 'ord-1',
      user_id: 'user-1',
      amount: 500,
      currency: 'ETB',
      payment_type: 'wallet_deposit',
      merchant_reference: 'NC-DEP-100',
      status: 'pending',
      metadata: {},
    };
    let chapaVerifyPayload = {
      status: 'success',
      data: {
        status: 'success',
        amount: '1.00', // Tampered amount!
        currency: 'ETB',
        reference: 'CHAPA-REF-1',
        tx_ref: 'NC-DEP-100',
      },
    };

    const mockSupabase = {
      from(table) {
        return {
          select() { return this; },
          eq() { return this; },
          async single() {
            if (table === 'challenge_payment_orders') return { data: currentOrder, error: null };
            return { data: null, error: null };
          },
          async maybeSingle() {
            if (table === 'payment_webhook_events') return { data: null, error: null };
            return { data: null, error: null };
          },
          upsert: async () => ({ error: null }),
          update(patch) {
            if (table === 'challenge_payment_orders') updatedOrders.push(patch);
            return { eq: async () => ({ error: null }) };
          },
        };
      },
      async rpc(fnName, params) {
        rpcCalls.push({ fnName, params });
        return { data: { success: true, reversed: true }, error: null };
      },
    };

    __setTestDeps({
      getSupabase: () => mockSupabase,
      fetch: async () => ({
        ok: true,
        async json() {
          return chapaVerifyPayload;
        },
      }),
    });

    const bodyObj = { tx_ref: 'NC-DEP-100', event: 'charge.success', id: 'evt-1' };
    const rawBody = JSON.stringify(bodyObj);

    // 4a. Reject unsigned webhook
    const noSigRes = createMockRes();
    await paymentHandler(
      { method: 'POST', query: { action: 'chapa-webhook' }, headers: {}, body: bodyObj, rawBody },
      noSigRes
    );
    assert.equal(noSigRes.statusCode, 401);

    // 4b. Reject forged signature
    const badSigRes = createMockRes();
    await paymentHandler(
      {
        method: 'POST',
        query: { action: 'chapa-webhook' },
        headers: { 'x-chapa-signature': 'deadbeef' },
        body: bodyObj,
        rawBody,
      },
      badSigRes
    );
    assert.equal(badSigRes.statusCode, 401);

    // 4c. Valid HMAC but tampered Chapa paid amount (1 ETB vs 500 ETB order)
    const validSig = crypto.createHmac('sha256', process.env.CHAPA_WEBHOOK_SECRET).update(rawBody).digest('hex');
    const mismatchRes = createMockRes();
    await paymentHandler(
      {
        method: 'POST',
        query: { action: 'chapa-webhook' },
        headers: { 'x-chapa-signature': validSig },
        body: bodyObj,
        rawBody,
      },
      mismatchRes
    );
    assert.equal(mismatchRes.statusCode, 200);
    assert.equal(mismatchRes.body.result.success, false);
    assert.match(mismatchRes.body.result.error, /amount does not match/i);
    assert.equal(updatedOrders.some((o) => o.metadata?.security_flag === 'AMOUNT_MISMATCH'), true);

    // 4d. Completed order later reversed by Chapa -> triggers fn_reverse_completed_order
    currentOrder = { ...currentOrder, status: 'completed' };
    chapaVerifyPayload = {
      status: 'success',
      data: {
        status: 'refunded',
        amount: '500.00',
        currency: 'ETB',
        reference: 'CHAPA-REF-1',
        tx_ref: 'NC-DEP-100',
      },
    };
    const revBodyObj = { tx_ref: 'NC-DEP-100', event: 'charge.refunded', id: 'evt-2' };
    const revRaw = JSON.stringify(revBodyObj);
    const revSig = crypto.createHmac('sha256', process.env.CHAPA_WEBHOOK_SECRET).update(revRaw).digest('hex');

    const revRes = createMockRes();
    await paymentHandler(
      {
        method: 'POST',
        query: { action: 'chapa-webhook' },
        headers: { 'x-chapa-signature': revSig },
        body: revBodyObj,
        rawBody: revRaw,
      },
      revRes
    );
    assert.equal(revRes.statusCode, 200);
    assert.equal(revRes.body.result.reversed, true);
    assert.equal(rpcCalls.length, 1);
    assert.equal(rpcCalls[0].fnName, 'fn_reverse_completed_order');
    assert.equal(rpcCalls[0].params.p_new_status, 'refunded');
  } finally {
    __resetTestDeps();
    if (prevSecret === undefined) delete process.env.CHAPA_SECRET_KEY; else process.env.CHAPA_SECRET_KEY = prevSecret;
    if (prevWebhookSecret === undefined) delete process.env.CHAPA_WEBHOOK_SECRET; else process.env.CHAPA_WEBHOOK_SECRET = prevWebhookSecret;
  }
});

test('5. Migration 008 enforces ledger immutability, zero point default, signed debit, and RPC locks', () => {
  const mig8Path = path.join(rootDir, 'supabase', 'migrations', '008_financial_ledger_and_security.sql');
  assert.ok(fs.existsSync(mig8Path), '008_financial_ledger_and_security.sql must exist');
  const sql = fs.readFileSync(mig8Path, 'utf8');

  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.financial_ledger'), 'Missing financial_ledger table');
  assert.ok(sql.includes('BEFORE UPDATE OR DELETE ON public.financial_ledger'), 'financial_ledger must block UPDATE/DELETE');
  assert.ok(sql.includes('ALTER COLUMN nura_points SET DEFAULT 0'), 'nura_points default must be 0');
  assert.ok(sql.includes("'self_report', 'self_reported'"), 'Must accept both self_report and self_reported');
  assert.ok(sql.includes("'stake_entry', -v_order.amount"), 'Chapa stake_entry ledger row must be signed negative debit');
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.fn_reverse_completed_order'), 'Missing atomic reversal function');
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.fn_award_challenge_xp'), 'Missing authenticated XP RPC');
  assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.fn_reverse_completed_order(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;'));
  assert.ok(sql.includes('GRANT EXECUTE ON FUNCTION public.fn_reverse_completed_order(UUID, TEXT, TEXT) TO service_role;'));
});

test('6. Mobile and web source contain zero fabricated ETB balances or mock push tokens', () => {
  const challengesHub = fs.readFileSync(path.join(rootDir, 'apps', 'mobile', 'src', 'components', 'community', 'ChallengesHub.tsx'), 'utf8');
  assert.equal(challengesHub.includes('4,250 ETB'), false, 'ChallengesHub must not display hardcoded 4,250 ETB');

  const mobileNotifs = fs.readFileSync(path.join(rootDir, 'apps', 'mobile', 'src', 'utils', 'notifications.ts'), 'utf8');
  assert.equal(mobileNotifs.includes('mock-push-token'), false, 'Must not return mock-push-token');

  const mobileCal = fs.readFileSync(path.join(rootDir, 'apps', 'mobile', 'src', 'shared', 'ethiopianCalendar.ts'), 'utf8');
  assert.ok(mobileCal.includes('islamic-umalqura'), 'Mobile calendar must use real lunar calculation');

  const webCal = fs.readFileSync(path.join(rootDir, 'apps', 'web', 'src', 'lib', 'ethiopianCalendar.js'), 'utf8');
  assert.ok(webCal.includes('islamic-umalqura'), 'Web calendar must use real lunar calculation');
});
