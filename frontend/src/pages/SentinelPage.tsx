import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Database,
  Package,
  Radar,
  RefreshCw,
  ShieldAlert,
  Truck,
  Wallet,
} from 'lucide-react';
import { api, formatPKR, SentinelAlertStatus, SentinelCoverage, SentinelSeverity } from '../lib/api';

const SEVERITIES: SentinelSeverity[] = ['critical', 'high', 'medium', 'low'];
const STATUSES: SentinelAlertStatus[] = ['open', 'acknowledged', 'resolved', 'dismissed'];

const severityStyles: Record<SentinelSeverity, string> = {
  critical: 'border-rose-400/20 bg-rose-400/10 text-rose-200',
  high: 'border-amber-400/20 bg-amber-400/10 text-amber-200',
  medium: 'border-indigo-300/20 bg-indigo-300/10 text-indigo-200',
  low: 'border-cyan-300/20 bg-cyan-300/10 text-cyan-200',
};

const coverageIcons: Record<string, typeof Database> = {
  revenue_change: Wallet,
  inventory: Package,
  overdue_receivable: Wallet,
  supplier_performance: Truck,
  expense_increase: Database,
};

function prettyLabel(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatMetricValue(metric: string, value: number) {
  if (metric.includes('PKR')) return formatPKR(value);
  return new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 }).format(value);
}

function formatEvidence(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) return value.join(', ');
  return JSON.stringify(value);
}

function CoverageCard({ item }: { item: SentinelCoverage }) {
  const Icon = coverageIcons[item.category] || Database;
  const stateClass = item.status === 'ready'
    ? 'text-emerald-300'
    : item.status === 'insufficient'
      ? 'text-amber-200'
      : 'text-slate-400';

  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#0d1728]/80 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-300/10 bg-indigo-300/[0.07]">
            <Icon className="h-4 w-4 text-cyan-200" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-slate-200">{item.label}</p>
            <p className={`mt-1 text-[10px] font-semibold uppercase tracking-wider ${stateClass}`}>
              {item.status === 'ready' ? 'Analyzed' : item.status}
            </p>
          </div>
        </div>
        {item.status === 'ready' && (
          <span className="text-[11px] tabular-nums text-slate-500">{item.observations} records</span>
        )}
      </div>
      {item.reason && <p className="mt-3 text-[11px] leading-relaxed text-slate-500">{item.reason}</p>}
    </div>
  );
}

export function SentinelPage() {
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('');
  const queryClient = useQueryClient();
  const alertsQuery = useQuery({
    queryKey: ['sentinel-alerts', severity, status],
    queryFn: () => api.getSentinelAlerts({
      severity: severity || undefined,
      status: status || undefined,
    }),
  });
  const scanMutation = useMutation({
    mutationFn: api.runSentinelScan,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sentinel-alerts'] }),
  });
  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: SentinelAlertStatus }) =>
      api.updateSentinelAlertStatus(id, nextStatus),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sentinel-alerts'] }),
  });

  const data = alertsQuery.data;
  const totalAlerts = Object.values(data?.counts || {}).reduce((sum, count) => sum + count, 0);
  const openAlerts = data?.counts.open || 0;
  const criticalAlerts = data?.alerts.filter((alert) => alert.severity === 'critical').length || 0;
  const coverage = data?.last_scan?.coverage || [];
  const errorMessage = scanMutation.error?.message || statusMutation.error?.message;

  return (
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-5 border-b border-white/[0.07] pb-6 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-cyan-300/15 bg-cyan-300/[0.06] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-200">
            <Radar className="h-3.5 w-3.5" />
            Deterministic business monitoring
          </div>
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-slate-500">RAOINTEL Intelligence</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white sm:text-3xl">Sentinel</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
            Surface statistically unusual revenue, stock, receivables, and supplier signals using recorded business data.
          </p>
        </div>
        <button
          onClick={() => scanMutation.mutate()}
          disabled={scanMutation.isPending || alertsQuery.isLoading}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-indigo-300/20 bg-indigo-400/[0.14] px-4 py-2.5 text-xs font-semibold text-indigo-100 transition-colors hover:bg-indigo-400/[0.22] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 text-cyan-200 ${scanMutation.isPending ? 'animate-spin' : ''}`} />
          {scanMutation.isPending ? 'Analyzing records…' : 'Run Sentinel scan'}
        </button>
      </section>

      {errorMessage && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-400/20 bg-rose-400/[0.07] px-4 py-3 text-sm text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {errorMessage}
        </div>
      )}

      {alertsQuery.isError && (
        <div role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/[0.07] px-4 py-3 text-sm text-rose-200">
          Could not load Sentinel alerts: {alertsQuery.error.message}
        </div>
      )}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { label: 'Open alerts', value: openAlerts, icon: ShieldAlert, tone: 'text-cyan-200' },
          { label: 'Critical in view', value: criticalAlerts, icon: AlertTriangle, tone: 'text-rose-200' },
          { label: 'Persisted alerts', value: totalAlerts, icon: CheckCircle2, tone: 'text-indigo-200' },
        ].map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="rounded-xl border border-white/[0.07] bg-[#0e1728]/85 p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-400">{label}</p>
              <Icon className={`h-4 w-4 ${tone}`} />
            </div>
            <p className="mt-3 text-2xl font-semibold tabular-nums text-white">{value}</p>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Data readiness</h2>
            <p className="mt-1 text-xs text-slate-500">
              {data?.last_scan
                ? `Last scan ${new Date(data.last_scan.scanned_at).toLocaleString()}`
                : 'Run a scan to assess available history. Missing data is reported, not inferred.'}
            </p>
          </div>
          {data?.last_scan && (
            <span className="text-[11px] text-slate-500">
              {data.last_scan.detected_count} current detection{data.last_scan.detected_count === 1 ? '' : 's'}
            </span>
          )}
        </div>
        {data?.last_scan ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {coverage.map((item) => <CoverageCard key={item.category} item={item} />)}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-white/[0.1] bg-white/[0.015] p-5 text-sm text-slate-500">
            No Sentinel scan has been run yet.
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Alert register</h2>
            <p className="mt-1 text-xs text-slate-500">Review evidence, baseline comparisons, and recommended next steps.</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="sr-only" htmlFor="sentinel-severity">Filter by severity</label>
            <select
              id="sentinel-severity"
              value={severity}
              onChange={(event) => setSeverity(event.target.value)}
              className="rounded-lg border border-white/[0.1] bg-[#0e1728] px-3 py-2 text-xs text-slate-200 outline-none focus:border-cyan-300/40"
            >
              <option value="">All severities</option>
              {SEVERITIES.map((value) => <option key={value} value={value}>{prettyLabel(value)}</option>)}
            </select>
            <label className="sr-only" htmlFor="sentinel-status">Filter by alert status</label>
            <select
              id="sentinel-status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="rounded-lg border border-white/[0.1] bg-[#0e1728] px-3 py-2 text-xs text-slate-200 outline-none focus:border-cyan-300/40"
            >
              <option value="">All statuses</option>
              {STATUSES.map((value) => <option key={value} value={value}>{prettyLabel(value)}</option>)}
            </select>
          </div>
        </div>

        {alertsQuery.isLoading ? (
          <div className="h-36 animate-pulse rounded-xl border border-white/[0.06] bg-white/[0.025]" />
        ) : data?.alerts.length ? (
          <div className="space-y-3">
            {data.alerts.map((alert) => (
              <article key={alert.id} className="rounded-xl border border-white/[0.08] bg-[#0e1728]/85 p-4 sm:p-5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-md border px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${severityStyles[alert.severity]}`}>
                        {alert.severity}
                      </span>
                      <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                        {prettyLabel(alert.category)}
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-white">{alert.title}</h3>
                    <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-400">{alert.explanation}</p>
                  </div>
                  <label className="flex shrink-0 items-center gap-2 text-[11px] text-slate-500">
                    Status
                    <select
                      aria-label={`Set status for ${alert.title}`}
                      value={alert.status}
                      disabled={statusMutation.isPending}
                      onChange={(event) => statusMutation.mutate({
                        id: alert.id,
                        nextStatus: event.target.value as SentinelAlertStatus,
                      })}
                      className="rounded-md border border-white/[0.1] bg-[#0a1220] px-2 py-1.5 text-xs text-slate-200 disabled:opacity-50"
                    >
                      {STATUSES.map((value) => <option key={value} value={value}>{prettyLabel(value)}</option>)}
                    </select>
                  </label>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-white/[0.05] bg-black/10 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{alert.metric}</p>
                    <div className="mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-1">
                      <p className="text-sm font-semibold tabular-nums text-white">
                        Observed <span className="ml-1 text-cyan-200">{formatMetricValue(alert.metric, alert.observed_value)}</span>
                      </p>
                      <p className="text-xs tabular-nums text-slate-400">
                        Baseline <span className="ml-1 text-slate-200">{formatMetricValue(alert.metric, alert.baseline_value)}</span>
                      </p>
                    </div>
                  </div>
                  <div className="rounded-lg border border-indigo-300/10 bg-indigo-300/[0.04] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-200/70">Recommended action</p>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-200">{alert.recommended_action}</p>
                  </div>
                </div>

                <details className="mt-3">
                  <summary className="cursor-pointer text-[11px] font-medium text-slate-500 marker:text-slate-600 hover:text-slate-300">
                    Evidence and detection timestamps
                  </summary>
                  <dl className="mt-3 grid grid-cols-1 gap-x-5 gap-y-2 border-t border-white/[0.06] pt-3 sm:grid-cols-2">
                    {Object.entries(alert.evidence).map(([key, value]) => (
                      <div key={key} className="flex min-w-0 justify-between gap-3 text-[11px]">
                        <dt className="shrink-0 text-slate-500">{prettyLabel(key)}</dt>
                        <dd className="break-all text-right text-slate-300">{formatEvidence(value)}</dd>
                      </div>
                    ))}
                    <div className="flex justify-between gap-3 text-[11px]">
                      <dt className="text-slate-500">First detected</dt>
                      <dd className="text-right text-slate-300">{new Date(alert.first_detected_at).toLocaleString()}</dd>
                    </div>
                    <div className="flex justify-between gap-3 text-[11px]">
                      <dt className="text-slate-500">Last detected</dt>
                      <dd className="text-right text-slate-300">{new Date(alert.last_detected_at).toLocaleString()}</dd>
                    </div>
                  </dl>
                </details>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-white/[0.1] bg-white/[0.015] px-5 py-10 text-center">
            <Clock3 className="mx-auto h-5 w-5 text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-300">
              {data?.last_scan ? 'No alerts match these filters' : 'Run a scan to begin monitoring'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {data?.last_scan
                ? 'Try another severity or status, or run a fresh analysis.'
                : 'Sentinel uses existing operational records and reports unavailable data sources explicitly.'}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
