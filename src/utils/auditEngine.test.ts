import test from 'node:test';
import assert from 'node:assert/strict';
import { PARAM_CATALOG } from '../data/paramCatalog';
import { FEATURE_CATALOG } from '../data/featureCatalog';
import {
  applyUrlAutoFix,
  buildCodeSnippets,
  decodeUtilityValue,
  detectMacros,
  diffTrackingUrls,
  exportBatchCsv,
  runUrlAudit,
  USER_AGENT_PROFILES,
} from './auditEngine';
import { parseTrackingUrl } from './urlAnalyzer';

const SAMPLE_TNK_URL =
  'https://api3.tnkfactory.com/tnk/ad.click.main?pid=70f08010-a0e1-88af-fa88-1e0508030a0c&md_user_nm=TAH_Wb205aa3a8a273c60f92abf67e3b85e3368311001795130552214&adid=&app_id=1042748&pub_sub_id=72804_PL-2326';

test('PARAM_CATALOG contains at least 100 unique ad-tech parameters', () => {
  assert.ok(PARAM_CATALOG.length >= 100, `Expected >= 100 params, got ${PARAM_CATALOG.length}`);
  const ids = new Set(PARAM_CATALOG.map((p) => p.id));
  assert.equal(ids.size, PARAM_CATALOG.length);
});

test('FEATURE_CATALOG contains exactly 100 numbered capabilities', () => {
  assert.equal(FEATURE_CATALOG.length, 100);
  const numbers = FEATURE_CATALOG.map((f) => f.number);
  assert.equal(numbers[0], 1);
  assert.equal(numbers[99], 100);
});

test('runUrlAudit flags insecure HTTP, PII email, and empty ADID with working auto-fixes', () => {
  const dirtyUrl = 'http://track.example.com/click?adid=&email=user@example.com&pid=123';
  const parsed = parseTrackingUrl(dirtyUrl);
  const report = runUrlAudit(parsed, null);

  assert.ok(report.failed >= 2);
  assert.ok(report.warnings >= 1);

  const httpsFixed = applyUrlAutoFix(dirtyUrl, 'upgrade_https');
  assert.ok(httpsFixed.startsWith('https://'));

  const piiStripped = applyUrlAutoFix(httpsFixed, 'strip_pii_params');
  assert.equal(piiStripped.includes('user@example.com'), false);

  const adidFilled = applyUrlAutoFix(piiStripped, 'fill_sample_adid');
  assert.ok(adidFilled.includes('adid=11111111-2222-3333-4444-555555555555'));
});

test('detectMacros and resolve_macros replace template placeholders', () => {
  const macroUrl = 'https://track.example.com/c?gaid={gaid}&ts=__TS__';
  const macros = detectMacros(macroUrl);
  assert.deepEqual(macros, ['{gaid}', '__TS__']);

  const resolved = applyUrlAutoFix(macroUrl, 'resolve_macros');
  assert.equal(detectMacros(resolved).length, 0);
  assert.ok(resolved.includes('11111111-2222-3333-4444-555555555555'));
});

test('diffTrackingUrls identifies added, removed, and modified keys', () => {
  const after = applyUrlAutoFix(SAMPLE_TNK_URL, 'strip_empty_params');
  const diff = diffTrackingUrls(SAMPLE_TNK_URL, `${after}&click_id=clk_1`);

  const adidItem = diff.items.find((i) => i.key === 'adid');
  assert.equal(adidItem?.change, 'removed');

  const clickItem = diff.items.find((i) => i.key === 'click_id');
  assert.equal(clickItem?.change, 'added');
  assert.equal(clickItem?.after, 'clk_1');
});

test('decodeUtilityValue, buildCodeSnippets, and exportBatchCsv work reliably', () => {
  const encoded = decodeUtilityValue('hello world', 'base64_encode');
  assert.equal(encoded.ok, true);
  if (encoded.ok) {
    const decoded = decodeUtilityValue(encoded.output, 'base64_decode');
    assert.equal(decoded.ok, true);
    if (decoded.ok) assert.equal(decoded.output, 'hello world');
  }

  const snippets = buildCodeSnippets(SAMPLE_TNK_URL, USER_AGENT_PROFILES[0].headerValue);
  assert.ok(snippets.curl.includes('curl -iL'));
  assert.ok(snippets.nodeFetch.includes('fetch('));
  assert.ok(snippets.pythonRequests.includes('requests.get'));

  const csv = exportBatchCsv([
    {
      id: '1',
      url: 'https://example.com?a=1,2',
      platform: 'HTTP Endpoint',
      valid: true,
      paramCount: 1,
      warningsCount: 0,
      status: 'done',
      httpStatus: 200,
      hopCount: 1,
      latencyMs: 55,
      campaignStatus: 'active',
      finalUrl: 'https://example.com?a=1,2',
    },
  ]);
  assert.ok(csv.includes('"https://example.com?a=1,2"'));
});
