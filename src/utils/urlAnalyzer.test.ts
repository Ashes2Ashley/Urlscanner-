import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeResponsePayload,
  parseTrackingUrl,
  rebuildTrackingUrl,
  validateExternalTargetUrl,
} from './urlAnalyzer';

const SAMPLE_TNK_URL =
  'https://api3.tnkfactory.com/tnk/ad.click.main?pid=70f08010-a0e1-88af-fa88-1e0508030a0c&md_user_nm=TAH_Wb205aa3a8a273c60f92abf67e3b85e3368311001795130552214&adid=&app_id=1042748&pub_sub_id=72804_PL-2326';

test('parseTrackingUrl decodes TNK Factory parameters and flags empty adid', () => {
  const parsed = parseTrackingUrl(SAMPLE_TNK_URL);

  assert.equal(parsed.valid, true);
  assert.equal(parsed.platform, 'TNK Factory');
  assert.equal(parsed.host, 'api3.tnkfactory.com');
  assert.equal(parsed.pathname, '/tnk/ad.click.main');
  assert.equal(parsed.params.length, 5);
  assert.equal(parsed.emptyParamsCount, 1);
  assert.equal(parsed.warningsCount, 1);

  const adid = parsed.params.find((p) => p.key === 'adid');
  assert.ok(adid);
  assert.equal(adid.value, '');
  assert.equal(adid.severity, 'warning');

  const pubSub = parsed.params.find((p) => p.key === 'pub_sub_id');
  assert.ok(pubSub?.subTokens);
  assert.equal(pubSub.subTokens[0].value, '72804');
  assert.equal(pubSub.subTokens[1].value, 'PL-2326');
});

test('rebuildTrackingUrl preserves edited parameters and skips disabled ones', () => {
  const parsed = parseTrackingUrl(SAMPLE_TNK_URL);
  const edited = parsed.params.map((p) => {
    if (p.key === 'adid') {
      return { ...p, value: '11111111-2222-3333-4444-555555555555' };
    }
    if (p.key === 'pub_sub_id') {
      return { ...p, enabled: false };
    }
    return p;
  });

  const rebuilt = rebuildTrackingUrl(parsed.baseUrl, edited);
  assert.ok(rebuilt.includes('adid=11111111-2222-3333-4444-555555555555'));
  assert.equal(rebuilt.includes('pub_sub_id='), false);

  const reparsed = parseTrackingUrl(rebuilt);
  assert.equal(reparsed.warningsCount, 0);
});

test('analyzeResponsePayload detects Korean ended campaign and custom scheme URI', () => {
  const html = `
    <html><body>
      <img src="https://cdn4.tnkfactory.com/images/ppi_coldcase.png" />
      <p class="msg1">현재 종료된 캠페인입니다.<br/>No such page.</p>
      <p class="msg2">다른 캠페인에 참여해 보세요</p>
      <a href="javascript:history.back();location.href='tnkscheme://close_view';" class="btn">이전페이지로</a>
    </body></html>
  `;

  const result = analyzeResponsePayload(html, 200, SAMPLE_TNK_URL, 'text/html');
  assert.equal(result.campaignStatus, 'ended');
  assert.equal(result.deepLinks.length, 1);
  assert.equal(result.deepLinks[0].scheme, 'tnkscheme');
  assert.equal(result.deepLinks[0].uri, 'tnkscheme://close_view');
  assert.equal(result.imageAssets[0], 'https://cdn4.tnkfactory.com/images/ppi_coldcase.png');
});

test('validateExternalTargetUrl rejects localhost and private IPv4 ranges', () => {
  assert.equal(validateExternalTargetUrl('http://localhost:3000/test').ok, false);
  assert.equal(validateExternalTargetUrl('http://127.0.0.1/secret').ok, false);
  assert.equal(validateExternalTargetUrl('http://192.168.1.10/admin').ok, false);
  assert.equal(validateExternalTargetUrl('ftp://example.com/file').ok, false);
  assert.equal(validateExternalTargetUrl(SAMPLE_TNK_URL).ok, true);
});
