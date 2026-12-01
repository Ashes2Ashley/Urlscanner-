import type {
  AttributionPlatform,
  DeepLinkMatch,
  ParamDiagnosticSeverity,
  ParamEntry,
  ParsedTrackingUrl,
  PayloadAnalysis,
} from '../types/inspector';

export interface TlsCertificateInfo {
  subjectCN?: string;
  issuer?: string;
  validFrom?: string;
  validTo?: string;
  subjectAltNames: string[];
  protocol?: string;
  authorized?: boolean;
}

export interface DnsRecordsResult {
  a: string[];
  aaaa: string[];
  cname: string[];
  ns: string[];
  mx: Array<{ exchange: string; priority: number }>;
  txt: string[];
}

export interface OriginInfrastructureInfo {
  provider: string;
  serverHeader?: string;
  poweredBy?: string;
  cacheStatus?: string;
  securityHeaders: Array<{ name: string; present: boolean; value?: string }>;
}

export interface OriginInspectResult {
  targetUrl: string;
  hostname: string;
  finalUrl: string;
  httpStatus: number;
  httpStatusText: string;
  httpError?: string;
  durationMs: number;
  dns: DnsRecordsResult;
  tls?: TlsCertificateInfo;
  tlsError?: string;
  infrastructure: OriginInfrastructureInfo;
  headers: Record<string, string>;
  inspectedAt: string;
}

export interface ScrapedLinkItem {
  url: string;
  text: string;
  kind: 'internal' | 'external' | 'endpoint' | 'scheme';
  rel?: string;
}

export interface ScrapedAssetItem {
  url: string;
  kind: 'script' | 'stylesheet' | 'image' | 'iframe';
  extra?: string;
}

export interface ScrapedFormItem {
  action: string;
  method: string;
  inputs: string[];
}

export interface ScrapedPageSummary {
  url: string;
  status: number;
  title?: string;
  linkCount: number;
  durationMs: number;
}

export interface ParsedHtmlIntelligence {
  title?: string;
  description?: string;
  canonical?: string;
  robotsMeta?: string;
  openGraph: Record<string, string>;
  twitterCard: Record<string, string>;
  metaTags: Array<{ name: string; content: string }>;
  headings: Array<{ level: 'h1' | 'h2' | 'h3'; text: string }>;
  links: ScrapedLinkItem[];
  assets: ScrapedAssetItem[];
  forms: ScrapedFormItem[];
  jsonLd: string[];
  wordCount: number;
}

export interface ScrapeResult {
  targetUrl: string;
  finalUrl: string;
  hostname: string;
  status: number;
  statusText: string;
  contentType: string;
  durationMs: number;
  page: ParsedHtmlIntelligence;
  robotsTxt?: {
    found: boolean;
    disallow: string[];
    allow: string[];
    sitemaps: string[];
    rawPreview?: string;
  };
  sitemapUrls: string[];
  crawledPages: ScrapedPageSummary[];
  scrapedAt: string;
}

export interface DomainPreset {
  id: string;
  domain: string;
  url: string;
  label: string;
}

export const USER_DOMAIN_PRESETS: DomainPreset[] = [
  { id: 'dom-runehall', domain: 'runehall.com', url: 'https://runehall.com', label: 'runehall.com' },
  { id: 'dom-rh420', domain: 'rh420.xyz', url: 'https://rh420.xyz', label: 'rh420.xyz' },
  { id: 'dom-thor', domain: 'thor.rh420.xyz', url: 'https://thor.rh420.xyz', label: 'thor.rh420.xyz' },
];

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getAttr(tag: string, attrName: string): string | undefined {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = tag.match(regex);
  return match ? (match[1] ?? match[2] ?? match[3] ?? '').trim() : undefined;
}

function getRootDomain(hostname: string): string {
  const parts = hostname.toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2) return hostname.toLowerCase();
  return parts.slice(-2).join('.');
}

function isApiOrDataLink(resolvedUrl: string): boolean {
  return /(\/api\/|\/v[1-9]\/|\.json(?:$|\?)|\.xml(?:$|\?)|graphql|\/rss|\/feed)/i.test(resolvedUrl);
}

export function parseScrapedHtml(html: string, baseUrl: string): ParsedHtmlIntelligence {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    base = new URL('https://example.com');
  }
  const baseRoot = getRootDomain(base.hostname);

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : undefined;

  let description: string | undefined;
  let robotsMeta: string | undefined;
  const openGraph: Record<string, string> = {};
  const twitterCard: Record<string, string> = {};
  const metaTags: Array<{ name: string; content: string }> = [];

  const metaRegex = /<meta\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = metaRegex.exec(html)) !== null) {
    const tag = match[0];
    const name = getAttr(tag, 'name') || getAttr(tag, 'property') || getAttr(tag, 'http-equiv');
    const content = getAttr(tag, 'content');
    if (!name || content === undefined) continue;
    const cleanContent = decodeHtmlEntities(content);
    const lower = name.toLowerCase();
    metaTags.push({ name, content: cleanContent });
    if (lower === 'description' && !description) description = cleanContent;
    if (lower === 'robots' && !robotsMeta) robotsMeta = cleanContent;
    if (lower.startsWith('og:')) openGraph[lower] = cleanContent;
    if (lower.startsWith('twitter:')) twitterCard[lower] = cleanContent;
  }

  let canonical: string | undefined;
  const assets: ScrapedAssetItem[] = [];
  const seenAssets = new Set<string>();

  const linkTagRegex = /<link\b[^>]*>/gi;
  while ((match = linkTagRegex.exec(html)) !== null) {
    const tag = match[0];
    const rel = (getAttr(tag, 'rel') || '').toLowerCase();
    const href = getAttr(tag, 'href');
    if (!href) continue;
    try {
      const abs = new URL(href, base).toString();
      if (rel === 'canonical' && !canonical) {
        canonical = abs;
      }
      if (rel.includes('stylesheet') && !seenAssets.has(`css:${abs}`)) {
        seenAssets.add(`css:${abs}`);
        assets.push({ url: abs, kind: 'stylesheet' });
      }
    } catch {
      // Ignore malformed href
    }
  }

  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  const jsonLd: string[] = [];
  while ((match = scriptRegex.exec(html)) !== null) {
    const attrs = match[1];
    const body = match[2].trim();
    const typeAttr = (getAttr(`<script ${attrs}>`, 'type') || '').toLowerCase();
    const src = getAttr(`<script ${attrs}>`, 'src');
    if (typeAttr.includes('ld+json') && body) {
      jsonLd.push(body.slice(0, 8000));
    }
    if (src) {
      try {
        const abs = new URL(src, base).toString();
        if (!seenAssets.has(`js:${abs}`)) {
          seenAssets.add(`js:${abs}`);
          assets.push({ url: abs, kind: 'script', extra: typeAttr || undefined });
        }
      } catch {
        // Ignore malformed src
      }
    }
  }

  const imgRegex = /<img\b[^>]*>/gi;
  while ((match = imgRegex.exec(html)) !== null) {
    const src = getAttr(match[0], 'src');
    if (!src) continue;
    try {
      const abs = new URL(src, base).toString();
      if (!seenAssets.has(`img:${abs}`)) {
        seenAssets.add(`img:${abs}`);
        assets.push({ url: abs, kind: 'image', extra: getAttr(match[0], 'alt') });
      }
    } catch {
      // Ignore malformed img src
    }
  }

  const iframeRegex = /<iframe\b[^>]*>/gi;
  while ((match = iframeRegex.exec(html)) !== null) {
    const src = getAttr(match[0], 'src');
    if (!src) continue;
    try {
      const abs = new URL(src, base).toString();
      if (!seenAssets.has(`iframe:${abs}`)) {
        seenAssets.add(`iframe:${abs}`);
        assets.push({ url: abs, kind: 'iframe' });
      }
    } catch {
      // Ignore malformed iframe src
    }
  }

  const headings: Array<{ level: 'h1' | 'h2' | 'h3'; text: string }> = [];
  const headingRegex = /<(h1|h2|h3)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  while ((match = headingRegex.exec(html)) !== null && headings.length < 60) {
    const level = match[1].toLowerCase() as 'h1' | 'h2' | 'h3';
    const text = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' '));
    if (text) headings.push({ level, text });
  }

  const links: ScrapedLinkItem[] = [];
  const seenLinks = new Set<string>();
  const anchorRegex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  while ((match = anchorRegex.exec(html)) !== null && links.length < 250) {
    const attrs = match[1];
    const innerText = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' '));
    const href = getAttr(`<a ${attrs}>`, 'href');
    const rel = getAttr(`<a ${attrs}>`, 'rel');
    if (!href || href.startsWith('#') || href.toLowerCase().startsWith('javascript:')) continue;

    if (/^[a-z][a-z0-9+.-]*:/i.test(href) && !/^https?:/i.test(href)) {
      if (!seenLinks.has(href)) {
        seenLinks.add(href);
        links.push({ url: href, text: innerText || href, kind: 'scheme', rel });
      }
      continue;
    }

    try {
      const resolved = new URL(href, base);
      const abs = resolved.toString();
      if (seenLinks.has(abs)) continue;
      seenLinks.add(abs);

      const linkRoot = getRootDomain(resolved.hostname);
      let kind: ScrapedLinkItem['kind'] =
        linkRoot === baseRoot ? 'internal' : 'external';
      if (isApiOrDataLink(abs)) {
        kind = 'endpoint';
      }

      links.push({
        url: abs,
        text: innerText || resolved.pathname || abs,
        kind,
        rel,
      });
    } catch {
      // Ignore malformed URLs
    }
  }

  const forms: ScrapedFormItem[] = [];
  const formRegex = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  while ((match = formRegex.exec(html)) !== null && forms.length < 20) {
    const attrs = match[1];
    const inner = match[2];
    const rawAction = getAttr(`<form ${attrs}>`, 'action') || base.toString();
    let action = rawAction;
    try {
      action = new URL(rawAction, base).toString();
    } catch {
      // Keep raw
    }
    const method = (getAttr(`<form ${attrs}>`, 'method') || 'GET').toUpperCase();
    const inputs: string[] = [];
    const inputRegex = /<(?:input|select|textarea)\b[^>]*>/gi;
    let inpMatch: RegExpExecArray | null;
    while ((inpMatch = inputRegex.exec(inner)) !== null) {
      const inputName = getAttr(inpMatch[0], 'name');
      if (inputName && !inputs.includes(inputName)) inputs.push(inputName);
    }
    forms.push({ action, method, inputs });
  }

  const bodyText = decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  );
  const wordCount = bodyText ? bodyText.split(/\s+/).filter(Boolean).length : 0;

  return {
    title,
    description,
    canonical,
    robotsMeta,
    openGraph,
    twitterCard,
    metaTags: metaTags.slice(0, 60),
    headings,
    links,
    assets,
    forms,
    jsonLd,
    wordCount,
  };
}

export function detectOriginInfrastructure(
  headers: Record<string, string>,
  cnameChain: string[],
  tlsIssuer?: string
): OriginInfrastructureInfo {
  const lowerHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    lowerHeaders[k.toLowerCase()] = v;
  }

  const serverHeader = lowerHeaders['server'];
  const poweredBy = lowerHeaders['x-powered-by'];
  const cacheStatus =
    lowerHeaders['cf-cache-status'] ||
    lowerHeaders['x-cache'] ||
    lowerHeaders['x-vercel-cache'] ||
    lowerHeaders['age'];

  const cnameJoined = cnameChain.join(' ').toLowerCase();
  const serverLower = (serverHeader || '').toLowerCase();
  const issuerLower = (tlsIssuer || '').toLowerCase();

  let provider = 'Direct / Origin Server';
  if (lowerHeaders['cf-ray'] || serverLower.includes('cloudflare') || cnameJoined.includes('cloudflare')) {
    provider = 'Cloudflare Edge / Proxy';
  } else if (lowerHeaders['x-vercel-id'] || serverLower.includes('vercel') || cnameJoined.includes('vercel')) {
    provider = 'Vercel Edge Network';
  } else if (lowerHeaders['x-amz-cf-id'] || serverLower.includes('cloudfront') || cnameJoined.includes('cloudfront.net')) {
    provider = 'AWS CloudFront';
  } else if (lowerHeaders['x-nf-request-id'] || serverLower.includes('netlify') || cnameJoined.includes('netlify')) {
    provider = 'Netlify Edge';
  } else if (lowerHeaders['x-served-by'] || serverLower.includes('fastly') || cnameJoined.includes('fastly')) {
    provider = 'Fastly CDN';
  } else if (serverLower.includes('gws') || serverLower.includes('google frontend') || issuerLower.includes('google trust')) {
    provider = 'Google Cloud / GFE';
  } else if (serverLower.includes('nginx')) {
    provider = 'Nginx Origin / Reverse Proxy';
  } else if (serverLower.includes('apache')) {
    provider = 'Apache HTTP Server';
  } else if (serverHeader) {
    provider = serverHeader;
  }

  const securityHeaderNames = [
    'strict-transport-security',
    'content-security-policy',
    'x-frame-options',
    'x-content-type-options',
    'referrer-policy',
  ];

  const securityHeaders = securityHeaderNames.map((name) => ({
    name,
    present: Boolean(lowerHeaders[name]),
    value: lowerHeaders[name],
  }));

  return {
    provider,
    serverHeader,
    poweredBy,
    cacheStatus,
    securityHeaders,
  };
}

export function parseRobotsTxt(text: string): {
  disallow: string[];
  allow: string[];
  sitemaps: string[];
} {
  const disallow: string[] = [];
  const allow: string[] = [];
  const sitemaps: string[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const directive = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (!val) continue;

    if (directive === 'disallow' && !disallow.includes(val)) disallow.push(val);
    if (directive === 'allow' && !allow.includes(val)) allow.push(val);
    if (directive === 'sitemap' && !sitemaps.includes(val)) sitemaps.push(val);
  }

  return { disallow, allow, sitemaps };
}

export function parseSitemapXml(xml: string, limit = 100): string[] {
  const urls: string[] = [];
  const locRegex = /<loc[^>]*>([\s\S]*?)<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = locRegex.exec(xml)) !== null && urls.length < limit) {
    const loc = decodeHtmlEntities(match[1]);
    if (loc && !urls.includes(loc)) {
      urls.push(loc);
    }
  }
  return urls;
}

export type { AttributionPlatform, DeepLinkMatch, ParamDiagnosticSeverity, ParamEntry, ParsedTrackingUrl, PayloadAnalysis };
