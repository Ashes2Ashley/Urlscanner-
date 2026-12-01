import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectOriginInfrastructure,
  parseRobotsTxt,
  parseScrapedHtml,
  parseSitemapXml,
  USER_DOMAIN_PRESETS,
} from './scraperParser';

test('USER_DOMAIN_PRESETS includes runehall.com, rh420.xyz, and thor.rh420.xyz', () => {
  const domains = USER_DOMAIN_PRESETS.map((d) => d.domain);
  assert.deepEqual(domains, ['runehall.com', 'rh420.xyz', 'thor.rh420.xyz']);
});

test('parseScrapedHtml extracts metadata, links, endpoints, assets, forms, and JSON-LD', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Thor Hub · RH420</title>
        <meta name="description" content="Portal and status dashboard" />
        <meta property="og:title" content="Thor OG" />
        <link rel="canonical" href="https://thor.rh420.xyz/" />
        <link rel="stylesheet" href="/assets/main.css" />
        <script type="application/ld+json">{"@type":"WebSite","name":"Thor"}</script>
        <script src="/assets/app.js"></script>
      </head>
      <body>
        <h1>Welcome to Thor</h1>
        <h2>Endpoints</h2>
        <a href="/api/v1/status.json">Status JSON</a>
        <a href="https://runehall.com/portal">Runehall Portal</a>
        <a href="mailto:ops@rh420.xyz">Contact</a>
        <img src="/logo.png" alt="Logo" />
        <form action="/login" method="post">
          <input name="username" />
        </form>
      </body>
    </html>
  `;

  const parsed = parseScrapedHtml(html, 'https://thor.rh420.xyz');
  assert.equal(parsed.title, 'Thor Hub · RH420');
  assert.equal(parsed.description, 'Portal and status dashboard');
  assert.equal(parsed.canonical, 'https://thor.rh420.xyz/');
  assert.equal(parsed.openGraph['og:title'], 'Thor OG');
  assert.equal(parsed.headings.length, 2);
  assert.equal(parsed.jsonLd.length, 1);

  const apiLink = parsed.links.find((l) => l.url.includes('/api/v1/status.json'));
  assert.equal(apiLink?.kind, 'endpoint');

  const extLink = parsed.links.find((l) => l.url === 'https://runehall.com/portal');
  assert.equal(extLink?.kind, 'external');

  const mailLink = parsed.links.find((l) => l.url === 'mailto:ops@rh420.xyz');
  assert.equal(mailLink?.kind, 'scheme');

  assert.equal(parsed.assets.length, 3);
  assert.equal(parsed.forms.length, 1);
  assert.deepEqual(parsed.forms[0].inputs, ['username']);
});

test('detectOriginInfrastructure identifies Cloudflare, Vercel, and security headers', () => {
  const cf = detectOriginInfrastructure(
    {
      server: 'cloudflare',
      'cf-ray': '8abc123-LAX',
      'cf-cache-status': 'HIT',
      'strict-transport-security': 'max-age=31536000',
    },
    []
  );
  assert.equal(cf.provider, 'Cloudflare Edge / Proxy');
  assert.equal(cf.cacheStatus, 'HIT');
  assert.equal(cf.securityHeaders.find((h) => h.name === 'strict-transport-security')?.present, true);

  const vercel = detectOriginInfrastructure({ server: 'Vercel' }, ['cname.vercel-dns.com']);
  assert.equal(vercel.provider, 'Vercel Edge Network');
});

test('parseRobotsTxt and parseSitemapXml extract directives and locs', () => {
  const robots = parseRobotsTxt(`
    User-agent: *
    Disallow: /admin
    Allow: /public
    Sitemap: https://runehall.com/sitemap.xml
  `);
  assert.deepEqual(robots.disallow, ['/admin']);
  assert.deepEqual(robots.allow, ['/public']);
  assert.deepEqual(robots.sitemaps, ['https://runehall.com/sitemap.xml']);

  const urls = parseSitemapXml(`
    <urlset>
      <url><loc>https://runehall.com/</loc></url>
      <url><loc>https://runehall.com/about</loc></url>
    </urlset>
  `);
  assert.deepEqual(urls, ['https://runehall.com/', 'https://runehall.com/about']);
});
