import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Menu,
  Play,
  X,
} from 'lucide-react';
import { AuditReportView } from './components/AuditReportView';
import { BatchInspectorView } from './components/BatchInspectorView';
import { DomainScraperView } from './components/DomainScraperView';
import { FeaturesIndexView } from './components/FeaturesIndexView';
import { ParamCatalogView } from './components/ParamCatalogView';
import { ParametersTable } from './components/ParametersTable';
import { RedirectChainView } from './components/RedirectChainView';
import { ResponsePayloadView } from './components/ResponsePayloadView';
import { Sidebar } from './components/Sidebar';
import { ToolkitView } from './components/ToolkitView';
import {
  DEFAULT_USER_URL,
  FALLBACK_TNK_INSPECT_RESULT,
  PRESET_TRACES,
} from './data/presets';
import type {
  AutoFixId,
  InspectResult,
  ParamEntry,
  SavedTrace,
  WorkspaceTab,
} from './types/inspector';
import {
  applyUrlAutoFix,
  runUrlAudit,
  USER_AGENT_PROFILES,
} from './utils/auditEngine';
import { parseTrackingUrl, rebuildTrackingUrl } from './utils/urlAnalyzer';

const STORAGE_KEY = 'clicktrace_saved_traces_v1';

function loadSavedTraces(): SavedTrace[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [urlInput, setUrlInput] = useState<string>(DEFAULT_USER_URL);
  const [disabledIds, setDisabledIds] = useState<Record<string, boolean>>({});
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('parameters');
  const [inspectResult, setInspectResult] = useState<InspectResult | null>(null);
  const [isProbing, setIsProbing] = useState<boolean>(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [savedTraces, setSavedTraces] = useState<SavedTrace[]>(() => loadSavedTraces());
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [selectedUaId, setSelectedUaId] = useState<string>(USER_AGENT_PROFILES[0].id);
  const [baselineUrl, setBaselineUrl] = useState<string>(DEFAULT_USER_URL);

  const selectedUa = useMemo(
    () => USER_AGENT_PROFILES.find((p) => p.id === selectedUaId) ?? USER_AGENT_PROFILES[0],
    [selectedUaId]
  );

  const parsed = useMemo(() => parseTrackingUrl(urlInput), [urlInput]);

  // Merge disabled toggles onto parsed params cleanly
  const effectiveParams: ParamEntry[] = useMemo(
    () =>
      parsed.params.map((p) => ({
        ...p,
        enabled: disabledIds[p.id] ? false : true,
      })),
    [parsed.params, disabledIds]
  );

  const auditReport = useMemo(
    () => runUrlAudit(parsed, inspectResult),
    [parsed, inspectResult]
  );

  const persistTraces = useCallback((next: SavedTrace[]) => {
    setSavedTraces(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(0, 12)));
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const runLiveInspect = useCallback(
    async (targetUrl: string, allowDemoFallback = false) => {
      const check = parseTrackingUrl(targetUrl);
      if (!check.valid) {
        setProbeError(check.error || 'Enter a valid HTTP or HTTPS URL before tracing.');
        return;
      }

      setIsProbing(true);
      setProbeError(null);

      try {
        const res = await fetch('/api/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: check.normalizedUrl,
            userAgent: selectedUa.headerValue,
            userAgentLabel: selectedUa.label,
          }),
        });

        const payload = await res.json();
        if (!res.ok) {
          throw new Error(payload?.error || `Inspection failed (HTTP ${res.status})`);
        }

        const result = payload as InspectResult;
        setInspectResult(result);

        const nextEntry: SavedTrace = {
          id: `trace-${Date.now()}`,
          title: `${check.platform} · ${check.host}`,
          platform: check.platform,
          url: check.normalizedUrl,
          finalStatus: result.finalStatus,
          campaignStatus: result.analysis.campaignStatus,
          savedAt: new Date().toISOString(),
        };

        setSavedTraces((prev) => {
          const deduped = prev.filter((item) => item.url !== check.normalizedUrl);
          const updated = [nextEntry, ...deduped].slice(0, 12);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
          } catch {
            // Ignore storage errors
          }
          return updated;
        });
      } catch (err) {
        if (allowDemoFallback && targetUrl.trim() === DEFAULT_USER_URL) {
          setInspectResult(FALLBACK_TNK_INSPECT_RESULT);
        } else {
          setProbeError(
            err instanceof Error ? err.message : 'Network error while tracing tracking URL.'
          );
        }
      } finally {
        setIsProbing(false);
      }
    },
    [selectedUa]
  );

  useEffect(() => {
    void runLiveInspect(DEFAULT_USER_URL, true);
    // Initial mount probe only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectUrl = (nextUrl: string) => {
    setUrlInput(nextUrl);
    setBaselineUrl(nextUrl);
    setDisabledIds({});
    setProbeError(null);
    setMobileNavOpen(false);
    void runLiveInspect(nextUrl, false);
  };

  const handleApplyAutoFix = (fixId: AutoFixId) => {
    const target = rebuiltActiveUrl || urlInput;
    const fixed = applyUrlAutoFix(target, fixId);
    setDisabledIds({});
    setUrlInput(fixed);
  };

  const handleNewBlankTrace = () => {
    setUrlInput('');
    setDisabledIds({});
    setInspectResult(null);
    setProbeError(null);
    setMobileNavOpen(false);
  };

  const handleToggleParam = (id: string) => {
    setDisabledIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const handleUpdateParam = (id: string, field: 'key' | 'value', nextVal: string) => {
    if (!parsed.valid) return;
    const updated = effectiveParams.map((p) =>
      p.id === id ? { ...p, [field]: nextVal, enabled: true } : p
    );
    setDisabledIds({});
    setUrlInput(rebuildTrackingUrl(parsed.baseUrl, updated, parsed.hash));
  };

  const handleDeleteParam = (id: string) => {
    if (!parsed.valid) return;
    const updated = effectiveParams.filter((p) => p.id !== id);
    setDisabledIds({});
    setUrlInput(rebuildTrackingUrl(parsed.baseUrl, updated, parsed.hash));
  };

  const handleAddParam = (key: string, value: string) => {
    const base = parsed.valid ? parsed.baseUrl : urlInput.trim();
    if (!base) return;
    const nextParams: ParamEntry[] = [
      ...effectiveParams,
      {
        id: `param-new-${Date.now()}`,
        key,
        value,
        enabled: true,
        label: 'Custom Query Parameter',
        description: 'Added in link builder.',
        category: 'Custom',
        severity: value ? 'nominal' : 'warning',
      },
    ];
    setDisabledIds({});
    setUrlInput(rebuildTrackingUrl(base, nextParams, parsed.hash));
  };

  const rebuiltActiveUrl = useMemo(() => {
    if (!parsed.valid) return urlInput;
    return rebuildTrackingUrl(parsed.baseUrl, effectiveParams, parsed.hash);
  }, [parsed, effectiveParams, urlInput]);

  const handleCopyUrl = async () => {
    if (!rebuiltActiveUrl) return;
    try {
      await navigator.clipboard.writeText(rebuiltActiveUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleDeleteTrace = (id: string) => {
    persistTraces(savedTraces.filter((t) => t.id !== id));
  };

  const handleClearHistory = () => {
    persistTraces([]);
  };

  const campaignBanner = inspectResult?.analysis;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row overflow-x-hidden">
      {/* Desktop Sidebar */}
      <div className="hidden lg:flex">
        <Sidebar
          presets={PRESET_TRACES}
          savedTraces={savedTraces}
          activeUrl={urlInput}
          onSelectUrl={handleSelectUrl}
          onDeleteTrace={handleDeleteTrace}
          onClearHistory={handleClearHistory}
          onNewBlankTrace={handleNewBlankTrace}
        />
      </div>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-50 w-72 max-w-[85vw] bg-white h-full overflow-y-auto shadow-xl">
            <div className="flex items-center justify-end p-2 border-b border-slate-200">
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-600 hover:text-slate-900 rounded-md"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <Sidebar
              presets={PRESET_TRACES}
              savedTraces={savedTraces}
              activeUrl={urlInput}
              onSelectUrl={handleSelectUrl}
              onDeleteTrace={handleDeleteTrace}
              onClearHistory={handleClearHistory}
              onNewBlankTrace={handleNewBlankTrace}
            />
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 max-w-full flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="bg-white border-b border-slate-200 px-5 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 whitespace-nowrap hidden sm:inline">Workspace</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="text-slate-500 whitespace-nowrap hidden sm:inline">ClickTrace</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 truncate">Link Inspector</h1>
            </nav>
          </div>

          <button
            type="button"
            onClick={() => void runLiveInspect(rebuiltActiveUrl, false)}
            disabled={isProbing || !parsed.valid}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            {isProbing ? 'Tracing...' : 'Trace URL'}
          </button>
        </header>

        <main className="flex-1 min-w-0 p-4 sm:p-8 max-w-[1200px] w-full mx-auto space-y-6">
          {/* URL Input & Live Rebuilt Preview */}
          <section
            aria-labelledby="url-input-heading"
            className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                id="url-input-heading"
                htmlFor="tracking-url-input"
                className="text-sm font-semibold text-slate-900"
              >
                Tracking or Attribution URL
              </label>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>Platform: <strong className="font-medium text-slate-800">{parsed.platform}</strong></span>
                {parsed.valid && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="break-all">Host: <code className="font-mono text-slate-800">{parsed.host}</code></span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <textarea
                id="tracking-url-input"
                rows={3}
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  setDisabledIds({});
                  if (probeError) setProbeError(null);
                }}
                placeholder="Paste any ad-click, offerwall, or UTM URL (https://...)"
                spellCheck={false}
                className="flex-1 min-h-[82px] px-3.5 py-2.5 text-xs sm:text-sm font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y leading-relaxed break-all"
              />
              <div className="flex sm:flex-col gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  disabled={!rebuiltActiveUrl}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      Copied URL
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy URL
                    </>
                  )}
                </button>
              </div>
            </div>

            {rebuiltActiveUrl !== urlInput.trim() && parsed.valid && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">
                  Modified query parameters active — click <strong>Trace URL</strong> to probe the updated link.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setUrlInput(rebuiltActiveUrl);
                    setDisabledIds({});
                  }}
                  className="text-blue-700 hover:underline font-medium"
                >
                  Apply to input bar
                </button>
              </div>
            )}

            {!parsed.valid && parsed.error && (
              <div
                role="alert"
                className="flex items-start gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{parsed.error}</span>
              </div>
            )}

            {probeError && (
              <div
                role="alert"
                className="flex items-start gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{probeError}</span>
              </div>
            )}
          </section>

          {/* 4-Column Summary Metrics Row (Tabular Numerals) */}
          <section aria-label="Inspection summary metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">HTTP Response</div>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                  {isProbing ? '...' : inspectResult ? `${inspectResult.finalStatus}` : '—'}
                </span>
                {inspectResult && !isProbing && (
                  <span className="text-xs text-slate-600">
                    {inspectResult.finalStatusText === String(inspectResult.finalStatus)
                      ? 'OK'
                      : inspectResult.finalStatusText}
                  </span>
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">Campaign State</div>
              <div className="mt-1.5 flex items-center gap-1.5">
                {campaignBanner?.campaignStatus === 'ended' ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                    <span className="text-sm font-semibold text-amber-800">Campaign Ended</span>
                  </>
                ) : campaignBanner?.campaignStatus === 'active' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span className="text-sm font-semibold text-emerald-800">Active Response</span>
                  </>
                ) : (
                  <span className="text-sm font-semibold text-slate-700">
                    {isProbing ? 'Probing...' : 'Awaiting Trace'}
                  </span>
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">Query Parameters</div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                  {effectiveParams.filter((p) => p.enabled).length}
                </span>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  ({parsed.warningsCount} warning{parsed.warningsCount === 1 ? '' : 's'})
                </span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">Trace Latency</div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                  {isProbing ? '...' : inspectResult ? `${inspectResult.totalDurationMs} ms` : '—'}
                </span>
                {inspectResult && !isProbing && (
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    {inspectResult.hopCount} hop{inspectResult.hopCount === 1 ? '' : 's'}
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* Contextual Campaign Finding Notice (shown outside Response tab to avoid duplication) */}
          {campaignBanner &&
            campaignBanner.campaignStatus === 'ended' &&
            activeTab !== 'response' &&
            !isProbing && (
            <section
              aria-label="Campaign diagnosis"
              className="bg-amber-50/70 border border-amber-200 rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                  <span>{campaignBanner.statusTitle}</span>
                </div>
                <p className="text-xs sm:text-sm text-amber-900 leading-relaxed">
                  {campaignBanner.statusDetail}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('response')}
                className="px-3.5 py-2 text-xs font-medium text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Inspect Response Payload
              </button>
            </section>
          )}

          {/* Tabbed Workspace Views */}
          <section aria-label="Inspection details" className="space-y-4 min-w-0">
            <div
              role="tablist"
              aria-label="Inspector sections"
              className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto max-w-full"
            >
              {(
                [
                  ['parameters', `Parameters & Builder (${effectiveParams.length})`],
                  ['redirects', `Redirect Chain (${inspectResult?.hopCount ?? 0})`],
                  ['response', 'Response & Deep Links'],
                  ['audit', `Security & Audit (${auditReport.warnings + auditReport.failed})`],
                  ['catalog', '101 Parameter Catalog'],
                  ['batch', 'Batch Matrix'],
                  ['scraper', 'Domain & Origin Scraper'],
                  ['toolkit', 'Toolkit & Snippets'],
                  ['features', '100 Features'],
                ] as Array<[WorkspaceTab, string]>
              ).map(([tabKey, tabLabel]) => (
                <button
                  key={tabKey}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tabKey}
                  onClick={() => setActiveTab(tabKey)}
                  className={`px-3.5 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    activeTab === tabKey
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tabLabel}
                </button>
              ))}
            </div>

            {activeTab === 'parameters' && (
              <ParametersTable
                params={effectiveParams}
                onToggleParam={handleToggleParam}
                onUpdateParam={handleUpdateParam}
                onDeleteParam={handleDeleteParam}
                onAddParam={handleAddParam}
              />
            )}

            {activeTab === 'redirects' && (
              <RedirectChainView result={inspectResult} isLoading={isProbing} />
            )}

            {activeTab === 'response' && (
              <ResponsePayloadView result={inspectResult} isLoading={isProbing} />
            )}

            {activeTab === 'audit' && (
              <AuditReportView report={auditReport} onApplyFix={handleApplyAutoFix} />
            )}

            {activeTab === 'catalog' && (
              <ParamCatalogView onInsertParam={handleAddParam} />
            )}

            {activeTab === 'batch' && (
              <BatchInspectorView
                userAgent={selectedUa.headerValue}
                userAgentLabel={selectedUa.label}
                onInspectSingle={(singleUrl) => {
                  setActiveTab('parameters');
                  handleSelectUrl(singleUrl);
                }}
              />
            )}

            {activeTab === 'scraper' && (
              <DomainScraperView
                onSendToLinkInspector={(scrapedUrl) => {
                  setActiveTab('parameters');
                  handleSelectUrl(scrapedUrl);
                }}
              />
            )}

            {activeTab === 'toolkit' && (
              <ToolkitView
                activeUrl={rebuiltActiveUrl}
                baselineUrl={baselineUrl}
                selectedUaId={selectedUaId}
                onChangeUaId={setSelectedUaId}
                onTraceWithUa={() => {
                  setActiveTab('redirects');
                  void runLiveInspect(rebuiltActiveUrl, false);
                }}
                onResolveMacros={() => handleApplyAutoFix('resolve_macros')}
                onCaptureBaseline={() => setBaselineUrl(rebuiltActiveUrl)}
              />
            )}

            {activeTab === 'features' && (
              <FeaturesIndexView onNavigateTab={(tab) => setActiveTab(tab)} />
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
