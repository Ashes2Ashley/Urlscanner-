import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Globe,
  Layers,
  Play,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  USER_DOMAIN_PRESETS,
  type OriginInspectResult,
  type ScrapeResult,
} from '../utils/scraperParser';

interface DomainScraperViewProps {
  onSendToLinkInspector: (url: string) => void;
}

interface FleetStatusRow {
  domain: string;
  url: string;
  state: 'idle' | 'scanning' | 'done' | 'error';
  httpStatus?: number;
  ipv4?: string;
  provider?: string;
  tlsValidTo?: string;
  linksCount?: number;
  assetsCount?: number;
  title?: string;
  error?: string;
  origin?: OriginInspectResult;
  scrape?: ScrapeResult;
}

export function DomainScraperView({ onSendToLinkInspector }: DomainScraperViewProps) {
  const [targetInput, setTargetInput] = useState<string>(USER_DOMAIN_PRESETS[0].url);
  const [crawlDepth, setCrawlDepth] = useState<number>(3);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [originResult, setOriginResult] = useState<OriginInspectResult | null>(null);
  const [scrapeResult, setScrapeResult] = useState<ScrapeResult | null>(null);
  const [subTab, setSubTab] = useState<'origin' | 'links' | 'meta' | 'assets' | 'crawl'>('origin');
  const [linkFilter, setLinkFilter] = useState<'all' | 'internal' | 'external' | 'endpoint' | 'scheme'>('all');
  const [fleetRows, setFleetRows] = useState<FleetStatusRow[]>(() =>
    USER_DOMAIN_PRESETS.map((p) => ({
      domain: p.domain,
      url: p.url,
      state: 'idle',
    }))
  );
  const [isFleetScanning, setIsFleetScanning] = useState<boolean>(false);

  const normalizeInputUrl = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  };

  const scanSingleDomain = async (rawTarget: string) => {
    const normalized = normalizeInputUrl(rawTarget);
    if (!normalized) {
      setScanError('Enter a domain or URL to inspect and scrape.');
      return;
    }

    setTargetInput(normalized);
    setIsScanning(true);
    setScanError(null);

    try {
      const [originRes, scrapeRes] = await Promise.all([
        fetch('/api/origin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: normalized }),
        }),
        fetch('/api/scrape', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: normalized, maxCrawlPages: crawlDepth }),
        }),
      ]);

      const originJson = await originRes.json();
      const scrapeJson = await scrapeRes.json();

      if (!originRes.ok && !scrapeRes.ok) {
        throw new Error(originJson?.error || scrapeJson?.error || 'Scan failed');
      }

      if (originRes.ok) setOriginResult(originJson as OriginInspectResult);
      if (scrapeRes.ok) setScrapeResult(scrapeJson as ScrapeResult);
      if (!originRes.ok) setScanError(`Origin lookup warning: ${originJson?.error}`);
      if (!scrapeRes.ok) setScanError(`Scraper warning: ${scrapeJson?.error}`);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to scan domain.');
    } finally {
      setIsScanning(false);
    }
  };

  const scanAllUserDomains = async () => {
    setIsFleetScanning(true);
    setScanError(null);
    const updated: FleetStatusRow[] = USER_DOMAIN_PRESETS.map((p) => ({
      domain: p.domain,
      url: p.url,
      state: 'scanning',
    }));
    setFleetRows([...updated]);

    await Promise.all(
      USER_DOMAIN_PRESETS.map(async (preset, index) => {
        try {
          const [originRes, scrapeRes] = await Promise.all([
            fetch('/api/origin', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ url: preset.url }),
            }),
            fetch('/api/scrape', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ url: preset.url, maxCrawlPages: 2 }),
            }),
          ]);

          const originData = originRes.ok ? ((await originRes.json()) as OriginInspectResult) : undefined;
          const scrapeData = scrapeRes.ok ? ((await scrapeRes.json()) as ScrapeResult) : undefined;

          if (!originData && !scrapeData) {
            const errBody = await originRes.json().catch(() => ({}));
            updated[index] = {
              domain: preset.domain,
              url: preset.url,
              state: 'error',
              error: errBody?.error || 'Unreachable endpoint',
            };
          } else {
            updated[index] = {
              domain: preset.domain,
              url: preset.url,
              state: 'done',
              httpStatus: originData?.httpStatus || scrapeData?.status || undefined,
              ipv4: originData?.dns.a[0] || originData?.dns.cname[0] || 'No A record',
              provider: originData?.infrastructure.provider ?? '—',
              tlsValidTo: originData?.tls?.validTo,
              linksCount: scrapeData?.page.links.length ?? 0,
              assetsCount: scrapeData?.page.assets.length ?? 0,
              title: scrapeData?.page.title,
              error: originData?.httpError,
              origin: originData,
              scrape: scrapeData,
            };

            if (index === 0) {
              if (originData) setOriginResult(originData);
              if (scrapeData) setScrapeResult(scrapeData);
            }
          }
        } catch (err) {
          updated[index] = {
            domain: preset.domain,
            url: preset.url,
            state: 'error',
            error: err instanceof Error ? err.message : 'Scan failed',
          };
        }
        setFleetRows([...updated]);
      })
    );

    setIsFleetScanning(false);
  };

  const downloadScrapeReport = () => {
    const payload = {
      origin: originResult,
      scrape: scrapeResult,
      fleet: fleetRows.map((r) => ({
        domain: r.domain,
        httpStatus: r.httpStatus,
        ipv4: r.ipv4,
        provider: r.provider,
        linksCount: r.linksCount,
        assetsCount: r.assetsCount,
        error: r.error,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clicktrace-scrape-${originResult?.hostname || 'domain'}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const filteredLinks = (scrapeResult?.page.links ?? []).filter(
    (l) => linkFilter === 'all' || l.kind === linkFilter
  );

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      {/* Control Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Automated Domain Scraper &amp; Origin Finder
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Resolves DNS A/AAAA/CNAME/NS/MX/TXT records, TLS certificates, CDN/Origin headers, and scrapes HTML links, endpoints, assets, and sitemaps.
            </p>
          </div>
          <button
            type="button"
            disabled={isFleetScanning}
            onClick={() => void scanAllUserDomains()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            {isFleetScanning ? 'Scanning All 3 Domains...' : 'Scan All 3 Domains'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Configured Domains:</span>
          {USER_DOMAIN_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => void scanSingleDomain(preset.url)}
              className={`px-3 py-1.5 font-mono text-xs font-medium rounded-md border transition-colors ${
                targetInput === preset.url
                  ? 'bg-blue-50 text-blue-800 border-blue-200'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <label htmlFor="scraper-target-input" className="sr-only">
            Domain or URL to scrape and find origin
          </label>
          <input
            id="scraper-target-input"
            type="text"
            value={targetInput}
            onChange={(e) => setTargetInput(e.target.value)}
            placeholder="https://runehall.com or thor.rh420.xyz"
            className="flex-1 px-3.5 py-2 text-xs sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          <div className="flex items-center gap-2">
            <label htmlFor="crawl-depth-select" className="text-xs text-slate-600 whitespace-nowrap">
              Crawl pages:
            </label>
            <select
              id="crawl-depth-select"
              value={crawlDepth}
              onChange={(e) => setCrawlDepth(Number(e.target.value))}
              className="px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md"
            >
              <option value={0}>0 (Landing only)</option>
              <option value={3}>3 internal</option>
              <option value={5}>5 internal</option>
            </select>
          </div>

          <button
            type="button"
            disabled={isScanning}
            onClick={() => void scanSingleDomain(targetInput)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            {isScanning ? 'Scanning...' : 'Scrape & Find Origin'}
          </button>

          {(originResult || scrapeResult) && (
            <button
              type="button"
              onClick={downloadScrapeReport}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export JSON
            </button>
          )}
        </div>

        {scanError && (
          <div
            role="alert"
            className="flex items-start gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{scanError}</span>
          </div>
        )}
      </div>

      {/* Multi-Domain Fleet Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-700">
            Domain Fleet Overview (runehall.com · rh420.xyz · thor.rh420.xyz)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/60 font-semibold text-slate-600">
                <th className="py-2.5 px-4">Domain</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Resolved A / CNAME</th>
                <th className="py-2.5 px-3">Edge / Origin Provider</th>
                <th className="py-2.5 px-3 text-right">Links / Assets</th>
                <th className="py-2.5 px-4 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {fleetRows.map((row) => (
                <tr key={row.domain} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                    {row.domain}
                    {row.title && (
                      <div className="font-sans font-normal text-[11px] text-slate-500 truncate max-w-[220px]">
                        {row.title}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    {row.state === 'scanning' ? (
                      'Scanning...'
                    ) : row.state === 'error' ? (
                      <span className="text-red-700 font-sans">{row.error}</span>
                    ) : row.httpStatus ? (
                      `HTTP ${row.httpStatus}`
                    ) : (
                      'Idle'
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-700">{row.ipv4 ?? '—'}</td>
                  <td className="py-2.5 px-3 text-slate-700">{row.provider ?? '—'}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {row.linksCount !== undefined ? `${row.linksCount} / ${row.assetsCount}` : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        if (row.origin || row.scrape) {
                          if (row.origin) setOriginResult(row.origin);
                          if (row.scrape) setScrapeResult(row.scrape);
                          setTargetInput(row.url);
                        } else {
                          void scanSingleDomain(row.url);
                        }
                      }}
                      className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded"
                    >
                      {row.origin ? 'View' : 'Scan'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detailed Results Sub-Tabs */}
      {(originResult || scrapeResult) && (
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="Scraper output sections"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
          >
            {(
              [
                ['origin', 'Origin, DNS & TLS'],
                ['links', `Parsed URLs & Endpoints (${scrapeResult?.page.links.length ?? 0})`],
                ['meta', `Metadata & JSON-LD (${scrapeResult?.page.metaTags.length ?? 0})`],
                ['assets', `Assets & Forms (${scrapeResult?.page.assets.length ?? 0})`],
                ['crawl', `Robots, Sitemap & Crawl (${scrapeResult?.crawledPages.length ?? 0})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={subTab === k}
                onClick={() => setSubTab(k)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  subTab === k
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {subTab === 'origin' && originResult && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-blue-600" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    DNS &amp; Origin Resolution ({originResult.hostname})
                  </h3>
                </div>
                <dl className="divide-y divide-slate-200 border border-slate-200 rounded-md text-xs">
                  <div className="px-3.5 py-2.5 flex justify-between gap-4">
                    <dt className="font-semibold text-slate-600">Detected Edge / Origin</dt>
                    <dd className="font-medium text-slate-900 text-right">
                      {originResult.infrastructure.provider}
                    </dd>
                  </div>
                  <div className="px-3.5 py-2.5 flex justify-between gap-4">
                    <dt className="font-semibold text-slate-600">IPv4 (A Records)</dt>
                    <dd className="font-mono text-slate-900 text-right">
                      {originResult.dns.a.length > 0 ? originResult.dns.a.join(', ') : 'None'}
                    </dd>
                  </div>
                  <div className="px-3.5 py-2.5 flex justify-between gap-4">
                    <dt className="font-semibold text-slate-600">IPv6 (AAAA Records)</dt>
                    <dd className="font-mono text-slate-900 text-right break-all">
                      {originResult.dns.aaaa.length > 0 ? originResult.dns.aaaa.join(', ') : 'None'}
                    </dd>
                  </div>
                  <div className="px-3.5 py-2.5 flex justify-between gap-4">
                    <dt className="font-semibold text-slate-600">CNAME Chain</dt>
                    <dd className="font-mono text-slate-900 text-right break-all">
                      {originResult.dns.cname.length > 0 ? originResult.dns.cname.join(', ') : 'None'}
                    </dd>
                  </div>
                  <div className="px-3.5 py-2.5 flex justify-between gap-4">
                    <dt className="font-semibold text-slate-600">Nameservers (NS)</dt>
                    <dd className="font-mono text-slate-900 text-right break-all">
                      {originResult.dns.ns.length > 0 ? originResult.dns.ns.join(', ') : 'None'}
                    </dd>
                  </div>
                  <div className="px-3.5 py-2.5 flex justify-between gap-4">
                    <dt className="font-semibold text-slate-600">Final Resolved URL</dt>
                    <dd className="font-mono text-slate-900 text-right break-all">
                      {originResult.finalUrl} ({originResult.httpStatus})
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    TLS Certificate &amp; Security Headers
                  </h3>
                </div>

                {originResult.tls ? (
                  <dl className="divide-y divide-slate-200 border border-slate-200 rounded-md text-xs">
                    <div className="px-3.5 py-2 flex justify-between gap-4">
                      <dt className="font-semibold text-slate-600">Subject / Issuer</dt>
                      <dd className="font-mono text-slate-900 text-right">
                        {originResult.tls.subjectCN || '—'} · {originResult.tls.issuer || '—'}
                      </dd>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between gap-4">
                      <dt className="font-semibold text-slate-600">Validity Window</dt>
                      <dd className="font-mono text-slate-700 text-right">
                        {originResult.tls.validFrom} → {originResult.tls.validTo}
                      </dd>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between gap-4">
                      <dt className="font-semibold text-slate-600">SANs</dt>
                      <dd className="font-mono text-slate-700 text-right break-all">
                        {originResult.tls.subjectAltNames.join(', ') || '—'}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-3">
                    {originResult.tlsError || 'TLS certificate unavailable.'}
                  </p>
                )}

                <div className="border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
                  {originResult.infrastructure.securityHeaders.map((sh) => (
                    <div key={sh.name} className="px-3.5 py-2 flex items-center justify-between gap-3">
                      <code className="font-mono text-slate-800">{sh.name}</code>
                      {sh.present ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Present
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          Missing
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {subTab === 'links' && scrapeResult && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-semibold text-slate-700">
                  Extracted Links &amp; Endpoints ({filteredLinks.length})
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
                  {(['all', 'internal', 'external', 'endpoint', 'scheme'] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setLinkFilter(k)}
                      className={`px-2.5 py-1 text-xs font-medium rounded capitalize ${
                        linkFilter === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>

              {filteredLinks.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No links matched the selected filter.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <th className="py-2 px-4 w-24">Type</th>
                        <th className="py-2 px-4 w-52">Anchor Text</th>
                        <th className="py-2 px-4">Resolved URL</th>
                        <th className="py-2 px-4 w-28 text-right">Parse</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredLinks.map((link) => (
                        <tr key={link.url} className="hover:bg-slate-50">
                          <td className="py-2 px-4 font-medium text-slate-700 capitalize">{link.kind}</td>
                          <td className="py-2 px-4 text-slate-800 truncate max-w-[200px]">{link.text}</td>
                          <td className="py-2 px-4 font-mono text-slate-700 break-all">{link.url}</td>
                          <td className="py-2 px-4 text-right">
                            {/^https?:/i.test(link.url) && (
                              <button
                                type="button"
                                onClick={() => onSendToLinkInspector(link.url)}
                                className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded whitespace-nowrap"
                              >
                                Inspect URL
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {subTab === 'meta' && scrapeResult && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Document &amp; SEO Metadata</h3>
                <dl className="divide-y divide-slate-200 border border-slate-200 rounded-md text-xs">
                  <div className="px-3.5 py-2">
                    <dt className="text-slate-500">Title</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">{scrapeResult.page.title || '—'}</dd>
                  </div>
                  <div className="px-3.5 py-2">
                    <dt className="text-slate-500">Description</dt>
                    <dd className="text-slate-800 mt-0.5">{scrapeResult.page.description || '—'}</dd>
                  </div>
                  <div className="px-3.5 py-2">
                    <dt className="text-slate-500">Canonical URL</dt>
                    <dd className="font-mono text-slate-800 mt-0.5 break-all">
                      {scrapeResult.page.canonical || '—'}
                    </dd>
                  </div>
                  <div className="px-3.5 py-2">
                    <dt className="text-slate-500">Word Count</dt>
                    <dd className="font-mono tabular-nums text-slate-900 mt-0.5">
                      {scrapeResult.page.wordCount}
                    </dd>
                  </div>
                </dl>

                {scrapeResult.page.headings.length > 0 && (
                  <div className="pt-2">
                    <h4 className="text-xs font-semibold text-slate-700 mb-2">Heading Outline</h4>
                    <ul className="border border-slate-200 rounded-md divide-y divide-slate-200 text-xs max-h-60 overflow-y-auto">
                      {scrapeResult.page.headings.map((h, i) => (
                        <li key={i} className="px-3 py-1.5 flex items-center gap-2">
                          <code className="font-mono text-slate-400 uppercase">{h.level}</code>
                          <span className="text-slate-800">{h.text}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Meta Tags ({scrapeResult.page.metaTags.length}) &amp; JSON-LD ({scrapeResult.page.jsonLd.length})
                </h3>
                <div className="border border-slate-200 rounded-md divide-y divide-slate-200 text-xs max-h-64 overflow-y-auto">
                  {scrapeResult.page.metaTags.length === 0 ? (
                    <div className="p-4 text-slate-500">No meta tags parsed.</div>
                  ) : (
                    scrapeResult.page.metaTags.map((m, idx) => (
                      <div key={idx} className="px-3 py-2">
                        <div className="font-mono font-semibold text-slate-700">{m.name}</div>
                        <div className="text-slate-600 break-all mt-0.5">{m.content}</div>
                      </div>
                    ))
                  )}
                </div>

                {scrapeResult.page.jsonLd.map((block, idx) => (
                  <pre
                    key={idx}
                    className="p-3 bg-slate-50 border border-slate-200 rounded text-[11px] font-mono text-slate-800 overflow-x-auto"
                  >
                    {block}
                  </pre>
                ))}
              </div>
            </div>
          )}

          {subTab === 'assets' && scrapeResult && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                Scripts, Stylesheets, Images &amp; Forms ({scrapeResult.page.assets.length} assets ·{' '}
                {scrapeResult.page.forms.length} forms)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-600">
                      <th className="py-2 px-4 w-28">Type</th>
                      <th className="py-2 px-4">Resource URL</th>
                      <th className="py-2 px-4 w-48">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {scrapeResult.page.assets.map((asset, i) => (
                      <tr key={`${asset.kind}-${i}`} className="hover:bg-slate-50">
                        <td className="py-2 px-4 font-medium text-slate-700 capitalize">{asset.kind}</td>
                        <td className="py-2 px-4 font-mono text-slate-800 break-all">{asset.url}</td>
                        <td className="py-2 px-4 text-slate-500">{asset.extra || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subTab === 'crawl' && scrapeResult && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Crawled Same-Origin Pages ({scrapeResult.crawledPages.length})
                </h3>
                <ul className="border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
                  {scrapeResult.crawledPages.map((cp) => (
                    <li key={cp.url} className="px-3.5 py-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900">HTTP {cp.status}</span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {cp.linkCount} links · {cp.durationMs} ms
                        </span>
                      </div>
                      <div className="font-mono text-slate-700 break-all">{cp.url}</div>
                      {cp.title && <div className="text-slate-500">{cp.title}</div>}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  robots.txt &amp; sitemap.xml ({scrapeResult.sitemapUrls.length} URLs)
                </h3>
                {scrapeResult.robotsTxt?.found ? (
                  <pre className="p-3 bg-slate-50 border border-slate-200 rounded text-[11px] font-mono text-slate-800 max-h-44 overflow-y-auto whitespace-pre-wrap">
                    {scrapeResult.robotsTxt.rawPreview}
                  </pre>
                ) : (
                  <p className="text-xs text-slate-500">No robots.txt found at origin.</p>
                )}
                {scrapeResult.sitemapUrls.length > 0 && (
                  <ul className="border border-slate-200 rounded-md divide-y divide-slate-200 text-xs font-mono max-h-48 overflow-y-auto">
                    {scrapeResult.sitemapUrls.map((u) => (
                      <li key={u} className="px-3 py-1.5 text-slate-700 break-all">
                        {u}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
