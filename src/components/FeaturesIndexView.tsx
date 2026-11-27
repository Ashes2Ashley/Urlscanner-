import { useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { FEATURE_CATALOG } from '../data/featureCatalog';
import type { WorkspaceTab } from '../types/inspector';

interface FeaturesIndexViewProps {
  onNavigateTab: (tab: WorkspaceTab) => void;
}

const CATEGORIES = ['All', ...Array.from(new Set(FEATURE_CATALOG.map((f) => f.category)))];

export function FeaturesIndexView({ onNavigateTab }: FeaturesIndexViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');

  const filtered = FEATURE_CATALOG.filter((feat) => {
    const matchesCat = category === 'All' || feat.category === category;
    const q = query.trim().toLowerCase();
    const matchesQ =
      !q ||
      feat.title.toLowerCase().includes(q) ||
      feat.description.toLowerCase().includes(q) ||
      feat.category.toLowerCase().includes(q) ||
      String(feat.number) === q;
    return matchesCat && matchesQ;
  });

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="feature-search-input" className="sr-only">
            Search 100 workspace capabilities
          </label>
          <input
            id="feature-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search all 100 capabilities (e.g. PII, CSV, KakaoTalk, ADID)..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          />
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600">
          {filtered.length} / {FEATURE_CATALOG.length} capabilities
        </div>
      </div>

      <div
        role="group"
        aria-label="Filter capabilities by module"
        className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
      >
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              category === cat
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filtered.map((feat) => (
          <div
            key={feat.id}
            className="bg-white border border-slate-200 rounded-lg p-4 flex items-start justify-between gap-3"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="font-mono tabular-nums font-semibold text-slate-700">
                  {String(feat.number).padStart(3, '0')}
                </span>
                <span aria-hidden="true">·</span>
                <span>{feat.category}</span>
              </div>
              <h3 className="text-sm font-semibold text-slate-900">{feat.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{feat.description}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab(feat.targetTab)}
              aria-label={`Open ${feat.title}`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded transition-colors whitespace-nowrap shrink-0"
            >
              Open
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
