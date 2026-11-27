import type {
  AuditCheck,
  AuditReport,
  AutoFixId,
  BatchInspectRow,
  InspectResult,
  ParsedTrackingUrl,
  UrlDiffItem,
  UserAgentProfile,
} from '../types/inspector';
import { parseTrackingUrl } from './urlAnalyzer';

export const USER_AGENT_PROFILES: UserAgentProfile[] = [
  {
    id: 'android-chrome',
    label: 'Android 14 · Chrome Mobile',
    deviceType: 'Android',
    headerValue:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  },
  {
    id: 'ios-safari',
    label: 'iOS 18 · Mobile Safari',
    deviceType: 'iOS',
    headerValue:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  },
  {
    id: 'kakaotalk-webview',
    label: 'KakaoTalk In-App WebView (KR)',
    deviceType: 'Android WebView',
    headerValue:
      'Mozilla/5.0 (Linux; Android 14; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36 KAKAOTALK 11.0.0',
  },
  {
    id: 'desktop-chrome',
    label: 'macOS · Desktop Chrome',
    deviceType: 'Desktop',
    headerValue:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  },
  {
    id: 'bot-crawler',
    label: 'Link Preview / Crawler Bot',
    deviceType: 'Crawler',
    headerValue: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?\d[\d\s\-()]{7,15}\d$/;
const MACRO_PATTERN = /(\{[a-z0-9_.-]+\}|\{\{[a-z0-9_.-]+\}\}|\[[A-Z0-9_]+\]|__[A-Z0-9_]+__|\$\{[A-Z0-9_]+\})/g;

export function detectMacros(rawUrl: string): string[] {
  const matches = rawUrl.match(MACRO_PATTERN);
  if (!matches) return [];
  return Array.from(new Set(matches));
}

export function runUrlAudit(
  parsed: ParsedTrackingUrl,
  inspectResult: InspectResult | null
): AuditReport {
  const checks: AuditCheck[] = [];

  if (!parsed.valid) {
    return {
      checks: [
        {
          id: 'syntax-valid',
          category: 'Protocol & Security',
          title: 'Valid Tracking URL Syntax',
          status: 'fail',
          detail: parsed.error || 'URL could not be parsed.',
        },
      ],
      passed: 0,
      warnings: 0,
      failed: 1,
    };
  }

  // 1. HTTPS enforcement
  checks.push(
    parsed.protocol === 'https:'
      ? {
          id: 'https-transport',
          category: 'Protocol & Security',
          title: 'Encrypted HTTPS Transport',
          status: 'pass',
          detail: 'Endpoint uses HTTPS to protect click identifiers in transit.',
        }
      : {
          id: 'https-transport',
          category: 'Protocol & Security',
          title: 'Insecure HTTP Transport',
          status: 'fail',
          detail: 'Tracking link uses unencrypted http:// and may be blocked by iOS ATS or mobile WebViews.',
          fixId: 'upgrade_https',
          fixLabel: 'Upgrade to HTTPS',
        }
  );

  // 2. URL length budget
  const len = parsed.normalizedUrl.length;
  checks.push(
    len <= 2048
      ? {
          id: 'url-length',
          category: 'Protocol & Security',
          title: 'URL Length Within 2,048-Char Budget',
          status: 'pass',
          detail: `Current length is ${len} characters (safe for mobile SDKs and proxies).`,
        }
      : {
          id: 'url-length',
          category: 'Protocol & Security',
          title: 'Excessive URL Length',
          status: 'warn',
          detail: `URL is ${len} characters; lengths above 2,048 risk truncation in older WebViews.`,
        }
  );

  // 3. Duplicate query keys
  const keyCounts = new Map<string, number>();
  for (const p of parsed.params) {
    keyCounts.set(p.key, (keyCounts.get(p.key) ?? 0) + 1);
  }
  const dupKeys = Array.from(keyCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([k]) => k);
  checks.push(
    dupKeys.length === 0
      ? {
          id: 'duplicate-keys',
          category: 'Protocol & Security',
          title: 'Unique Query Parameter Keys',
          status: 'pass',
          detail: 'No duplicate parameter keys detected.',
        }
      : {
          id: 'duplicate-keys',
          category: 'Protocol & Security',
          title: 'Duplicate Query Keys Found',
          status: 'warn',
          detail: `Repeated key(s): ${dupKeys.join(', ')}. Downstream servers may keep only the first or last value.`,
        }
  );

  // 4. PII leakage check (email / phone)
  const piiKeys = parsed.params
    .filter((p) => EMAIL_PATTERN.test(p.value.trim()) || PHONE_PATTERN.test(p.value.trim()))
    .map((p) => p.key);
  checks.push(
    piiKeys.length === 0
      ? {
          id: 'pii-leakage',
          category: 'Identity & Privacy',
          title: 'No Unhashed Email / Phone PII in Query',
          status: 'pass',
          detail: 'No raw email addresses or phone numbers found in parameter values.',
        }
      : {
          id: 'pii-leakage',
          category: 'Identity & Privacy',
          title: 'Potential Unhashed PII Detected',
          status: 'fail',
          detail: `Parameter(s) ${piiKeys.join(', ')} appear to contain raw email or phone PII.`,
          fixId: 'strip_pii_params',
          fixLabel: 'Strip PII Params',
        }
  );

  // 5. Empty parameter hygiene
  checks.push(
    parsed.emptyParamsCount === 0
      ? {
          id: 'empty-params',
          category: 'Identity & Privacy',
          title: 'Zero Empty Query Parameters',
          status: 'pass',
          detail: 'All query parameters carry non-empty values.',
        }
      : {
          id: 'empty-params',
          category: 'Identity & Privacy',
          title: `${parsed.emptyParamsCount} Empty Parameter Value(s)`,
          status: 'warn',
          detail: `Empty parameters (${parsed.params
            .filter((p) => p.value === '')
            .map((p) => p.key)
            .join(', ')}) may indicate unpopulated SDK fields like ADID.`,
          fixId: 'strip_empty_params',
          fixLabel: 'Remove Empty Params',
        }
  );

  // 6. TNK / ADID deterministic attribution check
  const adidParam = parsed.params.find((p) =>
    ['adid', 'gps_adid', 'idfa', 'aifa'].includes(p.key.toLowerCase())
  );
  if (adidParam) {
    checks.push(
      adidParam.value.trim()
        ? {
            id: 'adid-present',
            category: 'Identity & Privacy',
            title: `Device Advertising ID (${adidParam.key}) Present`,
            status: adidParam.severity === 'nominal' ? 'pass' : 'warn',
            detail: adidParam.diagnosticMessage || 'Advertising ID populated.',
          }
        : {
            id: 'adid-present',
            category: 'Identity & Privacy',
            title: `Device Advertising ID (${adidParam.key}) Empty`,
            status: 'warn',
            detail:
              'Deterministic device matching is unavailable without GAID/IDFA; attribution falls back to click tokens.',
            fixId: 'fill_sample_adid',
            fixLabel: 'Populate Test UUID',
          }
    );
  }

  // 7. Unresolved macro check
  const macros = detectMacros(parsed.normalizedUrl);
  checks.push(
    macros.length === 0
      ? {
          id: 'unresolved-macros',
          category: 'Campaign & Macros',
          title: 'All Ad-Network Macros Resolved',
          status: 'pass',
          detail: 'No literal {macro}, {{macro}}, or __MACRO__ template tokens remain.',
        }
      : {
          id: 'unresolved-macros',
          category: 'Campaign & Macros',
          title: 'Unresolved Template Macros Present',
          status: 'warn',
          detail: `Detected unreplaced token(s): ${macros.join(', ')}.`,
          fixId: 'resolve_macros',
          fixLabel: 'Resolve Test Macros',
        }
  );

  // 8. UTM hygiene check (offer strip if present)
  const hasUtm = parsed.params.some((p) => p.key.toLowerCase().startsWith('utm_'));
  if (hasUtm) {
    checks.push({
      id: 'utm-present',
      category: 'Campaign & Macros',
      title: 'UTM Analytics Parameters Attached',
      status: 'pass',
      detail: 'UTM source/medium/campaign parameters are present for web analytics.',
      fixId: 'strip_utm_params',
      fixLabel: 'Strip UTM Tags',
    });
  }

  // 9. Canonical parameter ordering check
  const keys = parsed.params.map((p) => p.key);
  const sortedKeys = [...keys].sort((a, b) => a.localeCompare(b));
  const isSorted = keys.every((k, idx) => k === sortedKeys[idx]);
  checks.push(
    isSorted
      ? {
          id: 'param-order',
          category: 'Campaign & Macros',
          title: 'Canonical Parameter Ordering',
          status: 'pass',
          detail: 'Query keys are sorted alphabetically for deterministic caching.',
        }
      : {
          id: 'param-order',
          category: 'Campaign & Macros',
          title: 'Non-Alphabetical Parameter Order',
          status: 'pass',
          detail: 'Keys preserve original insertion order; sort alphabetically if normalizing CDN cache keys.',
          fixId: 'sort_params',
          fixLabel: 'Sort Keys A–Z',
        }
  );

  // 10. HTTP & Redirect checks (when live/cached inspect result is present)
  if (inspectResult) {
    checks.push(
      inspectResult.hopCount <= 4
        ? {
            id: 'hop-budget',
            category: 'HTTP & Redirects',
            title: 'Redirect Chain Within 4-Hop SLA',
            status: 'pass',
            detail: `Resolved in ${inspectResult.hopCount} hop(s) (${inspectResult.totalDurationMs} ms).`,
          }
        : {
            id: 'hop-budget',
            category: 'HTTP & Redirects',
            title: 'Long Redirect Chain (> 4 Hops)',
            status: 'warn',
            detail: `Chain required ${inspectResult.hopCount} hops, increasing mobile click-to-store drop-off.`,
          }
    );

    checks.push(
      inspectResult.analysis.campaignStatus === 'ended'
        ? {
            id: 'campaign-active',
            category: 'Payload & Deep Links',
            title: 'Active Campaign Landing Verification',
            status: 'fail',
            detail:
              'Offer endpoint returned an ended-campaign notice ("현재 종료된 캠페인입니다 / No such page") instead of routing to an app store.',
          }
        : inspectResult.finalStatus >= 400
        ? {
            id: 'campaign-active',
            category: 'Payload & Deep Links',
            title: 'HTTP Error Status on Final Endpoint',
            status: 'fail',
            detail: `Endpoint returned HTTP ${inspectResult.finalStatus} ${inspectResult.finalStatusText}.`,
          }
        : {
            id: 'campaign-active',
            category: 'Payload & Deep Links',
            title: 'Active Endpoint Response',
            status: 'pass',
            detail: `Final hop returned HTTP ${inspectResult.finalStatus} ${inspectResult.finalStatusText}.`,
          }
    );
  }

  return {
    checks,
    passed: checks.filter((c) => c.status === 'pass').length,
    warnings: checks.filter((c) => c.status === 'warn').length,
    failed: checks.filter((c) => c.status === 'fail').length,
  };
}

export function applyUrlAutoFix(rawUrl: string, fixId: AutoFixId): string {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return rawUrl;
  }

  if (fixId === 'upgrade_https') {
    url.protocol = 'https:';
    return url.toString();
  }

  if (fixId === 'strip_empty_params') {
    const kept: Array<[string, string]> = [];
    url.searchParams.forEach((v, k) => {
      if (v !== '') kept.push([k, v]);
    });
    url.search = '';
    for (const [k, v] of kept) url.searchParams.append(k, v);
    return url.toString();
  }

  if (fixId === 'strip_pii_params') {
    const kept: Array<[string, string]> = [];
    url.searchParams.forEach((v, k) => {
      if (!EMAIL_PATTERN.test(v.trim()) && !PHONE_PATTERN.test(v.trim())) {
        kept.push([k, v]);
      }
    });
    url.search = '';
    for (const [k, v] of kept) url.searchParams.append(k, v);
    return url.toString();
  }

  if (fixId === 'fill_sample_adid') {
    for (const key of ['adid', 'gps_adid', 'idfa', 'aifa']) {
      if (url.searchParams.has(key) && !url.searchParams.get(key)) {
        url.searchParams.set(key, '11111111-2222-3333-4444-555555555555');
      }
    }
    return url.toString();
  }

  if (fixId === 'resolve_macros') {
    const replaced = url.toString().replace(/(\{[^}]+\}|\{\{[^}]+\}\}|\[[A-Z0-9_]+\]|__[A-Z0-9_]+__|\$\{[^}]+\})/g, (token) => {
      const lower = token.toLowerCase();
      if (lower.includes('gaid') || lower.includes('idfa') || lower.includes('uuid')) {
        return '11111111-2222-3333-4444-555555555555';
      }
      if (lower.includes('ts') || lower.includes('time')) return '1795130552';
      if (lower.includes('ip')) return '203.0.113.42';
      return 'test_value_01';
    });
    return replaced;
  }

  if (fixId === 'sort_params') {
    const pairs: Array<[string, string]> = [];
    url.searchParams.forEach((v, k) => pairs.push([k, v]));
    pairs.sort((a, b) => a[0].localeCompare(b[0]));
    url.search = '';
    for (const [k, v] of pairs) url.searchParams.append(k, v);
    return url.toString();
  }

  if (fixId === 'strip_utm_params') {
    const kept: Array<[string, string]> = [];
    url.searchParams.forEach((v, k) => {
      if (!k.toLowerCase().startsWith('utm_')) kept.push([k, v]);
    });
    url.search = '';
    for (const [k, v] of kept) url.searchParams.append(k, v);
    return url.toString();
  }

  return url.toString();
}

export function diffTrackingUrls(beforeUrl: string, afterUrl: string): {
  baseChanged: boolean;
  beforeBase: string;
  afterBase: string;
  items: UrlDiffItem[];
} {
  const beforeParsed = parseTrackingUrl(beforeUrl);
  const afterParsed = parseTrackingUrl(afterUrl);

  const beforeMap = new Map<string, string>();
  const afterMap = new Map<string, string>();

  for (const p of beforeParsed.params) beforeMap.set(p.key, p.value);
  for (const p of afterParsed.params) afterMap.set(p.key, p.value);

  const allKeys = Array.from(new Set([...beforeMap.keys(), ...afterMap.keys()]));
  const items: UrlDiffItem[] = allKeys.map((key) => {
    const hasBefore = beforeMap.has(key);
    const hasAfter = afterMap.has(key);
    const bVal = beforeMap.get(key);
    const aVal = afterMap.get(key);

    if (!hasBefore && hasAfter) {
      return { key, change: 'added', after: aVal };
    }
    if (hasBefore && !hasAfter) {
      return { key, change: 'removed', before: bVal };
    }
    if (bVal !== aVal) {
      return { key, change: 'modified', before: bVal, after: aVal };
    }
    return { key, change: 'unchanged', before: bVal, after: aVal };
  });

  return {
    baseChanged: beforeParsed.baseUrl !== afterParsed.baseUrl,
    beforeBase: beforeParsed.baseUrl,
    afterBase: afterParsed.baseUrl,
    items,
  };
}

export function decodeUtilityValue(
  input: string,
  mode: 'url_decode' | 'url_encode' | 'base64_decode' | 'base64_encode' | 'extract_nested_url'
): { ok: true; output: string } | { ok: false; error: string } {
  try {
    if (mode === 'url_decode') {
      return { ok: true, output: decodeURIComponent(input) };
    }
    if (mode === 'url_encode') {
      return { ok: true, output: encodeURIComponent(input) };
    }
    if (mode === 'base64_decode') {
      const bin = atob(input.trim());
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return { ok: true, output: new TextDecoder().decode(bytes) };
    }
    if (mode === 'base64_encode') {
      const bytes = new TextEncoder().encode(input);
      let bin = '';
      bytes.forEach((b) => {
        bin += String.fromCharCode(b);
      });
      return { ok: true, output: btoa(bin) };
    }
    // extract_nested_url
    const parsed = new URL(input.trim());
    const nestedKeys = ['url', 'redirect', 'redirect_uri', 'af_web_dp', '$fallback_url', 'next', 'target'];
    for (const k of nestedKeys) {
      const val = parsed.searchParams.get(k);
      if (val && /^https?:\/\//i.test(val)) {
        return { ok: true, output: val };
      }
    }
    return { ok: false, error: 'No nested http(s) redirect parameter found in query string.' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to transform input.',
    };
  }
}

export function buildCodeSnippets(url: string, userAgent: string) {
  const safeUrl = url || 'https://example.com';
  const escapedSingle = safeUrl.replace(/'/g, `'\\''`);
  const escapedUa = userAgent.replace(/'/g, `'\\''`);

  const parsed = parseTrackingUrl(safeUrl);
  const postbackParams = new URLSearchParams();
  const seqOrClick =
    parsed.params.find((p) => ['click_id', 'seq_id', 'cl'].includes(p.key))?.value || 'clk_demo_991';
  const userToken = parsed.params.find((p) => p.key === 'md_user_nm')?.value || 'user_token_demo';
  const appId = parsed.params.find((p) => p.key === 'app_id')?.value || '1042748';
  postbackParams.set('click_id', seqOrClick);
  postbackParams.set('md_user_nm', userToken);
  postbackParams.set('app_id', appId);
  postbackParams.set('event', 'install');

  return {
    curl: `curl -iL --max-redirs 10 \\\n  -A '${escapedUa}' \\\n  '${escapedSingle}'`,
    nodeFetch: `const res = await fetch(${JSON.stringify(safeUrl)}, {\n  redirect: 'manual',\n  headers: {\n    'User-Agent': ${JSON.stringify(userAgent)}\n  }\n});\nconsole.log(res.status, res.headers.get('location'));`,
    pythonRequests: `import requests\n\nresp = requests.get(\n    ${JSON.stringify(safeUrl)},\n    headers={"User-Agent": ${JSON.stringify(userAgent)}},\n    allow_redirects=True,\n    timeout=8,\n)\nprint(resp.status_code, resp.url)`,
    s2sPostback: `https://postback.example.com/tnk/callback?${postbackParams.toString()}`,
  };
}

function csvEscape(val: string | number | undefined): string {
  const str = val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportBatchCsv(rows: BatchInspectRow[]): string {
  const header = [
    'URL',
    'Platform',
    'Valid',
    'Params',
    'Warnings',
    'HTTP Status',
    'Hops',
    'Latency (ms)',
    'Campaign State',
    'Final URL',
    'Error',
  ];
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push(
      [
        csvEscape(r.url),
        csvEscape(r.platform),
        csvEscape(r.valid ? 'true' : 'false'),
        csvEscape(r.paramCount),
        csvEscape(r.warningsCount),
        csvEscape(r.httpStatus ?? ''),
        csvEscape(r.hopCount ?? ''),
        csvEscape(r.latencyMs ?? ''),
        csvEscape(r.campaignStatus ?? ''),
        csvEscape(r.finalUrl ?? ''),
        csvEscape(r.error ?? ''),
      ].join(',')
    );
  }
  return lines.join('\n');
}
