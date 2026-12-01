import dns from 'dns/promises';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import tls from 'tls';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  detectOriginInfrastructure,
  parseRobotsTxt,
  parseScrapedHtml,
  parseSitemapXml,
  type DnsRecordsResult,
  type OriginInspectResult,
  type ScrapedPageSummary,
  type ScrapeResult,
  type TlsCertificateInfo,
} from './src/utils/scraperParser.ts';
import { analyzeResponsePayload, validateExternalTargetUrl } from './src/utils/urlAnalyzer.ts';
import type { InspectResult, TraceHop } from './src/types/inspector.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_HOPS = 10;
const REQUEST_TIMEOUT_MS = 8000;
const MAX_BODY_CHARS = 65536;

const HTTP_REASON_PHRASES: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  204: 'No Content',
  301: 'Moved Permanently',
  302: 'Found',
  303: 'See Other',
  307: 'Temporary Redirect',
  308: 'Permanent Redirect',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
};

function formatStatusText(status: number, rawText: string): string {
  const cleaned = rawText.trim();
  if (cleaned && cleaned !== String(status)) return cleaned;
  return HTTP_REASON_PHRASES[status] ?? 'Response';
}

async function traceUrlWithRedirects(
  startUrl: string,
  customUserAgent?: string,
  userAgentLabel?: string
): Promise<InspectResult> {
  const hops: TraceHop[] = [];
  let currentUrl = startUrl;
  let finalBody = '';
  let finalContentType = '';
  let finalStatus = 0;
  let finalStatusText = '';
  const totalStart = Date.now();
  const effectiveUserAgent =
    customUserAgent && customUserAgent.trim().length > 0
      ? customUserAgent.trim().slice(0, 500)
      : 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

  for (let step = 1; step <= MAX_HOPS; step++) {
    const check = validateExternalTargetUrl(currentUrl);
    if (!check.ok) {
      throw new Error(check.reason);
    }

    const hopStart = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': effectiveUserAgent,
          Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    const durationMs = Date.now() - hopStart;
    const headersObj: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headersObj[key] = value;
    });

    const locationHeader = response.headers.get('location') ?? undefined;
    const contentType = response.headers.get('content-type') ?? '';
    const resolvedStatusText = formatStatusText(response.status, response.statusText || '');

    hops.push({
      step,
      url: currentUrl,
      status: response.status,
      statusText: resolvedStatusText,
      durationMs,
      location: locationHeader,
      contentType: contentType || undefined,
      headers: headersObj,
    });

    finalStatus = response.status;
    finalStatusText = resolvedStatusText;
    finalContentType = contentType;

    if (response.status >= 300 && response.status < 400 && locationHeader) {
      try {
        const nextResolved = new URL(locationHeader, currentUrl);
        if (nextResolved.protocol !== 'http:' && nextResolved.protocol !== 'https:') {
          // Custom deep-link redirect target (e.g., market:// or tnkscheme://)
          finalBody = `Redirected to custom URI scheme: ${nextResolved.toString()}`;
          currentUrl = nextResolved.toString();
          break;
        }
        currentUrl = nextResolved.toString();
        continue;
      } catch {
        break;
      }
    }

    const text = await response.text();
    finalBody = text.slice(0, MAX_BODY_CHARS);
    break;
  }

  const totalDurationMs = Date.now() - totalStart;
  const analysis = analyzeResponsePayload(finalBody, finalStatus, currentUrl, finalContentType);

  return {
    requestedUrl: startUrl,
    finalUrl: currentUrl,
    totalDurationMs,
    hopCount: hops.length,
    finalStatus,
    finalStatusText,
    hops,
    bodyPreview: finalBody,
    contentType: finalContentType,
    analysis,
    inspectedAt: new Date().toISOString(),
    source: 'live',
    userAgentLabel: userAgentLabel || undefined,
  };
}

async function resolveDnsRecords(hostname: string): Promise<DnsRecordsResult> {
  const safe = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch {
      return fallback;
    }
  };

  const [a, aaaa, cname, ns, mx, txtChunks] = await Promise.all([
    safe(() => dns.resolve4(hostname), [] as string[]),
    safe(() => dns.resolve6(hostname), [] as string[]),
    safe(() => dns.resolveCname(hostname), [] as string[]),
    safe(() => dns.resolveNs(hostname), [] as string[]),
    safe(() => dns.resolveMx(hostname), [] as Array<{ exchange: string; priority: number }>),
    safe(() => dns.resolveTxt(hostname), [] as string[][]),
  ]);

  return {
    a,
    aaaa,
    cname,
    ns,
    mx,
    txt: txtChunks.map((chunks) => chunks.join('')).slice(0, 12),
  };
}

async function inspectTlsCertificate(hostname: string): Promise<{ tls?: TlsCertificateInfo; error?: string }> {
  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: hostname,
        port: 443,
        servername: hostname,
        rejectUnauthorized: false,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate(false);
          const protocol = socket.getProtocol() ?? undefined;
          const authorized = socket.authorized;
          socket.end();

          if (!cert || !cert.subject) {
            resolve({ error: 'No peer certificate presented.' });
            return;
          }

          const sanRaw = typeof cert.subjectaltname === 'string' ? cert.subjectaltname : '';
          const subjectAltNames = sanRaw
            .split(',')
            .map((entry) => entry.trim().replace(/^DNS:/i, ''))
            .filter(Boolean)
            .slice(0, 20);

          const issuerName =
            (cert.issuer?.O as string | undefined) ||
            (cert.issuer?.CN as string | undefined) ||
            undefined;

          resolve({
            tls: {
              subjectCN: cert.subject?.CN as string | undefined,
              issuer: issuerName,
              validFrom: cert.valid_from,
              validTo: cert.valid_to,
              subjectAltNames,
              protocol,
              authorized,
            },
          });
        } catch (err) {
          socket.destroy();
          resolve({ error: err instanceof Error ? err.message : 'TLS inspection failed.' });
        }
      }
    );

    socket.setTimeout(5000, () => {
      socket.destroy();
      resolve({ error: 'TLS handshake timed out after 5000 ms.' });
    });

    socket.on('error', (err) => {
      socket.destroy();
      resolve({ error: err.message });
    });
  });
}

async function runOriginInspection(rawTargetUrl: string): Promise<OriginInspectResult> {
  const check = validateExternalTargetUrl(rawTargetUrl);
  if (!check.ok) throw new Error(check.reason);
  const url = check.url;

  const start = Date.now();
  const [dnsRecords, tlsOutcome] = await Promise.all([
    resolveDnsRecords(url.hostname),
    url.protocol === 'https:'
      ? inspectTlsCertificate(url.hostname)
      : Promise.resolve({ tls: undefined, error: 'Target uses HTTP (no TLS).' }),
  ]);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  let httpStatus = 0;
  let httpStatusText = 'Unreachable';
  let httpError: string | undefined;
  let finalUrl = url.toString();
  const headersObj: Record<string, string> = {};

  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; ClickTraceOriginInspector/1.0; +https://localhost)',
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      },
    });
    httpStatus = res.status;
    httpStatusText = formatStatusText(res.status, res.statusText || '');
    finalUrl = res.url || url.toString();
    res.headers.forEach((v, k) => {
      headersObj[k] = v;
    });
    // Drain body cleanly without keeping large payloads in memory
    await res.arrayBuffer().catch(() => {});
  } catch (err) {
    httpError = err instanceof Error ? err.message : 'HTTP probe failed or timed out.';
  } finally {
    clearTimeout(timer);
  }

  const infrastructure = detectOriginInfrastructure(
    headersObj,
    dnsRecords.cname,
    tlsOutcome.tls?.issuer
  );

  return {
    targetUrl: url.toString(),
    hostname: url.hostname,
    finalUrl,
    httpStatus,
    httpStatusText,
    httpError,
    durationMs: Date.now() - start,
    dns: dnsRecords,
    tls: tlsOutcome.tls,
    tlsError: tlsOutcome.error,
    infrastructure,
    headers: headersObj,
    inspectedAt: new Date().toISOString(),
  };
}

async function fetchBoundedText(targetUrl: string, timeoutMs = 6000, maxBytes = 512000) {
  const check = validateExternalTargetUrl(targetUrl);
  if (!check.ok) throw new Error(check.reason);

  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(check.url.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.7',
      },
    });
    const text = (await res.text()).slice(0, maxBytes);
    return {
      status: res.status,
      statusText: formatStatusText(res.status, res.statusText || ''),
      finalUrl: res.url || check.url.toString(),
      contentType: res.headers.get('content-type') || '',
      durationMs: Date.now() - start,
      text,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runAutomatedScrape(rawTargetUrl: string, maxCrawlPages = 3): Promise<ScrapeResult> {
  const check = validateExternalTargetUrl(rawTargetUrl);
  if (!check.ok) throw new Error(check.reason);

  const boundedCrawl = Math.max(0, Math.min(5, Number(maxCrawlPages) || 0));
  const main = await fetchBoundedText(check.url.toString(), REQUEST_TIMEOUT_MS, 512000);
  const finalParsed = new URL(main.finalUrl);
  const page = parseScrapedHtml(main.text, main.finalUrl);

  const origin = finalParsed.origin;
  const [robotsOutcome, sitemapOutcome] = await Promise.allSettled([
    fetchBoundedText(`${origin}/robots.txt`, 4000, 65536),
    fetchBoundedText(`${origin}/sitemap.xml`, 4000, 131072),
  ]);

  let robotsTxt: ScrapeResult['robotsTxt'] = {
    found: false,
    disallow: [],
    allow: [],
    sitemaps: [],
  };
  if (robotsOutcome.status === 'fulfilled' && robotsOutcome.value.status < 400) {
    const parsedRobots = parseRobotsTxt(robotsOutcome.value.text);
    robotsTxt = {
      found: true,
      ...parsedRobots,
      rawPreview: robotsOutcome.value.text.slice(0, 2000),
    };
  }

  let sitemapUrls: string[] = [];
  if (sitemapOutcome.status === 'fulfilled' && sitemapOutcome.value.status < 400) {
    sitemapUrls = parseSitemapXml(sitemapOutcome.value.text, 100);
  } else if (robotsTxt.sitemaps.length > 0) {
    try {
      const firstSitemap = await fetchBoundedText(robotsTxt.sitemaps[0], 4000, 131072);
      if (firstSitemap.status < 400) {
        sitemapUrls = parseSitemapXml(firstSitemap.text, 100);
      }
    } catch {
      // Ignore unreachable secondary sitemap
    }
  }

  const crawledPages: ScrapedPageSummary[] = [
    {
      url: main.finalUrl,
      status: main.status,
      title: page.title,
      linkCount: page.links.length,
      durationMs: main.durationMs,
    },
  ];

  if (boundedCrawl > 0) {
    const candidateLinks = page.links
      .filter((l) => l.kind === 'internal' && l.url !== main.finalUrl)
      .map((l) => l.url)
      .slice(0, boundedCrawl);

    for (const nextUrl of candidateLinks) {
      try {
        const sub = await fetchBoundedText(nextUrl, 5000, 262144);
        const subParsed = parseScrapedHtml(sub.text, sub.finalUrl);
        crawledPages.push({
          url: sub.finalUrl,
          status: sub.status,
          title: subParsed.title,
          linkCount: subParsed.links.length,
          durationMs: sub.durationMs,
        });
      } catch {
        // Skip failed secondary page
      }
    }
  }

  return {
    targetUrl: check.url.toString(),
    finalUrl: main.finalUrl,
    hostname: finalParsed.hostname,
    status: main.status,
    statusText: main.statusText,
    contentType: main.contentType,
    durationMs: main.durationMs,
    page,
    robotsTxt,
    sitemapUrls,
    crawledPages,
    scrapedAt: new Date().toISOString(),
  };
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'clicktrace-inspector' });
  });

  app.post('/api/inspect', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const rawUa = typeof req.body?.userAgent === 'string' ? req.body.userAgent : undefined;
    const rawUaLabel =
      typeof req.body?.userAgentLabel === 'string' ? req.body.userAgentLabel.slice(0, 80) : undefined;
    const check = validateExternalTargetUrl(rawUrl);
    if (!check.ok) {
      res.status(400).json({ error: check.reason });
      return;
    }

    try {
      const result = await traceUrlWithRedirects(check.url.toString(), rawUa, rawUaLabel);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to reach remote tracking endpoint.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/origin', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const normalized = /^https?:\/\//i.test(rawUrl.trim())
      ? rawUrl.trim()
      : `https://${rawUrl.trim()}`;
    const check = validateExternalTargetUrl(normalized);
    if (!check.ok) {
      res.status(400).json({ error: check.reason });
      return;
    }

    try {
      const originReport = await runOriginInspection(check.url.toString());
      res.json(originReport);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Origin inspection failed.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/scrape', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const maxCrawlPages =
      typeof req.body?.maxCrawlPages === 'number' ? req.body.maxCrawlPages : 3;
    const normalized = /^https?:\/\//i.test(rawUrl.trim())
      ? rawUrl.trim()
      : `https://${rawUrl.trim()}`;
    const check = validateExternalTargetUrl(normalized);
    if (!check.ok) {
      res.status(400).json({ error: check.reason });
      return;
    }

    try {
      const scrapeReport = await runAutomatedScrape(check.url.toString(), maxCrawlPages);
      res.json(scrapeReport);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Automated scrape failed.';
      res.status(502).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`ClickTrace server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
