-- =============================================
-- IAX GUARDIAN SHIELD - Database Migration
-- =============================================
-- Creates tables for the Guardian security shield system:
--   guardian_systems, guardian_events, guardian_decisions,
--   guardian_audit, guardian_ai_events, guardian_lgpd_requests
-- =============================================

-- 1. Guardian monitored systems (one row per integrated system like FindFlow)
CREATE TABLE public.guardian_systems (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL DEFAULT 'observacao' CHECK (mode IN ('observacao', 'bloqueio')),
  mode_changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  mode_changed_by TEXT,
  api_key_hash TEXT,
  api_key_prefix TEXT,
  api_key_created_at TIMESTAMPTZ,
  api_key_secondary_hash TEXT,
  api_key_secondary_prefix TEXT,
  api_key_secondary_created_at TIMESTAMPTZ,
  hmac_secret_hash TEXT,
  hmac_secret_prefix TEXT,
  silent_threshold_hours INTEGER NOT NULL DEFAULT 6,
  last_event_at TIMESTAMPTZ,
  last_decision_at TIMESTAMPTZ,
  last_key_refused_at TIMESTAMPTZ,
  key_refused_count INTEGER NOT NULL DEFAULT 0,
  test_emails TEXT[] DEFAULT '{}',
  retention_days INTEGER NOT NULL DEFAULT 90,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Guardian events received from monitored systems
CREATE TABLE public.guardian_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  system_id UUID NOT NULL REFERENCES public.guardian_systems(id),
  event_type TEXT NOT NULL,
  ip TEXT,
  email TEXT,
  metadata JSONB DEFAULT '{}',
  is_test BOOLEAN DEFAULT false,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_guardian_events_system ON public.guardian_events(system_id, received_at DESC);
CREATE INDEX idx_guardian_events_type ON public.guardian_events(event_type);

-- 3. Guardian decisions (responses sent back)
CREATE TABLE public.guardian_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  system_id UUID NOT NULL REFERENCES public.guardian_systems(id),
  event_id UUID REFERENCES public.guardian_events(id),
  decision TEXT NOT NULL,
  actions JSONB DEFAULT '[]',
  mode TEXT NOT NULL,
  risk_score NUMERIC(5,2),
  is_test BOOLEAN DEFAULT false,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  nonce TEXT NOT NULL,
  signature TEXT
);

CREATE INDEX idx_guardian_decisions_system ON public.guardian_decisions(system_id, issued_at DESC);

-- 4. Guardian audit log (mode changes, key operations, etc.)
CREATE TABLE public.guardian_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  system_id UUID REFERENCES public.guardian_systems(id),
  action TEXT NOT NULL,
  details JSONB DEFAULT '{}',
  performed_by TEXT,
  performed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_guardian_audit_system ON public.guardian_audit(system_id, performed_at DESC);

-- 5. AI Agent security events
CREATE TABLE public.guardian_ai_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  system_id UUID NOT NULL REFERENCES public.guardian_systems(id),
  event_id UUID REFERENCES public.guardian_events(id),
  agent_id TEXT,
  channel TEXT,
  direction TEXT,
  threat TEXT NOT NULL,
  risk TEXT,
  signals JSONB DEFAULT '[]',
  action TEXT,
  company_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_guardian_ai_events_threat ON public.guardian_ai_events(threat);
CREATE INDEX idx_guardian_ai_events_system ON public.guardian_ai_events(system_id, created_at DESC);

-- 6. LGPD data subject requests
CREATE TABLE public.guardian_lgpd_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_type TEXT NOT NULL CHECK (request_type IN ('exclusao', 'acesso', 'portabilidade')),
  subject_email TEXT NOT NULL,
  subject_ip TEXT,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'processando', 'concluido', 'rejeitado')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  processed_by TEXT,
  details JSONB DEFAULT '{}'
);

-- =============================================
-- Row Level Security
-- =============================================

ALTER TABLE public.guardian_systems ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guardian_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guardian_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guardian_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guardian_ai_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guardian_lgpd_requests ENABLE ROW LEVEL SECURITY;

-- Policies for guardian_systems
CREATE POLICY "guardian_systems_select" ON public.guardian_systems FOR SELECT USING (true);
CREATE POLICY "guardian_systems_all" ON public.guardian_systems FOR ALL USING (true);

-- Policies for guardian_events
CREATE POLICY "guardian_events_select" ON public.guardian_events FOR SELECT USING (true);
CREATE POLICY "guardian_events_insert" ON public.guardian_events FOR INSERT WITH CHECK (true);

-- Policies for guardian_decisions
CREATE POLICY "guardian_decisions_select" ON public.guardian_decisions FOR SELECT USING (true);
CREATE POLICY "guardian_decisions_insert" ON public.guardian_decisions FOR INSERT WITH CHECK (true);

-- Policies for guardian_audit
CREATE POLICY "guardian_audit_select" ON public.guardian_audit FOR SELECT USING (true);
CREATE POLICY "guardian_audit_insert" ON public.guardian_audit FOR INSERT WITH CHECK (true);

-- Policies for guardian_ai_events
CREATE POLICY "guardian_ai_events_select" ON public.guardian_ai_events FOR SELECT USING (true);
CREATE POLICY "guardian_ai_events_insert" ON public.guardian_ai_events FOR INSERT WITH CHECK (true);

-- Policies for guardian_lgpd_requests
CREATE POLICY "guardian_lgpd_select" ON public.guardian_lgpd_requests FOR SELECT USING (true);
CREATE POLICY "guardian_lgpd_all" ON public.guardian_lgpd_requests FOR ALL USING (true);

-- =============================================
-- Seed data
-- =============================================

INSERT INTO public.guardian_systems (name, slug, mode)
VALUES ('FindFlow', 'findflow', 'observacao');
