import type {
  AttributionPlatform,
  DeepLinkMatch,
  ParamDiagnosticSeverity,
  ParamEntry,
  ParsedTrackingUrl,
  PayloadAnalysis,
} from '../types/inspector';

interface ParamDictionarySpec {
  label: string;
  description: string;
  category: ParamEntry['category'];
  warnIfEmpty?: boolean;
  validate?: (value: string) => { severity: ParamDiagnosticSeverity; message?: string; subTokens?: Array<{ label: string; value: string }> };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PARAM_DICTIONARY: Record<string, ParamDictionarySpec> = {
  pid: {
    label: 'Partner / Placement ID',
    description: 'Unique campaign placement or partner UUID assigned by the ad network.',
    category: 'Campaign',
    warnIfEmpty: true,
    validate: (value) => {
      if (!value.trim()) {
        return { severity: 'warning', message: 'Empty placement ID prevents campaign matching.' };
      }
      if (UUID_REGEX.test(value.trim())) {
        return { severity: 'nominal', message: 'Valid UUIDv4-style placement identifier.' };
      }
      return { severity: 'nominal' };
    },
  },
  md_user_nm: {
    label: 'Media User Identifier',
    description: 'Publisher-side user hash or token used to credit offerwall rewards.',
    category: 'Identity',
    warnIfEmpty: true,
    validate: (value) => {
      if (!value.trim()) {
        return { severity: 'warning', message: 'Missing user identifier; reward postbacks cannot credit user.' };
      }
      const underscoreIdx = value.indexOf('_');
      if (underscoreIdx > 0 && underscoreIdx < 12) {
        const prefix = value.slice(0, underscoreIdx);
        const token = value.slice(underscoreIdx + 1);
        return {
          severity: 'nominal',
          subTokens: [
            { label: 'Media Prefix', value: prefix },
            { label: 'User Hash', value: token },
          ],
        };
      }
      return { severity: 'nominal' };
    },
  },
  adid: {
    label: 'Advertising ID (GAID / IDFA)',
    description: 'Mobile device advertising identifier for deterministic install attribution.',
    category: 'Identity',
    warnIfEmpty: true,
    validate: (value) => {
      if (!value.trim()) {
        return {
          severity: 'warning',
          message: 'Empty ADID; attribution relies on probabilistic click-ID or user token.',
        };
      }
      if (UUID_REGEX.test(value.trim())) {
        return { severity: 'nominal', message: 'Valid device advertising UUID.' };
      }
      return { severity: 'warning', message: 'ADID does not match standard 36-char UUID format.' };
    },
  },
  app_id: {
    label: 'Target Application ID',
    description: 'Numeric or bundle identifier of the promoted app campaign.',
    category: 'Campaign',
    warnIfEmpty: true,
    validate: (value) => {
      if (!value.trim()) {
        return { severity: 'warning', message: 'Missing app_id target.' };
      }
      if (/^\d+$/.test(value.trim())) {
        return { severity: 'nominal', message: 'Numeric TNK / store campaign ID.' };
      }
      return { severity: 'nominal' };
    },
  },
  pub_sub_id: {
    label: 'Publisher Sub-Placement',
    description: 'Granular publisher & ad-slot compound identifier for reporting breakdowns.',
    category: 'Publisher',
    validate: (value) => {
      if (!value.trim()) {
        return { severity: 'warning', message: 'Empty sub-publisher slot.' };
      }
      if (value.includes('_')) {
        const [pubId, ...rest] = value.split('_');
        return {
          severity: 'nominal',
          subTokens: [
            { label: 'Publisher ID', value: pubId },
            { label: 'Placement Code', value: rest.join('_') },
          ],
        };
      }
      return { severity: 'nominal' };
    },
  },
  utm_source: {
    label: 'Campaign Source',
    description: 'Identifies the advertiser, site, or publication sending traffic.',
    category: 'Attribution',
    warnIfEmpty: true,
  },
  utm_medium: {
    label: 'Campaign Medium',
    description: 'Advertising or marketing medium (e.g., cpc, banner, email).',
    category: 'Attribution',
    warnIfEmpty: true,
  },
  utm_campaign: {
    label: 'Campaign Name',
    description: 'Specific product promotion or strategic campaign identifier.',
    category: 'Campaign',
    warnIfEmpty: true,
  },
  utm_content: {
    label: 'Ad Content Variant',
    description: 'Differentiates A/B creatives or links pointing to the same URL.',
    category: 'Campaign',
  },
  af_dp: {
    label: 'AppsFlyer Deep Link',
    description: 'URI scheme opened when the app is already installed.',
    category: 'Attribution',
  },
  af_click_lookback: {
    label: 'Click Lookback Window',
    description: 'Maximum attribution window between click and install.',
    category: 'Attribution',
  },
  c: {
    label: 'Campaign Identifier',
    description: 'Short campaign name token used by AppsFlyer / Adjust.',
    category: 'Campaign',
  },
  click_id: {
    label: 'Click Transaction ID',
    description: 'Unique click token echoed back in S2S conversion postbacks.',
    category: 'Attribution',
    warnIfEmpty: true,
  },
  idfa: {
    label: 'iOS IDFA',
    description: 'Apple Identifier for Advertisers.',
    category: 'Identity',
  },
  gps_adid: {
    label: 'Google Advertising ID',
    description: 'Android GAID device identifier.',
    category: 'Identity',
  },
};

export function detectPlatform(url: URL): AttributionPlatform {
  const host = url.hostname.toLowerCase();
  const keys = Array.from(url.searchParams.keys()).map((k) => k.toLowerCase());

  if (host.includes('tnkfactory.com') || (keys.includes('md_user_nm') && keys.includes('pub_sub_id'))) {
    return 'TNK Factory';
  }
  if (host.includes('onelink.me') || host.includes('appsflyer.com') || keys.some((k) => k.startsWith('af_'))) {
    return 'AppsFlyer';
  }
  if (host.includes('adj.st') || host.includes('adjust.com') || keys.includes('gps_adid')) {
    return 'Adjust';
  }
  if (host.includes('app.link') || host.includes('branch.io')) {
    return 'Branch';
  }
  if (keys.some((k) => k.startsWith('utm_'))) {
    return 'UTM / Analytics';
  }
  return 'HTTP Endpoint';
}

export function parseTrackingUrl(rawUrl: string): ParsedTrackingUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      error: 'Enter an HTTP or HTTPS tracking URL to inspect.',
      normalizedUrl: '',
      protocol: '',
      host: '',
      pathname: '',
      baseUrl: '',
      hash: '',
      platform: 'HTTP Endpoint',
      params: [],
      warningsCount: 0,
      emptyParamsCount: 0,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Invalid URL syntax. Include the full protocol (https://...).',
      normalizedUrl: trimmed,
      protocol: '',
      host: '',
      pathname: '',
      baseUrl: '',
      hash: '',
      platform: 'HTTP Endpoint',
      params: [],
      warningsCount: 0,
      emptyParamsCount: 0,
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: `Unsupported protocol "${parsed.protocol}". Only http: and https: are supported.`,
      normalizedUrl: parsed.toString(),
      protocol: parsed.protocol,
      host: parsed.host,
      pathname: parsed.pathname,
      baseUrl: `${parsed.origin}${parsed.pathname}`,
      hash: parsed.hash,
      platform: 'HTTP Endpoint',
      params: [],
      warningsCount: 0,
      emptyParamsCount: 0,
    };
  }

  const platform = detectPlatform(parsed);
  const params: ParamEntry[] = [];
  let index = 0;

  parsed.searchParams.forEach((value, key) => {
    const spec = PARAM_DICTIONARY[key.toLowerCase()];
    let severity: ParamDiagnosticSeverity = 'nominal';
    let diagnosticMessage: string | undefined;
    let subTokens: Array<{ label: string; value: string }> | undefined;

    if (spec?.validate) {
      const result = spec.validate(value);
      severity = result.severity;
      diagnosticMessage = result.message;
      subTokens = result.subTokens;
    } else if (spec?.warnIfEmpty && !value.trim()) {
      severity = 'warning';
      diagnosticMessage = `Empty "${key}" parameter may reduce attribution accuracy.`;
    } else if (!value.trim()) {
      severity = 'warning';
      diagnosticMessage = 'Parameter is present with an empty string value.';
    }

    params.push({
      id: `param-${index++}-${key}`,
      key,
      value,
      enabled: true,
      label: spec?.label ?? 'Custom Query Parameter',
      description: spec?.description ?? 'Unmapped query parameter passed through to destination.',
      category: spec?.category ?? 'Custom',
      severity,
      diagnosticMessage,
      subTokens,
    });
  });

  const warningsCount = params.filter((p) => p.severity !== 'nominal').length;
  const emptyParamsCount = params.filter((p) => p.value === '').length;

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    protocol: parsed.protocol,
    host: parsed.host,
    pathname: parsed.pathname,
    baseUrl: `${parsed.origin}${parsed.pathname}`,
    hash: parsed.hash,
    platform,
    params,
    warningsCount,
    emptyParamsCount,
  };
}

export function rebuildTrackingUrl(baseUrl: string, params: ParamEntry[], hash = ''): string {
  if (!baseUrl) return '';
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return baseUrl;
  }

  url.search = '';
  for (const param of params) {
    if (!param.enabled || !param.key.trim()) continue;
    url.searchParams.append(param.key.trim(), param.value);
  }
  if (hash) {
    url.hash = hash.startsWith('#') ? hash : `#${hash}`;
  }
  return url.toString();
}

export function validateExternalTargetUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Malformed URL. Provide a valid https:// or http:// URL.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only HTTP and HTTPS targets can be probed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^169\.254\./.test(host)
  ) {
    return { ok: false, reason: 'Localhost and private network targets are blocked for security.' };
  }

  return { ok: true, url: parsed };
}

function stripTags(input: string): string {
  return input
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function analyzeResponsePayload(
  body: string,
  status: number,
  finalUrl: string,
  contentType = ''
): PayloadAnalysis {
  const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? titleMatch[1].trim() : undefined;

  const deepLinks: DeepLinkMatch[] = [];
  const seenUris = new Set<string>();
  const schemeRegex = /\b([a-z][a-z0-9+.-]{1,24}:\/\/[^\s"'<>`]+)/gi;
  let match: RegExpExecArray | null;

  while ((match = schemeRegex.exec(body)) !== null) {
    const uri = match[1].replace(/[);,]+$/, '');
    const scheme = uri.split('://')[0].toLowerCase();
    if (scheme === 'http' || scheme === 'https') continue;
    if (seenUris.has(uri)) continue;
    seenUris.add(uri);
    const start = Math.max(0, match.index - 24);
    const end = Math.min(body.length, match.index + uri.length + 24);
    deepLinks.push({
      scheme,
      uri,
      context: body.slice(start, end).replace(/\s+/g, ' ').trim(),
    });
  }

  const imageAssets: string[] = [];
  const imgRegex = /<img[^>]+src=["']([^"']+)["']/gi;
  while ((match = imgRegex.exec(body)) !== null) {
    if (!imageAssets.includes(match[1])) {
      imageAssets.push(match[1]);
    }
  }

  const externalLinks: string[] = [];
  const hrefRegex = /href=["'](https?:\/\/[^"']+)["']/gi;
  while ((match = hrefRegex.exec(body)) !== null) {
    if (!externalLinks.includes(match[1])) {
      externalLinks.push(match[1]);
    }
  }

  // Extract readable text blocks from paragraphs/headings
  const extractedMessages: string[] = [];
  const pRegex = /<(?:p|h1|h2|h3|a)[^>]*>([\s\S]*?)<\/(?:p|h1|h2|h3|a)>/gi;
  while ((match = pRegex.exec(body)) !== null) {
    const cleaned = stripTags(match[1]);
    if (cleaned && !extractedMessages.includes(cleaned)) {
      extractedMessages.push(cleaned);
    }
  }

  const lowerBody = body.toLowerCase();
  const isKoreanEnded =
    body.includes('현재 종료된 캠페인') ||
    body.includes('종료된 캠페인') ||
    lowerBody.includes('no such page') ||
    lowerBody.includes('campaign has ended') ||
    lowerBody.includes('expired campaign');

  if (status >= 300 && status < 400) {
    return {
      campaignStatus: 'redirect',
      statusTitle: `HTTP ${status} Redirect Response`,
      statusDetail: `Endpoint issued a redirect response from ${finalUrl}.`,
      pageTitle,
      extractedMessages,
      deepLinks,
      imageAssets,
      externalLinks,
    };
  }

  if (isKoreanEnded) {
    return {
      campaignStatus: 'ended',
      statusTitle: 'Campaign Ended / Inactive Offer',
      statusDetail:
        'The ad network returned an HTTP 200 fallback notice stating that this campaign has ended ("현재 종료된 캠페인입니다 / No such page") instead of redirecting to an app store.',
      pageTitle,
      extractedMessages,
      deepLinks,
      imageAssets,
      externalLinks,
    };
  }

  if (status >= 400) {
    return {
      campaignStatus: 'unknown',
      statusTitle: `HTTP ${status} Error Response`,
      statusDetail: `Target server returned status ${status} for ${finalUrl}.`,
      pageTitle,
      extractedMessages,
      deepLinks,
      imageAssets,
      externalLinks,
    };
  }

  if (contentType.includes('application/json') || body.trim().startsWith('{')) {
    return {
      campaignStatus: 'active',
      statusTitle: 'JSON Attribution Response',
      statusDetail: 'Endpoint returned structured JSON telemetry with HTTP 200.',
      pageTitle,
      extractedMessages,
      deepLinks,
      imageAssets,
      externalLinks,
    };
  }

  return {
    campaignStatus: 'active',
    statusTitle: 'HTTP 200 Landing Response',
    statusDetail: `Endpoint responded with ${extractedMessages.length || 'HTML'} payload elements and ${deepLinks.length} custom app scheme URI(s).`,
    pageTitle,
    extractedMessages,
    deepLinks,
    imageAssets,
    externalLinks,
  };
}
