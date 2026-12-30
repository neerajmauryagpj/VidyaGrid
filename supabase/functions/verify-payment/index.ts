import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-signature',
};

/**
 * Verifies payment gateway webhook signatures server-side (HMAC-SHA256).
 * NEVER trust a payment-success response sent only by the mobile client (§5.9).
 */
async function verifyHmacSignature(payload: string, signature: string, secret: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const computed = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return computed.length === signature.length && computed === signature.toLowerCase();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const rawBody = await req.text();
    const webhookSecret = Deno.env.get('PAYMENT_WEBHOOK_SECRET');
    const signature = req.headers.get('x-webhook-signature') ?? '';

    if (!webhookSecret) {
      return new Response(JSON.stringify({ error: 'Server misconfigured: PAYMENT_WEBHOOK_SECRET missing' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const valid = await verifyHmacSignature(rawBody, signature, webhookSecret);
    if (!valid) {
      return new Response(JSON.stringify({ error: 'Invalid webhook signature' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const event = JSON.parse(rawBody) as {
      idempotency_key: string;
      school_id: string;
      student_id: string;
      amount: number;
      transaction_reference: string;
      gateway_name: string;
      status: 'captured' | 'failed';
      allocations: Array<{ invoice_id: string; amount: number }>;
    };

    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Idempotent duplicate webhook guard
    const { data: existing } = await adminClient
      .from('payments')
      .select('id, receipt_number, status')
      .eq('idempotency_key', event.idempotency_key)
      .maybeSingle();

    if (existing) {
      return new Response(
        JSON.stringify({ status: 'idempotent_replay', payment_id: existing.id, receipt_number: existing.receipt_number }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (event.status !== 'captured') {
      return new Response(JSON.stringify({ status: 'ignored_non_captured' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: receiptNumber, error: seqErr } = await adminClient.rpc('next_document_number', {
      p_school_id: event.school_id,
      p_sequence_key: 'receipt_number',
      p_default_prefix: 'VG-RCP-',
    });
    if (seqErr) throw seqErr;

    const { data: payment, error: payErr } = await adminClient
      .from('payments')
      .insert({
        school_id: event.school_id,
        student_id: event.student_id,
        receipt_number: receiptNumber,
        amount: event.amount,
        payment_method: 'online_gateway',
        transaction_reference: event.transaction_reference,
        gateway_name: event.gateway_name,
        gateway_payload: event,
        idempotency_key: event.idempotency_key,
        status: 'completed',
      })
      .select('id, receipt_number')
      .single();

    if (payErr || !payment) throw payErr ?? new Error('Payment insert failed');

    for (const alloc of event.allocations) {
      await adminClient.from('payment_allocations').insert({
        payment_id: payment.id,
        invoice_id: alloc.invoice_id,
        allocated_amount: alloc.amount,
      });

      const { data: inv } = await adminClient
        .from('fee_invoices')
        .select('total_amount, paid_amount')
        .eq('id', alloc.invoice_id)
        .single();

      if (inv) {
        const newPaid = Number(inv.paid_amount) + Number(alloc.amount);
        await adminClient
          .from('fee_invoices')
          .update({
            paid_amount: newPaid,
            status: newPaid >= Number(inv.total_amount) ? 'paid' : 'partially_paid',
          })
          .eq('id', alloc.invoice_id);
      }
    }

    return new Response(
      JSON.stringify({ status: 'verified', payment_id: payment.id, receipt_number: payment.receipt_number }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
