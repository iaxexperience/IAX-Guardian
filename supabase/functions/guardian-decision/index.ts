import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key, x-guardian-test, x-guardian-signature',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

// HMAC-SHA256 signing
async function hmacSign(secret: string, body: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
  return Array.from(new Uint8Array(signature)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Simple hash for key comparison (SHA-256)
async function sha256(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function generateNonce(): string {
  return crypto.randomUUID().replace(/-/g, '');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  try {
    const apiKey = req.headers.get('x-api-key') || '';
    const isTestMode = req.headers.get('x-guardian-test') === 'true';
    const body = await req.json();

    const { event_type, ip, email, metadata, system_slug } = body;

    if (!event_type) {
      return new Response(JSON.stringify({ error: 'event_type is required' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Find system by slug or default to findflow
    const slug = system_slug || 'findflow';
    const { data: system, error: sysError } = await supabase
      .from('guardian_systems')
      .select('*')
      .eq('slug', slug)
      .single();

    if (!system) {
      return new Response(JSON.stringify({ error: 'system_not_found' }), {
        status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Validate API key
    const keyHash = await sha256(apiKey);
    const keyValid = (system.api_key_hash && keyHash === system.api_key_hash) ||
                     (system.api_key_secondary_hash && keyHash === system.api_key_secondary_hash);

    if (!keyValid && apiKey) {
      // Record key refusal
      await supabase.from('guardian_systems').update({
        last_key_refused_at: new Date().toISOString(),
        key_refused_count: (system.key_refused_count || 0) + 1,
      }).eq('id', system.id);
    }

    // Allow requests without key for now (backward compat), but flag it
    const keyOk = keyValid || !system.api_key_hash; // No key configured = accept all

    // Check test mode via email
    const isTestEmail = email && system.test_emails?.includes(email);
    const isTest = isTestMode || isTestEmail;

    // Store event
    const { data: event } = await supabase.from('guardian_events').insert({
      system_id: system.id,
      event_type,
      ip: ip || null,
      email: email || null,
      metadata: metadata || {},
      is_test: isTest,
    }).select().single();

    // Update system last_event_at
    await supabase.from('guardian_systems').update({
      last_event_at: new Date().toISOString(),
    }).eq('id', system.id);

    // === Evaluate rules ===
    let decision = 'allow';
    const actions: any[] = [];
    let riskScore = 0;

    // AI agent security events - NEVER block_ip
    if (event_type === 'ai_agent_security') {
      decision = 'alert';
      riskScore = parseFloat(metadata?.risk || '0.5') * 100;
      actions.push({
        type: 'alert',
        reason: `AI security threat: ${metadata?.threat || 'unknown'}`,
        test: isTest,
      });

      // Store in ai_events table
      await supabase.from('guardian_ai_events').insert({
        system_id: system.id,
        event_id: event?.id,
        agent_id: metadata?.agent_id || null,
        channel: metadata?.channel || null,
        direction: metadata?.direction || null,
        threat: metadata?.threat || 'unknown',
        risk: metadata?.risk || null,
        signals: metadata?.signals || [],
        action: metadata?.action || null,
        company_name: metadata?.company_name || null,
      });
    }
    // Login failure events
    else if (event_type === 'login_failed') {
      // Count recent failures from same IP
      const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const { count } = await supabase
        .from('guardian_events')
        .select('*', { count: 'exact', head: true })
        .eq('system_id', system.id)
        .eq('event_type', 'login_failed')
        .eq('ip', ip)
        .gte('received_at', fiveMinAgo);

      if ((count || 0) >= 5) {
        decision = system.mode === 'bloqueio' ? 'block' : 'alert';
        riskScore = 85;
        if (system.mode === 'bloqueio' && !isTest) {
          actions.push({ type: 'block_ip', ip, duration_minutes: 30, test: isTest });
        }
        actions.push({
          type: 'alert',
          reason: `${count} login failures from ${ip} in 5 minutes`,
          test: isTest,
        });
      }
    }
    // Brute force events
    else if (event_type === 'brute_force') {
      decision = system.mode === 'bloqueio' ? 'block' : 'alert';
      riskScore = 90;
      if (system.mode === 'bloqueio' && !isTest) {
        actions.push({ type: 'block_ip', ip, duration_minutes: 60, test: isTest });
      }
      actions.push({ type: 'alert', reason: 'Brute force detected', test: isTest });
    }
    // Suspicious login
    else if (event_type === 'suspicious_login') {
      decision = 'alert';
      riskScore = 60;
      actions.push({ type: 'alert', reason: 'Suspicious login pattern', test: isTest });
    }

    // In test mode, mark all actions as test and never actually block
    if (isTest) {
      decision = decision === 'block' ? 'would_block' : decision;
      actions.forEach(a => { a.test = true; });
    }

    const nonce = generateNonce();
    const issuedAt = new Date().toISOString();

    // Build response body
    const responseBody: any = {
      decision,
      mode: system.mode,
      actions,
      risk_score: riskScore,
      event_id: event?.id,
      is_test: isTest,
      key_ok: keyOk,
      issued_at: issuedAt,
      nonce,
    };

    // Sign response with HMAC if system has hmac_secret
    let signature = '';
    const hmacSecret = Deno.env.get(`GUARDIAN_HMAC_${system.slug.toUpperCase()}`);
    if (hmacSecret) {
      const bodyStr = JSON.stringify(responseBody);
      signature = await hmacSign(hmacSecret, bodyStr);
      responseBody.signature = signature;
    }

    // Store decision
    await supabase.from('guardian_decisions').insert({
      system_id: system.id,
      event_id: event?.id,
      decision,
      actions,
      mode: system.mode,
      risk_score: riskScore,
      is_test: isTest,
      nonce,
      signature: signature || null,
    });

    // Update last_decision_at
    await supabase.from('guardian_systems').update({
      last_decision_at: new Date().toISOString(),
    }).eq('id', system.id);

    // Log test runs in audit
    if (isTest) {
      await supabase.from('guardian_audit').insert({
        system_id: system.id,
        action: 'test_run',
        details: { event_type, decision, actions, ip, email },
        performed_by: 'api',
      });
    }

    const headers: Record<string, string> = {
      ...corsHeaders,
      'Content-Type': 'application/json',
    };
    if (signature) {
      headers['x-guardian-signature'] = signature;
    }

    return new Response(JSON.stringify(responseBody), { headers });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
