export interface Setor {
  id: string;
  nome: string;
}

export interface User {
  id: string;
  nome: string;
  login: string;
  email?: string;
  senhaHash: string;
  idSetor: string | null; // null for admin
  role: 'admin' | 'setor';
  status: 'ativo' | 'inativo';
  criadoEm: string;
}

export interface Contrato {
  id: string;
  numero: string;
  descricao: string;
  empresa: string;
  objeto: string;
  tipo: string;
  idSetor: string;
  valor: string;
  status: 'Vigente' | 'Vencendo' | 'Vencido' | 'Encerrado';
  dataInicio: string;
  dataVencimento: string;
  criadoPor: string;
  criadoEm: string;
  arquivoPdf?: string; // base64 data URI
  nomeArquivo?: string;
  excluido?: boolean;
  excluidoPor?: string;
  excluidoEm?: string;
}

export interface LogEntry {
  id: string;
  idUsuario: string;
  nomeUsuario: string;
  acao: string;
  detalhes: string;
  timestamp: string;
}

export interface Alerta {
  id: string;
  tipo: 'vencimento' | 'clausula_abusiva' | 'analise_ia' | 'geral';
  mensagem: string;
  idContrato?: string;
  numeroContrato?: string;
  empresa?: string;
  urgencia: 'critica' | 'alta' | 'media' | 'baixa';
  lido: boolean;
  criadoEm: string;
}

export interface AppConfig {
  logoBase64?: string;
  logoNome?: string;
  webhookGptMaker?: string;
  webhookN8n?: string;
  nomeEmpresa?: string;
  alertaEmailAtivo?: boolean;
  alertasAtivos?: boolean;
  emailsAlertaSetor?: Record<string, string>; // { [setorId]: email }
  // LLM Integration (RF01)
  llmProvider?: 'openai' | 'anthropic' | 'google' | 'meta' | 'mistral' | 'cohere' | 'deepseek' | 'groq' | 'perplexity' | 'xai' | 'gptmaker' | 'custom';
  llmApiKey?: string;
  llmModel?: string;
  llmBaseUrl?: string;
  llmStatus?: 'connected' | 'disconnected' | 'error';
  llmCustomPrompt?: string;
  llmKnowledgeBase?: string;
  llmTone?: 'formal' | 'informal' | 'tecnico';
  llmSpecialization?: string;
  llmExamples?: { user: string; assistant: string }[];
  llmTemperature?: number;
  llmTopP?: number;
  llmFrequencyPenalty?: number;
  llmPresencePenalty?: number;
  // API Aberta (RF03)
  apiKey?: string;
  empresaId?: string;
  apiKeyCreatedAt?: string;
}

export interface ModeloContrato {
  id: string;
  nome: string;
  tipo: string;
  descricao: string;
  tags: string[];
  conteudo: string;
  criadoPor: string;
  criadoEm: string;
  atualizadoEm?: string;
}

// =============================================
// GUARDIAN SHIELD TYPES
// =============================================

export interface GuardianSystem {
  id: string;
  name: string;
  slug: string;
  mode: 'observacao' | 'bloqueio';
  modeChangedAt: string;
  modeChangedBy: string | null;
  apiKeyPrefix: string | null;
  apiKeyCreatedAt: string | null;
  apiKeySecondaryPrefix: string | null;
  apiKeySecondaryCreatedAt: string | null;
  hmacSecretPrefix: string | null;
  silentThresholdHours: number;
  lastEventAt: string | null;
  lastDecisionAt: string | null;
  lastKeyRefusedAt: string | null;
  keyRefusedCount: number;
  testEmails: string[];
  retentionDays: number;
  createdAt: string;
}

export interface GuardianEvent {
  id: string;
  systemId: string;
  eventType: string;
  ip: string | null;
  email: string | null;
  metadata: Record<string, any>;
  isTest: boolean;
  receivedAt: string;
}

export interface GuardianDecision {
  id: string;
  systemId: string;
  eventId: string | null;
  decision: string;
  actions: any[];
  mode: string;
  riskScore: number | null;
  isTest: boolean;
  issuedAt: string;
  nonce: string;
}

export interface GuardianAuditEntry {
  id: string;
  systemId: string | null;
  action: string;
  details: Record<string, any>;
  performedBy: string | null;
  performedAt: string;
}

export interface GuardianAiEvent {
  id: string;
  systemId: string;
  eventId: string | null;
  agentId: string | null;
  channel: string | null;
  direction: string | null;
  threat: string;
  risk: string | null;
  signals: any[];
  action: string | null;
  companyName: string | null;
  createdAt: string;
}

export interface GuardianLgpdRequest {
  id: string;
  requestType: 'exclusao' | 'acesso' | 'portabilidade';
  subjectEmail: string;
  subjectIp: string | null;
  status: 'pendente' | 'processando' | 'concluido' | 'rejeitado';
  requestedAt: string;
  completedAt: string | null;
  processedBy: string | null;
  details: Record<string, any>;
}
