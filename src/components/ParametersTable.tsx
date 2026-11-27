import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Search, Trash2 } from 'lucide-react';
import type { ParamEntry } from '../types/inspector';

interface ParametersTableProps {
  params: ParamEntry[];
  onToggleParam: (id: string) => void;
  onUpdateParam: (id: string, field: 'key' | 'value', next: string) => void;
  onDeleteParam: (id: string) => void;
  onAddParam: (key: string, value: string) => void;
}

export function ParametersTable({
  params,
  onToggleParam,
  onUpdateParam,
  onDeleteParam,
  onAddParam,
}: ParametersTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ParamEntry['category']>('All');
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  const filteredParams = params.filter((p) => {
    const matchesCategory = categoryFilter === 'All' || p.category === categoryFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.key.toLowerCase().includes(q) ||
      p.value.toLowerCase().includes(q) ||
      p.label.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKey.trim()) {
      setAddError('Parameter key is required.');
      return;
    }
    setAddError(null);
    onAddParam(newKey.trim(), newValue);
    setNewKey('');
    setNewValue('');
  };

  const categories: Array<'All' | ParamEntry['category']> = [
    'All',
    'Campaign',
    'Identity',
    'Publisher',
    'Attribution',
    'Custom',
  ];

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="relative flex-1 min-w-0 sm:max-w-sm">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="param-filter-input" className="sr-only">
            Filter query parameters
          </label>
          <input
            id="param-filter-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter keys, values, or roles..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          />
        </div>

        <div
          role="group"
          aria-label="Filter parameters by category"
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
        >
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                categoryFilter === cat
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden max-w-full">
        {filteredParams.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              {params.length === 0 ? 'No query parameters in this URL' : 'No matching parameters'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {params.length === 0
                ? 'Add a key-value pair below to construct a tracking query string.'
                : 'Clear your search or switch the category filter to view all parameters.'}
            </p>
            {(searchQuery || categoryFilter !== 'All') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCategoryFilter('All');
                }}
                className="mt-4 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-3 w-10 text-center">On</th>
                  <th className="py-2.5 px-3 w-44">Key</th>
                  <th className="py-2.5 px-3 min-w-[240px]">Value</th>
                  <th className="py-2.5 px-3 min-w-[220px]">Decoded Meaning &amp; Diagnostics</th>
                  <th className="py-2.5 px-3 w-12 text-right">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredParams.map((param) => (
                  <tr
                    key={param.id}
                    className={`transition-colors hover:bg-slate-50/70 ${
                      !param.enabled ? 'opacity-55 bg-slate-50/40' : ''
                    }`}
                  >
                    <td className="py-2.5 px-3 text-center align-top pt-3.5">
                      <input
                        type="checkbox"
                        checked={param.enabled}
                        onChange={() => onToggleParam(param.id)}
                        aria-label={`Include parameter ${param.key}`}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-3 align-top">
                      <input
                        type="text"
                        value={param.key}
                        onChange={(e) => onUpdateParam(param.id, 'key', e.target.value)}
                        aria-label={`Parameter key ${param.key}`}
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <div className="mt-1 text-[11px] text-slate-500">
                        {param.category} · {param.label}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 align-top">
                      <input
                        type="text"
                        value={param.value}
                        placeholder="(empty string)"
                        onChange={(e) => onUpdateParam(param.id, 'value', e.target.value)}
                        aria-label={`Parameter value for ${param.key}`}
                        className={`w-full px-2.5 py-1.5 text-xs font-mono rounded border focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                          param.severity === 'warning'
                            ? 'bg-amber-50/60 border-amber-300 text-amber-950 placeholder:text-amber-700/70'
                            : 'bg-white border-slate-200 text-slate-900'
                        }`}
                      />
                      {param.subTokens && param.subTokens.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                          {param.subTokens.map((token) => (
                            <span key={token.label}>
                              <span className="text-slate-400">{token.label}:</span>{' '}
                              <code className="font-mono text-slate-800">{token.value}</code>
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top">
                      <p className="text-xs text-slate-600 leading-relaxed">{param.description}</p>
                      {param.severity === 'warning' && param.diagnosticMessage ? (
                        <div className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{param.diagnosticMessage}</span>
                        </div>
                      ) : (
                        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{param.diagnosticMessage || 'Valid parameter format'}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right align-top pt-3">
                      <button
                        type="button"
                        onClick={() => onDeleteParam(param.id)}
                        aria-label={`Delete parameter ${param.key}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <form
          onSubmit={handleAddSubmit}
          className="p-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
        >
          <label htmlFor="new-param-key" className="sr-only">
            New parameter key
          </label>
          <input
            id="new-param-key"
            type="text"
            value={newKey}
            onChange={(e) => {
              setNewKey(e.target.value);
              if (addError) setAddError(null);
            }}
            placeholder="Add key (e.g. click_id)"
            className="sm:w-48 px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          />
          <label htmlFor="new-param-value" className="sr-only">
            New parameter value
          </label>
          <input
            id="new-param-value"
            type="text"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            placeholder="Value"
            className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add Parameter
          </button>
        </form>
        {addError && (
          <p className="px-3 pb-2.5 text-xs text-red-600 bg-slate-50">{addError}</p>
        )}
      </div>
    </div>
  );
}
