import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Sparkles,
  Globe,
  AlertTriangle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  Cell,
} from 'recharts';
import { api, formatPKR } from '../lib/api';
import { StatusBadge } from '../components/shared/Common';
import { Link } from 'react-router-dom';

const FIN_COLORS = ['#22D3EE', '#818CF8', '#F59E0B'];

export function OverviewPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard-overview'],
    queryFn: api.getDashboardOverview,
  });

  if (isLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-14 w-1/3 rounded-lg bg-zinc-900" />
        <div className="h-28 rounded-xl bg-zinc-900" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-xl bg-zinc-900" />
          <div className="h-72 rounded-xl bg-zinc-900" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-sm">
        Failed to load dashboard overview: {(error as Error)?.message}
      </div>
    );
  }

  const { kpis, charts, insights, recent_activity } = data;

  return (
    <div className="space-y-8">
      {/* Crisp Executive Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/[0.06]">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">
            Executive Operations • Live Ledger
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight mt-1">
            Operations Overview
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('raosync:open-import'))}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 text-xs font-medium transition-colors"
          >
            Import Dataset
          </button>
          <Link
            to="/research"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-200 text-xs font-medium transition-colors"
          >
            <Globe className="w-3.5 h-3.5 text-zinc-400" />
            Market Research
          </Link>
          <Link
            to="/workspace"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-medium transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Open AI Workspace
          </Link>
        </div>
      </div>

      {/* Unified Hairline KPI Strip (Stripe / Ramp Style) */}
      <div className="surface-card rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06]">
        <div className="p-5">
          <p className="text-xs font-medium text-zinc-400">Gross Order Volume</p>
          <p className="text-2xl font-semibold text-white tracking-tight tabular-nums mt-2">
            {formatPKR(kpis.total_sales_pkr)}
          </p>
          <p className="text-xs text-zinc-500 mt-1.5 tabular-nums">
            {kpis.total_orders} orders persisted in ledger
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-zinc-400">Outstanding Receivables</p>
          <p className="text-2xl font-semibold text-white tracking-tight tabular-nums mt-2">
            {formatPKR(kpis.outstanding_invoices_pkr)}
          </p>
          <p className="text-xs text-amber-400/90 mt-1.5 tabular-nums">
            {kpis.outstanding_invoices_count} open invoices • {kpis.pending_reconciliation_cases} ambiguous
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-zinc-400">Inventory Constraints</p>
          <p className="text-2xl font-semibold text-white tracking-tight tabular-nums mt-2">
            {kpis.inventory_shortages}{' '}
            <span className="text-sm font-normal text-zinc-500">SKUs</span>
          </p>
          <p className="text-xs text-rose-400/90 mt-1.5">
            {kpis.open_exceptions} active operational exceptions
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-zinc-400">Pending Approvals</p>
          <p className="text-2xl font-semibold text-white tracking-tight tabular-nums mt-2">
            {kpis.pending_approvals}{' '}
            <span className="text-sm font-normal text-zinc-500">actions</span>
          </p>
          <Link
            to="/actions"
            className="inline-flex items-center gap-1 text-xs text-zinc-300 hover:text-white mt-1.5 transition-colors"
          >
            Review decision queue <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Priority Operational Workflows (3 Signature Demos) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-zinc-500">
            Priority Decision Queue
          </h2>
          <Link to="/exceptions" className="text-xs text-zinc-400 hover:text-white transition-colors">
            All exceptions →
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Link
            to="/actions"
            className="group surface-card hover:border-white/[0.14] rounded-xl p-4 transition-all flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono text-rose-400">EXC-INV-001 • CRITICAL</span>
              <ArrowUpRight className="w-4 h-4 text-zinc-600 group-hover:text-white transition-colors" />
            </div>
            <div>
              <p className="text-sm font-medium text-white">Order ORD-2026-1042 Stockout</p>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                100 units ordered vs. 75 available (25 short). Approve split-shipment to protect PKR 19.8M order.
              </p>
            </div>
          </Link>

          <Link
            to="/finance"
            className="group surface-card hover:border-white/[0.14] rounded-xl p-4 transition-all flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono text-amber-400">REC-2026-001 • FINANCE</span>
              <ArrowUpRight className="w-4 h-4 text-zinc-600 group-hover:text-white transition-colors" />
            </div>
            <div>
              <p className="text-sm font-medium text-white">Rs. 80,000 Ambiguous Remittance</p>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                PAY-2026-8801 matches both INV-2026-4012 and INV-2026-4018. Confirm allocation manually.
              </p>
            </div>
          </Link>

          <Link
            to="/research"
            className="group surface-card hover:border-white/[0.14] rounded-xl p-4 transition-all flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono text-emerald-400">LIVE WEB • SOURCING</span>
              <ArrowUpRight className="w-4 h-4 text-zinc-600 group-hover:text-white transition-colors" />
            </div>
            <div>
              <p className="text-sm font-medium text-white">Pakistan Supplier Intelligence</p>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                Compare verified solar inverter suppliers, pricing, and source credibility with live citations.
              </p>
            </div>
          </Link>
        </div>
      </div>

      {/* Executive Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 surface-card rounded-xl p-5">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-sm font-medium text-white">Revenue Velocity</h2>
              <p className="text-xs text-zinc-500 mt-0.5">Order value across recorded dates (PKR)</p>
            </div>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              {formatPKR(kpis.total_sales_pkr)}
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.sales_trend}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#818CF8" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#22D3EE" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="date" stroke="#52525B" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#52525B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${(v / 1e6).toFixed(1)}M`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111a2b',
                    borderColor: 'rgba(255,255,255,0.1)',
                    fontSize: 12,
                    borderRadius: 8,
                    color: '#FAFAFA',
                  }}
                  formatter={(v: any) => [formatPKR(v), 'Sales']}
                />
                <Area type="monotone" dataKey="sales" stroke="#A5B4FC" fill="url(#revGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card rounded-xl p-5">
          <div className="mb-5">
            <h2 className="text-sm font-medium text-white">Receivables Status</h2>
            <p className="text-xs text-zinc-500 mt-0.5">Collected vs. open & overdue (PKR)</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.financial_performance} layout="vertical" margin={{ left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" horizontal={false} />
                <XAxis
                  type="number"
                  stroke="#52525B"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${(v / 1e6).toFixed(1)}M`}
                />
                <YAxis
                  type="category"
                  dataKey="status"
                  stroke="#A1A1AA"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  width={88}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111a2b',
                    borderColor: 'rgba(255,255,255,0.1)',
                    fontSize: 12,
                    borderRadius: 8,
                  }}
                  formatter={(v: any) => [formatPKR(v), 'Amount']}
                />
                <Bar dataKey="amount" radius={[0, 4, 4, 0]} barSize={22}>
                  {charts.financial_performance.map((_: any, i: number) => (
                    <Cell key={i} fill={FIN_COLORS[i % FIN_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Row: Insights & Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-white">Verified Intelligence Signals</h2>
            <span className="text-[11px] font-mono text-zinc-500">Deterministic SQL</span>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {insights.map((ins: any) => (
              <div key={ins.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-zinc-100 flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    {ins.title}
                  </span>
                  <StatusBadge status={ins.severity} />
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed pl-5">{ins.summary}</p>
                {ins.metric_impact && (
                  <p className="text-[11px] font-mono text-zinc-300 pl-5">{ins.metric_impact}</p>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="surface-card rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-white">System Audit Trail</h2>
            <span className="text-[11px] font-mono text-zinc-500">Live Events</span>
          </div>
          <div className="divide-y divide-white/[0.06] max-h-64 overflow-y-auto pr-1">
            {recent_activity.map((act: any) => (
              <div key={act.id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-2.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-zinc-500 mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-zinc-200 leading-relaxed">{act.description}</p>
                  <p className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1.5">
                    <span>{act.actor}</span>
                    <span>•</span>
                    <Clock className="w-3 h-3" />
                    <span>{new Date(act.created_at).toLocaleString()}</span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
