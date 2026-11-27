import { ArrowDownRight, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import type { InspectResult } from '../types/inspector';

interface RedirectChainViewProps {
  result: InspectResult | null;
  isLoading: boolean;
}

function getStatusMeta(status: number) {
  if (status >= 200 && status < 300) {
    return { label: 'OK', textColor: 'text-emerald-700', Icon: CheckCircle2 };
  }
  if (status >= 300 && status < 400) {
    return { label: 'Redirect', textColor: 'text-amber-700', Icon: AlertTriangle };
  }
  return { label: 'Error', textColor: 'text-red-700', Icon: XCircle };
}

export function RedirectChainView({ result, isLoading }: RedirectChainViewProps) {
  if (isLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4" aria-busy="true">
        <div className="h-5 w-48 bg-slate-100 rounded animate-pulse" />
        <div className="h-20 w-full bg-slate-100 rounded animate-pulse" />
        <div className="h-20 w-full bg-slate-100 rounded animate-pulse" />
      </div>
    );
  }

  if (!result) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
        <p className="text-sm font-medium text-slate-900">No HTTP trace run yet</p>
        <p className="mt-1 text-xs text-slate-500">
          Click Trace URL above to inspect live redirect hops and response headers.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-lg px-5 py-3.5 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span>
            Hops: <strong className="font-mono tabular-nums text-slate-900">{result.hopCount}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Final Status:{' '}
            <strong className="font-mono tabular-nums text-slate-900">
              {result.finalStatus} {result.finalStatusText}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Total Latency:{' '}
            <strong className="font-mono tabular-nums text-slate-900">{result.totalDurationMs} ms</strong>
          </span>
        </div>
        <div className="text-slate-500">
          Mode: <span className="font-medium text-slate-700">{result.source === 'live' ? 'Live Server Probe' : 'Cached Snapshot'}</span>
        </div>
      </div>

      <ol className="space-y-3">
        {result.hops.map((hop) => {
          const meta = getStatusMeta(hop.status);
          const StatusIcon = meta.Icon;
          const headerEntries = Object.entries(hop.headers);

          return (
            <li
              key={`${hop.step}-${hop.url}`}
              className="bg-white border border-slate-200 rounded-lg overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono tabular-nums text-xs font-semibold text-slate-500">
                    Hop {String(hop.step).padStart(2, '0')}
                  </span>
                  <span className={`inline-flex items-center gap-1.5 text-xs font-semibold font-mono tabular-nums ${meta.textColor}`}>
                    <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    HTTP {hop.status} ({meta.label})
                  </span>
                </div>
                <span className="font-mono tabular-nums text-xs text-slate-600">
                  {hop.durationMs} ms
                </span>
              </div>

              <div className="p-5 space-y-4">
                <div>
                  <div className="text-xs font-medium text-slate-500 mb-1">Request URL</div>
                  <div className="font-mono text-xs text-slate-900 break-all bg-slate-50 border border-slate-200 rounded px-3 py-2">
                    {hop.url}
                  </div>
                </div>

                {hop.location && (
                  <div className="flex items-start gap-2 text-xs">
                    <ArrowDownRight className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="font-medium text-slate-600">Location Header Target: </span>
                      <code className="font-mono text-slate-900 break-all">{hop.location}</code>
                    </div>
                  </div>
                )}

                <div>
                  <div className="text-xs font-medium text-slate-500 mb-2">
                    Response Headers ({headerEntries.length})
                  </div>
                  <div className="border border-slate-200 rounded-md overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <tbody className="divide-y divide-slate-200">
                        {headerEntries.map(([k, v]) => (
                          <tr key={k} className="hover:bg-slate-50">
                            <td className="py-1.5 px-3 font-mono font-medium text-slate-700 w-48 align-top">
                              {k}
                            </td>
                            <td className="py-1.5 px-3 font-mono text-slate-600 break-all">
                              {v}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
