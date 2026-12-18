import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Check, X, ShieldAlert, History, ExternalLink, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import { AgentExecutionTimeline, StatusBadge } from '../components/shared/Common';

export function ExceptionsPage() {
  const { data, isLoading } = useQuery({ queryKey: ['exceptions'], queryFn: api.getExceptions });
  if (isLoading || !data) return <div className="h-48 rounded-xl bg-zinc-900 animate-pulse" />;

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-white/[0.06]">
        <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">Risk & Anomaly Queue</p>
        <h1 className="text-2xl font-semibold text-white tracking-tight mt-0.5">Operational Exceptions</h1>
      </div>

      <div className="space-y-3.5">
        {data.exceptions.map((exc: any) => (
          <div key={exc.id} className="surface-card rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs text-zinc-500">{exc.exception_code}</span>
                <h2 className="text-sm font-medium text-white">{exc.title}</h2>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={exc.severity} />
                <StatusBadge status={exc.status} />
              </div>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">{exc.description}</p>
            <div className="p-3 rounded-lg bg-[#09090B] border border-white/[0.06] font-mono text-[11px] text-zinc-400 overflow-x-auto">
              {JSON.stringify(exc.evidence)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ActionsPage() {
  const { data, isLoading } = useQuery({ queryKey: ['actions'], queryFn: api.getActions });
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [historyActionId, setHistoryActionId] = useState<string | null>(null);
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
  const [decisionActors, setDecisionActors] = useState<Record<string, string>>({});
  const [outcomeNotes, setOutcomeNotes] = useState<Record<string, string>>({});
  const [outcomeActors, setOutcomeActors] = useState<Record<string, string>>({});
  const [outcomeStatuses, setOutcomeStatuses] = useState<Record<string, 'completed' | 'partially_completed' | 'failed'>>({});
  const [error, setError] = useState<string | null>(null);
  const historyQuery = useQuery({
    queryKey: ['action-history', historyActionId],
    queryFn: () => api.getActionHistory(historyActionId || ''),
    enabled: Boolean(historyActionId),
  });

  if (isLoading || !data) return <div className="h-48 rounded-xl bg-zinc-900 animate-pulse" />;

  const decide = async (id: string, approve: boolean) => {
    setBusyId(id);
    setError(null);
    try {
      const notes = decisionNotes[id]?.trim() || undefined;
      const actor = decisionActors[id]?.trim() || 'Operations Manager';
      if (approve) await api.approveAction(id, notes, actor);
      else await api.rejectAction(id, notes, actor);
      qc.invalidateQueries({ queryKey: ['actions'] });
      qc.invalidateQueries({ queryKey: ['dashboard-overview'] });
      qc.invalidateQueries({ queryKey: ['exceptions'] });
      qc.invalidateQueries({ queryKey: ['action-history', id] });
    } catch (err: any) {
      setError(err.message || 'Unable to record this decision.');
    } finally {
      setBusyId(null);
    }
  };

  const recordOutcome = async (id: string) => {
    const notes = outcomeNotes[id]?.trim() || '';
    if (notes.length < 2) {
      setError('Add at least two characters describing the action outcome.');
      return;
    }
    setBusyId(id);
    setError(null);
    try {
      await api.recordActionOutcome(
        id,
        outcomeStatuses[id] || 'completed',
        notes,
        outcomeActors[id]?.trim() || 'Operations Manager'
      );
      qc.invalidateQueries({ queryKey: ['actions'] });
      qc.invalidateQueries({ queryKey: ['action-history', id] });
    } catch (err: any) {
      setError(err.message || 'Unable to record this outcome.');
    } finally {
      setBusyId(null);
    }
  };

  const displayEvidence = (evidence: any[]) => evidence.map((item, index) => {
    if (typeof item === 'string') return <li key={index}>{item}</li>;
    return (
      <li key={`${item.url || item.title || 'research-source'}-${index}`}>
        {item.url ? (
          <a href={item.url} target="_blank" rel="noreferrer" className="text-emerald-300 hover:underline">
            {item.title || item.domain || item.url} <ExternalLink className="w-3 h-3 inline" />
          </a>
        ) : (
          <span>{item.title || item.domain || 'Research source'}</span>
        )}
        {item.excerpt && <p className="ml-4 mt-0.5 text-zinc-500">{item.excerpt}</p>}
        {item.verification_status && <span className="ml-4 text-[10px] text-zinc-500">{item.verification_status}</span>}
      </li>
    );
  });

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-white/[0.06]">
        <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">Human-in-the-Loop Governance</p>
        <h1 className="text-2xl font-semibold text-white tracking-tight mt-0.5">Recommended Actions & Approvals</h1>
        <p className="text-xs text-zinc-500 mt-1">Review evidence, record decisions, then capture whether approved actions achieved their intended outcome.</p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">{error}</div>
      )}

      <div className="space-y-4">
        {!data.actions.length && (
          <div className="p-8 rounded-xl surface-card text-center text-xs text-zinc-400">No recommended actions are waiting for review.</div>
        )}
        {data.actions.map((act: any) => (
          <div key={act.id} className="surface-card rounded-xl p-5 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-zinc-500">{act.action_code}</span>
                  <StatusBadge status={act.priority} />
                  <StatusBadge status={act.approval_status} />
                </div>
                <h2 className="text-base font-medium text-white mt-1.5">{act.title}</h2>
              </div>
              {act.approval_status === 'pending' && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => decide(act.id, true)}
                    disabled={busyId === act.id}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold disabled:opacity-50 transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve
                  </button>
                  <button
                    onClick={() => decide(act.id, false)}
                    disabled={busyId === act.id}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-white/[0.04] hover:bg-rose-500/15 border border-white/[0.08] hover:border-rose-500/30 text-zinc-300 hover:text-rose-300 text-xs font-medium disabled:opacity-50 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
              )}
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">{act.rationale}</p>
            {act.expected_impact && (
              <p className="text-xs text-emerald-400 font-medium">Expected Impact: {act.expected_impact}</p>
            )}

            {act.source_research_report_id && (
              <Link
                to={`/research#report-${act.source_research_report_id}`}
                className="inline-flex items-center gap-1.5 text-xs text-emerald-300 hover:underline"
              >
                View source research report <ExternalLink className="w-3 h-3" />
              </Link>
            )}

            {act.evidence?.length > 0 && (
              <div className="p-3.5 rounded-lg bg-[#09090B] border border-white/[0.06] space-y-1.5">
                <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">Supporting Evidence</p>
                <ul className="list-disc list-inside text-xs text-zinc-300 space-y-1">
                  {displayEvidence(act.evidence)}
                </ul>
              </div>
            )}

            {act.approval_status === 'pending' && (
              <div className="space-y-2 border-t border-white/[0.06] pt-3">
                <label className="block text-[10px] uppercase tracking-wider text-zinc-500" htmlFor={`reviewer-${act.id}`}>
                  Approver / reviewer
                </label>
                <input
                  id={`reviewer-${act.id}`}
                  value={decisionActors[act.id] ?? 'Operations Manager'}
                  onChange={(event) => setDecisionActors((previous) => ({ ...previous, [act.id]: event.target.value }))}
                  maxLength={100}
                  className="w-full rounded-lg bg-[#09090B] border border-white/[0.08] px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-white/[0.2]"
                />
                <label className="block text-[10px] uppercase tracking-wider text-zinc-500" htmlFor={`decision-${act.id}`}>
                  Decision note (optional)
                </label>
                <textarea
                  id={`decision-${act.id}`}
                  value={decisionNotes[act.id] || ''}
                  onChange={(event) => setDecisionNotes((previous) => ({ ...previous, [act.id]: event.target.value }))}
                  maxLength={2000}
                  rows={2}
                  placeholder="Why is this action approved or rejected?"
                  className="w-full resize-y rounded-lg bg-[#09090B] border border-white/[0.08] px-3 py-2 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-white/[0.2]"
                />
              </div>
            )}

            {act.approval_status === 'approved' && (
              <div className="p-3 rounded-lg bg-white/[0.025] border border-white/[0.06] space-y-2">
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">Action outcome</p>
                {act.outcome_status === 'pending' ? (
                  <>
                    <div className="flex flex-wrap gap-2">
                      <select
                        aria-label={`Outcome for ${act.action_code}`}
                        value={outcomeStatuses[act.id] || 'completed'}
                        onChange={(event) => setOutcomeStatuses((previous) => ({
                          ...previous,
                          [act.id]: event.target.value as 'completed' | 'partially_completed' | 'failed',
                        }))}
                        className="rounded-md bg-[#09090B] border border-white/[0.1] px-2.5 py-2 text-xs text-zinc-300"
                      >
                        <option value="completed">Completed</option>
                        <option value="partially_completed">Partially completed</option>
                        <option value="failed">Not completed</option>
                      </select>
                      <button
                        onClick={() => recordOutcome(act.id)}
                        disabled={busyId === act.id || (outcomeNotes[act.id] || '').trim().length < 2}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-emerald-500/15 border border-emerald-500/20 text-emerald-300 text-xs font-medium disabled:opacity-40"
                      >
                        {busyId === act.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Record outcome
                      </button>
                    </div>
                    <label className="block text-[10px] uppercase tracking-wider text-zinc-500" htmlFor={`outcome-actor-${act.id}`}>
                      Outcome recorded by
                    </label>
                    <input
                      id={`outcome-actor-${act.id}`}
                      value={outcomeActors[act.id] ?? 'Operations Manager'}
                      onChange={(event) => setOutcomeActors((previous) => ({ ...previous, [act.id]: event.target.value }))}
                      maxLength={100}
                      className="w-full rounded-lg bg-[#09090B] border border-white/[0.08] px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-white/[0.2]"
                    />
                    <textarea
                      value={outcomeNotes[act.id] || ''}
                      onChange={(event) => setOutcomeNotes((previous) => ({ ...previous, [act.id]: event.target.value }))}
                      maxLength={2000}
                      rows={2}
                      placeholder="What happened? Include measurable results or explain why it was not completed."
                      className="w-full resize-y rounded-lg bg-[#09090B] border border-white/[0.08] px-3 py-2 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-white/[0.2]"
                    />
                  </>
                ) : (
                  <div className="text-xs text-zinc-300">
                    <StatusBadge status={act.outcome_status} />
                    <p className="mt-2">{act.outcome_notes}</p>
                    <p className="mt-1 text-[10px] text-zinc-500">
                      Recorded by {act.completed_by} {act.completed_at && `• ${new Date(act.completed_at).toLocaleString()}`}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="border-t border-white/[0.06] pt-3">
              <button
                onClick={() => setHistoryActionId(historyActionId === act.id ? null : act.id)}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
              >
                <History className="w-3.5 h-3.5" />
                {historyActionId === act.id ? 'Hide complete audit trail' : 'View complete audit trail'}
              </button>
              {historyActionId === act.id && (
                <div className="mt-3 space-y-2">
                  {historyQuery.isLoading ? (
                    <p className="text-xs text-zinc-500">Loading audit history...</p>
                  ) : historyQuery.error ? (
                    <p className="text-xs text-rose-300">Unable to load this action’s history.</p>
                  ) : historyQuery.data?.history?.length ? (
                    historyQuery.data.history.map((event: any) => (
                      <div key={event.id} className="p-3 rounded-lg bg-[#09090B] border border-white/[0.05]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-zinc-200">{event.event_type.replace(/_/g, ' ')}</span>
                          <span className="text-[10px] font-mono text-zinc-500">
                            {event.actor} • {new Date(event.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-zinc-400">{event.description}</p>
                        {event.metadata?.decision && (
                          <p className="mt-1 text-xs text-zinc-300">Decision: {event.metadata.decision}</p>
                        )}
                        {event.metadata?.rationale && (
                          <p className="mt-1 text-xs text-zinc-300">Recommendation: {event.metadata.rationale}</p>
                        )}
                        {event.metadata?.expected_impact && (
                          <p className="mt-1 text-xs text-emerald-300">Expected impact: {event.metadata.expected_impact}</p>
                        )}
                        {event.metadata?.decision_notes && (
                          <p className="mt-1 text-xs text-zinc-300">Decision: {event.metadata.decision_notes}</p>
                        )}
                        {event.metadata?.outcome_notes && (
                          <p className="mt-1 text-xs text-zinc-300">Outcome: {event.metadata.outcome_notes}</p>
                        )}
                        {event.metadata?.source_report_query && (
                          <p className="mt-1 text-xs text-emerald-300">Research finding: {event.metadata.source_report_query}</p>
                        )}
                        {event.metadata?.evidence?.length > 0 && (
                          <div className="mt-2 text-[11px] text-zinc-400">
                            <span className="text-zinc-500">Evidence snapshot:</span>
                            <ul className="list-disc list-inside mt-1 space-y-1">{displayEvidence(event.metadata.evidence)}</ul>
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-zinc-500">No audit events have been recorded.</p>
                  )}
                  <p className="text-[10px] text-zinc-600">Names are operator-entered; this no-login workspace does not independently authenticate identity.</p>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AgentActivityPage() {
  const { data: status } = useQuery({ queryKey: ['agents-status'], queryFn: api.getAgentsStatus });
  const { data: runs } = useQuery({ queryKey: ['agent-runs'], queryFn: api.getAgentRuns });

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-white/[0.06]">
        <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">Multi-Agent Observability</p>
        <h1 className="text-2xl font-semibold text-white tracking-tight mt-0.5">Agent Telemetry</h1>
      </div>

      {status?.agents && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {status.agents.map((ag: any) => (
            <div key={ag.name} className="p-4 rounded-xl surface-card space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-white">{ag.name}</span>
                <StatusBadge status={ag.status} />
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">{ag.role}</p>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-3.5">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-zinc-500">Persisted Execution Runs</h2>
        {!runs?.runs?.length ? (
          <div className="p-8 rounded-xl surface-card text-center text-xs text-zinc-400">
            No agent runs recorded yet. Ask a question in AI Workspace to observe live multi-agent orchestration.
          </div>
        ) : (
          runs.runs.map((run: any) => (
            <div key={run.id} className="surface-card rounded-xl p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-white">{run.request_text}</p>
                  <p className="text-[11px] font-mono text-zinc-500 mt-1 tabular-nums">
                    Intent: <span className="text-zinc-300">{run.intent}</span> • Provider:{' '}
                    <span className="text-emerald-400">{run.provider_used}</span> ({run.model_used}) • {run.duration_ms}ms
                  </p>
                </div>
                <StatusBadge status={run.status} />
              </div>
              <AgentExecutionTimeline events={run.events} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { data, isLoading } = useQuery({ queryKey: ['settings'], queryFn: api.getSettings });
  if (isLoading || !data) return <div className="h-48 rounded-xl bg-zinc-900 animate-pulse" />;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="pb-5 border-b border-white/[0.06]">
        <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">Infrastructure & Routing</p>
        <h1 className="text-2xl font-semibold text-white tracking-tight mt-0.5">System Settings</h1>
      </div>

      <div className="p-4 rounded-xl bg-amber-500/[0.07] border border-amber-500/20 flex items-start gap-3">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs text-zinc-300 space-y-1">
          <p className="font-medium text-amber-300">No-Login Hackathon / Demo Access Model</p>
          <p className="text-zinc-400 leading-relaxed">
            RAOINTEL is configured in single-workspace no-login mode for rapid evaluation. All database credentials
            and LLM API keys remain strictly on the FastAPI backend and are never exposed to browser code.
          </p>
        </div>
      </div>

      <div className="surface-card rounded-xl grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/[0.06]">
        <div className="p-5 space-y-2">
          <p className="text-xs font-medium text-zinc-400">Persistence Layer</p>
          <p className="text-sm font-mono text-white uppercase">{data.database_mode}</p>
          <div className="pt-1">
            <StatusBadge status={data.supabase_configured ? 'ready' : 'pending'} />
          </div>
        </div>

        <div className="p-5 space-y-2">
          <p className="text-xs font-medium text-zinc-400">AI Provider Routing</p>
          <p className="text-xs text-zinc-300 font-mono">
            Primary: <strong className="text-white uppercase">{data.providers.primary_provider}</strong> ({data.providers.models.groq})
          </p>
          <p className="text-xs text-zinc-300 font-mono">
            Fallback: <strong className="text-emerald-400 uppercase">{data.providers.fallback_provider}</strong> ({data.providers.models.openrouter})
          </p>
        </div>
      </div>

      <div className="surface-card rounded-xl p-5 space-y-3.5">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-zinc-500">Provider Health Monitor</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Object.values(data.providers.providers).map((p: any) => (
            <div key={p.name} className="p-4 rounded-lg bg-[#09090B] border border-white/[0.06] space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-white uppercase">{p.name}</span>
                <StatusBadge status={p.configured ? (p.healthy ? 'ready' : 'error') : 'pending'} />
              </div>
              <p className="text-zinc-400">API Key Configured: <span className="text-zinc-200">{p.configured ? 'Yes' : 'No (add to .env)'}</span></p>
              <p className="text-zinc-400 font-mono tabular-nums">
                Calls: {p.total_calls} • Failed: {p.failed_calls} • Avg Latency: {p.avg_latency_ms}ms
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
