import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import type {
  GuardianSystem, GuardianEvent, GuardianDecision,
  GuardianAuditEntry, GuardianAiEvent, GuardianLgpdRequest
} from '../types';
import { supabase } from '@/integrations/supabase/client';

interface GuardianContextType {
  systems: GuardianSystem[];
  events: GuardianEvent[];
  decisions: GuardianDecision[];
  auditLog: GuardianAuditEntry[];
  aiEvents: GuardianAiEvent[];
  lgpdRequests: GuardianLgpdRequest[];
  loading: boolean;
  refreshData: () => Promise<void>;
  changeMode: (systemId: string, newMode: 'observacao' | 'bloqueio', changedBy: string) => Promise<boolean>;
  rotateKey: (systemId: string, performedBy: string) => Promise<{ success: boolean; apiKey?: string }>;
  revokeKey: (systemId: string, which: 'primary' | 'secondary', performedBy: string) => Promise<boolean>;
  generateHmac: (systemId: string, performedBy: string) => Promise<{ success: boolean; hmacSecret?: string }>;
  updateSystem: (systemId: string, updates: Partial<{ silentThresholdHours: number; testEmails: string[]; retentionDays: number; name: string }>) => Promise<boolean>;
  createLgpdRequest: (request: { requestType: string; subjectEmail: string; subjectIp?: string }) => Promise<boolean>;
  processLgpdRequest: (requestId: string, performedBy: string) => Promise<boolean>;
}

const GuardianContext = createContext<GuardianContextType | null>(null);

export function useGuardian(): GuardianContextType {
  const ctx = useContext(GuardianContext);
  if (!ctx) throw new Error('useGuardian must be used within GuardianProvider');
  return ctx;
}

function mapSystem(s: any): GuardianSystem {
  return {
    id: s.id,
    name: s.name,
    slug: s.slug,
    mode: s.mode,
    modeChangedAt: s.mode_changed_at,
    modeChangedBy: s.mode_changed_by,
    apiKeyPrefix: s.api_key_prefix,
    apiKeyCreatedAt: s.api_key_created_at,
    apiKeySecondaryPrefix: s.api_key_secondary_prefix,
    apiKeySecondaryCreatedAt: s.api_key_secondary_created_at,
    hmacSecretPrefix: s.hmac_secret_prefix,
    silentThresholdHours: s.silent_threshold_hours,
    lastEventAt: s.last_event_at,
    lastDecisionAt: s.last_decision_at,
    lastKeyRefusedAt: s.last_key_refused_at,
    keyRefusedCount: s.key_refused_count,
    testEmails: s.test_emails || [],
    retentionDays: s.retention_days,
    createdAt: s.created_at,
  };
}

function mapEvent(e: any): GuardianEvent {
  return {
    id: e.id,
    systemId: e.system_id,
    eventType: e.event_type,
    ip: e.ip,
    email: e.email,
    metadata: e.metadata || {},
    isTest: e.is_test,
    receivedAt: e.received_at,
  };
}

function mapDecision(d: any): GuardianDecision {
  return {
    id: d.id,
    systemId: d.system_id,
    eventId: d.event_id,
    decision: d.decision,
    actions: d.actions || [],
    mode: d.mode,
    riskScore: d.risk_score,
    isTest: d.is_test,
    issuedAt: d.issued_at,
    nonce: d.nonce,
  };
}

function mapAudit(a: any): GuardianAuditEntry {
  return {
    id: a.id,
    systemId: a.system_id,
    action: a.action,
    details: a.details || {},
    performedBy: a.performed_by,
    performedAt: a.performed_at,
  };
}

function mapAiEvent(e: any): GuardianAiEvent {
  return {
    id: e.id,
    systemId: e.system_id,
    eventId: e.event_id,
    agentId: e.agent_id,
    channel: e.channel,
    direction: e.direction,
    threat: e.threat,
    risk: e.risk,
    signals: e.signals || [],
    action: e.action,
    companyName: e.company_name,
    createdAt: e.created_at,
  };
}

function mapLgpd(r: any): GuardianLgpdRequest {
  return {
    id: r.id,
    requestType: r.request_type,
    subjectEmail: r.subject_email,
    subjectIp: r.subject_ip,
    status: r.status,
    requestedAt: r.requested_at,
    completedAt: r.completed_at,
    processedBy: r.processed_by,
    details: r.details || {},
  };
}

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;

export function GuardianProvider({ children }: { children: React.ReactNode }) {
  const [systems, setSystems] = useState<GuardianSystem[]>([]);
  const [events, setEvents] = useState<GuardianEvent[]>([]);
  const [decisions, setDecisions] = useState<GuardianDecision[]>([]);
  const [auditLog, setAuditLog] = useState<GuardianAuditEntry[]>([]);
  const [aiEvents, setAiEvents] = useState<GuardianAiEvent[]>([]);
  const [lgpdRequests, setLgpdRequests] = useState<GuardianLgpdRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        { data: sData },
        { data: eData },
        { data: dData },
        { data: aData },
        { data: aiData },
        { data: lData },
      ] = await Promise.all([
        supabase.from('guardian_systems').select('*').order('name'),
        supabase.from('guardian_events').select('*').order('received_at', { ascending: false }).limit(500),
        supabase.from('guardian_decisions').select('*').order('issued_at', { ascending: false }).limit(500),
        supabase.from('guardian_audit').select('*').order('performed_at', { ascending: false }).limit(200),
        supabase.from('guardian_ai_events').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('guardian_lgpd_requests').select('*').order('requested_at', { ascending: false }),
      ]);

      if (sData) setSystems(sData.map(mapSystem));
      if (eData) setEvents(eData.map(mapEvent));
      if (dData) setDecisions(dData.map(mapDecision));
      if (aData) setAuditLog(aData.map(mapAudit));
      if (aiData) setAiEvents(aiData.map(mapAiEvent));
      if (lData) setLgpdRequests(lData.map(mapLgpd));
    } catch (err) {
      console.error('Error fetching guardian data:', err);
    }
    setLoading(false);
  }, []);

  useEffect(() => { refreshData(); }, [refreshData]);

  const callManageEndpoint = async (body: any) => {
    const resp = await fetch(`${SUPABASE_URL}/functions/v1/guardian-system-manage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return resp.json();
  };

  const changeMode = useCallback(async (systemId: string, newMode: 'observacao' | 'bloqueio', changedBy: string) => {
    const result = await callManageEndpoint({ action: 'change_mode', system_id: systemId, new_mode: newMode, changed_by: changedBy });
    if (result.success) await refreshData();
    return !!result.success;
  }, [refreshData]);

  const rotateKey = useCallback(async (systemId: string, performedBy: string) => {
    const result = await callManageEndpoint({ action: 'rotate_key', system_id: systemId, performed_by: performedBy });
    if (result.success) await refreshData();
    return { success: !!result.success, apiKey: result.api_key };
  }, [refreshData]);

  const revokeKey = useCallback(async (systemId: string, which: 'primary' | 'secondary', performedBy: string) => {
    const result = await callManageEndpoint({ action: 'revoke_key', system_id: systemId, which, performed_by: performedBy });
    if (result.success) await refreshData();
    return !!result.success;
  }, [refreshData]);

  const generateHmac = useCallback(async (systemId: string, performedBy: string) => {
    const result = await callManageEndpoint({ action: 'generate_hmac', system_id: systemId, performed_by: performedBy });
    if (result.success) await refreshData();
    return { success: !!result.success, hmacSecret: result.hmac_secret };
  }, [refreshData]);

  const updateSystem = useCallback(async (systemId: string, updates: any) => {
    const result = await callManageEndpoint({ action: 'update_system', system_id: systemId, ...updates });
    if (result.success) await refreshData();
    return !!result.success;
  }, [refreshData]);

  const createLgpdRequest = useCallback(async (request: { requestType: string; subjectEmail: string; subjectIp?: string }) => {
    const { error } = await supabase.from('guardian_lgpd_requests').insert({
      request_type: request.requestType,
      subject_email: request.subjectEmail,
      subject_ip: request.subjectIp || null,
    });
    if (!error) await refreshData();
    return !error;
  }, [refreshData]);

  const processLgpdRequest = useCallback(async (requestId: string, performedBy: string) => {
    const { data: req } = await supabase.from('guardian_lgpd_requests')
      .select('*').eq('id', requestId).single();
    if (!req) return false;

    const result = await callManageEndpoint({
      action: 'lgpd_delete',
      email: req.subject_email,
      ip: req.subject_ip,
      request_id: requestId,
      performed_by: performedBy,
    });
    if (result.success) await refreshData();
    return !!result.success;
  }, [refreshData]);

  return (
    <GuardianContext.Provider value={{
      systems, events, decisions, auditLog, aiEvents, lgpdRequests, loading,
      refreshData, changeMode, rotateKey, revokeKey, generateHmac,
      updateSystem, createLgpdRequest, processLgpdRequest,
    }}>
      {children}
    </GuardianContext.Provider>
  );
}
