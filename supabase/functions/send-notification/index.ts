import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: canSend } = await callerClient.rpc('has_permission', { p_code: 'notices.manage' });
    if (!canSend) {
      return new Response(JSON.stringify({ error: 'Forbidden: notices.manage required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: schoolId } = await callerClient.rpc('current_school_id');
    const body = await req.json();
    const { recipient_profile_ids, title, message, category = 'general', data = {}, channels = ['in_app', 'push'] } = body as {
      recipient_profile_ids: string[];
      title: string;
      message: string;
      category?: string;
      data?: Record<string, unknown>;
      channels?: string[];
    };

    if (!Array.isArray(recipient_profile_ids) || !recipient_profile_ids.length || !title || !message) {
      return new Response(JSON.stringify({ error: 'recipient_profile_ids[], title, and message required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // 1. Always persist notifications in PostgreSQL (§11)
    const { data: inserted, error: insertErr } = await adminClient
      .from('notifications')
      .insert(
        recipient_profile_ids.map((uid) => ({
          school_id: schoolId,
          user_id: uid,
          title,
          body: message,
          category,
          data,
        }))
      )
      .select('id, user_id');

    if (insertErr || !inserted) {
      return new Response(JSON.stringify({ error: insertErr?.message ?? 'Failed to persist notifications' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Dispatch Expo Push if requested
    let pushSent = 0;
    if (channels.includes('push')) {
      const { data: devices } = await adminClient
        .from('user_devices')
        .select('user_id, push_token')
        .in('user_id', recipient_profile_ids)
        .eq('is_active', true);

      const tokensByUser = new Map<string, string[]>();
      for (const d of devices ?? []) {
        const list = tokensByUser.get(d.user_id) ?? [];
        list.push(d.push_token);
        tokensByUser.set(d.user_id, list);
      }

      const pushMessages = (devices ?? []).map((d) => ({
        to: d.push_token,
        sound: 'default',
        title,
        body: message,
        data,
      }));

      let providerError: string | null = null;
      if (pushMessages.length > 0) {
        try {
          const resp = await fetch(EXPO_PUSH_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(pushMessages),
          });
          if (!resp.ok) {
            providerError = `Expo push HTTP ${resp.status}`;
          } else {
            pushSent = pushMessages.length;
          }
        } catch (pushErr) {
          providerError = String(pushErr);
        }
      }

      await adminClient.from('notification_logs').insert(
        inserted.map((n) => ({
          notification_id: n.id,
          channel: 'push',
          status: providerError ? 'failed' : tokensByUser.has(n.user_id) ? 'sent' : 'pending',
          attempts: 1,
          last_error: providerError,
          sent_at: providerError ? null : new Date().toISOString(),
        }))
      );
    }

    return new Response(
      JSON.stringify({ persisted: inserted.length, push_sent: pushSent }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
