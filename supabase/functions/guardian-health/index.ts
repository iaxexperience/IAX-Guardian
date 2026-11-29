import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key, x-guardian-test, x-guardian-signature',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { data: systems } = await supabase
      .from('guardian_systems')
      .select('slug, name, last_event_at, last_decision_at, mode')
      .order('name');

    const now = new Date();
    const systemStatus = (systems || []).map(s => {
      const lastEvent = s.last_event_at ? new Date(s.last_event_at) : null;
      const hoursSinceEvent = lastEvent ? (now.getTime() - lastEvent.getTime()) / (1000 * 60 * 60) : null;
      return {
        slug: s.slug,
        name: s.name,
        mode: s.mode,
        last_event_at: s.last_event_at,
        last_decision_at: s.last_decision_at,
        status: hoursSinceEvent === null ? 'sem_dados' : hoursSinceEvent > 6 ? 'silencioso' : 'ativo',
      };
    });

    return new Response(JSON.stringify({
      status: 'ok',
      version: '2.0.0',
      timestamp: now.toISOString(),
      systems: systemStatus,
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (error) {
    return new Response(JSON.stringify({ status: 'error', message: 'Internal error' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
