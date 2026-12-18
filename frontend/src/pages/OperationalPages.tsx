import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { api, formatPKR } from '../lib/api';
import { StatusBadge } from '../components/shared/Common';

export function BusinessIntelligencePage() {
  const { data, isLoading } = useQuery({ queryKey: ['bi'], queryFn: api.getDashboardInsights });
  if (isLoading || !data) return <div className="h-48 rounded-xl bg-zinc-900 animate-pulse" />;

  // Aggregate live customer credit exposure & account count by city
  const cityMap: Record<string, { city: string; credit_limit: number; accounts: number }> = {};
  for (const c of data.top_customers || []) {
    const city = c.city || 'Other';
    if (!cityMap[city]) cityMap[city] = { city, credit_limit: 0, accounts: 0 };
    cityMap[city].credit_limit += Number(c.credit_limit || 0);
    cityMap[city].accounts += 1;
  }
  const cityChartData = Object.values(cityMap)
    .sort((a, b) => b.credit_limit - a.credit_limit)
    .slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-white/[0.06] flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">Deterministic SQL Analytics</p>
          <h1 className="text-2xl font-semibold text-white tracking-tight mt-0.5">Business Intelligence</h1>
        </div>
        {data.latest_upload && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg surface-card text-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span className="text-zinc-400">Latest Dataset:</span>
            <span className="font-mono text-white font-medium">{data.latest_upload.filename}</span>
          </div>
        )}
      </div>

      <div className="surface-card rounded-xl grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-white/[0.06]">
        <div className="p-5">
          <p className="text-xs text-zinc-400">Active Accounts</p>
          <p className="text-2xl font-semibold text-white tabular-nums mt-1.5">{data.top_customers.length}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Unmatched Payments</p>
          <p className="text-2xl font-semibold text-white tabular-nums mt-1.5">{data.data_quality.unmatched_payments}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Exception Orders</p>
          <p className="text-2xl font-semibold text-white tabular-nums mt-1.5">{data.data_quality.exception_orders}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Low-Stock SKUs</p>
          <p className="text-2xl font-semibold text-white tabular-nums mt-1.5">{data.data_quality.low_stock_items}</p>
        </div>
      </div>

      {/* Live Analytics Charts (auto-update on CSV/XLSX upload) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-medium text-white">Customer Credit Exposure by City (PKR)</h2>
            <p className="text-xs text-zinc-500 mt-0.5">Live aggregation across all persisted accounts</p>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cityChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="city" stroke="#71717A" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#71717A"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${(v / 1e6).toFixed(0)}M`}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: '#131318', borderColor: 'rgba(255,255,255,0.1)', fontSize: 12, borderRadius: 8 }}
                  formatter={(v: any) => [formatPKR(v), 'Credit Limit']}
                />
                <Bar dataKey="credit_limit" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-medium text-white">Product Revenue by SKU (PKR)</h2>
            <p className="text-xs text-zinc-500 mt-0.5">Live order-item revenue distribution</p>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.product_performance}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="sku" stroke="#71717A" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#71717A"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${(v / 1e6).toFixed(0)}M`}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: '#131318', borderColor: 'rgba(255,255,255,0.1)', fontSize: 12, borderRadius: 8 }}
                  formatter={(v: any) => [formatPKR(v), 'Revenue']}
                />
                <Bar dataKey="total_revenue" fill="#E4E4E7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.06] text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Top Customers by Revenue
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.06] text-zinc-500">
                <tr>
                  <th className="py-2.5 px-5 font-medium">Customer</th>
                  <th className="py-2.5 px-3 font-medium">City</th>
                  <th className="py-2.5 px-3 font-medium text-right">Orders</th>
                  <th className="py-2.5 px-5 font-medium text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {data.top_customers.map((c: any) => (
                  <tr key={c.customer_code} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-5 font-medium text-zinc-100">{c.name}</td>
                    <td className="py-3 px-3 text-zinc-400">{c.city}</td>
                    <td className="py-3 px-3 text-right tabular-nums text-zinc-300">{c.order_count}</td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-white">{formatPKR(c.total_revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="surface-card rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.06] text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Product Performance & Margins
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.06] text-zinc-500">
                <tr>
                  <th className="py-2.5 px-5 font-medium">Product</th>
                  <th className="py-2.5 px-3 font-medium text-right">Units</th>
                  <th className="py-2.5 px-3 font-medium text-right">Margin</th>
                  <th className="py-2.5 px-5 font-medium text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {data.product_performance.map((p: any) => (
                  <tr key={p.sku} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-5">
                      <span className="font-medium text-zinc-100 block">{p.name}</span>
                      <span className="text-[11px] font-mono text-zinc-500">{p.sku}</span>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-zinc-300">{p.units_sold}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-400">{p.margin_pct ?? 0}%</td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-white">{formatPKR(p.total_revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export function OrdersPage() {
  const { data, isLoading } = useQuery({ queryKey: ['orders'], queryFn: api.getOrders });
  if (isLoading || !data) return <div className="h-48 rounded-xl bg-zinc-900 animate-pulse" />;

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-white/[0.06]">
        <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">Fulfillment & Validation</p>
        <h1 className="text-2xl font-semibold text-white tracking-tight mt-0.5">Orders</h1>
      </div>

      <div className="surface-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.06] text-zinc-500">
              <tr>
                <th className="py-3 px-5 font-medium">Order #</th>
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium">Product</th>
                <th className="py-3 px-4 font-medium text-right">Qty</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-5 font-medium">Validation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {data.orders.map((o: any) => (
                <tr key={o.id} className="hover:bg-white/[0.02]">
                  <td className="py-3.5 px-5 font-mono font-medium text-white">{o.order_number}</td>
                  <td className="py-3.5 px-4 text-zinc-200">{o.customer_name}</td>
                  <td className="py-3.5 px-4">
                    <span className="text-zinc-200 block">{o.product_name}</span>
                    <span className="text-[11px] font-mono text-zinc-500">{o.sku}</span>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-white">{o.quantity}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-zinc-100">{formatPKR(o.total_amount)}</td>
                  <td className="py-3.5 px-4"><StatusBadge status={o.status} /></td>
                  <td className="py-3.5 px-5"><StatusBadge status={o.validation_status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function InventoryPage() {
  const { data, isLoading } = useQuery({ queryKey: ['inventory'], queryFn: api.getInventory });
  if (isLoading || !data) return <div className="h-48 rounded-xl bg-zinc-900 animate-pulse" />;

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-white/[0.06]">
        <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">Warehouse & Stockout Detection</p>
        <h1 className="text-2xl font-semibold text-white tracking-tight mt-0.5">Inventory</h1>
      </div>

      {data.shortage_analysis?.order_shortages?.length > 0 && (
        <div className="p-5 rounded-xl bg-rose-500/[0.06] border border-rose-500/20 space-y-3">
          <div className="flex items-center gap-2 text-rose-300 font-medium text-xs uppercase tracking-wider">
            <AlertTriangle className="w-4 h-4" />
            Active Order Shortages ({data.shortage_analysis.total_shortage_orders}) — Revenue at Risk:{' '}
            <span className="font-mono">{formatPKR(data.shortage_analysis.total_revenue_at_risk_pkr)}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.shortage_analysis.order_shortages.map((s: any) => (
              <div key={s.order_number} className="p-3.5 rounded-lg bg-[#09090B] border border-white/[0.06] text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="font-mono font-medium text-white">{s.order_number} • {s.sku}</span>
                  <span className="font-mono text-rose-400 tabular-nums">-{s.shortage_qty} units</span>
                </div>
                <p className="text-zinc-400">
                  {s.customer_name} ordered <strong className="text-zinc-200">{s.ordered_qty}</strong>, available{' '}
                  <strong className="text-zinc-200">{s.available_qty}</strong>, incoming{' '}
                  <strong className="text-emerald-400">+{s.incoming_qty}</strong>.
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="surface-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.06] text-zinc-500">
              <tr>
                <th className="py-3 px-5 font-medium">SKU & Product</th>
                <th className="py-3 px-4 font-medium">Warehouse</th>
                <th className="py-3 px-4 font-medium text-right">Available</th>
                <th className="py-3 px-4 font-medium text-right">Reserved</th>
                <th className="py-3 px-4 font-medium text-right">Incoming</th>
                <th className="py-3 px-4 font-medium text-right">Reorder Pt</th>
                <th className="py-3 px-5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {data.inventory.map((item: any) => (
                <tr key={item.id} className="hover:bg-white/[0.02]">
                  <td className="py-3.5 px-5">
                    <span className="font-medium text-zinc-100 block">{item.product_name}</span>
                    <span className="text-[11px] font-mono text-zinc-500">{item.sku}</span>
                  </td>
                  <td className="py-3.5 px-4 text-zinc-400">{item.warehouse}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-white">{item.available_qty}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-zinc-400">{item.reserved_qty}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-400">+{item.incoming_qty}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-zinc-400">{item.reorder_point}</td>
                  <td className="py-3.5 px-5"><StatusBadge status={item.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function FinancialIntelligencePage() {
  const { data, isLoading } = useQuery({ queryKey: ['finance'], queryFn: api.getFinance });
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (isLoading || !data) return <div className="h-48 rounded-xl bg-zinc-900 animate-pulse" />;

  const handleConfirm = async (caseId: string, invoiceId: string) => {
    setConfirming(invoiceId);
    setNotice(null);
    try {
      const res = await api.confirmReconciliation(caseId, invoiceId, 'Confirmed via Financial Intelligence Console');
      setNotice(`Allocated payment to ${res.invoice_number} (new status: ${res.new_status}).`);
      qc.invalidateQueries({ queryKey: ['finance'] });
      qc.invalidateQueries({ queryKey: ['dashboard-overview'] });
      qc.invalidateQueries({ queryKey: ['exceptions'] });
    } finally {
      setConfirming(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-white/[0.06]">
        <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">Receivables & Ledger Audit</p>
        <h1 className="text-2xl font-semibold text-white tracking-tight mt-0.5">Financial Intelligence</h1>
      </div>

      <div className="surface-card rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06]">
        <div className="p-5">
          <p className="text-xs text-zinc-400">Total Invoiced</p>
          <p className="text-xl font-semibold text-white tabular-nums mt-1.5">{formatPKR(data.summary.total_invoiced_pkr)}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Total Collected</p>
          <p className="text-xl font-semibold text-emerald-400 tabular-nums mt-1.5">{formatPKR(data.summary.total_paid_pkr)}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Outstanding AR</p>
          <p className="text-xl font-semibold text-amber-400 tabular-nums mt-1.5">{formatPKR(data.summary.total_outstanding_pkr)}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-zinc-400">Overdue Balance</p>
          <p className="text-xl font-semibold text-rose-400 tabular-nums mt-1.5">{formatPKR(data.summary.overdue_pkr)}</p>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs">
          {notice}
        </div>
      )}

      {/* Reconciliation Cases */}
      <div className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-white">Reconciliation Queue (Human Confirmation Required)</h2>
          <span className="text-[11px] font-mono text-zinc-500">Zero Auto-Closure Policy</span>
        </div>
        {data.reconciliation_cases.map((rc: any) => (
          <div key={rc.id} className="p-4 rounded-xl bg-[#09090B] border border-white/[0.07] space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-sm font-medium text-white font-mono">
                  {rc.case_code} — {rc.payment_reference} ({formatPKR(rc.payment_amount)})
                </span>
                <p className="text-xs text-zinc-400 mt-0.5">{rc.customer_name}</p>
              </div>
              <StatusBadge status={rc.status} />
            </div>
            <p className="text-xs text-amber-300/90 leading-relaxed">{rc.ambiguity_reason}</p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {rc.candidate_invoices.map((cand: any) => (
                <div key={cand.invoice_id} className="p-3.5 rounded-lg surface-card flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-medium text-white">{cand.invoice_number}</span>
                      <span className="text-xs font-mono tabular-nums text-emerald-400">{formatPKR(cand.outstanding_amount)}</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-1">Due {cand.due_date} • {cand.match_type.replace(/_/g, ' ')}</p>
                  </div>
                  {rc.status === 'pending_review' && (
                    <button
                      onClick={() => handleConfirm(rc.id, cand.invoice_id)}
                      disabled={confirming !== null}
                      className="w-full py-1.5 rounded-md bg-white hover:bg-zinc-200 disabled:opacity-40 text-zinc-950 text-xs font-medium transition-colors"
                    >
                      {confirming === cand.invoice_id ? 'Allocating...' : `Allocate to ${cand.invoice_number}`}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Invoices Table */}
      <div className="surface-card rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.06] text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Invoices Ledger
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.06] text-zinc-500">
              <tr>
                <th className="py-3 px-5 font-medium">Invoice #</th>
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium text-right">Paid</th>
                <th className="py-3 px-4 font-medium text-right">Outstanding</th>
                <th className="py-3 px-5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {data.invoices.map((inv: any) => (
                <tr key={inv.id} className="hover:bg-white/[0.02]">
                  <td className="py-3.5 px-5 font-mono text-white">{inv.invoice_number}</td>
                  <td className="py-3.5 px-4 text-zinc-200">{inv.customer_name}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-zinc-300">{formatPKR(inv.total_amount)}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-400">{formatPKR(inv.paid_amount)}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-amber-400">{formatPKR(inv.outstanding_amount)}</td>
                  <td className="py-3.5 px-5"><StatusBadge status={inv.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
