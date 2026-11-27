import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { PARAM_CATALOG } from '../data/paramCatalog';
import type { ParamCatalogItem } from '../types/inspector';

interface ParamCatalogViewProps {
  onInsertParam: (key: string, value: string) => void;
}

const NETWORKS: Array<'All' | ParamCatalogItem['network']> = [
  'All',
  'TNK Factory',
  'AppsFlyer',
  'Adjust',
  'Branch',
  'Singular',
  'Kochava',
  'Google / UTM',
  'Meta Ads',
  'TikTok Ads',
  'Apple SKAN',
];

export function ParamCatalogView({ onInsertParam }: ParamCatalogViewProps) {
  const [query, setQuery] = useState('');
  const [network, setNetwork] = useState<'All' | ParamCatalogItem['network']>('All');
  const [insertedId, setInsertedId] = useState<string | null>(null);

  const filtered = PARAM_CATALOG.filter((item) => {
    const matchesNet = network === 'All' || item.network === network;
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      item.key.toLowerCase().includes(q) ||
      item.label.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.network.toLowerCase().includes(q);
    return matchesNet && matchesQuery;
  });

  const handleInsert = (id: string, key: string, value: string) => {
    onInsertParam(key, value);
    setInsertedId(id);
    setTimeout(() => setInsertedId((curr) => (curr === id ? null : curr)), 1400);
  };

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="catalog-search-input" className="sr-only">
            Search 100+ attribution parameters
          </label>
          <input
            id="catalog-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 101 attribution parameters (e.g. gclid, af_dp, skan)..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          />
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-600 font-mono tabular-nums">
          <span>Showing {filtered.length} of {PARAM_CATALOG.length} parameters</span>
        </div>
      </div>

      <div
        role="group"
        aria-label="Filter catalog by ad network"
        className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
      >
        {NETWORKS.map((net) => (
          <button
            key={net}
            type="button"
            onClick={() => setNetwork(net)}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              network === net
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {net}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden max-w-full">
        {filtered.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-900">No matching catalog parameters</p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setNetwork('All');
              }}
              className="mt-3 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md"
            >
              Reset catalog filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4 w-44">Parameter Key</th>
                  <th className="py-2.5 px-4 w-36">Network</th>
                  <th className="py-2.5 px-4 min-w-[240px]">Definition</th>
                  <th className="py-2.5 px-4 w-48">Macro Syntax</th>
                  <th className="py-2.5 px-4 w-44 text-right">Inject into URL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 align-top">
                      <code className="font-mono font-semibold text-slate-900">{item.key}</code>
                      <div className="mt-0.5 text-[11px] text-slate-500">{item.label}</div>
                    </td>
                    <td className="py-2.5 px-4 align-top text-slate-700 font-medium">
                      {item.network}
                      <div className="mt-0.5 text-[11px] text-slate-400 font-normal">
                        {item.category}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 align-top text-slate-600 leading-relaxed">
                      {item.description}
                    </td>
                    <td className="py-2.5 px-4 align-top font-mono text-slate-700">
                      {item.macroSyntax}
                    </td>
                    <td className="py-2.5 px-4 align-top text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleInsert(item.id, item.key, item.sampleValue)}
                          aria-label={`Insert sample value for ${item.key}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded transition-colors whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3" aria-hidden="true" />
                          {insertedId === item.id ? 'Added' : 'Sample'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInsert(item.id, item.key, item.macroSyntax)}
                          aria-label={`Insert macro template for ${item.key}`}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap"
                        >
                          Macro
                        </button>
                      </div>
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
