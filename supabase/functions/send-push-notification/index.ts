import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const expoAccessToken = Deno.env.get('EXPO_ACCESS_TOKEN');

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Server configuration missing' }), { status: 500 });
  }

  const authHeader = req.headers.get('Authorization') || '';
  if (authHeader !== `Bearer ${serviceRoleKey}`) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const body = await req.json();
  const { userId, category, title, message, actionUrl, eventId } = body;

  if (!userId || !category || !title || !message || !eventId) {
    return new Response(JSON.stringify({ error: 'Missing required notification fields' }), { status: 400 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  // Deduplicate by (user_id, event_id)
  const { data: notif, error: insertErr } = await supabase
    .from('notifications')
    .insert({
      user_id: userId,
      category,
      title,
      body: message,
      action_url: actionUrl || null,
      event_id: eventId,
    })
    .select()
    .single();

  if (insertErr) {
    if (insertErr.code === '23505') {
      return new Response(JSON.stringify({ deduplicated: true }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: insertErr.message }), { status: 500 });
  }

  const { data: prefs } = await supabase
    .from('notification_preferences')
    .select('push_enabled')
    .eq('user_id', userId)
    .maybeSingle();

  if (prefs && prefs.push_enabled === false) {
    return new Response(JSON.stringify({ notificationId: notif.id, pushSkipped: 'disabled_by_user' }), { status: 200 });
  }

  const { data: tokens } = await supabase
    .from('push_tokens')
    .select('id, expo_push_token')
    .eq('user_id', userId)
    .eq('is_active', true);

  if (!tokens || tokens.length === 0) {
    return new Response(JSON.stringify({ notificationId: notif.id, pushSkipped: 'no_active_tokens' }), { status: 200 });
  }

  const messages = tokens.map((t) => ({
    to: t.expo_push_token,
    sound: 'default',
    title,
    body: message,
    data: { notificationId: notif.id, actionUrl, category },
  }));

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (expoAccessToken) {
    headers['Authorization'] = `Bearer ${expoAccessToken}`;
  }

  const pushRes = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify(messages),
  });
  const pushJson = await pushRes.json();
  const tickets = Array.isArray(pushJson?.data) ? pushJson.data : [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const ticket = tickets[i];
    const isError = ticket?.status === 'error';
    const errorCode = ticket?.details?.error || null;

    await supabase.from('notification_deliveries').insert({
      notification_id: notif.id,
      push_token_id: token.id,
      provider: 'expo',
      ticket_id: ticket?.id || null,
      status: isError ? 'failed' : 'sent',
      error_code: errorCode,
      attempts: 1,
    });

    if (errorCode === 'DeviceNotRegistered') {
      await supabase
        .from('push_tokens')
        .update({ is_active: false })
        .eq('id', token.id);
    }
  }

  return new Response(JSON.stringify({ notificationId: notif.id, delivered: tokens.length }), { status: 200 });
});
