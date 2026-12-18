import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Globe, Search, ExternalLink, Loader2, ShieldCheck, ClipboardCheck, ArrowUpRight } from 'lucide-react';
import { api } from '../lib/api';
import { StatusBadge } from '../components/shared/Common';

const QUICK_RESEARCH = [
  '5kW hybrid solar inverter suppliers in Pakistan price specifications',
  '304 stainless steel sheet 2mm industrial suppliers Lahore Pakistan',
  '3-phase 10HP induction motor manufacturers suppliers Pakistan',
];

export function WebResearchPage() {
  const [query, setQuery] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creatingActionId, setCreatingActionId] = useState<string | null>(null);
  const [createdActions, setCreatedActions] = useState<Record<string, string>>({});
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['research-reports'],
    queryFn: api.listResearch,
  });

  const executeSearch = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || running) return;
    setRunning(true);
    setError(null);
    try {
      await api.runResearch(trimmed, 6);
      setQuery('');
      qc.invalidateQueries({ queryKey: ['research-reports'] });
    } catch (err: any) {
      setError(err.message || 'Research failed');
    } finally {
      setRunning(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSearch(query);
  };

  const createSourcingAction = async (reportId: string) => {
    setCreatingActionId(reportId);
    setError(null);
    try {
      const result = await api.createResearchAction(reportId);
      setCreatedActions((previous) => ({ ...previous, [reportId]: result.action.id }));
      qc.invalidateQueries({ queryKey: ['actions'] });
    } catch (err: any) {
      setError(err.message || 'Unable to create a sourcing action from this report.');
    } finally {
      setCreatingActionId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-white/[0.06]">
        <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">Live External Evidence Engine</p>
        <h1 className="text-2xl font-semibold text-white tracking-tight mt-0.5">Market & Supplier Research</h1>
      </div>

      <form onSubmit={handleSearch} className="flex gap-2.5">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search live suppliers, specifications, or market benchmarks..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg surface-card text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-white/[0.2]"
          />
        </div>
        <button
          type="submit"
          disabled={running || !query.trim()}
          className="px-4 py-2.5 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-40 text-zinc-950 text-xs font-semibold flex items-center gap-2 transition-colors"
        >
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
          Run Live Research
        </button>
      </form>

      {/* 1-Click Research Prompts */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-mono text-zinc-500">Quick ingest:</span>
        {QUICK_RESEARCH.map((q) => (
          <button
            key={q}
            disabled={running}
            onClick={() => executeSearch(q)}
            className="px-2.5 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-[11px] text-zinc-300 transition-colors"
          >
            {q}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">{error}</div>
      )}

      {isLoading ? (
        <div className="h-40 rounded-xl bg-zinc-900 animate-pulse" />
      ) : data?.reports?.length === 0 ? (
        <div className="surface-card rounded-xl p-10 text-center space-y-2">
          <Globe className="w-7 h-7 text-zinc-600 mx-auto" />
          <p className="text-sm text-zinc-200 font-medium">No research reports yet</p>
          <p className="text-xs text-zinc-500">
            Click a quick-ingest query above or enter your own search to retrieve live external sources with transparent verification labels.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {data.reports.map((rep: any) => (
            <div key={rep.id} id={`report-${rep.id}`} className="surface-card rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-medium text-white">{rep.query}</h2>
                  <p className="text-[11px] font-mono text-zinc-500 mt-1">
                    {new Date(rep.created_at).toLocaleString()} • {rep.provider_used}
                  </p>
                </div>
                <StatusBadge status={rep.verification_label} />
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">{rep.summary}</p>

              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-white/[0.025] border border-white/[0.06]">
                <p className="text-[11px] text-zinc-400">
                  Verified reports can become approval-gated sourcing drafts with their citations attached.
                </p>
                {createdActions[rep.id] ? (
                  <Link
                    to="/actions"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-medium"
                  >
                    Draft in Approvals <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                ) : (
                  <button
                    onClick={() => createSourcingAction(rep.id)}
                    disabled={
                      creatingActionId === rep.id ||
                      rep.status !== 'completed' ||
                      !['Official source found', 'Independently corroborated'].includes(rep.verification_label) ||
                      !rep.sources?.length
                    }
                    title="Requires completed research with official or independently corroborated source evidence."
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    {creatingActionId === rep.id
                      ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      : <ClipboardCheck className="w-3.5 h-3.5" />}
                    Create sourcing draft
                  </button>
                )}
              </div>

              {rep.comparison_table?.length > 0 && (
                <div className="overflow-x-auto border border-white/[0.06] rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-white/[0.02] border-b border-white/[0.06] text-zinc-500">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">Supplier / Source</th>
                        <th className="py-2.5 px-3 font-medium">Domain</th>
                        <th className="py-2.5 px-3 font-medium">Quality</th>
                        <th className="py-2.5 px-3 font-medium">Listed Price</th>
                        <th className="py-2.5 px-3 font-medium">Verification</th>
                        <th className="py-2.5 px-4 font-medium text-right">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {rep.comparison_table.map((row: any, i: number) => (
                        <tr key={i} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 px-4 font-medium text-zinc-100">{row.supplier_or_source}</td>
                          <td className="py-2.5 px-3 font-mono text-zinc-400">{row.domain}</td>
                          <td className="py-2.5 px-3 text-zinc-300">{row.source_quality}</td>
                          <td className="py-2.5 px-3 font-mono text-emerald-400">{row.listed_price}</td>
                          <td className="py-2.5 px-3"><StatusBadge status={row.verification_label} /></td>
                          <td className="py-2.5 px-4 text-right">
                            <a
                              href={row.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-zinc-300 hover:text-white"
                            >
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {rep.sources?.length > 0 && (
                <div className="pt-1">
                  <p className="text-[11px] font-mono uppercase text-zinc-500 mb-2 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Retrieved Sources ({rep.sources.length})
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {rep.sources.map((src: any) => (
                      <a
                        key={src.id}
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="p-3 rounded-lg bg-[#09090B] border border-white/[0.06] hover:border-white/[0.16] transition-colors block"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-zinc-100 truncate">{src.title}</span>
                          <ExternalLink className="w-3 h-3 text-zinc-500 shrink-0" />
                        </div>
                        <p className="text-[11px] text-emerald-400 font-mono mt-0.5">{src.domain}</p>
                        {src.excerpt && <p className="text-xs text-zinc-400 mt-1 line-clamp-2">{src.excerpt}</p>}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
