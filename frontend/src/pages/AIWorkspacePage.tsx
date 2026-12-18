import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Database,
  FileSpreadsheet,
  Send,
  Sparkles,
  Loader2,
  ExternalLink,
  ShieldCheck,
  Cpu,
  RotateCcw,
  ArrowUpRight,
  CheckCircle2,
  Upload,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { AgentExecutionTimeline, RichBriefing, StatusBadge } from '../components/shared/Common';
import { useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  consumeStagedDatasetCsv,
  MAX_CHAT_CSV_BYTES,
} from '../lib/datasetChat';

const SUGGESTED_QUERIES = [
  {
    tag: 'SOURCING • LIVE WEB',
    label: 'Pakistan Supplier Intelligence',
    query: 'Find the best suppliers for 5kW hybrid solar inverters in Pakistan and compare prices, specifications and credibility.',
  },
  {
    tag: 'INVENTORY • EXCEPTION',
    label: 'Order ORD-2026-1042 Stockout',
    query: 'Identify inventory shortages across open orders, especially where 100 units were ordered against 75 available.',
  },
  {
    tag: 'FINANCE • RECONCILIATION',
    label: 'Rs. 80,000 Ambiguous Payment',
    query: 'Reconcile the Rs. 80,000 ambiguous payment against outstanding invoices and recommend next steps.',
  },
  {
    tag: 'EXECUTIVE • ANALYTICS',
    label: 'Full Business Performance Brief',
    query: 'Analyse our current business performance, top customers, and critical operational risks.',
  },
];

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  meta?: any;
}

interface Dataset {
  filename: string;
  headers: string[];
  rows: string[][];
  numericColumns: string[];
  context: string;
}

const MAX_DATASET_ROWS = 20000;

function parseCsv(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"') {
      if (inQuotes && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      record.push(field);
      field = '';
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      record.push(field);
      if (record.some((value) => value.trim())) records.push(record);
      record = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (inQuotes) throw new Error('This CSV has an unfinished quoted field.');
  if (field.length || record.length) {
    record.push(field);
    if (record.some((value) => value.trim())) records.push(record);
  }
  return records;
}

function numericValue(value: string): number | null {
  const normalized = value.trim().replace(/,/g, '');
  if (!normalized) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function getNumericColumns(headers: string[], rows: string[][]): string[] {
  return headers.filter((_, columnIndex) => {
    let hasNumericValue = false;
    for (const row of rows) {
      const value = row[columnIndex] || '';
      if (!value.trim()) continue;
      if (numericValue(value) === null) return false;
      hasNumericValue = true;
    }
    return hasNumericValue;
  });
}

function parseDatasetCsv(filename: string, text: string): Dataset {
  if (!filename.toLowerCase().endsWith('.csv')) {
    throw new Error('Choose a CSV file. Excel and PDF files can still be imported from the existing Import Dataset workflow.');
  }
  const records = parseCsv(text.replace(/^\uFEFF/, ''));
  if (records.length < 2) throw new Error('The CSV must include a header and at least one data row.');
  if (records.length - 1 > MAX_DATASET_ROWS) {
    throw new Error(`This CSV has more than ${MAX_DATASET_ROWS.toLocaleString()} rows. Please narrow it down before uploading.`);
  }

  const headers = records[0].map((header, index) => {
    const name = header.trim() || `Column ${index + 1}`;
    const duplicateCount = records[0].slice(0, index).filter((value) => value.trim() === name).length;
    return duplicateCount ? `${name} (${duplicateCount + 1})` : name;
  });
  const rows = records.slice(1).map((row) =>
    headers.map((_, index) => (row[index] || '').trim())
  );
  const dataset: Dataset = {
    filename,
    headers,
    rows,
    numericColumns: getNumericColumns(headers, rows),
    context: '',
  };
  dataset.context = makeDatasetContext(dataset);
  return dataset;
}

function makeDatasetContext(dataset: Dataset): string {
  const sampleSize = 40;
  const indexes = dataset.rows.length <= sampleSize
    ? dataset.rows.map((_, index) => index)
    : Array.from({ length: sampleSize }, (_, index) =>
        Math.round((index * (dataset.rows.length - 1)) / (sampleSize - 1))
      );
  const includedRows: string[][] = [];
  const numericSummaries = Object.fromEntries(
    dataset.numericColumns.map((header) => {
      const columnIndex = dataset.headers.indexOf(header);
      const values = dataset.rows
        .map((row) => numericValue(row[columnIndex] || ''))
        .filter((value): value is number => value !== null);
      const sum = values.reduce((total, value) => total + value, 0);
      return [
        header,
        {
          count: values.length,
          sum,
          average: values.length ? sum / values.length : null,
          min: values.length ? Math.min(...values) : null,
          max: values.length ? Math.max(...values) : null,
        },
      ];
    })
  );
  const makeContext = () =>
    JSON.stringify({
      total_rows: dataset.rows.length,
      included_rows: includedRows.length,
      headers: dataset.headers,
      numeric_summaries: numericSummaries,
      sampled_rows: includedRows,
    });

  for (const index of indexes) {
    includedRows.push(dataset.rows[index]);
    if (makeContext().length > 8000) {
      includedRows.pop();
      break;
    }
  }
  const context = makeContext();
  if (context.length > 18000) {
    throw new Error('CSV column names are too large to send for dataset questions.');
  }
  return context;
}

export function AIWorkspacePage() {
  const [input, setInput] = useState('');
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [categoryColumn, setCategoryColumn] = useState('');
  const [metricColumn, setMetricColumn] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const conversationRef = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const installDataset = (nextDataset: Dataset) => {
    const numeric = nextDataset.numericColumns;
    const categories = nextDataset.headers.filter((header) => !numeric.includes(header));
    setDataset(nextDataset);
    setCategoryColumn(categories[0] || '');
    setMetricColumn(numeric[0] || '__rows__');
    setMessages([]);
    setConversationId(undefined);
  };

  useEffect(() => {
    const installStagedDataset = () => {
      const stagedDataset = consumeStagedDatasetCsv();
      if (!stagedDataset) return;
      try {
        installDataset(parseDatasetCsv(stagedDataset.filename, stagedDataset.contents));
        setError(null);
      } catch (err: any) {
        setError(err.message || 'Unable to read this CSV file.');
      }
    };

    installStagedDataset();
    window.addEventListener('raosync:dataset-chat-ready', installStagedDataset);
    return () => window.removeEventListener('raosync:dataset-chat-ready', installStagedDataset);
  }, []);
  useEffect(() => {
    if (!loading) {
      setElapsedSeconds(0);
      return;
    }
    const intervalId = window.setInterval(() => {
      setElapsedSeconds((seconds) => seconds + 1);
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [loading]);
  useEffect(() => {
    conversationRef.current?.scrollTo({
      top: conversationRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, loading]);
  const numericColumns = useMemo(
    () => dataset?.numericColumns || [],
    [dataset]
  );
  const categoryColumns = useMemo(
    () => dataset?.headers.filter((header) => !numericColumns.includes(header)) || [],
    [dataset, numericColumns]
  );
  const chartData = useMemo(() => {
    if (!dataset) return [];
    const selectedMetric = metricColumn || numericColumns[0] || '__rows__';
    const metricIndex = dataset.headers.indexOf(selectedMetric);
    const categoryIndex = dataset.headers.indexOf(categoryColumn);
    const grouped = new Map<string, number>();

    dataset.rows.forEach((row, rowIndex) => {
      const label = categoryIndex >= 0 ? (row[categoryIndex] || 'Blank') : `Row ${rowIndex + 1}`;
      const value = selectedMetric === '__rows__'
        ? 1
        : numericValue(row[metricIndex] || '') || 0;
      grouped.set(label, (grouped.get(label) || 0) + value);
    });
    return Array.from(grouped.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  }, [dataset, categoryColumn, metricColumn, numericColumns]);

  const submitMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setError(null);
    if (dataset && trimmed.length > 1000) {
      setError('Dataset questions must be 1,000 characters or fewer.');
      return;
    }
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setInput('');
    setLoading(true);
    try {
      const res = dataset
        ? await api.sendDatasetChat({
            question: trimmed,
            dataset_name: dataset.filename,
            dataset_context: dataset.context,
            history: messages
              .slice(-4)
              .map(({ role, content }) => ({ role, content: content.slice(0, 1500) })),
          })
        : await api.sendChat(trimmed, conversationId);
      if (!dataset) setConversationId(res.conversation_id);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.answer,
          meta: res,
        },
      ]);
      if (!dataset) {
        qc.invalidateQueries({ queryKey: ['agent-runs'] });
        qc.invalidateQueries({ queryKey: ['research-reports'] });
      }
    } catch (err: any) {
      setError(err.message || (dataset ? 'Failed to analyze this dataset' : 'Failed to execute multi-agent request'));
    } finally {
      setLoading(false);
    }
  };

  const handleDatasetUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(null);
    try {
      if (file.size > MAX_CHAT_CSV_BYTES) {
        throw new Error('CSV files for chat must be 5 MB or smaller.');
      }
      installDataset(parseDatasetCsv(file.name, await file.text()));
    } catch (err: any) {
      setError(err.message || 'Unable to read this CSV file.');
    }
  };

  const clearDataset = () => {
    setDataset(null);
    setCategoryColumn('');
    setMetricColumn('');
    setMessages([]);
    setConversationId(undefined);
    setError(null);
  };

  const resetSession = () => {
    setMessages([]);
    setConversationId(undefined);
    setError(null);
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-13rem)] min-h-[28rem] max-w-4xl mx-auto">
      {/* Header */}
      <div className="mb-5 pb-4 border-b border-white/[0.06] flex items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">
            Universal Multi-Agent Orchestrator
          </p>
          <h1 className="text-2xl font-semibold text-white tracking-tight mt-0.5 flex items-center gap-2">
            AI Intelligence Workspace
          </h1>
        </div>
        {messages.length > 0 && (
          <button
            onClick={resetSession}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-300 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Session
          </button>
        )}
      </div>

      <section className="mb-4 max-h-40 shrink-0 overflow-y-auto rounded-xl surface-card border border-white/[0.07] p-4 md:max-h-none md:overflow-visible">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/[0.07] flex items-center justify-center">
              <Database className="w-4 h-4 text-zinc-200" />
            </div>
            <div>
              <h2 className="text-sm font-medium text-white">Chat with a dataset</h2>
              <p className="text-[11px] text-zinc-500">Explore a CSV with questions, quick stats, and a live chart.</p>
            </div>
          </div>
          {dataset ? (
            <div className="flex items-center gap-2">
              <span className="max-w-48 truncate text-xs text-zinc-300" title={dataset.filename}>
                <FileSpreadsheet className="w-3.5 h-3.5 inline mr-1.5 text-emerald-400" />
                {dataset.filename}
              </span>
              <button
                type="button"
                onClick={clearDataset}
                disabled={loading}
                aria-label="Remove dataset"
                className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-40 disabled:pointer-events-none"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white text-zinc-950 text-xs font-semibold cursor-pointer hover:bg-zinc-200 transition-colors">
              <Upload className="w-3.5 h-3.5" />
              Upload CSV
              <input type="file" accept=".csv,text/csv" onChange={handleDatasetUpload} className="hidden" />
            </label>
          )}
        </div>

        {dataset && (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-4">
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Rows', value: dataset.rows.length.toLocaleString() },
                { label: 'Columns', value: dataset.headers.length.toLocaleString() },
                { label: 'Numeric fields', value: numericColumns.length.toLocaleString() },
              ].map((stat) => (
                <div key={stat.label} className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.05]">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500">{stat.label}</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums text-white">{stat.value}</p>
                </div>
              ))}

              {messages.length === 0 && (
                <div className="col-span-3 pt-1">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-2">Try asking</p>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Summarize this dataset',
                      'What patterns or outliers stand out?',
                      'What should I investigate next?',
                    ].map((question) => (
                      <button
                        key={question}
                        type="button"
                        onClick={() => submitMessage(question)}
                        disabled={loading}
                        className="px-2.5 py-1.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-[11px] text-zinc-300 disabled:opacity-40"
                      >
                        {question}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="min-w-0 rounded-lg bg-white/[0.025] border border-white/[0.05] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <p className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-emerald-400" />
                  Top values
                </p>
                <div className="flex gap-2">
                  {categoryColumns.length > 0 && (
                    <select
                      aria-label="Chart category"
                      value={categoryColumn}
                      onChange={(event) => setCategoryColumn(event.target.value)}
                      className="max-w-32 rounded-md bg-[#09090B] border border-white/[0.1] px-2 py-1 text-[10px] text-zinc-300"
                    >
                      {categoryColumns.map((column) => <option key={column} value={column}>{column}</option>)}
                    </select>
                  )}
                  <select
                    aria-label="Chart metric"
                    value={metricColumn || numericColumns[0] || '__rows__'}
                    onChange={(event) => setMetricColumn(event.target.value)}
                    className="max-w-36 rounded-md bg-[#09090B] border border-white/[0.1] px-2 py-1 text-[10px] text-zinc-300"
                  >
                    {numericColumns.map((column) => <option key={column} value={column}>Sum of {column}</option>)}
                    <option value="__rows__">Row count</option>
                  </select>
                </div>
              </div>
              {chartData.length > 0 ? (
                <div className="h-36">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                      <XAxis dataKey="label" stroke="#71717A" fontSize={9} tickLine={false} axisLine={false} />
                      <YAxis stroke="#71717A" fontSize={9} tickLine={false} axisLine={false} width={34} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#131318', borderColor: 'rgba(255,255,255,0.1)', fontSize: 11, borderRadius: 8 }}
                        formatter={(value: number) => [Number(value).toLocaleString(), metricColumn === '__rows__' ? 'Rows' : metricColumn || numericColumns[0] || 'Rows']}
                      />
                      <Bar dataKey="value" fill="#34D399" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="h-36 flex items-center justify-center text-xs text-zinc-500">No chartable rows found.</p>
              )}
            </div>
          </div>
        )}
        <p className="mt-3 text-[10px] leading-relaxed text-zinc-500">
          {dataset
            ? 'The CSV stays in this browser session. Questions send numeric summaries for all rows and up to 40 sampled rows to your configured AI provider; charts use all rows.'
            : 'CSV only, up to 5 MB and 20,000 rows. This preview is session-only; use Import Dataset to persist business records.'}
        </p>
      </section>

      {/* Conversation Stream */}
      <div ref={conversationRef} className="flex-1 min-h-32 overflow-y-auto overscroll-contain space-y-6 pr-1 pb-4">
        {messages.length === 0 && !dataset && (
          <div className="py-6 space-y-6">
            <div className="space-y-1.5">
              <h2 className="text-base font-medium text-white">What would you like to investigate?</h2>
              <p className="text-xs text-zinc-400">
                RAOINTEL automatically routes your request across internal SQL analytics, inventory rules, financial reconciliation, and live web research.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {SUGGESTED_QUERIES.map((item) => (
                <button
                  key={item.label}
                  onClick={() => submitMessage(item.query)}
                  className="text-left p-4 rounded-xl surface-card hover:border-white/[0.16] transition-all group flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="text-[10px] font-mono tracking-wider text-zinc-500 group-hover:text-zinc-300">
                      {item.tag}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-white transition-colors" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-white">{item.label}</p>
                    <p className="text-xs text-zinc-400 mt-1 leading-relaxed">{item.query}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, idx) => (
          <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {msg.role === 'user' ? (
              <div className="max-w-2xl bg-white/[0.08] border border-white/[0.1] rounded-2xl px-4 py-3 text-sm text-white">
                {msg.content}
              </div>
            ) : (
              <div className="w-full surface-card rounded-2xl p-6 space-y-5">
                {/* Briefing Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-white/[0.06]">
                  <div className="flex items-center gap-2.5">
                    <div className="w-6 h-6 rounded-md bg-white text-zinc-950 flex items-center justify-center">
                      <Cpu className="w-3.5 h-3.5" />
                    </div>
                    <span className="text-xs font-semibold text-white">
                      {dataset ? 'Dataset Analysis' : 'RAOINTEL Briefing'}
                    </span>
                    {msg.meta?.intent && <StatusBadge status={msg.meta.intent} />}
                  </div>
                  <div className="flex items-center gap-2.5 text-[11px] font-mono text-zinc-500 tabular-nums">
                    <span>{msg.meta?.provider_used}</span>
                    <span>•</span>
                    <span>{msg.meta?.duration_ms}ms</span>
                  </div>
                </div>

                {/* Rich Formatted Response */}
                <RichBriefing content={msg.content} />

                {/* Recommended Action Bar */}
                {msg.meta?.recommendations?.length > 0 && (
                  <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.07] space-y-2.5">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      Recommended Next Steps (Approval Required)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to="/actions"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-medium transition-colors"
                      >
                        Review in Approvals <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                      {msg.meta?.research_report_id && (
                        <Link
                          to="/research"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 text-xs font-medium transition-colors"
                        >
                          Open Research Report <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                )}

                {/* Supporting Evidence */}
                {msg.meta?.evidence?.length > 0 && (
                  <div className="space-y-2.5 pt-1">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      Verified Evidence & Sources ({msg.meta.evidence.length})
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {msg.meta.evidence.map((ev: any, i: number) => (
                        <div key={i} className="p-3.5 rounded-xl bg-[#09090B] border border-white/[0.06] space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-medium text-zinc-100">{ev.title}</span>
                            <StatusBadge status={ev.verification_label} />
                          </div>
                          <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">{ev.detail}</p>
                          {ev.url && (
                            <a
                              href={ev.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400 hover:underline pt-0.5"
                            >
                              {ev.domain || 'Open Source'} <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Execution Trace */}
                {msg.meta?.events?.length > 0 && (
                  <details className="pt-1 border-t border-white/[0.06]">
                    <summary className="text-xs font-medium text-zinc-400 hover:text-white cursor-pointer pt-2 transition-colors">
                      Inspect Multi-Agent Execution Trace ({msg.meta.events.length} stages)
                    </summary>
                    <div className="mt-3">
                      <AgentExecutionTimeline events={msg.meta.events} />
                    </div>
                  </details>
                )}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-3 p-4 rounded-xl surface-card text-xs text-zinc-300">
            <Loader2 className="w-4 h-4 animate-spin text-white" />
            <span>
              {dataset
                ? `Analyzing your dataset... ${elapsedSeconds}s`
                : 'Orchestrating specialist agents, executing SQL calculations & verifying evidence...'}
            </span>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
            {error}
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitMessage(input);
        }}
        className="mt-2 flex items-center gap-2 surface-elevated rounded-xl p-2 focus-within:border-white/[0.2]"
      >
        <Sparkles className="w-4 h-4 text-zinc-500 ml-2 shrink-0" />
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={dataset ? 1000 : 8000}
          placeholder={dataset
            ? `Ask a question about ${dataset.filename}...`
            : 'Ask RAOINTEL to analyse operations, research suppliers, detect shortages, or reconcile payments...'}
          className="flex-1 bg-transparent px-2 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="px-4 py-2 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-30 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition-colors"
        >
          <Send className="w-3.5 h-3.5" />
          Run
        </button>
      </form>
    </div>
  );
}
