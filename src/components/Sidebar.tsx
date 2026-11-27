import { Link2, Trash2, BookOpen, Plus } from 'lucide-react';
import type { PresetTrace, SavedTrace } from '../types/inspector';

interface SidebarProps {
  presets: PresetTrace[];
  savedTraces: SavedTrace[];
  activeUrl: string;
  onSelectUrl: (url: string) => void;
  onDeleteTrace: (id: string) => void;
  onClearHistory: () => void;
  onNewBlankTrace: () => void;
}

export function Sidebar({
  presets,
  savedTraces,
  activeUrl,
  onSelectUrl,
  onDeleteTrace,
  onClearHistory,
  onNewBlankTrace,
}: SidebarProps) {
  return (
    <aside
      aria-label="Workspace navigation"
      className="w-full lg:w-[272px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col"
    >
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Link2 className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="font-semibold text-base tracking-tight text-slate-900 whitespace-nowrap truncate">
            ClickTrace
          </span>
        </div>
        <button
          type="button"
          onClick={onNewBlankTrace}
          aria-label="Clear URL input for new trace"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Clear
        </button>
      </div>

      <div className="p-4 space-y-6 flex-1 overflow-y-auto">
        <section aria-labelledby="presets-heading">
          <div className="flex items-center justify-between mb-2.5 px-1">
            <h2 id="presets-heading" className="text-xs font-semibold text-slate-500 tracking-wide">
              Sample Attribution Links
            </h2>
          </div>
          <ul className="space-y-1">
            {presets.map((preset) => {
              const isSelected = activeUrl.trim() === preset.url;
              return (
                <li key={preset.id}>
                  <button
                    type="button"
                    onClick={() => onSelectUrl(preset.url)}
                    className={`w-full text-left px-3 py-2.5 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isSelected
                        ? 'bg-blue-50 text-blue-900 border border-blue-200'
                        : 'text-slate-700 hover:bg-slate-50 border border-transparent'
                    }`}
                  >
                    <div className="text-sm font-medium leading-snug truncate">{preset.title}</div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                      <span>{preset.platform}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="history-heading" className="pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between mb-2.5 px-1">
            <h2 id="history-heading" className="text-xs font-semibold text-slate-500 tracking-wide">
              Recent Traces ({savedTraces.length})
            </h2>
            {savedTraces.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="text-xs text-slate-500 hover:text-red-600 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded px-1"
              >
                Clear all
              </button>
            )}
          </div>

          {savedTraces.length === 0 ? (
            <p className="px-2 py-3 text-xs text-slate-500 leading-relaxed">
              Probed URLs are saved locally for quick comparison. Click Trace URL to record a run.
            </p>
          ) : (
            <ul className="space-y-1">
              {savedTraces.map((trace) => {
                const isSelected = activeUrl.trim() === trace.url;
                return (
                  <li
                    key={trace.id}
                    className={`group flex items-start justify-between gap-2 rounded-md border transition-colors ${
                      isSelected
                        ? 'bg-slate-100 border-slate-300'
                        : 'bg-white border-transparent hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectUrl(trace.url)}
                      className="flex-1 min-w-0 text-left px-2.5 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
                    >
                      <div className="text-xs font-medium text-slate-900 truncate">{trace.title}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
                        <span>{trace.finalStatus ? `HTTP ${trace.finalStatus}` : 'Parsed'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate font-sans">{trace.platform}</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTrace(trace.id)}
                      aria-label={`Remove saved trace ${trace.title}`}
                      className="mt-2 mr-1.5 p-1 text-slate-400 hover:text-red-600 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="glossary-heading" className="pt-4 border-t border-slate-200">
          <div className="flex items-center gap-1.5 mb-2.5 px-1">
            <BookOpen className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <h2 id="glossary-heading" className="text-xs font-semibold text-slate-500 tracking-wide">
              TNK Factory Keys
            </h2>
          </div>
          <dl className="space-y-2.5 px-1 text-xs">
            <div>
              <dt className="font-mono font-medium text-slate-800">pid</dt>
              <dd className="text-slate-500 leading-relaxed">Offerwall placement UUID</dd>
            </div>
            <div>
              <dt className="font-mono font-medium text-slate-800">md_user_nm</dt>
              <dd className="text-slate-500 leading-relaxed">Publisher user reward hash</dd>
            </div>
            <div>
              <dt className="font-mono font-medium text-slate-800">adid</dt>
              <dd className="text-slate-500 leading-relaxed">Mobile GAID / IDFA identifier</dd>
            </div>
            <div>
              <dt className="font-mono font-medium text-slate-800">app_id / pub_sub_id</dt>
              <dd className="text-slate-500 leading-relaxed">Target campaign ID &amp; sub-slot</dd>
            </div>
          </dl>
        </section>
      </div>
    </aside>
  );
}
