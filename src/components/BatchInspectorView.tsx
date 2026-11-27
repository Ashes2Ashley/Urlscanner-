import { useState } from 'react';
import { Download, Play, Plus, Trash2 } from 'lucide-react';
import { PRESET_TRACES } from '../data/presets';
import type { BatchInspectRow, InspectResult } from '../types/inspector';
import { exportBatchCsv } from '../utils/auditEngine';
import { parseTrackingUrl } from '../utils/urlAnalyzer';

interface BatchInspectorViewProps {
  userAgent: string;
  userAgentLabel: string;
  onInspectSingle: (url: string) => void;
}

export function BatchInspectorView({
  userAgent,
  userAgentLabel,
  onInspectSingle,
}: BatchInspectorViewProps) {
  const [bulkText, setBulkText] = useState<string>(() =>
    PRESET_TRACES.map((p) => p.url).join('\n')
  );
  const [rows, setRows] = useState<BatchInspectRow[]>(() =>
    PRESET_TRACES.map((p, idx) => {
      const parsed = parseTrackingUrl(p.url);
      return {
        id: `batch-${idx}`,
        url: p.url,
        platform: parsed.platform,
        valid: parsed.valid,
        paramCount: parsed.params.length,
        warningsCount: parsed.warningsCount,
        status: 'pending',
      };
    })
  );
  const [isRunning, setIsRunning] = useState(false);

  const parseBulkInput = () => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 25);

    const nextRows: BatchInspectRow[] = lines.map((line, idx) => {
      const parsed = parseTrackingUrl(line);
      return {
        id: `batch-${Date.now()}-${idx}`,
        url: line,
        platform: parsed.platform,
        valid: parsed.valid,
        paramCount: parsed.params.length,
        warningsCount: parsed.warningsCount,
        status: parsed.valid ? 'pending' : 'error',
        error: parsed.valid ? undefined : parsed.error,
      };
    });
    setRows(nextRows);
    return nextRows;
  };

  const runBatchProbe = async () => {
    const initialRows = parseBulkInput();
    if (initialRows.length === 0) return;

    setIsRunning(true);
    const working = [...initialRows];

    for (let i = 0; i < working.length; i++) {
      const row = working[i];
      if (!row.valid) continue;

      working[i] = { ...row, status: 'running' };
      setRows([...working]);

      try {
        const res = await fetch('/api/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: row.url, userAgent, userAgentLabel }),
        });
        const data = await res.json();
        if (!res.ok) {
          working[i] = {
            ...row,
            status: 'error',
            error: data?.error || `HTTP ${res.status}`,
          };
        } else {
          const result = data as InspectResult;
          working[i] = {
            ...row,
            status: 'done',
            httpStatus: result.finalStatus,
            hopCount: result.hopCount,
            latencyMs: result.totalDurationMs,
            campaignStatus: result.analysis.campaignStatus,
            finalUrl: result.finalUrl,
          };
        }
      } catch (err) {
        working[i] = {
          ...row,
          status: 'error',
          error: err instanceof Error ? err.message : 'Probe failed',
        };
      }
      setRows([...working]);
    }
    setIsRunning(false);
  };

  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objectUrl);
  };

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="batch-urls-textarea" className="text-sm font-semibold text-slate-900">
            Batch URL Queue (up to 25 URLs, one per line)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const sample = PRESET_TRACES.map((p) => p.url).join('\n');
                setBulkText(sample);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Load Sample Fleet
            </button>
            <button
              type="button"
              onClick={() => {
                setBulkText('');
                setRows([]);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 bg-white border border-slate-200 rounded-md transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Clear Queue
            </button>
          </div>
        </div>

        <textarea
          id="batch-urls-textarea"
          rows={4}
          value={bulkText}
          onChange={(e) => setBulkText(e.target.value)}
          placeholder="Paste one tracking URL per line..."
          spellCheck={false}
          className="w-full px-3.5 py-2.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={parseBulkInput}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors"
            >
              Parse Only
            </button>
            <button
              type="button"
              disabled={isRunning || !bulkText.trim()}
              onClick={() => void runBatchProbe()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-md transition-colors"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {isRunning ? 'Running Batch Probe...' : 'Run Batch Live Trace'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() =>
                triggerDownload('clicktrace-batch.csv', exportBatchCsv(rows), 'text/csv;charset=utf-8')
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export CSV
            </button>
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() =>
                triggerDownload(
                  'clicktrace-batch.json',
                  JSON.stringify(rows, null, 2),
                  'application/json'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export JSON
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden max-w-full">
        {rows.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-900">Batch matrix is empty</p>
            <p className="mt-1 text-xs text-slate-500">
              Paste URLs above or load the sample fleet to compare HTTP responses and parameters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <th className="py-2.5 px-4 min-w-[260px]">Tracking URL</th>
                  <th className="py-2.5 px-3 w-32">Platform</th>
                  <th className="py-2.5 px-3 w-24 text-right">Params</th>
                  <th className="py-2.5 px-3 w-28">HTTP</th>
                  <th className="py-2.5 px-3 w-28">State</th>
                  <th className="py-2.5 px-3 w-24 text-right">Latency</th>
                  <th className="py-2.5 px-4 w-24 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-slate-800 max-w-[340px] truncate">
                      {row.url}
                      {row.error && (
                        <div className="mt-0.5 font-sans text-red-600 truncate">{row.error}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{row.platform}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {row.paramCount} ({row.warningsCount}w)
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-900">
                      {row.status === 'running'
                        ? 'Probing...'
                        : row.httpStatus
                        ? `${row.httpStatus}`
                        : row.status === 'error'
                        ? 'Error'
                        : 'Pending'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {row.campaignStatus === 'ended'
                        ? 'Ended'
                        : row.campaignStatus === 'active'
                        ? 'Active'
                        : row.campaignStatus === 'redirect'
                        ? 'Redirect'
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {row.latencyMs !== undefined ? `${row.latencyMs} ms` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectSingle(row.url)}
                        className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded transition-colors"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
