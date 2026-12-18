import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Upload,
  X,
  FileSpreadsheet,
  Loader2,
  ShieldCheck,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react';
import { api } from '../../lib/api';
import { MAX_CHAT_CSV_BYTES, stageDatasetCsvForChat } from '../../lib/datasetChat';
import { useNavigate } from 'react-router-dom';

export function StatusBadge({ status }: { status: string }) {
  const s = (status || '').toLowerCase();
  let cls = 'bg-slate-800/80 text-slate-300 border-slate-700';
  let dot = 'bg-slate-400';
  if (['healthy', 'fulfilled', 'paid', 'matched', 'approved', 'completed', 'confirmed', 'resolved', 'valid', 'ready', 'official source found', 'independently corroborated', 'verified business record', 'verified business record (demo dataset)'].includes(s)) {
    cls = 'bg-teal-500/10 text-teal-300 border-teal-500/30';
    dot = 'bg-teal-400';
  } else if (['critical', 'shortage', 'overdue', 'rejected', 'error', 'exception'].includes(s)) {
    cls = 'bg-rose-500/10 text-rose-300 border-rose-500/30';
    dot = 'bg-rose-400';
  } else if (['high', 'pending', 'pending_review', 'ambiguous', 'partial', 'low_stock', 'open', 'warning', 'single-source information', 'ambiguous — human confirmation required'].includes(s)) {
    cls = 'bg-amber-500/10 text-amber-300 border-amber-500/30';
    dot = 'bg-amber-400';
  } else if (['processing', 'running', 'mitigated', 'supplier_intelligence', 'inventory_exception', 'financial_reconciliation', 'business_intelligence'].includes(s)) {
    cls = 'bg-violet-500/10 text-violet-300 border-violet-500/30';
    dot = 'bg-violet-400';
  }
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function MetricCard({
  label,
  value,
  subtext,
  icon,
  accent = 'violet',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
  accent?: 'violet' | 'teal' | 'amber' | 'rose';
}) {
  const accentMap = {
    violet: 'text-violet-400 bg-violet-500/10 border-violet-500/25',
    teal: 'text-teal-400 bg-teal-500/10 border-teal-500/25',
    amber: 'text-amber-400 bg-amber-500/10 border-amber-500/25',
    rose: 'text-rose-400 bg-rose-500/10 border-rose-500/25',
  };
  const topLine = {
    violet: 'from-violet-500/60 via-violet-500/10 to-transparent',
    teal: 'from-teal-500/60 via-teal-500/10 to-transparent',
    amber: 'from-amber-500/60 via-amber-500/10 to-transparent',
    rose: 'from-rose-500/60 via-rose-500/10 to-transparent',
  };
  return (
    <div className="relative overflow-hidden glass-card border border-slate-800/80 rounded-xl p-5 hover:border-slate-700/90 transition-all duration-200 hover:-translate-y-0.5 shadow-lg shadow-black/20">
      <div className={`absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r ${topLine[accent]}`} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{label}</p>
          <p className="text-2xl font-bold text-white mt-2 tracking-tight truncate">{value}</p>
          {subtext && <p className="text-xs text-slate-400 mt-1.5 leading-snug">{subtext}</p>}
        </div>
        <div className={`p-2.5 rounded-xl border shrink-0 ${accentMap[accent]}`}>{icon}</div>
      </div>
    </div>
  );
}

export function RichBriefing({ content }: { content: string }) {
  const lines = content.split('\n');

  const renderInline = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={i} className="font-semibold text-white">{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code key={i} className="px-1.5 py-0.5 rounded bg-white/[0.08] text-emerald-300 font-mono text-[12px]">
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return <em key={i} className="italic text-zinc-300">{part.slice(1, -1)}</em>;
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  // Group consecutive markdown table lines into structured blocks
  const blocks: Array<{ type: 'table'; rows: string[][] } | { type: 'line'; text: string }> = [];
  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        const rowText = lines[i].trim();
        const cells = rowText
          .slice(1, -1)
          .split('|')
          .map((c) => c.trim());
        const isSeparator = cells.every(
          (cell) =>
            cell.length > 0 &&
            Array.from(cell).every(
              (character) => character === '-' || character === ':' || character.trim() === ''
            )
        );
        if (!isSeparator) tableRows.push(cells);
        i++;
      }
      if (tableRows.length > 0) blocks.push({ type: 'table', rows: tableRows });
      continue;
    }
    blocks.push({ type: 'line', text: lines[i] });
    i++;
  }

  return (
    <div className="space-y-2.5 text-[13px] text-zinc-300 leading-relaxed">
      {blocks.map((block, idx) => {
        if (block.type === 'table') {
          const [header, ...body] = block.rows;
          return (
            <div key={idx} className="my-3 overflow-x-auto rounded-lg border border-white/[0.08] bg-[#09090B]">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/[0.04] border-b border-white/[0.08] text-zinc-200">
                  <tr>
                    {header.map((cell, ci) => (
                      <th key={ci} className="py-2.5 px-3.5 font-semibold whitespace-nowrap">
                        {renderInline(cell)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {body.map((row, ri) => (
                    <tr key={ri} className="hover:bg-white/[0.02]">
                      {row.map((cell, ci) => (
                        <td key={ci} className="py-2.5 px-3.5 text-zinc-300 align-top">
                          {renderInline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        const trimmed = block.text.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
          const title = trimmed.replace(/^#{2,3}\s+/, '');
          return (
            <h3 key={idx} className="text-sm font-semibold text-white tracking-tight pt-3 pb-1 border-b border-white/[0.06] flex items-center gap-2">
              <span className="w-1.5 h-4 rounded-full bg-emerald-400 inline-block" />
              {renderInline(title)}
            </h3>
          );
        }
        if (trimmed.startsWith('> ')) {
          return (
            <div key={idx} className="mt-2 p-3 rounded-lg bg-white/[0.03] border-l-2 border-emerald-400 text-xs text-zinc-400">
              {renderInline(trimmed.slice(2))}
            </div>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-2 shrink-0" />
              <span>{renderInline(trimmed.slice(2))}</span>
            </div>
          );
        }
        if (/^\d+\.\s+/.test(trimmed)) {
          const m = trimmed.match(/^(\d+\.)\s+(.*)$/);
          if (m) {
            return (
              <div key={idx} className="flex items-start gap-2 pl-1">
                <span className="font-mono text-xs text-emerald-400 mt-0.5 shrink-0">{m[1]}</span>
                <span>{renderInline(m[2])}</span>
              </div>
            );
          }
        }
        return <p key={idx}>{renderInline(trimmed)}</p>;
      })}
    </div>
  );
}

export function AgentExecutionTimeline({ events }: { events: any[] }) {
  if (!events || events.length === 0) return null;
  return (
    <div className="space-y-2.5">
      {events.map((ev, idx) => (
        <div
          key={ev.id || idx}
          className="flex items-start gap-3 p-3 rounded-lg bg-[#060A13] border border-slate-800/80"
        >
          <div className="mt-0.5">
            {ev.status === 'completed' ? (
              <CheckCircle2 className="w-4 h-4 text-teal-400" />
            ) : ev.status === 'warning' ? (
              <AlertTriangle className="w-4 h-4 text-amber-400" />
            ) : (
              <Clock className="w-4 h-4 text-violet-400" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-100">{ev.agent_name}</span>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                {ev.provider && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                    {ev.provider}
                  </span>
                )}
                <span className="font-mono">{ev.duration_ms}ms</span>
              </div>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">{ev.stage}</p>
            {ev.result_summary && (
              <p className="text-xs text-slate-300 mt-1">{ev.result_summary}</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function FileImportModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const navigate = useNavigate();
  const [step, setStep] = useState<'upload' | 'preview' | 'done'>('upload');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);

  if (!open) return null;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const up = await api.uploadFile(file);
      const prev = await api.previewImport(up.file_id);
      setUploadedFile(file);
      setPreview(prev);
      setStep('preview');
    } catch (err: any) {
      setError(err.message || 'Upload failed');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!preview) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.confirmImport(
        preview.file_id,
        preview.detected_table,
        preview.suggested_mapping
      );
      setResult(res);
      setStep('done');
      onImported();
    } catch (err: any) {
      setError(err.message || 'Import confirmation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleChatWithDataset = async () => {
    if (!uploadedFile) return;
    setLoading(true);
    setError(null);
    try {
      stageDatasetCsvForChat({
        filename: uploadedFile.name,
        contents: await uploadedFile.text(),
      });
      onClose();
      navigate('/workspace');
    } catch (err: any) {
      setError(err.message || 'Unable to open this dataset in AI Workspace.');
    } finally {
      setLoading(false);
    }
  };

  const canChatWithUploadedFile = Boolean(
    uploadedFile &&
    uploadedFile.name.toLowerCase().endsWith('.csv') &&
    uploadedFile.size <= MAX_CHAT_CSV_BYTES
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="glass-card border border-slate-700 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-violet-400" />
            <h3 className="text-base font-semibold text-white">Business Data Ingestion Pipeline</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
              {error}
            </div>
          )}

          {step === 'upload' && (
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-700 hover:border-violet-500 rounded-xl p-10 cursor-pointer transition-colors bg-[#060A13]">
              {loading ? (
                <Loader2 className="w-8 h-8 text-violet-400 animate-spin" />
              ) : (
                <Upload className="w-8 h-8 text-violet-400 mb-3" />
              )}
              <span className="text-sm font-medium text-white">
                {loading ? 'Analyzing file schema & validating rows...' : 'Click to upload CSV, XLSX, or PDF'}
              </span>
              <span className="text-xs text-slate-400 mt-1">
                Automatic column mapping, duplicate detection & row-level validation
              </span>
              <input type="file" accept=".csv,.xlsx,.xls,.pdf" onChange={handleFile} className="hidden" />
            </label>
          )}

          {step === 'preview' && preview && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#060A13] border border-slate-800">
                <div>
                  <p className="text-sm font-medium text-white">{preview.filename}</p>
                  <p className="text-xs text-slate-400">
                    {preview.file_type === 'pdf'
                      ? `PDF extracted (${preview.total_characters} chars)`
                      : `Detected Table: ${preview.detected_table} • ${preview.valid_rows} valid / ${preview.rejected_rows} rejected`}
                  </p>
                </div>
                <StatusBadge status={preview.rejected_rows > 0 ? 'warning' : 'valid'} />
              </div>

              {preview.file_type === 'pdf' ? (
                <pre className="p-3 rounded-lg bg-[#060A13] border border-slate-800 text-xs text-slate-300 whitespace-pre-wrap max-h-60 overflow-y-auto">
                  {preview.extracted_text_preview}
                </pre>
              ) : (
                <>
                  <div>
                    <p className="text-xs font-semibold uppercase text-slate-400 mb-2">Canonical Column Mapping</p>
                    <div className="grid grid-cols-2 gap-2">
                      {Object.entries(preview.suggested_mapping || {}).map(([src, dst]: any) => (
                        <div key={src} className="flex items-center justify-between px-3 py-1.5 rounded bg-[#060A13] border border-slate-800 text-xs">
                          <span className="text-slate-300">{src}</span>
                          <span className="text-teal-400 font-mono">→ {dst}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {preview.validation_errors?.length > 0 && (
                    <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30">
                      <p className="text-xs font-semibold text-amber-300 mb-1">
                        Validation Errors ({preview.rejected_rows} rows will be rejected, never silently dropped)
                      </p>
                      <ul className="text-xs text-amber-200/80 space-y-1">
                        {preview.validation_errors.slice(0, 5).map((e: any, i: number) => (
                          <li key={i}>Row {e.row_number}: {e.errors.join(', ')}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => setStep('upload')}
                  className="px-4 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800"
                >
                  Back
                </button>
                {preview.file_type !== 'pdf' && (
                  <button
                    onClick={handleConfirm}
                    disabled={loading}
                    className="px-4 py-2 rounded-lg text-sm font-medium bg-violet-600 hover:bg-violet-500 text-white flex items-center gap-2 disabled:opacity-50"
                  >
                    {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                    Confirm & Persist to Database
                  </button>
                )}
              </div>
            </div>
          )}

          {step === 'done' && result && (
            <div className="text-center py-6 space-y-3">
              <ShieldCheck className="w-10 h-10 text-emerald-400 mx-auto" />
              <h4 className="text-base font-semibold text-white">
                {preview?.filename ? `${preview.filename} Imported` : 'Import Completed'}
              </h4>
              <p className="text-sm text-zinc-300">
                Imported <strong className="text-emerald-400">{result.imported_rows}</strong> of {result.total_rows} rows into{' '}
                <code className="text-white font-mono">{result.target_table}</code> ({result.rejected_rows} rejected).
              </p>
              {canChatWithUploadedFile ? (
                <button
                  onClick={handleChatWithDataset}
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-zinc-950 text-xs font-semibold transition-colors"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  Chat with this dataset
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <p className="text-[11px] text-zinc-500">
                  Dataset chat currently supports CSV files up to 5 MB.
                </p>
              )}
              <div className="flex items-center justify-center gap-2.5 pt-2">
                <a
                  href="/bi"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold transition-colors"
                >
                  View Live Charts & Analytics →
                </a>
                <button
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs font-medium text-zinc-200"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
