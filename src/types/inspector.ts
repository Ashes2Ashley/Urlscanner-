export type ParamDiagnosticSeverity = 'nominal' | 'warning' | 'error';

export type AttributionPlatform =
  | 'TNK Factory'
  | 'AppsFlyer'
  | 'Adjust'
  | 'Branch'
  | 'UTM / Analytics'
  | 'HTTP Endpoint';

export type WorkspaceTab =
  | 'parameters'
  | 'redirects'
  | 'response'
  | 'audit'
  | 'catalog'
  | 'batch'
  | 'toolkit'
  | 'scraper'
  | 'features';

export interface ParamEntry {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  label: string;
  description: string;
  category: 'Identity' | 'Campaign' | 'Publisher' | 'Attribution' | 'Custom';
  severity: ParamDiagnosticSeverity;
  diagnosticMessage?: string;
  subTokens?: Array<{ label: string; value: string }>;
}

export interface ParsedTrackingUrl {
  valid: boolean;
  error?: string;
  normalizedUrl: string;
  protocol: string;
  host: string;
  pathname: string;
  baseUrl: string;
  hash: string;
  platform: AttributionPlatform;
  params: ParamEntry[];
  warningsCount: number;
  emptyParamsCount: number;
}

export interface TraceHop {
  step: number;
  url: string;
  status: number;
  statusText: string;
  durationMs: number;
  location?: string;
  contentType?: string;
  headers: Record<string, string>;
}

export interface DeepLinkMatch {
  scheme: string;
  uri: string;
  context: string;
}

export interface PayloadAnalysis {
  campaignStatus: 'active' | 'ended' | 'redirect' | 'unknown';
  statusTitle: string;
  statusDetail: string;
  pageTitle?: string;
  extractedMessages: string[];
  deepLinks: DeepLinkMatch[];
  imageAssets: string[];
  externalLinks: string[];
}

export interface InspectResult {
  requestedUrl: string;
  finalUrl: string;
  totalDurationMs: number;
  hopCount: number;
  finalStatus: number;
  finalStatusText: string;
  hops: TraceHop[];
  bodyPreview: string;
  contentType: string;
  analysis: PayloadAnalysis;
  inspectedAt: string;
  source: 'live' | 'cached-demo';
  userAgentLabel?: string;
}

export interface PresetTrace {
  id: string;
  title: string;
  platform: AttributionPlatform;
  url: string;
  note: string;
}

export interface SavedTrace {
  id: string;
  title: string;
  platform: AttributionPlatform;
  url: string;
  finalStatus?: number;
  campaignStatus?: PayloadAnalysis['campaignStatus'];
  savedAt: string;
}

export type AuditStatus = 'pass' | 'warn' | 'fail';

export type AutoFixId =
  | 'upgrade_https'
  | 'strip_empty_params'
  | 'strip_pii_params'
  | 'fill_sample_adid'
  | 'resolve_macros'
  | 'sort_params'
  | 'strip_utm_params';

export interface AuditCheck {
  id: string;
  category:
    | 'Protocol & Security'
    | 'Identity & Privacy'
    | 'Campaign & Macros'
    | 'HTTP & Redirects'
    | 'Payload & Deep Links';
  title: string;
  status: AuditStatus;
  detail: string;
  fixId?: AutoFixId;
  fixLabel?: string;
}

export interface AuditReport {
  checks: AuditCheck[];
  passed: number;
  warnings: number;
  failed: number;
}

export interface ParamCatalogItem {
  id: string;
  key: string;
  label: string;
  network:
    | 'TNK Factory'
    | 'AppsFlyer'
    | 'Adjust'
    | 'Branch'
    | 'Singular'
    | 'Kochava'
    | 'Google / UTM'
    | 'Meta Ads'
    | 'TikTok Ads'
    | 'Apple SKAN';
  category: ParamEntry['category'];
  sampleValue: string;
  macroSyntax: string;
  description: string;
}

export interface UserAgentProfile {
  id: string;
  label: string;
  deviceType: string;
  headerValue: string;
}

export interface BatchInspectRow {
  id: string;
  url: string;
  platform: AttributionPlatform;
  valid: boolean;
  paramCount: number;
  warningsCount: number;
  status: 'pending' | 'running' | 'done' | 'error';
  httpStatus?: number;
  hopCount?: number;
  latencyMs?: number;
  campaignStatus?: PayloadAnalysis['campaignStatus'];
  finalUrl?: string;
  error?: string;
}

export interface UrlDiffItem {
  key: string;
  change: 'added' | 'removed' | 'modified' | 'unchanged';
  before?: string;
  after?: string;
}

export interface FeatureEntry {
  number: number;
  id: string;
  category: string;
  title: string;
  description: string;
  targetTab: WorkspaceTab;
  actionId?: string;
}
