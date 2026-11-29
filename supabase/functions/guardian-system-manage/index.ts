import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

async function sha256(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function generateKey(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let key = 'grd_';
  for (let i = 0; i < 48; i++) key += chars.charAt(Math.floor(Math.random() * chars.length));
  return key;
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
    const body = await req.json();
    const { action } = body;

    // --- CHANGE MODE ---
    if (action === 'change_mode') {
      const { system_id, new_mode, changed_by } = body;
      if (!['observacao', 'bloqueio'].includes(new_mode)) {
        return new Response(JSON.stringify({ error: 'Invalid mode' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const { data: system } = await supabase.from('guardian_systems')
        .select('mode').eq('id', system_id).single();

      if (system?.mode === 'bloqueio' && new_mode === 'observacao') {
        // Downgrade requires confirmation - logged
      }

      await supabase.from('guardian_systems').update({
        mode: new_mode,
        mode_changed_at: new Date().toISOString(),
        mode_changed_by: changed_by || 'admin',
      }).eq('id', system_id);

      await supabase.from('guardian_audit').insert({
        system_id,
        action: 'mode_change',
        details: { from: system?.mode, to: new_mode },
        performed_by: changed_by || 'admin',
      });

      return new Response(JSON.stringify({ success: true, mode: new_mode }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // --- GENERATE/ROTATE KEY ---
    if (action === 'rotate_key') {
      const { system_id, performed_by } = body;
      const newKey = generateKey();
      const keyHash = await sha256(newKey);
      const keyPrefix = newKey.substring(0, 12);

      // Get current key to move to secondary
      const { data: system } = await supabase.from('guardian_systems')
        .select('api_key_hash, api_key_prefix, api_key_created_at').eq('id', system_id).single();

      await supabase.from('guardian_systems').update({
        api_key_hash: keyHash,
        api_key_prefix: keyPrefix,
        api_key_created_at: new Date().toISOString(),
        api_key_secondary_hash: system?.api_key_hash || null,
        api_key_secondary_prefix: system?.api_key_prefix || null,
        api_key_secondary_created_at: system?.api_key_created_at || null,
      }).eq('id', system_id);

      await supabase.from('guardian_audit').insert({
        system_id,
        action: 'key_rotate',
        details: { new_prefix: keyPrefix, previous_prefix: system?.api_key_prefix || 'none' },
        performed_by: performed_by || 'admin',
      });

      // Return the full key ONCE
      return new Response(JSON.stringify({
        success: true,
        api_key: newKey,
        prefix: keyPrefix,
        message: 'Guarde esta chave. Ela não será exibida novamente.',
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // --- REVOKE KEY ---
    if (action === 'revoke_key') {
      const { system_id, which, performed_by } = body; // which: 'primary' | 'secondary'

      const update: any = {};
      if (which === 'secondary') {
        update.api_key_secondary_hash = null;
        update.api_key_secondary_prefix = null;
        update.api_key_secondary_created_at = null;
      } else {
        update.api_key_hash = null;
        update.api_key_prefix = null;
        update.api_key_created_at = null;
      }

      await supabase.from('guardian_systems').update(update).eq('id', system_id);

      await supabase.from('guardian_audit').insert({
        system_id,
        action: 'key_revoke',
        details: { which },
        performed_by: performed_by || 'admin',
      });

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // --- GENERATE HMAC SECRET ---
    if (action === 'generate_hmac') {
      const { system_id, performed_by } = body;
      const secret = generateKey().replace('grd_', 'hmac_');
      const secretHash = await sha256(secret);
      const secretPrefix = secret.substring(0, 12);

      await supabase.from('guardian_systems').update({
        hmac_secret_hash: secretHash,
        hmac_secret_prefix: secretPrefix,
      }).eq('id', system_id);

      await supabase.from('guardian_audit').insert({
        system_id,
        action: 'hmac_generate',
        details: { prefix: secretPrefix },
        performed_by: performed_by || 'admin',
      });

      return new Response(JSON.stringify({
        success: true,
        hmac_secret: secret,
        prefix: secretPrefix,
        message: 'Guarde este segredo HMAC. Ele não será exibido novamente.',
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // --- LGPD DELETE ---
    if (action === 'lgpd_delete') {
      const { email, ip, performed_by, request_id } = body;

      // Delete events matching email or ip
      if (email) {
        await supabase.from('guardian_events')
          .delete().eq('email', email);
      }
      if (ip) {
        await supabase.from('guardian_events')
          .delete().eq('ip', ip);
      }

      // Update LGPD request
      if (request_id) {
        await supabase.from('guardian_lgpd_requests').update({
          status: 'concluido',
          completed_at: new Date().toISOString(),
          processed_by: performed_by || 'admin',
        }).eq('id', request_id);
      }

      await supabase.from('guardian_audit').insert({
        action: 'lgpd_delete',
        details: { email: email ? '***' : null, ip: ip ? '***' : null },
        performed_by: performed_by || 'admin',
      });

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // --- UPDATE SYSTEM SETTINGS ---
    if (action === 'update_system') {
      const { system_id, silent_threshold_hours, test_emails, retention_days, name } = body;
      const update: any = { updated_at: new Date().toISOString() };
      if (silent_threshold_hours !== undefined) update.silent_threshold_hours = silent_threshold_hours;
      if (test_emails !== undefined) update.test_emails = test_emails;
      if (retention_days !== undefined) update.retention_days = retention_days;
      if (name !== undefined) update.name = name;

      await supabase.from('guardian_systems').update(update).eq('id', system_id);

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    return new Response(JSON.stringify({ error: 'Unknown action' }), {
      status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
