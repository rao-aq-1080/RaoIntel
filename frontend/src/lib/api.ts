export const API_BASE = '/api';

export type SentinelSeverity = 'critical' | 'high' | 'medium' | 'low';
export type SentinelAlertStatus = 'open' | 'acknowledged' | 'resolved' | 'dismissed';

export interface SentinelAlert {
  id: string;
  category: string;
  title: string;
  severity: SentinelSeverity;
  metric: string;
  observed_value: number;
  baseline_value: number;
  explanation: string;
  evidence: Record<string, unknown>;
  recommended_action: string;
  status: SentinelAlertStatus;
  first_detected_at: string;
  last_detected_at: string;
}

export interface SentinelCoverage {
  category: string;
  label: string;
  status: 'ready' | 'insufficient' | 'unavailable';
  observations: number;
  required_observations?: number;
  reason: string | null;
}

export interface SentinelAlertsResponse {
  alerts: SentinelAlert[];
  counts: Record<string, number>;
  last_scan: {
    scanned_at: string;
    coverage: SentinelCoverage[];
    detected_count: number;
  } | null;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: options?.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const errText = await res.text();
    let msg = `Request failed (${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      msg = parsed.detail || parsed.message || msg;
    } catch {
      if (errText) msg = errText.slice(0, 200);
    }
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  getHealth: () => request<any>('/health'),
  getSettings: () => request<any>('/settings'),
  updateProviderSettings: (body: any) =>
    request<any>('/settings/providers', { method: 'PUT', body: JSON.stringify(body) }),
  getDashboardOverview: () => request<any>('/dashboard/overview'),
  getDashboardInsights: () => request<any>('/dashboard/insights'),
  getSentinelAlerts: (filters: { severity?: string; status?: string } = {}) => {
    const params = new URLSearchParams();
    if (filters.severity) params.set('severity', filters.severity);
    if (filters.status) params.set('status', filters.status);
    const query = params.toString();
    return request<SentinelAlertsResponse>(`/sentinel/alerts${query ? `?${query}` : ''}`);
  },
  runSentinelScan: () => request<SentinelAlertsResponse & {
    scanned_at: string;
    coverage: SentinelCoverage[];
    detected_count: number;
  }>('/sentinel/scan', { method: 'POST' }),
  updateSentinelAlertStatus: (id: string, status: SentinelAlertStatus) =>
    request<{ alert: SentinelAlert }>(`/sentinel/alerts/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  sendChat: (message: string, conversation_id?: string) =>
    request<any>('/chat', { method: 'POST', body: JSON.stringify({ message, conversation_id }) }),
  sendDatasetChat: (body: {
    question: string;
    dataset_name: string;
    dataset_context: string;
    history: { role: 'user' | 'assistant'; content: string }[];
  }) => request<any>('/dataset-chat', { method: 'POST', body: JSON.stringify(body) }),
  getChatHistory: () => request<any>('/chat/history'),
  runResearch: (query: string, max_sources = 6) =>
    request<any>('/research', { method: 'POST', body: JSON.stringify({ query, max_sources }) }),
  listResearch: () => request<any>('/research'),
  createResearchAction: (reportId: string) =>
    request<any>(`/research/${reportId}/actions`, { method: 'POST' }),
  uploadFile: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<any>('/uploads', { method: 'POST', body: fd });
  },
  previewImport: (file_id: string, target_table?: string) =>
    request<any>('/imports/preview', { method: 'POST', body: JSON.stringify({ file_id, target_table }) }),
  confirmImport: (file_id: string, target_table: string, column_mapping: Record<string, string>) =>
    request<any>('/imports/confirm', {
      method: 'POST',
      body: JSON.stringify({ file_id, target_table, column_mapping }),
    }),
  getOrders: () => request<any>('/orders'),
  getInventory: () => request<any>('/inventory'),
  getFinance: () => request<any>('/finance'),
  confirmReconciliation: (caseId: string, invoice_id: string, notes?: string) =>
    request<any>(`/finance/reconciliation/${caseId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ invoice_id, notes }),
    }),
  getExceptions: () => request<any>('/exceptions'),
  getActions: () => request<any>('/actions'),
  getActionHistory: (id: string) => request<any>(`/actions/${id}/history`),
  recordActionOutcome: (
    id: string,
    outcome_status: 'completed' | 'partially_completed' | 'failed',
    outcome_notes: string,
    completed_by?: string
  ) =>
    request<any>(`/actions/${id}/outcome`, {
      method: 'POST',
      body: JSON.stringify({ outcome_status, outcome_notes, completed_by }),
    }),
  approveAction: (id: string, decision_notes?: string, approved_by?: string) =>
    request<any>(`/actions/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ decision_notes, approved_by }),
    }),
  rejectAction: (id: string, decision_notes?: string, approved_by?: string) =>
    request<any>(`/actions/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ decision_notes, approved_by }),
    }),
  getAgentsStatus: () => request<any>('/agents/status'),
  getAgentRuns: () => request<any>('/agents/runs'),
};

export function formatPKR(val: number | undefined | null): string {
  if (val === undefined || val === null || Number.isNaN(val)) return 'PKR 0';
  return `PKR ${Number(val).toLocaleString('en-PK', { maximumFractionDigits: 0 })}`;
}
