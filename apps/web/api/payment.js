import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import Stripe from 'stripe';

// ─── Environment & Clients ───────────────────────────────────────────────────
function getSupabase() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Missing Supabase credentials');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

function generateRef(prefix = 'NC') {
  const ts = Date.now();
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

const CHAPA_API_URL = process.env.CHAPA_API_URL || 'https://api.chapa.co/v1';

// ─── Authentication Helper ───────────────────────────────────────────────────
// Authenticate incoming request using Supabase Auth JWT.
// Never trusts client-supplied user_id.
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
  description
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
      title: title || 'NuraCare Challenge',
      description: description || 'Health & Fitness Challenge Stake'
    }
  };

  const response = await fetch(`${CHAPA_API_URL}/transaction/initialize`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${secretKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json();
  if (data.status === 'success' && data.data?.checkout_url) {
    return {
      success: true,
      checkoutUrl: data.data.checkout_url,
      providerRef: data.data?.reference || null
    };
  } else {
    console.error('[Chapa Init Error]', data);
    throw new Error(data.message || 'Chapa checkout initialization failed');
  }
}

async function verifyChapaTransaction(txRef) {
  const secretKey = process.env.CHAPA_SECRET_KEY;
  if (!secretKey) {
    throw new Error('CHAPA_SECRET_KEY is not configured in server environment');
  }

  const response = await fetch(`${CHAPA_API_URL}/transaction/verify/${encodeURIComponent(txRef)}`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${secretKey}`
    }
  });

  const data = await response.json();
  if (data.status === 'success' && data.data) {
    return {
      success: true,
      status: data.data.status, // 'success'
      amount: parseFloat(data.data.amount),
      currency: data.data.currency,
      providerRef: data.data.reference || data.data.transaction_reference,
      txRef: data.data.tx_ref,
      raw: data.data
    };
  } else {
    return {
      success: false,
      message: data.message || 'Payment verification check returned negative status',
      raw: data
    };
  }
}

// ─── Flow A: Challenge Entry Fee Checkout ────────────────────────────────────

async function handleChallengeCheckout(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const auth = await authenticateUser(req);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  const user = auth.user;

  const { challengeId, returnUrl } = req.body || {};
  if (!challengeId) return res.status(400).json({ error: 'Missing challengeId parameter' });

  const supabase = getSupabase();

  // 1. Fetch challenge details from Supabase (never trust client amounts)
  const { data: challenge, error: cErr } = await supabase
    .from('challenges')
    .select('id, title, is_monetary, entry_fee, currency, status')
    .eq('id', challengeId)
    .single();

  if (cErr || !challenge) {
    return res.status(404).json({ error: 'Challenge not found' });
  }

  if (challenge.status !== 'active') {
    return res.status(400).json({ error: `Cannot join challenge with status: ${challenge.status}` });
  }

  if (!challenge.is_monetary || Number(challenge.entry_fee) <= 0) {
    return res.status(400).json({ error: 'This challenge is free; no payment order required.' });
  }

  // 2. Prevent duplicate active memberships
  const { data: existingMember } = await supabase
    .from('challenge_members')
    .select('id, status')
    .eq('challenge_id', challengeId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (existingMember && existingMember.status === 'active') {
    return res.status(400).json({ error: 'You are already an active participant in this challenge.' });
  }

  // 3. Generate unique merchant reference
  const merchantRef = generateRef('NC-CH');
  const amount = Number(challenge.entry_fee);
  const currency = challenge.currency || 'ETB';

  // 4. Create pending payment order in database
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
        user_email: user.email
      }
    })
    .select()
    .single();

  if (orderErr) {
    console.error('[Challenge Checkout] Order creation failed:', orderErr);
    return res.status(500).json({ error: 'Failed to create payment order record' });
  }

  // 5. Initialize Chapa hosted checkout
  const host = req.headers.host || 'nuracare.pro.et';
  const protocol = host.includes('localhost') ? 'http' : 'https';
  const callbackUrl = `${protocol}://${host}/api/payment?action=verify-challenge-payment&merchant_ref=${merchantRef}`;
  const finalReturnUrl = returnUrl || `${protocol}://${host}/?challenge=${challenge.id}&payment_status=verifying&ref=${merchantRef}`;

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
      title: `Challenge: ${challenge.title.substring(0, 40)}`,
      description: `Entry fee & prize pool stake for ${challenge.title}`
    });

    // Update order with checkout URL
    await supabase
      .from('challenge_payment_orders')
      .update({
        checkout_url: chapaResult.checkoutUrl,
        provider_reference: chapaResult.providerRef
      })
      .eq('id', order.id);

    return res.status(200).json({
      success: true,
      orderId: order.id,
      merchantReference: merchantRef,
      checkoutUrl: chapaResult.checkoutUrl,
      amount,
      currency
    });
  } catch (err) {
    console.error('[Challenge Checkout] Chapa initialization error:', err);
    await supabase
      .from('challenge_payment_orders')
      .update({ status: 'failed', metadata: { error: err.message } })
      .eq('id', order.id);

    return res.status(502).json({ error: 'Payment gateway unavailable: ' + err.message });
  }
}

// ─── Flow B: Challenge Wallet Deposit Checkout ────────────────────────────────

async function handleWalletDeposit(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const auth = await authenticateUser(req);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  const user = auth.user;

  const { amount: rawAmount, returnUrl } = req.body || {};
  const amount = parseFloat(rawAmount);

  if (isNaN(amount) || amount < 10) {
    return res.status(400).json({ error: 'Minimum deposit amount is 10 ETB' });
  }

  const supabase = getSupabase();
  const merchantRef = generateRef('NC-DEP');
  const currency = 'ETB';

  // 1. Create pending deposit order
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
        user_email: user.email
      }
    })
    .select()
    .single();

  if (orderErr) {
    console.error('[Wallet Deposit] Order creation failed:', orderErr);
    return res.status(500).json({ error: 'Failed to create deposit order' });
  }

  // 2. Initialize Chapa checkout
  const host = req.headers.host || 'nuracare.pro.et';
  const protocol = host.includes('localhost') ? 'http' : 'https';
  const callbackUrl = `${protocol}://${host}/api/payment?action=verify-challenge-payment&merchant_ref=${merchantRef}`;
  const finalReturnUrl = returnUrl || `${protocol}://${host}/?wallet_deposit=verifying&ref=${merchantRef}`;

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
      title: 'Challenge Wallet Deposit',
      description: `Deposit ${amount} ETB to Challenge Wallet`
    });

    await supabase
      .from('challenge_payment_orders')
      .update({
        checkout_url: chapaResult.checkoutUrl,
        provider_reference: chapaResult.providerRef
      })
      .eq('id', order.id);

    return res.status(200).json({
      success: true,
      orderId: order.id,
      merchantReference: merchantRef,
      checkoutUrl: chapaResult.checkoutUrl,
      amount,
      currency
    });
  } catch (err) {
    console.error('[Wallet Deposit] Chapa error:', err);
    await supabase
      .from('challenge_payment_orders')
      .update({ status: 'failed', metadata: { error: err.message } })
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
      p_challenge_id: challengeId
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
    return res.status(500).json({ error: 'Internal server error', message: err.message });
  }
}

// ─── Verification & Settlement Engine ─────────────────────────────────────────

async function verifyAndSettleOrder(merchantRef, optionalProviderRef = null) {
  const supabase = getSupabase();

  // 1. Fetch order from DB
  const { data: order, error: orderErr } = await supabase
    .from('challenge_payment_orders')
    .select('*')
    .eq('merchant_reference', merchantRef)
    .single();

  if (orderErr || !order) {
    return { success: false, error: 'Order not found', status: 404 };
  }

  // Idempotency: if already completed, do not credit twice
  if (order.status === 'completed') {
    return { success: true, alreadyCompleted: true, order };
  }

  // 2. Query Chapa API directly to verify transaction status
  const verification = await verifyChapaTransaction(merchantRef);

  if (!verification.success || verification.status !== 'success') {
    // If Chapa returns failed
    if (verification.status === 'failed' || verification.status === 'canceled') {
      await supabase
        .from('challenge_payment_orders')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', order.id);
    }
    return { success: false, error: 'Chapa verification failed or pending', verification };
  }

  // 3. Strict security check: amount and currency must match expected order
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
    return { success: false, error: 'Security violation: currency mismatch', status: 400 };
  }

  const providerRef = optionalProviderRef || verification.providerRef;

  // 4. Atomic execution via PostgreSQL stored functions
  if (order.payment_type === 'challenge_entry') {
    const { data: result, error: rpcErr } = await supabase.rpc('fn_complete_challenge_entry_payment', {
      p_order_id: order.id,
      p_provider_ref: providerRef
    });

    if (rpcErr || !result?.success) {
      console.error('[Verify Challenge] RPC execution error:', rpcErr || result);
      return { success: false, error: rpcErr?.message || result?.error };
    }

    return { success: true, settled: true, type: 'challenge_entry', result };
  } else if (order.payment_type === 'wallet_deposit') {
    const { data: result, error: rpcErr } = await supabase.rpc('fn_complete_wallet_deposit', {
      p_order_id: order.id,
      p_provider_ref: providerRef
    });

    if (rpcErr || !result?.success) {
      console.error('[Verify Deposit] RPC execution error:', rpcErr || result);
      return { success: false, error: rpcErr?.message || result?.error };
    }

    return { success: true, settled: true, type: 'wallet_deposit', result };
  } else {
    return { success: false, error: `Unknown payment_type: ${order.payment_type}` };
  }
}

// Handler for verify-challenge-payment endpoint
async function handleVerifyChallengePayment(req, res) {
  const merchantRef = req.query?.merchant_ref || req.query?.tx_ref || req.body?.merchant_ref || req.body?.tx_ref;

  if (!merchantRef) {
    return res.status(400).json({ error: 'Missing merchant_ref or tx_ref' });
  }

  try {
    const result = await verifyAndSettleOrder(merchantRef);

    // If browser redirect from Chapa (GET request)
    if (req.method === 'GET') {
      const host = req.headers.host || 'nuracare.pro.et';
      const protocol = host.includes('localhost') ? 'http' : 'https';

      if (result.success) {
        if (result.type === 'challenge_entry') {
          return res.redirect(302, `${protocol}://${host}/?challenge_payment=success&ref=${merchantRef}`);
        } else {
          return res.redirect(302, `${protocol}://${host}/?wallet_deposit=success&ref=${merchantRef}`);
        }
      } else {
        return res.redirect(302, `${protocol}://${host}/?payment_status=failed&error=${encodeURIComponent(result.error || 'Verification failed')}`);
      }
    }

    // JSON API response
    if (result.success) {
      return res.status(200).json(result);
    } else {
      return res.status(400).json(result);
    }
  } catch (err) {
    console.error('[Verify Challenge Payment Error]', err);
    return res.status(500).json({ error: 'Verification failed', message: err.message });
  }
}

// Status check endpoint for frontend polling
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

  if (error || !order) {
    return res.status(404).json({ error: 'Payment order not found' });
  }

  // Security check: only order owner can poll status
  if (order.user_id !== user.id) {
    return res.status(403).json({ error: 'Forbidden: not your order' });
  }

  // If pending, attempt inline verification with Chapa in case webhook/return was delayed
  if (order.status === 'pending') {
    const settleCheck = await verifyAndSettleOrder(merchantRef);
    if (settleCheck.success && settleCheck.settled) {
      return res.status(200).json({
        status: 'completed',
        merchantReference: merchantRef,
        paymentType: order.payment_type,
        amount: order.amount,
        verifiedAt: new Date().toISOString()
      });
    }
  }

  return res.status(200).json({
    status: order.status,
    merchantReference: merchantRef,
    paymentType: order.payment_type,
    amount: order.amount,
    verifiedAt: order.verified_at
  });
}

// ─── Chapa Webhook Notification ───────────────────────────────────────────────

async function handleChapaWebhook(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // Webhook Signature Validation
  const webhookSecret = process.env.CHAPA_WEBHOOK_SECRET || process.env.CHAPA_SECRET_KEY;
  const signature = req.headers['x-chapa-signature'] || req.headers['chapa-signature'];

  if (webhookSecret && signature) {
    const computedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(typeof req.body === 'string' ? req.body : JSON.stringify(req.body))
      .digest('hex');

    if (computedSignature !== signature) {
      console.warn('[Webhook Warning] Chapa signature mismatch. Verifying transaction independently with API.');
    }
  }

  const payload = req.body || {};
  const txRef = payload.tx_ref || payload.reference;
  const eventId = payload.id || txRef || `evt_${Date.now()}`;

  if (!txRef) {
    return res.status(400).json({ error: 'Missing tx_ref in webhook body' });
  }

  const supabase = getSupabase();

  // Log webhook event for audit and idempotency
  try {
    const { error: insertErr } = await supabase
      .from('payment_webhook_events')
      .insert({
        provider: 'chapa',
        event_id: String(eventId),
        event_type: payload.event || 'payment.success',
        payload
      });

    if (insertErr && insertErr.code === '23505') {
      // 23505 is PostgreSQL unique violation - already processed
      console.log(`[Chapa Webhook] Event ${eventId} already recorded, returning 200 OK.`);
      return res.status(200).json({ status: 'ok', message: 'Event already processed' });
    }
  } catch (logErr) {
    console.error('[Chapa Webhook] Failed to log event:', logErr);
  }

  // Settle order
  try {
    const settleResult = await verifyAndSettleOrder(txRef, payload.reference);
    return res.status(200).json({ status: 'ok', result: settleResult });
  } catch (err) {
    console.error('[Chapa Webhook] Settle error:', err);
    return res.status(500).json({ error: 'Webhook processing failed', message: err.message });
  }
}

// ─── Subscription Endpoints (Preserved for compatibility) ─────────────────────

async function handleChapaSubscriptionCheckout(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email, name, amount, planName } = req.body || {};
  const CHAPA_SECRET = process.env.CHAPA_SECRET_KEY;

  if (!CHAPA_SECRET) {
    return res.status(500).json({ error: 'Chapa gateway credentials not configured' });
  }

  const tx_ref = generateRef('NURA-SUB');
  const finalAmount = amount || 300;
  const finalPlanName = planName || 'Premium';
  const host = req.headers.host || 'nuracare.pro.et';
  const protocol = host.includes('localhost') ? 'http' : 'https';

  try {
    const chapaResult = await initializeChapaTransaction({
      amount: finalAmount,
      currency: 'ETB',
      email: email || 'user@nuracare.pro.et',
      firstName: name || 'User',
      txRef: tx_ref,
      callbackUrl: `${protocol}://${host}/api/payment?action=chapa-verify&tx_ref=${tx_ref}`,
      returnUrl: `${protocol}://${host}/?payment=success`,
      title: `NuraCare ${finalPlanName}`,
      description: `Unlock ${finalPlanName} health tracking and features.`
    });

    return res.status(200).json({ checkoutUrl: chapaResult.checkoutUrl });
  } catch (err) {
    console.error('Chapa Subscription Checkout Error:', err);
    return res.status(502).json({ error: err.message });
  }
}

async function handleChapaSubscriptionVerify(req, res) {
  const tx_ref = req.query.tx_ref || (req.body && req.body.tx_ref);
  if (!tx_ref) return res.status(400).json({ error: 'Missing tx_ref' });

  try {
    const verifyRes = await verifyChapaTransaction(tx_ref);
    if (verifyRes.success && verifyRes.status === 'success') {
      const email = verifyRes.raw?.email;
      const supabase = getSupabase();
      if (email) {
        await supabase.from('users').update({ is_premium: true }).eq('email', email);
      }
      return res.status(200).json({ status: 'success', message: 'Payment verified' });
    } else {
      return res.status(400).json({ status: 'failed', message: 'Verification failed' });
    }
  } catch (err) {
    console.error('Chapa Verify Error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function handleStripeCheckout(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email, planName } = req.body || {};
  const STRIPE_SECRET = process.env.STRIPE_SECRET_KEY;

  if (!STRIPE_SECRET) {
    return res.status(500).json({ error: 'Stripe credentials not configured' });
  }

  const finalPlanName = planName || 'Premium';
  const unitAmount = finalPlanName.toLowerCase() === 'pro' ? 300 : 500;
  const host = req.headers.host || 'nuracare.pro.et';
  const protocol = host.includes('localhost') ? 'http' : 'https';

  try {
    const stripe = new Stripe(STRIPE_SECRET);
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      customer_email: email,
      line_items: [{
        price_data: {
          currency: 'usd',
          product_data: {
            name: `NuraCare ${finalPlanName}`,
            description: `Unlock ${finalPlanName} health tracking and features.`
          },
          unit_amount: unitAmount,
          recurring: { interval: 'month' }
        },
        quantity: 1,
      }],
      mode: 'subscription',
      success_url: `${protocol}://${host}/?payment=success`,
      cancel_url: `${protocol}://${host}/?payment=cancel`,
    });

    return res.status(200).json({ checkoutUrl: session.url });
  } catch (err) {
    console.error('Stripe Checkout Error:', err);
    return res.status(500).json({ error: 'Stripe initialization failed' });
  }
}

// ─── Challenge Prize Settlement Engine ────────────────────────────────────────

async function runSettlement(challengeId, adminKey) {
  if (adminKey !== (process.env.NURACARE_ADMIN_SECRET || process.env.ADMIN_SECRET_KEY)) {
    throw new Error('Unauthorized settlement attempt');
  }

  const supabase = getSupabase();

  const { data: challenge, error: cErr } = await supabase
    .from('challenges')
    .select('*')
    .eq('id', challengeId)
    .single();

  if (cErr || !challenge) throw new Error('Challenge not found');

  const { data: members } = await supabase
    .from('challenge_members')
    .select('user_id, stake_amount, progress_percentage')
    .eq('challenge_id', challengeId)
    .gte('progress_percentage', 100);

  if (!members || members.length === 0) {
    // No verified completers - refund all participants
    const { data: allMembers } = await supabase
      .from('challenge_members')
      .select('user_id, stake_amount')
      .eq('challenge_id', challengeId);

    for (const m of (allMembers || [])) {
      if (m.stake_amount > 0) {
        await supabase.from('wallet_accounts')
          .upsert({ user_id: m.user_id, withdrawable_balance: m.stake_amount }, { onConflict: 'user_id' });
        await supabase.from('wallet_transactions').insert({
          user_id: m.user_id,
          type: 'refund',
          amount: m.stake_amount,
          currency: challenge.currency || 'ETB',
          challenge_id: challengeId,
          status: 'completed',
          reference_id: generateRef('REFUND'),
          notes: `Refund: no completers for "${challenge.title}"`
        });
      }
    }

    await supabase.from('challenges').update({ status: 'completed' }).eq('id', challengeId);
    return { settled: true, type: 'refund_all', completers: 0 };
  }

  const prizePool = Number(challenge.prize_pool) || 0;
  const creatorReward = (Number(challenge.gross_pool) || 0) * ((Number(challenge.creator_reward_pct) || 2) / 100);
  const payoutPerWinner = members.length > 0 ? Math.round((prizePool / members.length) * 100) / 100 : 0;

  for (const m of members) {
    if (payoutPerWinner > 0) {
      const { data: walletRow } = await supabase
        .from('wallet_accounts')
        .select('withdrawable_balance, challenge_winnings')
        .eq('user_id', m.user_id)
        .single();

      await supabase.from('wallet_accounts').upsert({
        user_id: m.user_id,
        withdrawable_balance: (walletRow?.withdrawable_balance || 0) + payoutPerWinner,
        challenge_winnings: (walletRow?.challenge_winnings || 0) + payoutPerWinner,
      }, { onConflict: 'user_id' });

      await supabase.from('wallet_transactions').insert({
        user_id: m.user_id,
        type: 'prize_payout',
        amount: payoutPerWinner,
        currency: challenge.currency || 'ETB',
        challenge_id: challengeId,
        status: 'completed',
        reference_id: generateRef('WIN'),
        notes: `Prize: "${challenge.title}" — ${members.length} verified completers`
      });
    }
  }

  if (creatorReward > 0 && challenge.creator_id) {
    const { data: cWallet } = await supabase
      .from('wallet_accounts')
      .select('creator_rewards')
      .eq('user_id', challenge.creator_id)
      .single();

    await supabase.from('wallet_accounts').upsert({
      user_id: challenge.creator_id,
      creator_rewards: (cWallet?.creator_rewards || 0) + creatorReward,
    }, { onConflict: 'user_id' });

    await supabase.from('wallet_transactions').insert({
      user_id: challenge.creator_id,
      type: 'creator_reward',
      amount: creatorReward,
      currency: challenge.currency || 'ETB',
      challenge_id: challengeId,
      status: 'completed',
      reference_id: generateRef('CREATOR'),
      notes: `Creator reward: "${challenge.title}"`
    });
  }

  await supabase.from('challenges').update({ status: 'completed' }).eq('id', challengeId);

  return {
    settled: true,
    type: 'split_all_verified_completers',
    completers: members.length,
    payoutPerWinner,
    creatorReward
  };
}

async function handlePrizePayout(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { challengeId, adminKey } = req.body || {};
  if (!challengeId) return res.status(400).json({ error: 'Missing challengeId' });

  try {
    const result = await runSettlement(challengeId, adminKey);
    return res.status(200).json(result);
  } catch (err) {
    console.error('[Prize Payout Error]', err);
    return res.status(500).json({ error: err.message });
  }
}

// ─── Main Dispatcher ─────────────────────────────────────────────────────────

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Chapa-Signature');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const action = req.query?.action || req.body?.action;

  switch (action) {
    // Challenge Payment System actions (Required by Spec)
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

    // Legacy subscription & settlement actions
    case 'chapa-checkout':
      return handleChapaSubscriptionCheckout(req, res);
    case 'chapa-verify':
      return handleChapaSubscriptionVerify(req, res);
    case 'stripe-checkout':
      return handleStripeCheckout(req, res);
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
          'stripe-checkout',
          'prize-payout',
          'settlement'
        ]
      });
  }
}
