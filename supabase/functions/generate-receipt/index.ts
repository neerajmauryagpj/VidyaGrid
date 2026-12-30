import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const callerClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { payment_id } = await req.json() as { payment_id: string };
    if (!payment_id) {
      return new Response(JSON.stringify({ error: 'payment_id is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Delegates authorization checks directly to get_payment_receipt RPC
    const { data: receipt, error } = await callerClient.rpc('get_payment_receipt', {
      p_payment_id: payment_id,
    });

    if (error || !receipt) {
      return new Response(JSON.stringify({ error: error?.message ?? 'Receipt unavailable' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const html = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Receipt ${receipt.payment.receipt_number}</title>
<style>body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a}h1{margin:0;color:#3730a3}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left}</style>
</head>
<body>
  <h1>${receipt.school.name}</h1>
  <p>${receipt.school.address ?? ''} · ${receipt.school.phone ?? ''}</p>
  <hr/>
  <h2>Fee Receipt: ${receipt.payment.receipt_number}</h2>
  <p><strong>Student:</strong> ${receipt.student.name} (${receipt.student.admission_number})</p>
  <p><strong>Amount:</strong> ${receipt.school.currency} ${receipt.payment.amount}</p>
  <p><strong>Method:</strong> ${receipt.payment.payment_method}</p>
  <p><strong>Date:</strong> ${receipt.payment.paid_at}</p>
  <table>
    <thead><tr><th>Invoice</th><th>Allocated</th><th>Invoice Total</th></tr></thead>
    <tbody>
      ${(receipt.allocations ?? []).map((a: Record<string, unknown>) =>
        `<tr><td>${a.invoice_number}</td><td>${receipt.school.currency} ${a.allocated_amount}</td><td>${receipt.school.currency} ${a.invoice_total}</td></tr>`
      ).join('')}
    </tbody>
  </table>
</body>
</html>`;

    return new Response(JSON.stringify({ receipt, html }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
