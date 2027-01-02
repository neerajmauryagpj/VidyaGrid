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

    const [{ data: canNotice }, { data: canFee }] = await Promise.all([
      callerClient.rpc('has_permission', { p_code: 'notices.manage' }),
      callerClient.rpc('has_permission', { p_code: 'fees.create_invoice' }),
    ]);

    if (!canNotice && !canFee) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: notices.manage or fees.create_invoice required' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: schoolId } = await callerClient.rpc('current_school_id');
    const body = await req.json();
    const {
      recipient_profile_ids = [],
      title,
      message,
      category = 'general',
      data = {},
      channels = ['in_app', 'push'],
      whatsapp_phone,
      whatsapp_message,
      whatsapp_template_params,
    } = body as {
      recipient_profile_ids?: string[];
      title: string;
      message: string;
      category?: string;
      data?: Record<string, unknown>;
      channels?: string[];
      whatsapp_phone?: string | null;
      whatsapp_message?: string | null;
      whatsapp_template_params?: string[];
    };

    const uniqueRecipients = Array.isArray(recipient_profile_ids)
      ? Array.from(new Set(recipient_profile_ids.filter(Boolean)))
      : [];

    if (!title || !message || (uniqueRecipients.length === 0 && !whatsapp_phone)) {
      return new Response(
        JSON.stringify({ error: 'title, message, and at least one recipient or WhatsApp phone required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // 1. Always persist in-app notifications in PostgreSQL when recipients have logins
    let inserted: Array<{ id: string; user_id: string }> = [];
    if (uniqueRecipients.length > 0 && channels.includes('in_app')) {
      const { data: rows, error: insertErr } = await adminClient
        .from('notifications')
        .insert(
          uniqueRecipients.map((uid) => ({
            school_id: schoolId,
            user_id: uid,
            title,
            body: message,
            category,
            data,
          }))
        )
        .select('id, user_id');

      if (insertErr) {
        return new Response(
          JSON.stringify({ error: insertErr.message ?? 'Failed to persist notifications' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      inserted = rows ?? [];
    }

    // 2. Dispatch Expo Push if requested
    let pushSent = 0;
    if (channels.includes('push') && uniqueRecipients.length > 0) {
      const { data: devices } = await adminClient
        .from('user_devices')
        .select('user_id, push_token')
        .in('user_id', uniqueRecipients)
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

      if (inserted.length > 0) {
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
    }

    // 3. Optional Meta WhatsApp Cloud API delivery (reads school.whatsapp + WHATSAPP_ACCESS_TOKEN secret)
    let whatsappSent = false;
    let whatsappError: string | null = null;
    if (channels.includes('whatsapp') && whatsapp_phone) {
      const { data: waRow } = await adminClient
        .from('school_settings')
        .select('setting_value')
        .eq('school_id', schoolId)
        .eq('setting_key', 'school.whatsapp')
        .maybeSingle();

      const cfg = (waRow?.setting_value ?? {}) as {
        enabled?: boolean;
        mode?: string;
        phone_number_id?: string;
        template_name?: string;
        template_lang?: string;
      };
      const waToken = Deno.env.get('WHATSAPP_ACCESS_TOKEN');

      if (cfg.enabled && cfg.mode === 'cloud_api') {
        if (!cfg.phone_number_id || !waToken) {
          whatsappError =
            'WhatsApp Cloud API not fully configured (missing Phone Number ID or WHATSAPP_ACCESS_TOKEN secret).';
        } else {
          const toDigits = String(whatsapp_phone).replace(/\D/g, '');
          const graphUrl = `https://graph.facebook.com/v21.0/${cfg.phone_number_id}/messages`;
          const waPayload = cfg.template_name
            ? {
                messaging_product: 'whatsapp',
                to: toDigits,
                type: 'template',
                template: {
                  name: cfg.template_name,
                  language: { code: cfg.template_lang || 'en' },
                  components:
                    Array.isArray(whatsapp_template_params) && whatsapp_template_params.length > 0
                      ? [
                          {
                            type: 'body',
                            parameters: whatsapp_template_params.map((t) => ({
                              type: 'text',
                              text: String(t),
                            })),
                          },
                        ]
                      : undefined,
                },
              }
            : {
                messaging_product: 'whatsapp',
                to: toDigits,
                type: 'text',
                text: { body: whatsapp_message || `${title}\n\n${message}` },
              };

          try {
            const resp = await fetch(graphUrl, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${waToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(waPayload),
            });
            if (!resp.ok) {
              const errText = await resp.text();
              whatsappError = `WhatsApp API HTTP ${resp.status}: ${errText.slice(0, 180)}`;
            } else {
              whatsappSent = true;
            }
          } catch (waErr) {
            whatsappError = String(waErr);
          }

          if (inserted.length > 0) {
            await adminClient.from('notification_logs').insert(
              inserted.map((n) => ({
                notification_id: n.id,
                channel: 'whatsapp',
                status: whatsappSent ? 'sent' : 'failed',
                attempts: 1,
                last_error: whatsappError,
                sent_at: whatsappSent ? new Date().toISOString() : null,
              }))
            );
          }
        }
      }
    }

    return new Response(
      JSON.stringify({
        persisted: inserted.length,
        push_sent: pushSent,
        whatsapp_sent: whatsappSent,
        whatsapp_error: whatsappError,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
