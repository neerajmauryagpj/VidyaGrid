import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
}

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

    const { data: canExport } = await callerClient.rpc('has_permission', { p_code: 'reports.export' });
    if (!canExport) {
      return new Response(JSON.stringify({ error: 'Forbidden: reports.export required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { report_type, params = {} } = await req.json() as {
      report_type: 'fee_dues' | 'monthly_attendance' | 'students';
      params?: Record<string, unknown>;
    };

    let rows: Record<string, unknown>[] = [];
    if (report_type === 'fee_dues') {
      const { data, error } = await callerClient.rpc('get_fee_dues', { p_student_id: null });
      if (error) throw error;
      rows = (data ?? []) as Record<string, unknown>[];
    } else if (report_type === 'monthly_attendance') {
      const now = new Date();
      const { data, error } = await callerClient.rpc('get_monthly_attendance', {
        p_year: Number(params.year ?? now.getFullYear()),
        p_month: Number(params.month ?? now.getMonth() + 1),
        p_section_id: (params.section_id as string) ?? null,
        p_student_id: null,
      });
      if (error) throw error;
      rows = ((data?.records ?? []) as Record<string, unknown>[]);
    } else if (report_type === 'students') {
      const { data, error } = await callerClient
        .from('students')
        .select('admission_number, first_name, last_name, gender, dob, status, admission_date')
        .order('admission_number');
      if (error) throw error;
      rows = (data ?? []) as Record<string, unknown>[];
    } else {
      return new Response(JSON.stringify({ error: `Unsupported report_type: ${report_type}` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    await callerClient.rpc('write_audit_log', {
      p_action: 'report.exported',
      p_entity: 'reports',
      p_metadata: { report_type, row_count: rows.length },
    });

    return new Response(JSON.stringify({ report_type, row_count: rows.length, csv: toCsv(rows) }), {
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
