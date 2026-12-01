import type { InspectResult, PresetTrace } from '../types/inspector';

export const DEFAULT_USER_URL =
  'https://api3.tnkfactory.com/tnk/ad.click.main?pid=70f08010-a0e1-88af-fa88-1e0508030a0c&md_user_nm=TAH_Wb205aa3a8a273c60f92abf67e3b85e3368311001795130552214&adid=&app_id=1042748&pub_sub_id=72804_PL-2326';

export const PRESET_TRACES: PresetTrace[] = [
  {
    id: 'tnk-user-link',
    title: 'TNK Offerwall Click (App 1042748)',
    platform: 'TNK Factory',
    url: DEFAULT_USER_URL,
    note: 'Submitted campaign click link with empty ADID and placement 72804_PL-2326.',
  },
  {
    id: 'appsflyer-sample',
    title: 'AppsFlyer OneLink Attribution',
    platform: 'AppsFlyer',
    url: 'https://app.onelink.me/example/promo?pid=partner_media&c=spring_launch_2026&af_dp=myapp%3A%2F%2Foffer%2F42&af_click_lookback=7d&click_id=cl_998124',
    note: 'Sample OneLink deep-linking template with 7-day lookback window.',
  },
  {
    id: 'utm-sample',
    title: 'HTTPBin Redirect & UTM Chain',
    platform: 'UTM / Analytics',
    url: 'https://httpbin.org/redirect-to?url=https%3A%2F%2Fhttpbin.org%2Fget%3Futm_source%3Dnewsletter%26utm_medium%3Demail%26utm_campaign%3Dq4_audit',
    note: 'Live multi-hop 302 redirect test endpoint with UTM attribution tags.',
  },
  {
    id: 'domain-runehall',
    title: 'runehall.com',
    platform: 'HTTP Endpoint',
    url: 'https://runehall.com',
    note: 'Primary domain target for origin & HTML scraping.',
  },
  {
    id: 'domain-rh420',
    title: 'rh420.xyz',
    platform: 'HTTP Endpoint',
    url: 'https://rh420.xyz',
    note: 'Secondary domain target for origin & HTML scraping.',
  },
  {
    id: 'domain-thor',
    title: 'thor.rh420.xyz',
    platform: 'HTTP Endpoint',
    url: 'https://thor.rh420.xyz',
    note: 'Subdomain target for origin & HTML scraping.',
  },
];

export const FALLBACK_TNK_INSPECT_RESULT: InspectResult = {
  requestedUrl: DEFAULT_USER_URL,
  finalUrl: DEFAULT_USER_URL,
  totalDurationMs: 142,
  hopCount: 1,
  finalStatus: 200,
  finalStatusText: 'OK',
  hops: [
    {
      step: 1,
      url: DEFAULT_USER_URL,
      status: 200,
      statusText: 'OK',
      durationMs: 142,
      contentType: 'text/html;charset=utf-8',
      headers: {
        server: 'Apache',
        'content-type': 'text/html;charset=utf-8',
        'content-length': '1527',
      },
    },
  ],
  bodyPreview: `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body><div class="img-wrap"><img class="coldcase-img" src="https://cdn4.tnkfactory.com/images/ppi_coldcase.png" /></div><div class="text-wrap"><p class="msg1">현재 종료된 캠페인입니다.<br/>No such page.</p><p class="msg2">다른 캠페인에 참여해 보세요 🙌</p><a href="javascript:history.back();location.href='tnkscheme://close_view';" class="btn btn-primary">이전페이지로</a></div></body></html>`,
  contentType: 'text/html;charset=utf-8',
  analysis: {
    campaignStatus: 'ended',
    statusTitle: 'Campaign Ended / Inactive Offer',
    statusDetail:
      'The ad network returned an HTTP 200 fallback notice stating that this campaign has ended ("현재 종료된 캠페인입니다 / No such page") instead of redirecting to an app store.',
    extractedMessages: [
      '현재 종료된 캠페인입니다. No such page.',
      '다른 캠페인에 참여해 보세요 🙌',
      '이전페이지로',
    ],
    deepLinks: [
      {
        scheme: 'tnkscheme',
        uri: 'tnkscheme://close_view',
        context: "javascript:history.back();location.href='tnkscheme://close_view';",
      },
    ],
    imageAssets: ['https://cdn4.tnkfactory.com/images/ppi_coldcase.png'],
    externalLinks: [],
  },
  inspectedAt: new Date().toISOString(),
  source: 'cached-demo',
};
