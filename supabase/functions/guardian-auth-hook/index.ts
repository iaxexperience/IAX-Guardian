import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  try {
    const body = await req.json();
    // Supabase Auth Hook format
    const { user_id, factor_type } = body;
    const ip = req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'unknown';
    const email = body.email || '';

    // Check with Guardian
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    
    // Get findflow system (or any system with mode=bloqueio)
    const { data: systems } = await supabase
      .from('guardian_systems')
      .select('*')
      .eq('mode', 'bloqueio');

    for (const system of (systems || [])) {
      // Count recent failures
      const { count } = await supabase
        .from('guardian_events')
        .select('*', { count: 'exact', head: true })
        .eq('system_id', system.id)
        .eq('event_type', 'login_failed')
        .eq('ip', ip)
        .gte('received_at', fiveMinAgo);

      if ((count || 0) >= 5) {
        // Record this attempt
        await supabase.from('guardian_events').insert({
          system_id: system.id,
          event_type: 'auth_hook_blocked',
          ip,
          email,
          metadata: { user_id, factor_type, reason: 'too_many_failures' },
        });

        return new Response(JSON.stringify({
          decision: 'reject',
          message: 'Muitas tentativas de login. Tente novamente em alguns minutos.',
        }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    }

    // Allow
    return new Response(JSON.stringify({ decision: 'continue' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (error) {
    // On error, allow (fail open to not block legitimate users)
    return new Response(JSON.stringify({ decision: 'continue' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
