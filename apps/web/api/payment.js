import { createRequire } from 'module';
import crypto from 'crypto';

const require = createRequire(import.meta.url);

// ─── Environment & Clients ───────────────────────────────────────────────────
function defaultGetSupabase() {
  const { createClient } = require('@supabase/supabase-js');
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) {
    throw new Error('Missing server Supabase credentials (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required)');
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let _getSupabaseImpl = defaultGetSupabase;
let _fetchImpl = (...args) => globalThis.fetch(...args);

function getSupabase() {
  return _getSupabaseImpl();
}

export function __setTestDeps({ getSupabase: customGetSupabase, fetch: customFetch } = {}) {
  if (customGetSupabase) _getSupabaseImpl = customGetSupabase;
  if (customFetch) _fetchImpl = customFetch;
}

export function __resetTestDeps() {
  _getSupabaseImpl = defaultGetSupabase;
  _fetchImpl = (...args) => globalThis.fetch(...args);
  rateBuckets.clear();
}

function generateRef(prefix = 'NC') {
  const ts = Date.now();
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

const CHAPA_API_URL = process.env.CHAPA_API_URL || 'https://api.chapa.co/v1';

const FALLBACK_SUBSCRIPTION_PLANS = {
  plus: { id: 'plus', name: 'Plus', amount: 150, currency: 'ETB' },
  premium: { id: 'premium', name: 'Premium', amount: 300, currency: 'ETB' },
};

const ALLOWED_ORIGINS = new Set([
  'https://nuracare.pro.et',
  'https://www.nuracare.pro.et',
  'https://nuracare.vercel.app',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
]);

// Sliding-window in-memory rate limiter per IP/action (protects checkout & webhooks)
const rateBuckets = new Map();
export function checkRateLimit(req, bucketKey, maxRequests = 30, windowMs = 60_000) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = forwarded || req.socket?.remoteAddress || 'unknown';
  const key = `${bucketKey}:${ip}`;
  const now = Date.now();
  const history = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (history.length >= maxRequests) {
    return false;
  }
  history.push(now);
  rateBuckets.set(key, history);
  return true;
}

export function sanitizeReturnUrl(candidateUrl, defaultUrl) {
  if (!candidateUrl || typeof candidateUrl !== 'string') return defaultUrl;
  const trimmed = candidateUrl.trim();
  if (
    trimmed.startsWith('nuracare://') ||
    trimmed.startsWith('exp://')
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const origin = `${parsed.protocol}//${parsed.host}`;
    if (ALLOWED_ORIGINS.has(origin) && (parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return parsed.toString();
    }
  } catch {
    return defaultUrl;
  }
  return defaultUrl;
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Chapa-Signature, Chapa-Signature');
}

export function timingSafeEqualHex(a, b) {
  if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a.trim(), 'utf8');
  const bufB = Buffer.from(b.trim(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function checkComplianceGate() {
  const secretKey = process.env.CHAPA_SECRET_KEY || '';
  const isTestKey = secretKey.includes('_TEST') || secretKey.startsWith('CHASECK_TEST');
  const approved = process.env.CHAPA_COMPLIANCE_APPROVED === 'true';

  if (!secretKey) {
    return { allowed: false, status: 503, error: 'Chapa payment gateway is not configured on the server.' };
  }
  if (!isTestKey && !approved) {
    return {
      allowed: false,
      status: 403,
      error: 'Live financial transactions are disabled pending Chapa merchant compliance approval (CHAPA_COMPLIANCE_APPROVED).',
    };
  }
  return { allowed: true, isTestKey };
}

// ─── Authentication Helper ───────────────────────────────────────────────────
async function authenticateUser(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { error: 'Missing or invalid Authorization header', status: 401 };
  }
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { error: 'Empty token', status: 401 };
  }

  const supabase = getSupabase();
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) {
    return { error: 'Unauthorized: invalid or expired session token', status: 401 };
  }
  return { user };
}

// ─── Chapa Gateway Integration ────────────────────────────────────────────────
async function initializeChapaTransaction({
  amount,
  currency = 'ETB',
  email,
  firstName,
  lastName,
  txRef,
  callbackUrl,
  returnUrl,
  title,
  description,
}) {
  const secretKey = process.env.CHAPA_SECRET_KEY;
  if (!secretKey) {
    throw new Error('CHAPA_SECRET_KEY is not configured in server environment');
  }

  const payload = {
    amount: String(amount),
    currency,
    email: email || 'participant@nuracare.pro.et',
    first_name: firstName || 'NuraCare',
    last_name: lastName || 'User',
    tx_ref: txRef,
    callback_url: callbackUrl,
    return_url: returnUrl,
    customization: {
      title: (title || 'NuraCare').substring(0, 16),
      description: description || 'NuraCare Chapa Payment',
    },
  };

  const response = await _fetchImpl(`${CHAPA_API_URL}/transaction/initialize`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json();
  if (data.status === 'success' && data.data?.checkout_url) {
    return {
      success: true,
      checkoutUrl: data.data.checkout_url,
      providerRef: data.data?.reference || null,
    };
  }
  console.error('[Chapa Init Error]', data);
  throw new Error(typeof data.message === 'string' ? data.message : 'Chapa checkout initialization failed');
}

async function verifyChapaTransaction(txRef) {
  const secretKey = process.env.CHAPA_SECRET_KEY;
  if (!secretKey) {
    throw new Error('CHAPA_SECRET_KEY is not configured in server environment');
  }

  const response = await _fetchImpl(`${CHAPA_API_URL}/transaction/verify/${encodeURIComponent(txRef)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${secretKey}` },
  });

  const data = await response.json();
  if (data.status === 'success' && data.data) {
    return {
      success: true,
      status: String(data.data.status || '').toLowerCase(),
      amount: parseFloat(data.data.amount),
      currency: data.data.currency,
      providerRef: data.data.reference || data.data.transaction_reference,
      txRef: data.data.tx_ref,
      mode: data.data.mode || null,
      raw: data.data,
    };
  }
  return {
    success: false,
    message: data.message || 'Payment verification check returned negative status',
    raw: data,
  };
}

// ─── Flow A: Challenge Entry Fee Checkout ────────────────────────────────────
async function handleChallengeCheckout(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const gate = checkComplianceGate();
  if (!gate.allowed) return res.status(gate.status).json({ error: gate.error });

  const auth = await authenticateUser(req);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  const user = auth.user;

  const { challengeId, returnUrl } = req.body || {};
  if (!challengeId) return res.status(400).json({ error: 'Missing challengeId parameter' });

  const supabase = getSupabase();

  const { data: challenge, error: cErr } = await supabase
    .from('challenges')
    .select('id, title, is_monetary, entry_fee, currency, status')
    .eq('id', challengeId)
    .single();

  if (cErr || !challenge) return res.status(404).json({ error: 'Challenge not found' });
  if (challenge.status !== 'active') {
    return res.status(400).json({ error: `Cannot join challenge with status: ${challenge.status}` });
  }
  if (!challenge.is_monetary || Number(challenge.entry_fee) <= 0) {
    return res.status(400).json({ error: 'This challenge is free; no payment order required.' });
  }

  const { data: existingMember } = await supabase
    .from('challenge_members')
    .select('id, status')
    .eq('challenge_id', challengeId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (existingMember && existingMember.status === 'active') {
    return res.status(400).json({ error: 'You are already an active participant in this challenge.' });
  }

  const merchantRef = generateRef('NC-CH');
  const amount = Number(challenge.entry_fee);
  const currency = challenge.currency || 'ETB';

  const { data: order, error: orderErr } = await supabase
    .from('challenge_payment_orders')
    .insert({
      user_id: user.id,
      challenge_id: challenge.id,
      amount,
      currency,
      payment_type: 'challenge_entry',
      provider: 'chapa',
      merchant_reference: merchantRef,
      status: 'pending',
      metadata: {
        challenge_title: challenge.title,
        user_email: user.email,
        mode: gate.isTestKey ? 'test' : 'live',
      },
    })
    .select()
    .single();

  if (orderErr) {
    console.error('[Challenge Checkout] Order creation failed:', orderErr);
    return res.status(500).json({ error: 'Failed to create payment order record' });
  }

  const host = req.headers.host || 'nuracare.pro.et';
  const protocol = host.includes('localhost') ? 'http' : 'https';
  const callbackUrl = `${protocol}://${host}/api/payment?action=verify-challenge-payment&merchant_ref=${merchantRef}`;
  const defaultReturnUrl = `${protocol}://${host}/?challenge=${challenge.id}&challenge_payment=verifying&ref=${merchantRef}`;
  const finalReturnUrl = sanitizeReturnUrl(returnUrl, defaultReturnUrl);

  try {
    const chapaResult = await initializeChapaTransaction({
      amount,
      currency,
      email: user.email,
      firstName: user.user_metadata?.first_name || user.user_metadata?.full_name || 'NuraCare',
      lastName: user.user_metadata?.last_name || 'Member',
      txRef: merchantRef,
      callbackUrl,
      returnUrl: finalReturnUrl,
      title: 'NuraCare',
      description: `Entry stake for ${challenge.title}`,
    });

    await supabase
      .from('challenge_payment_orders')
      .update({ checkout_url: chapaResult.checkoutUrl, provider_reference: chapaResult.providerRef })
      .eq('id', order.id);

    return res.status(200).json({
      success: true,
      orderId: order.id,
      merchantReference: merchantRef,
      checkoutUrl: chapaResult.checkoutUrl,
      amount,
      currency,
    });
  } catch (err) {
    console.error('[Challenge Checkout] Chapa initialization error:', err);
    await supabase
      .from('challenge_payment_orders')
      .update({ status: 'failed', metadata: { ...order.metadata, error: err.message } })
      .eq('id', order.id);

    return res.status(502).json({ error: 'Payment gateway unavailable: ' + err.message });
  }
}

// ─── Flow B: Challenge Wallet Deposit Checkout ────────────────────────────────
async function handleWalletDeposit(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const gate = checkComplianceGate();
  if (!gate.allowed) return res.status(gate.status).json({ error: gate.error });

  const auth = await authenticateUser(req);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  const user = auth.user;

  const { amount: rawAmount, returnUrl } = req.body || {};
  const amount = Math.round(parseFloat(rawAmount) * 100) / 100;

  if (isNaN(amount) || amount < 10 || amount > 100000) {
    return res.status(400).json({ error: 'Deposit amount must be between 10 and 100,000 ETB' });
  }

  const supabase = getSupabase();
  const merchantRef = generateRef('NC-DEP');
  const currency = 'ETB';

  const { data: order, error: orderErr } = await supabase
    .from('challenge_payment_orders')
    .insert({
      user_id: user.id,
      amount,
      currency,
      payment_type: 'wallet_deposit',
      provider: 'chapa',
      merchant_reference: merchantRef,
      status: 'pending',
      metadata: {
        user_email: user.email,
        mode: gate.isTestKey ? 'test' : 'live',
      },
    })
    .select()
    .single();

  if (orderErr) {
    console.error('[Wallet Deposit] Order creation failed:', orderErr);
    return res.status(500).json({ error: 'Failed to create deposit order' });
  }

  const host = req.headers.host || 'nuracare.pro.et';
  const protocol = host.includes('localhost') ? 'http' : 'https';
  const callbackUrl = `${protocol}://${host}/api/payment?action=verify-challenge-payment&merchant_ref=${merchantRef}`;
  const defaultReturnUrl = `${protocol}://${host}/?wallet_deposit=verifying&ref=${merchantRef}`;
  const finalReturnUrl = sanitizeReturnUrl(returnUrl, defaultReturnUrl);

  try {
    const chapaResult = await initializeChapaTransaction({
      amount,
      currency,
      email: user.email,
      firstName: user.user_metadata?.first_name || user.user_metadata?.full_name || 'NuraCare',
      lastName: user.user_metadata?.last_name || 'User',
      txRef: merchantRef,
      callbackUrl,
      returnUrl: finalReturnUrl,
      title: 'NuraCare Wallet',
      description: `Deposit ${amount} ETB to NuraCare Wallet`,
    });

    await supabase
      .from('challenge_payment_orders')
      .update({ checkout_url: chapaResult.checkoutUrl, provider_reference: chapaResult.providerRef })
      .eq('id', order.id);

    return res.status(200).json({
      success: true,
      orderId: order.id,
      merchantReference: merchantRef,
      checkoutUrl: chapaResult.checkoutUrl,
      amount,
      currency,
    });
  } catch (err) {
    console.error('[Wallet Deposit] Chapa error:', err);
    await supabase
      .from('challenge_payment_orders')
      .update({ status: 'failed', metadata: { ...order.metadata, error: err.message } })
      .eq('id', order.id);

    return res.status(502).json({ error: 'Payment gateway unavailable: ' + err.message });
  }
}

// ─── Flow C: Join Challenge from Existing Wallet Balance ──────────────────────
async function handleJoinFromWallet(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const auth = await authenticateUser(req);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  const user = auth.user;

  const { challengeId } = req.body || {};
  if (!challengeId) return res.status(400).json({ error: 'Missing challengeId parameter' });

  const supabase = getSupabase();

  try {
    const { data: rpcResult, error: rpcErr } = await supabase.rpc('fn_pay_challenge_from_wallet', {
      p_user_id: user.id,
      p_challenge_id: challengeId,
    });

    if (rpcErr) {
      console.error('[JoinFromWallet] RPC error:', rpcErr);
      return res.status(400).json({ error: rpcErr.message });
    }
    if (!rpcResult?.success) {
      return res.status(400).json({ error: rpcResult?.error || 'Failed to pay challenge from wallet' });
    }
    return res.status(200).json(rpcResult);
  } catch (err) {
    console.error('[JoinFromWallet] Server error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── Flow D: Authenticated Subscription Checkout (Chapa Only) ─────────────────
async function handleChapaSubscriptionCheckout(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const gate = checkComplianceGate();
  if (!gate.allowed) return res.status(gate.status).json({ error: gate.error });

  const auth = await authenticateUser(req);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  const user = auth.user;

  const { planId, planName, returnUrl } = req.body || {};
  const normalizedPlan = String(planId || planName || 'premium').toLowerCase().trim();
  const supabase = getSupabase();

  let plan = null;
  const { data: dbPlan } = await supabase
    .from('subscription_plans')
    .select('id, name, amount, currency, is_active')
    .eq('id', normalizedPlan)
    .eq('is_active', true)
    .maybeSingle();

  if (dbPlan && Number(dbPlan.amount) > 0) {
    plan = {
      id: dbPlan.id,
      name: dbPlan.name,
      amount: Number(dbPlan.amount),
      currency: dbPlan.currency || 'ETB',
    };
  } else {
    plan = FALLBACK_SUBSCRIPTION_PLANS[normalizedPlan] || null;
  }

  if (!plan || Number(plan.amount) <= 0) {
    return res.status(400).json({ error: 'Invalid subscription plan. Allowed: plus, premium' });
  }

  const merchantRef = generateRef('NC-SUB');

  const { data: order, error: orderErr } = await supabase
    .from('challenge_payment_orders')
    .insert({
      user_id: user.id,
      amount: plan.amount,
      currency: plan.currency,
      payment_type: 'subscription',
      provider: 'chapa',
      merchant_reference: merchantRef,
      status: 'pending',
      metadata: {
        plan_id: plan.id,
        plan_name: plan.name,
        user_email: user.email,
        mode: gate.isTestKey ? 'test' : 'live',
      },
    })
    .select()
    .single();

  if (orderErr) {
    console.error('[Subscription Checkout] Order creation failed:', orderErr);
    return res.status(500).json({ error: 'Failed to create subscription order' });
  }

  const host = req.headers.host || 'nuracare.pro.et';
  const protocol = host.includes('localhost') ? 'http' : 'https';
  const callbackUrl = `${protocol}://${host}/api/payment?action=verify-challenge-payment&merchant_ref=${merchantRef}`;
  const defaultReturnUrl = `${protocol}://${host}/?subscription_payment=verifying&ref=${merchantRef}`;
  const finalReturnUrl = sanitizeReturnUrl(returnUrl, defaultReturnUrl);

  try {
    const chapaResult = await initializeChapaTransaction({
      amount: plan.amount,
      currency: plan.currency,
      email: user.email,
      firstName: user.user_metadata?.first_name || user.user_metadata?.full_name || 'NuraCare',
      lastName: user.user_metadata?.last_name || 'Member',
      txRef: merchantRef,
      callbackUrl,
      returnUrl: finalReturnUrl,
      title: `NuraCare ${plan.name}`,
      description: `NuraCare ${plan.name} monthly subscription`,
    });

    await supabase
      .from('challenge_payment_orders')
      .update({ checkout_url: chapaResult.checkoutUrl, provider_reference: chapaResult.providerRef })
      .eq('id', order.id);

    return res.status(200).json({
      success: true,
      orderId: order.id,
      merchantReference: merchantRef,
      checkoutUrl: chapaResult.checkoutUrl,
      amount: plan.amount,
      currency: plan.currency,
      planId: plan.id,
    });
  } catch (err) {
    console.error('[Subscription Checkout] Chapa error:', err);
    await supabase
      .from('challenge_payment_orders')
      .update({ status: 'failed', metadata: { ...order.metadata, error: err.message } })
      .eq('id', order.id);

    return res.status(502).json({ error: 'Payment gateway unavailable: ' + err.message });
  }
}

// ─── Verification & Settlement Engine ─────────────────────────────────────────
async function verifyAndSettleOrder(merchantRef, optionalProviderRef = null) {
  const supabase = getSupabase();

  const { data: order, error: orderErr } = await supabase
    .from('challenge_payment_orders')
    .select('*')
    .eq('merchant_reference', merchantRef)
    .single();

  if (orderErr || !order) {
    return { success: false, error: 'Order not found', status: 404 };
  }

  const verification = await verifyChapaTransaction(merchantRef);

  // Handle post-completion reversals/refunds/disputes atomically in SQL ledger
  if (order.status === 'completed') {
    if (verification.success && ['refunded', 'reversed', 'disputed'].includes(verification.status)) {
      const reason = `Chapa status transitioned to ${verification.status}`;
      const { data: revResult, error: revErr } = await supabase.rpc('fn_reverse_completed_order', {
        p_order_id: order.id,
        p_new_status: verification.status,
        p_reason: reason,
      });
      if (revErr || !revResult?.success) {
        console.error('[Order Reversal Error]', revErr || revResult?.error);
        return { success: false, error: revErr?.message || revResult?.error || 'Reversal failed', status: 500 };
      }
      return { success: true, status: verification.status, reversed: true, reversal: revResult, order };
    }
    return { success: true, alreadyCompleted: true, order };
  }

  if (!verification.success || verification.status !== 'success') {
    if (['failed', 'cancelled', 'canceled'].includes(verification.status)) {
      const mapped = verification.status === 'canceled' ? 'cancelled' : verification.status;
      await supabase
        .from('challenge_payment_orders')
        .update({ status: mapped, updated_at: new Date().toISOString() })
        .eq('id', order.id);
    }
    return { success: false, status: verification.status || 'pending', error: 'Chapa verification failed or pending', verification };
  }

  // Reject sandbox payments when live compliance mode is enforced
  if (process.env.CHAPA_COMPLIANCE_APPROVED === 'true' && verification.mode === 'test') {
    console.error(`[Security Alert] Sandbox payment rejected for live order ${order.id}`);
    await supabase
      .from('challenge_payment_orders')
      .update({ status: 'failed', metadata: { ...order.metadata, security_flag: 'SANDBOX_REJECTED_IN_LIVE' } })
      .eq('id', order.id);
    return { success: false, error: 'Security violation: sandbox transaction rejected in live mode', status: 400 };
  }

  // Strict amount & currency validation
  if (Math.abs(verification.amount - Number(order.amount)) > 0.01) {
    console.error(`[Security Alert] Amount mismatch for order ${order.id}. Expected ${order.amount}, got ${verification.amount}`);
    await supabase
      .from('challenge_payment_orders')
      .update({ status: 'failed', metadata: { ...order.metadata, security_flag: 'AMOUNT_MISMATCH' } })
      .eq('id', order.id);
    return { success: false, error: 'Security violation: paid amount does not match expected fee', status: 400 };
  }

  if (verification.currency !== order.currency) {
    console.error(`[Security Alert] Currency mismatch for order ${order.id}. Expected ${order.currency}, got ${verification.currency}`);
    await supabase
      .from('challenge_payment_orders')
      .update({ status: 'failed', metadata: { ...order.metadata, security_flag: 'CURRENCY_MISMATCH' } })
      .eq('id', order.id);
    return { success: false, error: 'Security violation: currency mismatch', status: 400 };
  }

  const providerRef = optionalProviderRef || verification.providerRef;

  if (order.payment_type === 'challenge_entry') {
    const { data: result, error: rpcErr } = await supabase.rpc('fn_complete_challenge_entry_payment', {
      p_order_id: order.id,
      p_provider_ref: providerRef,
    });
    if (rpcErr || !result?.success) {
      return { success: false, error: rpcErr?.message || result?.error };
    }
    return { success: true, settled: true, type: 'challenge_entry', result };
  }

  if (order.payment_type === 'wallet_deposit') {
    const { data: result, error: rpcErr } = await supabase.rpc('fn_complete_wallet_deposit', {
      p_order_id: order.id,
      p_provider_ref: providerRef,
    });
    if (rpcErr || !result?.success) {
      return { success: false, error: rpcErr?.message || result?.error };
    }
    return { success: true, settled: true, type: 'wallet_deposit', result };
  }

  if (order.payment_type === 'subscription') {
    const { data: result, error: rpcErr } = await supabase.rpc('fn_complete_subscription_payment', {
      p_order_id: order.id,
      p_provider_ref: providerRef,
    });
    if (rpcErr || !result?.success) {
      return { success: false, error: rpcErr?.message || result?.error };
    }
    return { success: true, settled: true, type: 'subscription', result };
  }

  return { success: false, error: `Unknown payment_type: ${order.payment_type}` };
}

async function handleVerifyChallengePayment(req, res) {
  const merchantRef = req.query?.merchant_ref || req.query?.tx_ref || req.body?.merchant_ref || req.body?.tx_ref;
  if (!merchantRef) return res.status(400).json({ error: 'Missing merchant_ref or tx_ref' });

  try {
    const result = await verifyAndSettleOrder(merchantRef);

    if (req.method === 'GET') {
      const host = req.headers.host || 'nuracare.pro.et';
      const protocol = host.includes('localhost') ? 'http' : 'https';
      if (result.success) {
        if (result.type === 'challenge_entry') {
          return res.redirect(302, `${protocol}://${host}/?challenge_payment=success&ref=${merchantRef}`);
        }
        if (result.type === 'subscription') {
          return res.redirect(302, `${protocol}://${host}/?subscription_payment=success&ref=${merchantRef}`);
        }
        return res.redirect(302, `${protocol}://${host}/?wallet_deposit=success&ref=${merchantRef}`);
      }
      return res.redirect(302, `${protocol}://${host}/?payment_status=failed&error=${encodeURIComponent(result.error || 'Verification failed')}`);
    }

    return res.status(result.success ? 200 : 400).json(result);
  } catch (err) {
    console.error('[Verify Payment Error]', err);
    return res.status(500).json({ error: 'Verification failed' });
  }
}

async function handleChallengePaymentStatus(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const auth = await authenticateUser(req);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  const user = auth.user;

  const merchantRef = req.query?.merchant_ref || req.query?.ref;
  if (!merchantRef) return res.status(400).json({ error: 'Missing merchant reference' });

  const supabase = getSupabase();
  const { data: order, error } = await supabase
    .from('challenge_payment_orders')
    .select('id, user_id, challenge_id, amount, currency, payment_type, status, verified_at, created_at')
    .eq('merchant_reference', merchantRef)
    .single();

  if (error || !order) return res.status(404).json({ error: 'Payment order not found' });
  if (order.user_id !== user.id) return res.status(403).json({ error: 'Forbidden: not your order' });

  if (order.status === 'pending') {
    const settleCheck = await verifyAndSettleOrder(merchantRef);
    if (settleCheck.success && settleCheck.settled) {
      return res.status(200).json({
        status: 'completed',
        merchantReference: merchantRef,
        paymentType: order.payment_type,
        amount: order.amount,
        verifiedAt: new Date().toISOString(),
      });
    }
  }

  return res.status(200).json({
    status: order.status,
    merchantReference: merchantRef,
    paymentType: order.payment_type,
    amount: order.amount,
    verifiedAt: order.verified_at,
  });
}

// ─── Chapa Webhook Notification (Timing-Safe HMAC + Idempotent) ──────────────
async function handleChapaWebhook(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const secretKey = process.env.CHAPA_SECRET_KEY || '';
  const isLiveKey = secretKey && !secretKey.includes('_TEST') && !secretKey.startsWith('CHASECK_TEST');
  const webhookSecret = process.env.CHAPA_WEBHOOK_SECRET;

  // Per Chapa docs:
  //   x-chapa-signature = HMAC-SHA256(secret, JSON.stringify(body))
  //   chapa-signature   = HMAC-SHA256(secret, secret)
  const payloadSig = req.headers['x-chapa-signature'];
  const secretSig = req.headers['chapa-signature'];
  const rawBody = typeof req.rawBody === 'string'
    ? req.rawBody
    : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));

  if (isLiveKey && !webhookSecret) {
    return res.status(503).json({ error: 'Webhook verification secret not configured for live mode' });
  }

  if (webhookSecret) {
    if (!payloadSig && !secretSig) {
      return res.status(401).json({ error: 'Missing webhook signature' });
    }
    let verifiedSig = false;
    if (payloadSig) {
      const computedPayload = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
      if (timingSafeEqualHex(computedPayload, payloadSig)) {
        verifiedSig = true;
      }
    }
    if (!verifiedSig && secretSig) {
      const computedSecret = crypto.createHmac('sha256', webhookSecret).update(webhookSecret).digest('hex');
      if (timingSafeEqualHex(computedSecret, secretSig)) {
        verifiedSig = true;
      }
    }
    if (!verifiedSig) {
      return res.status(401).json({ error: 'Invalid webhook signature' });
    }
  }

  let payload;
  try {
    payload = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  } catch {
    return res.status(400).json({ error: 'Malformed JSON webhook payload' });
  }
  const txRef = payload.tx_ref || payload.reference;
  const eventType = String(payload.event || 'charge.success').toLowerCase();
  const eventId = String(payload.id || `${txRef || 'evt'}-${eventType}`);

  if (!txRef) {
    return res.status(400).json({ error: 'Missing tx_ref in webhook body' });
  }

  const supabase = getSupabase();

  // Check if already processed (only skip if previously completed processing)
  const { data: existingEvt } = await supabase
    .from('payment_webhook_events')
    .select('id, status')
    .eq('event_id', eventId)
    .maybeSingle();

  if (existingEvt && existingEvt.status === 'processed') {
    return res.status(200).json({ status: 'ok', message: 'Event already processed' });
  }

  await supabase.from('payment_webhook_events').upsert({
    provider: 'chapa',
    event_id: eventId,
    event_type: eventType,
    payload,
    status: 'received',
  }, { onConflict: 'event_id' });

  try {
    // Handle outward transfer/payout webhooks vs charge webhooks
    if (String(txRef).startsWith('NC-WD') || eventType.includes('payout') || eventType.includes('transfer')) {
      const { data: payoutRow } = await supabase
        .from('payout_requests')
        .select('id')
        .eq('reference', txRef)
        .maybeSingle();

      if (payoutRow) {
        const mappedStatus = eventType.includes('fail') || payload.status === 'failed'
          ? 'failed'
          : (eventType.includes('revers') || payload.status === 'reversed' ? 'reversed' : 'completed');

        await supabase.rpc('fn_finalize_withdrawal', {
          p_payout_id: payoutRow.id,
          p_new_status: mappedStatus,
          p_chapa_transfer_id: payload.chapa_reference || payload.reference || null,
          p_reason: payload.message || null,
        });

        await supabase
          .from('payment_webhook_events')
          .update({ status: 'processed', processed_at: new Date().toISOString() })
          .eq('event_id', eventId);

        return res.status(200).json({ status: 'ok', transferStatus: mappedStatus });
      }
    }

    const settleResult = await verifyAndSettleOrder(txRef, payload.reference);

    await supabase
      .from('payment_webhook_events')
      .update({
        status: settleResult.success ? 'processed' : 'failed',
        error_message: settleResult.success ? null : (settleResult.error || 'Verification failed'),
        processed_at: new Date().toISOString(),
      })
      .eq('event_id', eventId);

    return res.status(200).json({ status: 'ok', result: settleResult });
  } catch (err) {
    await supabase
      .from('payment_webhook_events')
      .update({ status: 'failed', error_message: err.message })
      .eq('event_id', eventId);

    return res.status(500).json({ error: 'Webhook processing failed' });
  }
}

// ─── Gateway Capabilities & Merchant Status ──────────────────────────────────
async function handlePaymentCapabilities(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const secretKey = process.env.CHAPA_SECRET_KEY || '';
  const gate = checkComplianceGate();
  return res.status(200).json({
    gateway: 'chapa',
    configured: Boolean(secretKey),
    mode: secretKey ? (gate.isTestKey ? 'test' : 'live') : 'unconfigured',
    complianceApproved: process.env.CHAPA_COMPLIANCE_APPROVED === 'true',
    paymentsAvailable: gate.allowed,
    transfersEnabled: gate.allowed && process.env.CHAPA_TRANSFERS_ENABLED === 'true',
    currency: 'ETB',
  });
}

// ─── Outward Withdrawals via Chapa Transfers API ──────────────────────────────
async function handleChapaBanks(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const secretKey = process.env.CHAPA_SECRET_KEY;
  if (!secretKey) return res.status(503).json({ error: 'Chapa gateway not configured' });

  try {
    const response = await _fetchImpl(`${CHAPA_API_URL}/banks`, {
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    const data = await response.json();
    return res.status(response.ok ? 200 : 502).json(data);
  } catch (err) {
    return res.status(502).json({ error: 'Failed to fetch supported Chapa banks' });
  }
}

async function handleWalletWithdraw(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const gate = checkComplianceGate();
  if (!gate.allowed) return res.status(gate.status).json({ error: gate.error });

  if (process.env.CHAPA_TRANSFERS_ENABLED !== 'true') {
    return res.status(503).json({
      error: 'Outward bank withdrawals via Chapa Transfers are not yet enabled on this merchant account.',
      transfersEnabled: false,
    });
  }

  const auth = await authenticateUser(req);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  const user = auth.user;

  const { amount: rawAmount, bankCode, bankName, accountNumber, accountName } = req.body || {};
  const amount = Math.round(parseFloat(rawAmount) * 100) / 100;

  if (isNaN(amount) || amount < 50) {
    return res.status(400).json({ error: 'Minimum withdrawal amount is 50 ETB' });
  }
  if (!bankCode || !accountNumber || !accountName) {
    return res.status(400).json({ error: 'Beneficiary bankCode, accountNumber, and accountName are required' });
  }

  const supabase = getSupabase();
  const reference = generateRef('NC-WD');

  // 1. Atomically reserve balance in database
  const { data: reserveRes, error: reserveErr } = await supabase.rpc('fn_reserve_withdrawal', {
    p_user_id: user.id,
    p_amount: amount,
    p_bank_code: String(bankCode),
    p_bank_name: String(bankName || bankCode),
    p_account_number: String(accountNumber),
    p_account_name: String(accountName),
    p_reference: reference,
  });

  if (reserveErr || !reserveRes?.success) {
    return res.status(400).json({ error: reserveErr?.message || reserveRes?.error || 'Could not reserve withdrawal funds' });
  }

  const payoutId = reserveRes.payout_id;

  // 2. Initiate Chapa Transfer
  try {
    const transferRes = await _fetchImpl(`${CHAPA_API_URL}/transfers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.CHAPA_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        account_name: String(accountName),
        account_number: String(accountNumber),
        amount: String(amount),
        currency: 'ETB',
        reference,
        bank_code: Number(bankCode) || String(bankCode),
      }),
    });

    const transferData = await transferRes.json();
    if (!transferRes.ok || transferData.status !== 'success') {
      await supabase.rpc('fn_finalize_withdrawal', {
        p_payout_id: payoutId,
        p_new_status: 'failed',
        p_chapa_transfer_id: null,
        p_reason: transferData.message || 'Chapa transfer rejected',
      });
      return res.status(502).json({ error: transferData.message || 'Chapa transfer failed; funds released back to wallet.' });
    }

    const chapaTransferId = transferData.data || null;
    return res.status(200).json({
      success: true,
      status: 'processing',
      payoutId,
      reference,
      chapaTransferId,
      newBalance: reserveRes.new_balance,
    });
  } catch (err) {
    await supabase.rpc('fn_finalize_withdrawal', {
      p_payout_id: payoutId,
      p_new_status: 'failed',
      p_chapa_transfer_id: null,
      p_reason: err.message,
    });
    return res.status(502).json({ error: 'Transfer gateway unreachable; reserved funds released.' });
  }
}

// ─── Challenge Prize Settlement Engine (Atomic SQL RPC) ───────────────────────
async function handlePrizePayout(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const adminSecret = process.env.NURACARE_ADMIN_SECRET || process.env.ADMIN_SECRET_KEY;
  const providedKey = req.headers['x-admin-secret'] || req.body?.adminKey;

  if (!adminSecret || !timingSafeEqualHex(providedKey || '', adminSecret)) {
    return res.status(401).json({ error: 'Unauthorized settlement attempt' });
  }

  const { challengeId } = req.body || {};
  if (!challengeId) return res.status(400).json({ error: 'Missing challengeId' });

  const supabase = getSupabase();
  const { data: result, error } = await supabase.rpc('fn_settle_challenge', {
    p_challenge_id: challengeId,
  });

  if (error || !result?.success) {
    return res.status(400).json({ error: error?.message || result?.error || 'Settlement failed' });
  }
  return res.status(200).json(result);
}

// ─── Main Dispatcher ─────────────────────────────────────────────────────────
const ACTION_RATE_LIMITS = {
  'challenge-checkout': { bucket: 'checkout', max: 20 },
  'wallet-deposit': { bucket: 'checkout', max: 20 },
  'join-from-wallet': { bucket: 'checkout', max: 20 },
  'chapa-checkout': { bucket: 'checkout', max: 20 },
  'wallet-withdraw': { bucket: 'withdraw', max: 10 },
  'chapa-webhook': { bucket: 'webhook', max: 120 },
  'prize-payout': { bucket: 'admin', max: 20 },
  settlement: { bucket: 'admin', max: 20 },
};

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  const action = req.query?.action || req.body?.action;
  const limitRule = ACTION_RATE_LIMITS[action] || { bucket: 'payment-read', max: 60 };
  if (!checkRateLimit(req, limitRule.bucket, limitRule.max, 60_000)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a moment before retrying.' });
  }

  switch (action) {
    case 'challenge-checkout':
      return handleChallengeCheckout(req, res);
    case 'wallet-deposit':
      return handleWalletDeposit(req, res);
    case 'join-from-wallet':
      return handleJoinFromWallet(req, res);
    case 'challenge-payment-status':
      return handleChallengePaymentStatus(req, res);
    case 'verify-challenge-payment':
      return handleVerifyChallengePayment(req, res);
    case 'chapa-webhook':
      return handleChapaWebhook(req, res);
    case 'chapa-checkout':
      return handleChapaSubscriptionCheckout(req, res);
    case 'chapa-verify':
      return handleVerifyChallengePayment(req, res);
    case 'wallet-withdraw':
      return handleWalletWithdraw(req, res);
    case 'chapa-banks':
      return handleChapaBanks(req, res);
    case 'capabilities':
      return handlePaymentCapabilities(req, res);
    case 'prize-payout':
    case 'settlement':
      return handlePrizePayout(req, res);
    default:
      return res.status(400).json({
        error: 'Invalid or missing action',
        validActions: [
          'challenge-checkout',
          'wallet-deposit',
          'join-from-wallet',
          'challenge-payment-status',
          'verify-challenge-payment',
          'chapa-webhook',
          'chapa-checkout',
          'chapa-verify',
          'wallet-withdraw',
          'chapa-banks',
          'capabilities',
          'prize-payout',
          'settlement',
        ],
      });
  }
}
