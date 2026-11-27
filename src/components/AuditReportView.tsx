import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Wand2, XCircle } from 'lucide-react';
import type { AuditReport, AuditStatus, AutoFixId } from '../types/inspector';

interface AuditReportViewProps {
  report: AuditReport;
  onApplyFix: (fixId: AutoFixId) => void;
}

export function AuditReportView({ report, onApplyFix }: AuditReportViewProps) {
  const [filter, setFilter] = useState<'all' | AuditStatus>('all');

  const visibleChecks = report.checks.filter((c) => filter === 'all' || c.status === filter);

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span>
            Passed:{' '}
            <strong className="font-mono tabular-nums text-emerald-700">{report.passed}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Warnings:{' '}
            <strong className="font-mono tabular-nums text-amber-700">{report.warnings}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Failed:{' '}
            <strong className="font-mono tabular-nums text-red-700">{report.failed}</strong>
          </span>
        </div>

        <div
          role="group"
          aria-label="Filter audit checks by status"
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
        >
          {(
            [
              ['all', 'All'],
              ['fail', 'Failed'],
              ['warn', 'Warnings'],
              ['pass', 'Passed'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                filter === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        {visibleChecks.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-900">No audit checks match this filter</p>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="mt-3 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md"
            >
              Show all checks
            </button>
          </div>
        ) : (
          visibleChecks.map((check) => {
            const Icon =
              check.status === 'pass'
                ? CheckCircle2
                : check.status === 'warn'
                ? AlertTriangle
                : XCircle;
            const statusColor =
              check.status === 'pass'
                ? 'text-emerald-700'
                : check.status === 'warn'
                ? 'text-amber-700'
                : 'text-red-700';
            const statusLabel =
              check.status === 'pass' ? 'Pass' : check.status === 'warn' ? 'Warning' : 'Fail';

            return (
              <div
                key={check.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusColor}`}>
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {statusLabel}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="text-xs text-slate-500">{check.category}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">{check.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{check.detail}</p>
                </div>

                {check.fixId && check.fixLabel && (
                  <button
                    type="button"
                    onClick={() => onApplyFix(check.fixId!)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                    {check.fixLabel}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
