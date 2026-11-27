import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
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

async function startServer() {
  const app = express();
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

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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
  app.listen(port, '0.0.0.0', () => {
    console.log(`ClickTrace server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
