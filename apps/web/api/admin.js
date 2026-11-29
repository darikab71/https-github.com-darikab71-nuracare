/**
 * NuraCare Admin, Telemetry, Account Erasure & Memory API
 * Consolidated endpoint handling /api/admin, /api/analytics, /api/memory, and /api/delete-account
 */
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';

const ALLOWED_ORIGINS = new Set([
  'https://nuracare.pro.et',
  'https://www.nuracare.pro.et',
  'https://nuracare.vercel.app',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
]);

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Key, X-Admin-Secret, X-Client-Platform, X-Client-Version, Authorization');
}

function timingSafeEqualStr(a, b) {
  if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a.trim(), 'utf8');
  const bufB = Buffer.from(b.trim(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getSupabase() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) {
    throw new Error('Missing server Supabase credentials (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required)');
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function authenticateBearer(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { error: 'Unauthorized: Missing Authorization bearer token', status: 401 };
  }
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return { error: 'Unauthorized: Empty bearer token', status: 401 };

  const supabase = getSupabase();
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) {
    return { error: 'Unauthorized: Invalid or expired session token', status: 401 };
  }
  return { user, supabase };
}

// ─── Analytics Telemetry ──────────────────────────────────────────────────────

async function handleAnalytics(req, res) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch {}
  }

  const { events, platform, appVersion, userId } = body || {};

  if (!events || !Array.isArray(events) || events.length === 0) {
    return res.status(400).json({ error: 'No events provided' });
  }

  try {
    const supabase = getSupabase();
    const rows = events.map(evt => ({
      user_id: userId && !String(userId).startsWith('guest_') ? userId : null,
      platform: platform || 'unknown',
      app_version: appVersion || '1.0.0',
      event_name: evt.name,
      properties: evt.properties || {},
      created_at: evt.timestamp || new Date().toISOString(),
    }));

    const { error } = await supabase.from('analytics_events').insert(rows);
    if (error) {
      console.warn('[Analytics API] Supabase insert warning:', error.message);
    }

    return res.status(200).json({ success: true, count: rows.length });
  } catch (err) {
    console.error('[Analytics API] Error:', err);
    return res.status(500).json({ error: err.message });
  }
}

// ─── Conversation Memory Continuity ───────────────────────────────────────────

async function handleMemory(req, res) {
  const auth = await authenticateBearer(req);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  const { user, supabase } = auth;

  if (req.method === 'GET') {
    const requestedUserId = req.query?.user_id || user.id;
    if (requestedUserId !== user.id) {
      return res.status(403).json({ error: 'Forbidden: cannot read another user conversation memory' });
    }

    try {
      const { data, error } = await supabase
        .from('sessions')
        .select('id, name, messages, updated_at')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .limit(5);

      if (error) {
        console.warn('[Memory API] Supabase select error:', error.message);
        return res.status(200).json({ summaries: [] });
      }

      const summaries = [];
      for (const session of data || []) {
        if (Array.isArray(session.messages)) {
          const summaryMsg = session.messages.find(m => m.isSummary || m.role === 'system_summary');
          if (summaryMsg) {
            summaries.push({
              sessionId: session.id,
              sessionName: session.name,
              summary: summaryMsg.content,
              updatedAt: session.updated_at
            });
          }
        }
      }

      return res.status(200).json({ summaries });
    } catch (err) {
      console.error('[Memory API] Error:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  if (req.method === 'POST') {
    const { userId, sessionId, summary } = req.body || {};
    if (!sessionId || !summary) {
      return res.status(400).json({ error: 'Missing sessionId or summary' });
    }
    if (userId && userId !== user.id) {
      return res.status(403).json({ error: 'Forbidden: userId mismatch' });
    }

    try {
      const { data: session } = await supabase
        .from('sessions')
        .select('messages')
        .eq('id', sessionId)
        .eq('user_id', user.id)
        .single();

      if (session) {
        const msgs = Array.isArray(session.messages) ? session.messages : [];
        const filtered = msgs.filter(m => !m.isSummary && m.role !== 'system_summary');
        filtered.push({
          role: 'system_summary',
          isSummary: true,
          content: summary,
          timestamp: new Date().toISOString()
        });

        await supabase
          .from('sessions')
          .update({ messages: filtered, updated_at: new Date().toISOString() })
          .eq('id', sessionId)
          .eq('user_id', user.id);
      }

      return res.status(200).json({ success: true });
    } catch (err) {
      console.error('[Memory API] Error:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

// ─── Permanent Account Deletion (Proclamation No. 1321/2024) ─────────────────

async function handleDeleteAccount(req, res) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const auth = await authenticateBearer(req);
  if (auth.error) return res.status(auth.status).json({ error: auth.error });
  const { user, supabase } = auth;

  try {
    // Block erasure only if an outward bank transfer is actively in flight
    const { data: pendingPayouts } = await supabase
      .from('payout_requests')
      .select('id, status')
      .eq('user_id', user.id)
      .in('status', ['requested', 'pending_review', 'processing']);

    if (pendingPayouts && pendingPayouts.length > 0) {
      return res.status(409).json({
        error: 'Cannot delete account while a withdrawal transfer is currently processing. Wait for settlement before deleting.'
      });
    }

    const userTables = [
      'daily_routines',
      'habits',
      'notifications',
      'digital_wellbeing_profiles',
      'nura_memories',
      'sessions',
      'wearable_tokens',
      'wearable_readings',
      'analytics_events',
      'profiles',
    ];

    for (const table of userTables) {
      const col = table === 'profiles' ? 'id' : 'user_id';
      const { error: delErr } = await supabase.from(table).delete().eq(col, user.id);
      if (delErr && delErr.code !== '42P01') {
        console.warn(`[DeleteAccount] Table cleanup note (${table}):`, delErr.message);
      }
    }

    const { error: authDelErr } = await supabase.auth.admin.deleteUser(user.id);
    if (authDelErr) {
      console.error('[DeleteAccount] Auth deletion failed:', authDelErr);
      return res.status(500).json({ error: 'Failed to permanently delete user authentication record: ' + authDelErr.message });
    }

    return res.status(200).json({ success: true, deletedUserId: user.id });
  } catch (err) {
    console.error('[DeleteAccount] Error:', err);
    return res.status(500).json({ error: 'Account deletion failed: ' + err.message });
  }
}

// ─── Control Center & Dashboard Stats ─────────────────────────────────────────

async function handleControlCenter(req, res) {
  const adminKey = req.headers?.['x-admin-key'] || req.headers?.['x-admin-secret'];
  const configuredSecret = process.env.NURACARE_ADMIN_SECRET || process.env.ADMIN_SECRET_KEY;

  if (!configuredSecret || !timingSafeEqualStr(adminKey || '', configuredSecret)) {
    return res.status(401).json({ error: 'Unauthorized admin access' });
  }

  const supabase = getSupabase();

  if (req.method === 'GET') {
    try {
      const { count: analyticsCount } = await supabase.from('analytics_events').select('id', { count: 'exact', head: true });
      const { count: postsCount } = await supabase.from('community_posts').select('*', { count: 'exact', head: true });

      const stats = {
        platformVersion: '1.0.13',
        status: 'HEALTHY',
        activeServices: {
          aiRouter: 'Operational (Groq Edge)',
          realtimeCommunity: 'Operational (Supabase WebSockets)',
          storageEngine: 'Operational (Supabase Storage)',
          paymentsGateway: process.env.CHAPA_SECRET_KEY ? 'Configured (Chapa)' : 'Unconfigured',
          healthIntegrations: 'Operational (Fitbit & Oura Ring OAuth2)',
        },
        metrics: {
          totalIngestedEvents: analyticsCount || 0,
          totalCommunityPosts: postsCount || 0,
        },
        timestamp: new Date().toISOString(),
      };

      return res.status(200).json(stats);
    } catch (err) {
      console.error('[Admin API] Error:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

// ─── Dispatcher ──────────────────────────────────────────────────────────────

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  const action = req.query?.action || req.body?.action;

  if (action === 'analytics') {
    return handleAnalytics(req, res);
  }
  if (action === 'memory') {
    return handleMemory(req, res);
  }
  if (action === 'delete-account') {
    return handleDeleteAccount(req, res);
  }

  return handleControlCenter(req, res);
}
