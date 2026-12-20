export const API_BASE = import.meta.env.VITE_API_BASE?.trim() || '/api';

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

export interface ScenarioAssumptions {
  supplier_id: string | null;
  supplier_cost_change_pct: number;
  sales_change_pct: number;
  demand_change_pct: number;
  operating_expenses_pkr: number;
  operating_expense_change_pct: number;
}

export interface ScenarioMetric {
  baseline: number;
  simulated: number;
  change: number;
  change_pct: number | null;
}

export interface ScenarioResult {
  inputs: ScenarioAssumptions;
  metrics: {
    revenue_pkr: ScenarioMetric;
    cost_of_goods_sold_pkr: ScenarioMetric;
    gross_profit_pkr: ScenarioMetric;
    operating_expenses_pkr: ScenarioMetric;
    operating_profit_pkr: ScenarioMetric;
    supplier_cost_exposure_pkr: ScenarioMetric;
    units_sold: ScenarioMetric;
  };
  data_basis: {
    order_count: number;
    product_count: number;
    supplier_affected_product_count: number;
    inventory_available_units: number;
    order_date_start: string | null;
    order_date_end: string | null;
    revenue_source: string;
    cost_source: string;
    supplier_cost_scope: string;
  };
  assumptions: string[];
}

export interface SavedScenario extends ScenarioResult {
  id: string;
  name: string;
  created_at: string;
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
  getScenarioOptions: () =>
    request<{
      suppliers: { id: string; supplier_code: string; name: string }[];
      data_basis: {
        order_count: number;
        product_count: number;
        inventory_available_units: number;
        revenue_pkr: number;
        supplier_attribution_available: boolean;
        order_date_start: string | null;
        order_date_end: string | null;
      };
    }>('/scenarios/options'),
  listScenarios: () =>
    request<{ scenarios: SavedScenario[] }>('/scenarios'),
  getScenario: (id: string) =>
    request<SavedScenario>(`/scenarios/${encodeURIComponent(id)}`),
  simulateScenario: (inputs: ScenarioAssumptions) =>
    request<ScenarioResult>('/scenarios/simulate', {
      method: 'POST',
      body: JSON.stringify({ assumptions: inputs }),
    }),
  saveScenario: (name: string, inputs: ScenarioAssumptions) =>
    request<SavedScenario>('/scenarios', {
      method: 'POST',
      body: JSON.stringify({ name, assumptions: inputs }),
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
