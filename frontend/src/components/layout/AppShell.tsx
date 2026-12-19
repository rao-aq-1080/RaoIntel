import React, { useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import {
  Upload,
  Menu,
  X,
  Sparkles,
  LayoutDashboard,
  Globe,
  ShoppingCart,
  Package,
  Landmark,
  BarChart3,
  AlertOctagon,
  CheckSquare,
  Cpu,
  Settings,
  Home,
  Radar,
  SlidersHorizontal,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { FileImportModal } from '../shared/Common';

export function RaoSyncLogo({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="rsBg" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#18233D" />
          <stop offset="100%" stopColor="#0B1220" />
        </linearGradient>
        <linearGradient id="rsStroke" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A5B4FC" />
          <stop offset="55%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="34" height="34" rx="9" fill="url(#rsBg)" stroke="rgba(129,140,248,0.28)" strokeWidth="1" />
      <circle cx="18" cy="18" r="11" stroke="url(#rsStroke)" strokeWidth="1.2" strokeDasharray="4 3" className="animate-orbit-slow" opacity="0.7" />
      <path
        d="M12.5 23.5V12.5H18.5C20.7 12.5 22.2 13.7 22.2 15.6C22.2 17.2 21.1 18.3 19.4 18.6L22.8 23.5H20.1L17.1 18.9H14.7V23.5H12.5ZM14.7 17H18.2C19.3 17 20 16.4 20 15.6C20 14.8 19.3 14.3 18.2 14.3H14.7V17Z"
        fill="#FFFFFF"
      />
      <circle cx="25.5" cy="11.5" r="2.2" fill="#22D3EE" className="animate-pulse-ring" />
    </svg>
  );
}

const PRIMARY_LINKS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/workspace', label: 'AI Workspace', icon: Sparkles },
  { to: '/research', label: 'Web Research', icon: Globe },
  { to: '/sentinel', label: 'Sentinel', icon: Radar },
];

const OPS_LINKS = [
  { to: '/orders', label: 'Orders', icon: ShoppingCart },
  { to: '/inventory', label: 'Inventory', icon: Package },
  { to: '/finance', label: 'Financials', icon: Landmark },
  { to: '/bi', label: 'Analytics', icon: BarChart3 },
  { to: '/scenarios', label: 'Scenario Lab', icon: SlidersHorizontal },
];

const GOV_LINKS = [
  { to: '/exceptions', label: 'Exceptions', icon: AlertOctagon },
  { to: '/actions', label: 'Approvals', icon: CheckSquare },
  { to: '/agents', label: 'Agent Telemetry', icon: Cpu },
  { to: '/settings', label: 'System Settings', icon: Settings },
];

const PAGE_TITLES: Record<string, string> = {
  '/': 'Home',
  '/overview': 'Overview',
  '/workspace': 'AI Workspace',
  '/research': 'Web Research',
  '/sentinel': 'Sentinel',
  '/scenarios': 'Scenario Lab',
  '/orders': 'Orders',
  '/inventory': 'Inventory',
  '/finance': 'Financials',
  '/bi': 'Analytics',
  '/exceptions': 'Exceptions',
  '/actions': 'Approvals',
  '/agents': 'Agent Telemetry',
  '/settings': 'System Settings',
};

function SidebarLinks({
  onNavigate,
  pendingApprovals,
}: {
  onNavigate?: () => void;
  pendingApprovals: number;
}) {
  const location = useLocation();
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors ${
      isActive
        ? 'bg-indigo-400/[0.12] text-indigo-100 ring-1 ring-inset ring-indigo-300/[0.16]'
        : 'text-slate-400 hover:bg-white/[0.045] hover:text-slate-100'
    }`;
  const renderLinks = (links: typeof PRIMARY_LINKS) =>
    links.map(({ to, label, icon: Icon, ...rest }) => (
      <NavLink
        key={to}
        to={to}
        end={'end' in rest ? rest.end : false}
        onClick={onNavigate}
        className={linkClass}
      >
        <Icon className={`h-4 w-4 shrink-0 ${location.pathname === to ? 'text-cyan-300' : 'text-slate-500 group-hover:text-slate-300'}`} />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {to === '/actions' && pendingApprovals > 0 && (
          <span className="rounded-md bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200">
            {pendingApprovals}
          </span>
        )}
      </NavLink>
    ));

  return (
    <nav className="space-y-6" aria-label="Main navigation">
      <div className="space-y-1">{renderLinks(PRIMARY_LINKS)}</div>
      <div>
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600">Operations</p>
        <div className="space-y-1">{renderLinks(OPS_LINKS)}</div>
      </div>
      <div>
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600">Governance</p>
        <div className="space-y-1">{renderLinks(GOV_LINKS)}</div>
      </div>
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const location = useLocation();
  const qc = useQueryClient();

  React.useEffect(() => {
    const handler = () => setImportOpen(true);
    window.addEventListener('raosync:open-import', handler);
    return () => window.removeEventListener('raosync:open-import', handler);
  }, []);

  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: api.getHealth,
    refetchInterval: 30000,
  });
  const { data: overview } = useQuery({
    queryKey: ['dashboard-overview'],
    queryFn: api.getDashboardOverview,
    staleTime: 15000,
  });
  const pendingApprovals = overview?.kpis?.pending_approvals || 0;
  const databaseLabel = health?.database_mode
    ? health.database_mode === 'supabase'
      ? 'Supabase Live'
      : 'Local DB Live'
    : 'Connecting to API';
  const serviceHealthy = health?.status === 'healthy';

  return (
    <div className="min-h-screen bg-[#080e1a] text-slate-100">
      <header className="fixed inset-x-0 top-0 z-40 h-[68px] border-b border-white/[0.07] bg-[#0b1220]/95 backdrop-blur-xl">
        <div className="flex h-full items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={mobileOpen}
              className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Link to="/" className="flex shrink-0 items-center gap-2.5">
              <RaoSyncLogo size={32} />
              <span className="font-semibold tracking-[0.08em] text-white text-[13px]">RAOINTEL</span>
            </Link>
            <span className="hidden h-6 w-px bg-white/[0.09] sm:block" />
            <span className="max-w-[108px] truncate text-[11px] font-medium text-slate-300 sm:max-w-none sm:text-sm">
              {PAGE_TITLES[location.pathname] || 'Business Intelligence'}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <span className="hidden items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.025] px-3 py-1.5 text-[11px] font-medium text-slate-400 md:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.65)]" />
              {databaseLabel}
            </span>
            <button
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-indigo-300/20 bg-indigo-400/[0.12] px-3 py-2 text-xs font-semibold text-indigo-100 transition-colors hover:bg-indigo-400/[0.2]"
            >
              <Upload className="h-3.5 w-3.5 text-cyan-300" />
              <span className="hidden sm:inline">Import Data</span>
              <span className="sm:hidden">Import</span>
            </button>
          </div>
        </div>
      </header>

      <aside className="fixed bottom-0 left-0 top-[68px] z-30 hidden w-[248px] border-r border-white/[0.06] bg-[#0a111e] px-3 py-6 lg:block">
        <SidebarLinks pendingApprovals={pendingApprovals} />
        <div className="absolute inset-x-3 bottom-5 rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
          <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-600">Platform status</p>
          <p className="mt-2 flex items-center gap-2 text-xs font-medium text-slate-300">
            <span className={`h-1.5 w-1.5 rounded-full ${serviceHealthy ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {serviceHealthy ? 'API connected' : 'Checking connection'}
          </p>
        </div>
      </aside>

      {mobileOpen && (
        <>
          <button
            aria-label="Close navigation"
            className="fixed inset-0 z-40 bg-black/60 lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed bottom-0 left-0 top-[68px] z-50 w-[min(290px,86vw)] overflow-y-auto border-r border-white/[0.08] bg-[#0a111e] px-3 py-6 shadow-2xl lg:hidden">
            <SidebarLinks onNavigate={() => setMobileOpen(false)} pendingApprovals={pendingApprovals} />
            <p className="mt-8 border-t border-white/[0.06] px-3 pt-4 text-[11px] text-slate-500">{databaseLabel}</p>
          </aside>
        </>
      )}

      <div className="flex min-h-screen flex-col pt-[68px] lg:pl-[248px]">
        <main
          key={location.pathname}
          className="relative z-10 mx-auto w-full max-w-[1520px] flex-1 px-4 py-6 animate-page-enter sm:px-6 sm:py-8 lg:px-8 lg:py-9"
        >
          {children}
        </main>
        <footer className="border-t border-white/[0.06] bg-[#0a111e]/75 px-4 py-4 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1520px] flex-col items-center justify-between gap-2 text-[11px] text-slate-500 sm:flex-row">
            <div className="flex items-center gap-2">
              <RaoSyncLogo size={17} />
              <span className="font-semibold tracking-wide text-slate-300">RAOINTEL</span>
              <span className="text-slate-700">/</span>
              <span>Every business signal. Every critical decision.</span>
            </div>
            <span className="font-mono text-slate-600">Groq → OpenRouter</span>
          </div>
        </footer>
      </div>

      <FileImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => qc.invalidateQueries()}
      />
    </div>
  );
}
