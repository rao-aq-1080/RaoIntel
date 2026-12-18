import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Sparkles,
  Globe,
  ShieldCheck,
  Cpu,
  Database,
  CheckSquare,
  Layers,
  ArrowUpRight,
} from 'lucide-react';
import { api, formatPKR } from '../lib/api';
import { RaoSyncLogo } from '../components/layout/AppShell';

const CAPABILITIES = [
  {
    icon: Cpu,
    title: '8-Agent Coordinated Intelligence',
    desc: 'A central orchestrator dispatches specialist agents across internal data, web research, orders, inventory, finance, verification, and decisions.',
  },
  {
    icon: Database,
    title: 'Deterministic SQL & Python Logic',
    desc: 'Every shortage, receivable balance, and order total is computed deterministically—LLMs reason and synthesize, never fabricate numbers.',
  },
  {
    icon: Globe,
    title: 'Live Web Research & Citations',
    desc: 'Retrieves real external supplier sources with original URLs, domains, retrieval timestamps, and transparent verification labels.',
  },
  {
    icon: ShieldCheck,
    title: 'Human-in-the-Loop Governance',
    desc: 'Ambiguous payments are never auto-marked paid and consequential operational actions always require explicit human approval.',
  },
  {
    icon: Layers,
    title: 'Resilient Multi-Provider AI',
    desc: 'Centralized Provider Manager routes primary inference through Groq with automatic failover to OpenRouter on rate limits or outages.',
  },
  {
    icon: CheckSquare,
    title: 'Audit-Grade Data Ingestion',
    desc: 'Upload CSV, XLSX, or PDF records with automatic schema mapping, row-level validation, and zero silent data loss.',
  },
];

export function HomePage() {
  const { data: overview } = useQuery({
    queryKey: ['dashboard-overview'],
    queryFn: api.getDashboardOverview,
  });

  const kpis = overview?.kpis;

  return (
    <div className="space-y-16 py-4 lg:py-8">
      {/* Hero Section */}
      <section className="text-center max-w-4xl mx-auto space-y-6 pt-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full surface-card text-[11px] font-mono text-zinc-300">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          AGENTIC BUSINESS INTELLIGENCE & OPERATIONS OS
        </div>

        <div className="flex justify-center">
          <RaoSyncLogo size={54} />
        </div>

        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-semibold text-white tracking-tight leading-[1.08]">
          Every business signal.
          <br />
          <span className="text-zinc-400">Every critical decision.</span>
        </h1>

        <p className="text-sm sm:text-base text-zinc-400 max-w-2xl mx-auto leading-relaxed">
          RAOINTEL unifies internal business records with live external web intelligence through a coordinated
          multi-agent architecture—detecting stockouts, reconciling ambiguous payments, and generating
          evidence-backed recommendations ready for human approval.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            to="/overview"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 text-sm font-semibold transition-colors"
          >
            Launch Command Center
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            to="/workspace"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg surface-card hover:border-white/[0.2] text-white text-sm font-medium transition-colors"
          >
            <Sparkles className="w-4 h-4 text-emerald-400" />
            Open AI Workspace
          </Link>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('raosync:open-import'))}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg surface-card hover:border-white/[0.2] text-zinc-200 hover:text-white text-sm font-medium transition-colors"
          >
            <Database className="w-4 h-4 text-zinc-400" />
            Import Dataset (CSV / XLSX / PDF)
          </button>
        </div>
      </section>

      {/* Live Connected Platform Telemetry Strip */}
      {kpis && (
        <section className="surface-card rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06]">
          <div className="p-5 text-center">
            <p className="text-[11px] font-mono uppercase text-zinc-500">Live Order Volume</p>
            <p className="text-xl sm:text-2xl font-semibold text-white tabular-nums mt-1.5">
              {formatPKR(kpis.total_sales_pkr)}
            </p>
          </div>
          <div className="p-5 text-center">
            <p className="text-[11px] font-mono uppercase text-zinc-500">Outstanding AR</p>
            <p className="text-xl sm:text-2xl font-semibold text-amber-400 tabular-nums mt-1.5">
              {formatPKR(kpis.outstanding_invoices_pkr)}
            </p>
          </div>
          <div className="p-5 text-center">
            <p className="text-[11px] font-mono uppercase text-zinc-500">Active Exceptions</p>
            <p className="text-xl sm:text-2xl font-semibold text-rose-400 tabular-nums mt-1.5">
              {kpis.open_exceptions}
            </p>
          </div>
          <div className="p-5 text-center">
            <p className="text-[11px] font-mono uppercase text-zinc-500">Pending Approvals</p>
            <p className="text-xl sm:text-2xl font-semibold text-emerald-400 tabular-nums mt-1.5">
              {kpis.pending_approvals}
            </p>
          </div>
        </section>
      )}

      {/* 3 Signature Interactive Demonstrations */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">Live End-to-End Workflows</p>
            <h2 className="text-xl font-semibold text-white mt-0.5">Interactive Demonstrations</h2>
          </div>
          <Link to="/overview" className="text-xs text-zinc-400 hover:text-white transition-colors">
            Full dashboard →
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Link
            to="/research"
            className="group surface-card hover:border-white/[0.18] rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">01 • Live Web Research</span>
              <ArrowUpRight className="w-4 h-4 text-zinc-600 group-hover:text-white transition-colors" />
            </div>
            <div>
              <h3 className="text-base font-medium text-white">Pakistan Supplier Intelligence</h3>
              <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                Search live external suppliers, compare pricing & credibility, inspect original URLs, and flag items requiring direct quotation.
              </p>
            </div>
          </Link>

          <Link
            to="/actions"
            className="group surface-card hover:border-white/[0.18] rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-rose-400">02 • Inventory Exception</span>
              <ArrowUpRight className="w-4 h-4 text-zinc-600 group-hover:text-white transition-colors" />
            </div>
            <div>
              <h3 className="text-base font-medium text-white">Order ORD-2026-1042 Stockout</h3>
              <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                100 units ordered against 75 available (25 short). Review deterministic fulfillment options and approve split-shipment.
              </p>
            </div>
          </Link>

          <Link
            to="/finance"
            className="group surface-card hover:border-white/[0.18] rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400">03 • Financial Reconciliation</span>
              <ArrowUpRight className="w-4 h-4 text-zinc-600 group-hover:text-white transition-colors" />
            </div>
            <div>
              <h3 className="text-base font-medium text-white">Rs. 80,000 Ambiguous Payment</h3>
              <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                Payment PAY-2026-8801 matches two open invoices. Inspect candidate balances and confirm allocation manually.
              </p>
            </div>
          </Link>
        </div>
      </section>

      {/* Platform Architecture Capabilities */}
      <section className="space-y-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">System Architecture</p>
          <h2 className="text-xl font-semibold text-white mt-0.5">Built for Enterprise Trust & Verification</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {CAPABILITIES.map(({ icon: Icon, title, desc }) => (
            <div key={title} className="surface-card rounded-xl p-5 space-y-2.5">
              <div className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center">
                <Icon className="w-4 h-4 text-zinc-200" />
              </div>
              <h3 className="text-sm font-medium text-white">{title}</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
