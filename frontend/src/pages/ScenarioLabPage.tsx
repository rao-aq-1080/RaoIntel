import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Calculator,
  Clock3,
  Database,
  LoaderCircle,
  Play,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  api,
  formatPKR,
  type ScenarioAssumptions,
  type ScenarioMetric,
  type ScenarioResult,
  type SavedScenario,
} from '../lib/api';

const DEFAULT_INPUTS: ScenarioAssumptions = {
  supplier_id: null,
  supplier_cost_change_pct: 0,
  sales_change_pct: 0,
  demand_change_pct: 0,
  operating_expenses_pkr: 0,
  operating_expense_change_pct: 0,
};

const FINANCIAL_CHART_METRICS = [
  { key: 'revenue_pkr', label: 'Revenue' },
  { key: 'cost_of_goods_sold_pkr', label: 'COGS' },
  { key: 'gross_profit_pkr', label: 'Gross profit' },
  { key: 'operating_profit_pkr', label: 'Operating profit' },
] as const;

const METRIC_ROWS = [
  { key: 'revenue_pkr', label: 'Revenue', money: true },
  { key: 'cost_of_goods_sold_pkr', label: 'Cost of goods sold', money: true },
  { key: 'gross_profit_pkr', label: 'Gross profit', money: true },
  { key: 'operating_expenses_pkr', label: 'Operating expenses', money: true },
  { key: 'operating_profit_pkr', label: 'Operating profit', money: true },
  { key: 'supplier_cost_exposure_pkr', label: 'Supplier cost exposure', money: true },
  { key: 'units_sold', label: 'Observed units demanded', money: false },
] as const;

type MetricKey = (typeof METRIC_ROWS)[number]['key'];

function formatNumber(value: number): string {
  return value.toLocaleString('en-PK', { maximumFractionDigits: 2 });
}

function formatChange(value: number, money: boolean): string {
  const formatted = money ? formatPKR(Math.abs(value)) : formatNumber(Math.abs(value));
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatted}`;
}

function formatPercent(value: number | null): string {
  if (value === null) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function SliderControl({
  label,
  description,
  value,
  min,
  max,
  onChange,
  suffix = '%',
}: {
  label: string;
  description: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  suffix?: string;
}) {
  const update = (raw: number) => {
    const bounded = Math.min(max, Math.max(min, Number.isFinite(raw) ? raw : 0));
    onChange(bounded);
  };

  return (
    <label className="block space-y-2.5">
      <span className="flex items-start justify-between gap-3">
        <span>
          <span className="block text-sm font-medium text-slate-100">{label}</span>
          <span className="mt-1 block text-xs leading-relaxed text-slate-500">{description}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <input
            type="number"
            min={min}
            max={max}
            step="1"
            value={value}
            onChange={(event) => update(event.currentTarget.valueAsNumber)}
            aria-label={`${label} value`}
            className="w-[72px] rounded-lg border border-white/[0.09] bg-[#0a1322] px-2 py-1.5 text-right text-sm tabular-nums text-white outline-none focus:border-cyan-300/50"
          />
          <span className="text-xs text-slate-500">{suffix}</span>
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step="1"
        value={value}
        onChange={(event) => update(event.currentTarget.valueAsNumber)}
        aria-label={label}
        className="h-1.5 w-full cursor-pointer accent-cyan-300"
      />
      <span className="flex justify-between text-[10px] tabular-nums text-slate-600">
        <span>{min}{suffix}</span>
        <span>{max}{suffix}</span>
      </span>
    </label>
  );
}

function ComparisonCard({
  title,
  metric,
  money,
}: {
  title: string;
  metric: ScenarioMetric;
  money: boolean;
}) {
  const delta = metric.change;
  const Icon = delta > 0 ? ArrowUpRight : delta < 0 ? ArrowDownRight : ArrowRight;
  const color =
    delta > 0 ? 'text-emerald-300' : delta < 0 ? 'text-rose-300' : 'text-slate-400';

  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
      <p className="text-xs font-medium text-slate-400">{title}</p>
      <p className="mt-2 text-xl font-semibold tracking-tight text-white tabular-nums">
        {money ? formatPKR(metric.simulated) : formatNumber(metric.simulated)}
      </p>
      <p className={`mt-2 flex items-center gap-1.5 text-xs tabular-nums ${color}`}>
        <Icon className="h-3.5 w-3.5" />
        {formatChange(delta, money)}
        <span className="text-slate-500">({formatPercent(metric.change_pct)})</span>
      </p>
      <p className="mt-1 text-[11px] text-slate-600">
        Baseline {money ? formatPKR(metric.baseline) : formatNumber(metric.baseline)}
      </p>
    </div>
  );
}

function ResultsPanel({ result }: { result: ScenarioResult }) {
  const financialData = FINANCIAL_CHART_METRICS.map(({ key, label }) => ({
    metric: label,
    Baseline: result.metrics[key].baseline,
    Scenario: result.metrics[key].simulated,
  }));
  const units = result.metrics.units_sold;

  return (
    <section className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ComparisonCard title="Revenue" metric={result.metrics.revenue_pkr} money />
        <ComparisonCard title="Gross profit" metric={result.metrics.gross_profit_pkr} money />
        <ComparisonCard title="Operating profit" metric={result.metrics.operating_profit_pkr} money />
        <ComparisonCard title="Observed units demanded" metric={units} money={false} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-xl border border-white/[0.07] bg-[#0d1728]/70 p-4 sm:p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-100">Financial comparison</h3>
            <p className="mt-1 text-xs text-slate-500">Baseline and simulated values · PKR</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={financialData} margin={{ top: 8, right: 4, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis
                  dataKey="metric"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                />
                <YAxis
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value: number) => `${(value / 1000000).toFixed(0)}m`}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.035)' }}
                  contentStyle={{
                    backgroundColor: '#0b1220',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 8,
                    color: '#e2e8f0',
                    fontSize: 12,
                  }}
                  formatter={(value: number) => formatPKR(value)}
                />
                <Legend wrapperStyle={{ color: '#94a3b8', fontSize: 11 }} />
                <Bar dataKey="Baseline" fill="#64748b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Scenario" fill="#22d3ee" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#0d1728]/70 p-4 sm:p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-100">Demand impact</h3>
            <p className="mt-1 text-xs text-slate-500">
              Observed order-item units scaled by the demand assumption
            </p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={[{ metric: 'Units', Baseline: units.baseline, Scenario: units.simulated }]}
                margin={{ top: 12, right: 8, left: 0, bottom: 8 }}
              >
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="metric" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1220',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 8,
                    color: '#e2e8f0',
                    fontSize: 12,
                  }}
                  formatter={(value: number) => formatNumber(value)}
                />
                <Legend wrapperStyle={{ color: '#94a3b8', fontSize: 11 }} />
                <Bar dataKey="Baseline" fill="#64748b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Scenario" fill="#818cf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#0d1728]/70">
        <div className="border-b border-white/[0.07] px-4 py-4 sm:px-5">
          <h3 className="text-sm font-semibold text-slate-100">Full impact breakdown</h3>
          <p className="mt-1 text-xs text-slate-500">Every delta is calculated by the Python simulation API.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[690px] text-left text-xs">
            <thead className="bg-white/[0.025] text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium sm:px-5">Metric</th>
                <th className="px-3 py-3 text-right font-medium">Baseline</th>
                <th className="px-3 py-3 text-right font-medium">Scenario</th>
                <th className="px-3 py-3 text-right font-medium">Absolute change</th>
                <th className="px-4 py-3 text-right font-medium sm:px-5">Change %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {METRIC_ROWS.map(({ key, label, money }) => {
                const metric = result.metrics[key as MetricKey];
                return (
                  <tr key={key} className="text-slate-300">
                    <td className="px-4 py-3 font-medium text-slate-200 sm:px-5">{label}</td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {money ? formatPKR(metric.baseline) : formatNumber(metric.baseline)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-white">
                      {money ? formatPKR(metric.simulated) : formatNumber(metric.simulated)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {formatChange(metric.change, money)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums sm:px-5">
                      {formatPercent(metric.change_pct)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-white/[0.07] bg-[#0d1728]/60 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-cyan-300" />
            <h3 className="text-sm font-semibold text-slate-100">Data used</h3>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-white/[0.025] p-3">
              <p className="text-slate-500">Orders / products</p>
              <p className="mt-1 font-medium tabular-nums text-slate-200">
                {result.data_basis.order_count} / {result.data_basis.product_count}
              </p>
            </div>
            <div className="rounded-lg bg-white/[0.025] p-3">
              <p className="text-slate-500">Available stock context</p>
              <p className="mt-1 font-medium tabular-nums text-slate-200">
                {formatNumber(result.data_basis.inventory_available_units)} units
              </p>
            </div>
            <div className="col-span-2 rounded-lg bg-white/[0.025] p-3">
              <p className="text-slate-500">Order history window</p>
              <p className="mt-1 font-medium text-slate-200">
                {result.data_basis.order_date_start && result.data_basis.order_date_end
                  ? `${result.data_basis.order_date_start} — ${result.data_basis.order_date_end}`
                  : 'No dated orders available'}
              </p>
            </div>
            <div className="col-span-2 rounded-lg bg-white/[0.025] p-3">
              <p className="text-slate-500">Supplier-cost scope</p>
              <p className="mt-1 font-medium text-slate-200">
                {result.data_basis.supplier_cost_scope}
                <span className="ml-1 text-slate-500">
                  ({result.data_basis.supplier_affected_product_count} products with observed sales)
                </span>
              </p>
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-amber-300/10 bg-amber-300/[0.035] p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-amber-200" />
            <h3 className="text-sm font-semibold text-slate-100">Model assumptions</h3>
          </div>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-400">
            {result.assumptions.map((assumption) => (
              <li key={assumption} className="flex gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber-200/60" />
                <span>{assumption}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function SavedScenarioRow({
  scenario,
  selected,
  onSelect,
}: {
  scenario: SavedScenario;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full rounded-lg border p-3 text-left transition-colors ${
        selected
          ? 'border-cyan-300/25 bg-cyan-300/[0.07]'
          : 'border-white/[0.06] bg-white/[0.02] hover:border-white/[0.12] hover:bg-white/[0.04]'
      }`}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block truncate text-xs font-medium text-slate-200">{scenario.name}</span>
          <span className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
            <Clock3 className="h-3 w-3" />
            {new Date(scenario.created_at).toLocaleString()}
          </span>
        </span>
        <span className="shrink-0 text-[10px] tabular-nums text-slate-400">
          {formatPKR(scenario.metrics.operating_profit_pkr.simulated)}
        </span>
      </span>
    </button>
  );
}

export function ScenarioLabPage() {
  const queryClient = useQueryClient();
  const [inputs, setInputs] = useState<ScenarioAssumptions>(DEFAULT_INPUTS);
  const [scenarioName, setScenarioName] = useState('');
  const [result, setResult] = useState<ScenarioResult | null>(null);
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<'simulate' | 'save' | 'load' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const optionsQuery = useQuery({
    queryKey: ['scenario-options'],
    queryFn: api.getScenarioOptions,
  });
  const savedQuery = useQuery({
    queryKey: ['saved-scenarios'],
    queryFn: api.listScenarios,
  });
  const suppliers = optionsQuery.data?.suppliers ?? [];

  const updateInput = <K extends keyof ScenarioAssumptions>(
    key: K,
    value: ScenarioAssumptions[K]
  ) => {
    setInputs((previous) => ({ ...previous, [key]: value }));
    setResult(null);
    setSelectedSavedId(null);
    setErrorMessage(null);
  };

  const runSimulation = async () => {
    setBusy('simulate');
    setErrorMessage(null);
    try {
      setResult(await api.simulateScenario(inputs));
      setSelectedSavedId(null);
    } catch (error) {
      setErrorMessage((error as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const saveCurrentScenario = async () => {
    setBusy('save');
    setErrorMessage(null);
    try {
      const saved = await api.saveScenario(scenarioName, inputs);
      setResult(saved);
      setSelectedSavedId(saved.id);
      await queryClient.invalidateQueries({ queryKey: ['saved-scenarios'] });
    } catch (error) {
      setErrorMessage((error as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const revisitScenario = async (scenario: SavedScenario) => {
    setBusy('load');
    setErrorMessage(null);
    try {
      const saved = await api.getScenario(scenario.id);
      setInputs(saved.inputs);
      setScenarioName(saved.name);
      setResult(saved);
      setSelectedSavedId(saved.id);
    } catch (error) {
      setErrorMessage((error as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const reset = () => {
    setInputs(DEFAULT_INPUTS);
    setScenarioName('');
    setResult(null);
    setSelectedSavedId(null);
    setErrorMessage(null);
  };

  const savedScenarios = savedQuery.data?.scenarios ?? [];
  const optionsError = optionsQuery.error as Error | null;
  const historyError = savedQuery.error as Error | null;

  return (
    <main className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-white/[0.07] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-200/70">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Deterministic business simulator
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Scenario Lab
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
            Explore cost, sales, demand, and operating-expense changes against your actual ledger.
            Every result is calculated by the backend from saved business data.
          </p>
        </div>
        <button
          type="button"
          onClick={reset}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-white/[0.09] bg-white/[0.025] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.06]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset controls
        </button>
      </header>

      {(optionsError || historyError) && (
        <div role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/[0.07] px-4 py-3 text-sm text-rose-200">
          Could not load Scenario Lab data: {(optionsError || historyError)?.message}
        </div>
      )}
      {errorMessage && (
        <div role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/[0.07] px-4 py-3 text-sm text-rose-200">
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(320px,390px)_minmax(0,1fr)]">
        <aside className="space-y-4">
          <section className="rounded-xl border border-white/[0.08] bg-[#0d1728]/80 p-4 sm:p-5">
            <div className="mb-5 flex items-center gap-2">
              <Calculator className="h-4 w-4 text-cyan-300" />
              <div>
                <h2 className="text-sm font-semibold text-white">Scenario inputs</h2>
                <p className="mt-0.5 text-[11px] text-slate-500">Adjust one or more assumptions</p>
              </div>
            </div>

            {optionsQuery.isLoading ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-12 rounded-lg bg-white/[0.04]" />
                <div className="h-16 rounded-lg bg-white/[0.04]" />
                <div className="h-16 rounded-lg bg-white/[0.04]" />
              </div>
            ) : (
              <>
                <label className="mb-5 block">
                  <span className="mb-2 block text-sm font-medium text-slate-100">Supplier cost scope</span>
                  <select
                    value={inputs.supplier_id ?? ''}
                    onChange={(event) =>
                      updateInput('supplier_id', event.currentTarget.value || null)
                    }
                    className="w-full rounded-lg border border-white/[0.09] bg-[#0a1322] px-3 py-2.5 text-xs text-slate-200 outline-none focus:border-cyan-300/50"
                  >
                    <option value="">All product costs</option>
                    {suppliers.map((supplier) => (
                      <option key={supplier.id} value={supplier.id}>
                        {supplier.name} · {supplier.supplier_code}
                      </option>
                    ))}
                  </select>
                  <span className="mt-1.5 block text-[11px] leading-relaxed text-slate-500">
                    {optionsQuery.data?.data_basis.supplier_attribution_available
                      ? 'Choose a mapped supplier or apply the change across products.'
                      : 'No supplier assignments exist in the current data; the increase applies to all product costs.'}
                  </span>
                </label>

                <div className="space-y-5">
                  <SliderControl
                    label="Supplier cost increase"
                    description="Change to standard unit costs; applied to the selected scope."
                    value={inputs.supplier_cost_change_pct}
                    min={0}
                    max={200}
                    onChange={(value) => updateInput('supplier_cost_change_pct', value)}
                  />
                  <SliderControl
                    label="Sales value change"
                    description="Change to sales value, independent of the demand-volume control."
                    value={inputs.sales_change_pct}
                    min={-100}
                    max={200}
                    onChange={(value) => updateInput('sales_change_pct', value)}
                  />
                  <SliderControl
                    label="Demand change"
                    description="Scales observed order-item quantities and their revenue and cost."
                    value={inputs.demand_change_pct}
                    min={-100}
                    max={200}
                    onChange={(value) => updateInput('demand_change_pct', value)}
                  />
                  <SliderControl
                    label="Operating expense change"
                    description="Change applied to your entered operating-expense baseline."
                    value={inputs.operating_expense_change_pct}
                    min={-100}
                    max={200}
                    onChange={(value) => updateInput('operating_expense_change_pct', value)}
                  />
                </div>

                <label className="mt-5 block">
                  <span className="block text-sm font-medium text-slate-100">
                    Baseline operating expenses
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-slate-500">
                    PKR for the same modeled period. No expense ledger is available; enter an estimate or leave at zero.
                  </span>
                  <div className="mt-2 flex items-center rounded-lg border border-white/[0.09] bg-[#0a1322] px-3 focus-within:border-cyan-300/50">
                    <span className="mr-2 text-xs text-slate-500">PKR</span>
                    <input
                      type="number"
                      min="0"
                      max="1000000000000"
                      step="1000"
                      value={inputs.operating_expenses_pkr}
                      onChange={(event) =>
                        updateInput(
                          'operating_expenses_pkr',
                          Math.max(0, event.currentTarget.valueAsNumber || 0)
                        )
                      }
                      className="w-full bg-transparent py-2.5 text-sm tabular-nums text-white outline-none"
                      aria-label="Baseline operating expenses in PKR"
                    />
                  </div>
                </label>

                <div className="mt-5 rounded-lg border border-indigo-300/10 bg-indigo-300/[0.035] p-3">
                  <p className="text-[11px] font-medium text-indigo-100">Current data baseline</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {optionsQuery.data?.data_basis.order_count ?? 0} orders ·{' '}
                    {optionsQuery.data?.data_basis.product_count ?? 0} products ·{' '}
                    {formatPKR(optionsQuery.data?.data_basis.revenue_pkr)}
                  </p>
                  <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                    Revenue and product costs are read from the persisted ledger at simulation time.
                    {optionsQuery.data?.data_basis.order_date_start &&
                      optionsQuery.data?.data_basis.order_date_end &&
                      ` Order dates: ${optionsQuery.data.data_basis.order_date_start} to ${optionsQuery.data.data_basis.order_date_end}.`}
                  </p>
                </div>

                <div className="mt-5 space-y-3">
                  <button
                    type="button"
                    onClick={runSimulation}
                    disabled={busy !== null}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-300 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy === 'simulate' ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    Run simulation
                  </button>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={scenarioName}
                      maxLength={100}
                      onChange={(event) => setScenarioName(event.currentTarget.value)}
                      placeholder="Name this scenario"
                      aria-label="Scenario name"
                      className="min-w-0 flex-1 rounded-lg border border-white/[0.09] bg-[#0a1322] px-3 py-2 text-xs text-white placeholder:text-slate-600 outline-none focus:border-cyan-300/50"
                    />
                    <button
                      type="button"
                      onClick={saveCurrentScenario}
                      disabled={!result || !scenarioName.trim() || busy !== null}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-indigo-300/20 bg-indigo-300/[0.1] px-3 py-2 text-xs font-medium text-indigo-100 transition-colors hover:bg-indigo-300/[0.16] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {busy === 'save' ? (
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Bookmark className="h-3.5 w-3.5" />
                      )}
                      Save
                    </button>
                  </div>
                  <p className="text-[10px] leading-relaxed text-slate-600">
                    Run the simulation again after changing controls before saving.
                  </p>
                </div>
              </>
            )}
          </section>

          <section className="rounded-xl border border-white/[0.07] bg-[#0d1728]/65 p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bookmark className="h-3.5 w-3.5 text-indigo-200" />
                <h2 className="text-xs font-semibold text-slate-200">Saved scenarios</h2>
              </div>
              <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[10px] tabular-nums text-slate-400">
                {savedScenarios.length}
              </span>
            </div>
            {savedQuery.isLoading ? (
              <div className="h-14 animate-pulse rounded-lg bg-white/[0.04]" />
            ) : savedScenarios.length ? (
              <div className="space-y-2">
                {savedScenarios.map((scenario) => (
                  <SavedScenarioRow
                    key={scenario.id}
                    scenario={scenario}
                    selected={selectedSavedId === scenario.id}
                    onSelect={() => revisitScenario(scenario)}
                  />
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-white/[0.08] px-3 py-5 text-center text-xs text-slate-500">
                Saved simulations will appear here.
              </p>
            )}
          </section>
        </aside>

        <section className="min-w-0">
          {busy === 'load' && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-cyan-300/10 bg-cyan-300/[0.04] px-3 py-2 text-xs text-cyan-100">
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              Loading saved scenario snapshot…
            </div>
          )}
          {result ? (
            <div className="space-y-4">
              {selectedSavedId && (
                <div className="flex items-center gap-2 rounded-lg border border-indigo-300/10 bg-indigo-300/[0.04] px-3 py-2 text-xs text-indigo-100">
                  <Bookmark className="h-3.5 w-3.5" />
                  Revisiting saved snapshot: {scenarioName}
                </div>
              )}
              <ResultsPanel result={result} />
            </div>
          ) : (
            <div className="flex min-h-[420px] flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.09] bg-[#0d1728]/35 px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-300/15 bg-cyan-300/[0.06]">
                {busy === 'simulate' ? (
                  <LoaderCircle className="h-5 w-5 animate-spin text-cyan-200" />
                ) : (
                  <Calculator className="h-5 w-5 text-cyan-200" />
                )}
              </div>
              <h2 className="mt-4 text-lg font-semibold text-white">
                {busy === 'simulate' ? 'Calculating scenario' : 'Ready when you are'}
              </h2>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
                Set the changes you want to explore, then run a deterministic comparison against the live business ledger.
                Results include absolute and percentage deltas.
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
