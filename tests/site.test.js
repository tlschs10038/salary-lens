'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

const html = read('index.html');
const appJs = read('assets/js/app.js');
const engineJs = read('assets/js/engine.js');
const css = read('assets/css/style.css');

const CANONICAL = 'https://tlschs10038.github.io/salary-lens/';

test('필수 파일이 모두 존재한다', () => {
  const required = [
    'index.html',
    'privacy.html',
    '404.html',
    'favicon.svg',
    'robots.txt',
    'sitemap.xml',
    'llms.txt',
    'README.md',
    '.nojekyll',
    'assets/css/style.css',
    'assets/js/engine.js',
    'assets/js/app.js',
    'assets/img/og-cover.png',
    'assets/fonts/inter-var.woff2',
    'assets/fonts/OFL.txt',
    'scripts/og-cover.html',
    'scripts/render-og.js',
    'tests/engine.test.js',
    'tests/site.test.js'
  ];
  for (const rel of required) assert.ok(exists(rel), `missing ${rel}`);
});

test('OG 이미지는 1200×630 PNG', () => {
  const buf = fs.readFileSync(path.join(ROOT, 'assets/img/og-cover.png'));
  assert.equal(buf.slice(1, 4).toString('ascii'), 'PNG');
  assert.equal(buf.readUInt32BE(16), 1200);
  assert.equal(buf.readUInt32BE(20), 630);
  assert.ok(buf.length > 20000, 'og image too small');
});

test('SEO 메타 태그: title·description·canonical·OG·Twitter·favicon', () => {
  assert.match(html, /<title>내 연봉은 몇 초\?[^<]*<\/title>/);
  const desc = html.match(/<meta name="description" content="([^"]+)"/);
  assert.ok(desc && desc[1].length >= 60 && desc[1].length <= 220, 'meta description length');
  assert.ok(html.includes(`<link rel="canonical" href="${CANONICAL}">`));
  assert.ok(html.includes('<meta property="og:type" content="website">'));
  assert.ok(html.includes(`<meta property="og:url" content="${CANONICAL}">`));
  assert.ok(html.includes('<meta property="og:title" content="내 연봉은 몇 초? · Salary Lens">'));
  assert.ok(html.includes(`<meta property="og:image" content="${CANONICAL}assets/img/og-cover.png">`));
  assert.ok(html.includes('<meta property="og:image:width" content="1200">'));
  assert.ok(html.includes('<meta property="og:image:height" content="630">'));
  assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image">'));
  assert.ok(html.includes('<link rel="icon" href="favicon.svg" type="image/svg+xml">'));
  assert.ok(html.includes('lang="ko"'));
  assert.ok(html.includes('name="viewport" content="width=device-width, initial-scale=1"'));
});

test('JSON-LD: WebApplication + FAQPage 파싱 가능, FAQ가 화면과 대응', () => {
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(m, 'JSON-LD script missing');
  const data = JSON.parse(m[1]);
  const graph = data['@graph'];
  assert.ok(Array.isArray(graph));
  const app = graph.find((n) => n['@type'] === 'WebApplication');
  const faq = graph.find((n) => n['@type'] === 'FAQPage');
  assert.ok(app && faq);
  assert.equal(app.url, CANONICAL);
  assert.equal(app.inLanguage, 'ko-KR');
  assert.equal(app.offers.price, '0');
  assert.equal(app.offers.priceCurrency, 'KRW');
  assert.ok(app.featureList.length >= 5);

  const details = [...html.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>/g)];
  assert.equal(details.length, 6);
  assert.equal(faq.mainEntity.length, 6);
  const norm = (s) => s.replace(/<[^>]+>/g, '').replace(/[‘’'"“”\s]/g, '');
  for (let i = 0; i < details.length; i++) {
    const q = faq.mainEntity[i];
    assert.equal(q['@type'], 'Question');
    assert.ok(q.acceptedAnswer && q.acceptedAnswer.text.length > 60);
    assert.equal(norm(q.name), norm(details[i][1]), `FAQ ${i + 1} mismatch`);
  }
});

test('접근성 구조: skip link, main, h1 하나, 입력별 label', () => {
  assert.ok(html.includes('<a class="skip-link" href="#main">'));
  assert.ok(html.includes('<main id="main">'));
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);

  const inputs = [...html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)];
  assert.ok(inputs.length >= 6);
  for (const [, tag, attrs] of inputs) {
    const id = attrs.match(/\bid="([^"]+)"/);
    assert.ok(id, `${tag} without id: ${attrs}`);
    const labelRe = new RegExp(`<label[^>]*\\bfor="${id[1]}"`);
    assert.ok(labelRe.test(html), `no <label for="${id[1]}">`);
  }
  const labels = [...html.matchAll(/<label[^>]*\bfor="([^"]+)"/g)];
  for (const [, id] of labels) {
    assert.ok(new RegExp(`\\bid="${id}"`).test(html), `label for unknown id ${id}`);
  }
  // 모든 img/svg에 텍스트 대체(장식은 aria-hidden)
  assert.ok(!html.includes('<img '), 'raster <img> is not used in the page');
});

test('중복 id 없음, app.js가 참조하는 모든 id가 HTML에 존재', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  assert.deepEqual(dup, []);
  const idSet = new Set(ids);

  const refs = new Set();
  for (const m of appJs.matchAll(/\$\('([^']+)'\)/g)) refs.add(m[1]);
  for (const m of appJs.matchAll(/getElementById\('([^']+)'\)/g)) refs.add(m[1]);
  assert.ok(refs.size > 50, `expected many id refs, got ${refs.size}`);
  for (const id of refs) assert.ok(idSet.has(id), `app.js references missing #${id}`);
});

test('스크립트·스타일·폰트는 모두 로컬 (외부 요청 0)', () => {
  assert.ok(!/<script[^>]+src="https?:/i.test(html));
  for (const m of html.matchAll(/<link\b([^>]*)>/g)) {
    if (/rel="canonical"/.test(m[1])) continue;
    const href = m[1].match(/href="([^"]+)"/);
    if (href) assert.ok(!/^https?:/i.test(href[1]), `external link href ${href[1]}`);
  }
  assert.ok(!/@import\s+url\(\s*['"]?https?:/i.test(css));
  for (const m of css.matchAll(/url\(([^)]+)\)/g)) {
    const u = m[1].replace(/['"]/g, '').trim();
    assert.ok(!/^https?:/i.test(u), `external css url ${u}`);
  }
  assert.ok(!/<img[^>]+src="https?:/i.test(html));
});

test('광고·추적·저장 API 미사용', () => {
  const code = appJs + '\n' + engineJs;
  assert.ok(!/localStorage\s*[.[]/.test(code));
  assert.ok(!/sessionStorage\s*[.[]/.test(code));
  assert.ok(!/document\.cookie/.test(code));
  assert.ok(!/indexedDB/.test(code));
  for (const bad of ['adsbygoogle', 'googlesyndication', 'googletagmanager', 'doubleclick', 'gtag(']) {
    assert.ok(!(html + code).toLowerCase().includes(bad.toLowerCase()), `found ${bad}`);
  }
  assert.ok(!exists('ads.txt'));
  assert.ok(!/fetch\s*\(/.test(code), 'app should not call fetch');
  assert.ok(!/XMLHttpRequest|sendBeacon|WebSocket/.test(code));
  // 앱 코드가 밖으로 보내는 유일한 요청은 클립보드 복사뿐
  assert.ok(/navigator\.clipboard\.writeText/.test(appJs));
});

test('외부 링크는 rel="noopener"가 붙어 있다', () => {
  const links = [...html.matchAll(/<a\b([^>]*)>/g)];
  let external = 0;
  for (const [, attrs] of links) {
    const href = attrs.match(/href="([^"]+)"/);
    if (!href) continue;
    if (/^https?:\/\//.test(href[1])) {
      external += 1;
      assert.ok(/rel="noopener"/.test(attrs), `external link without rel=noopener: ${href[1]}`);
    }
  }
  assert.ok(external >= 4);
  assert.ok(html.includes('https://tlschs10038.github.io/calc/salary-net/'));
  assert.ok(html.includes('https://tlschs10038.github.io/calc/'));
});

test('robots·sitemap·llms.txt·privacy 연결', () => {
  const robots = read('robots.txt');
  assert.ok(robots.includes('Allow: /'));
  assert.ok(robots.includes(`Sitemap: ${CANONICAL}sitemap.xml`));
  const sitemap = read('sitemap.xml');
  assert.ok(sitemap.includes(`<loc>${CANONICAL}</loc>`));
  assert.ok(sitemap.includes(`${CANONICAL}privacy.html`));
  const llms = read('llms.txt');
  assert.ok(llms.startsWith('# Salary Lens'));
  assert.ok(llms.includes(CANONICAL));
  assert.ok(llms.includes('https://tlschs10038.github.io/calc/salary-net/'));
  const privacy = read('privacy.html');
  assert.ok(privacy.includes('개인정보처리방침'));
  assert.ok(privacy.includes('localStorage'));
  assert.ok(privacy.includes('href="./"'));
  assert.ok(html.includes('href="privacy.html"'));
  assert.ok(read('404.html').includes('/salary-lens/'));
});

test('면책·투자 권유 아님 문구가 화면에 보인다', () => {
  assert.ok(html.includes('투자 권유가 아닙니다'));
  assert.ok(html.includes('간이 추정'));
  assert.ok(html.includes('실제 세후 금액·투자 수익과 다를 수 있습니다'));
  assert.ok(html.includes('2026년 귀속'));
});

test('CSS: 반응형·모션 최소화·핵심 클래스', () => {
  assert.ok(css.includes('@media (max-width: 900px)'));
  assert.ok(css.includes('@media (max-width: 560px)'));
  assert.ok(css.includes('prefers-reduced-motion'));
  assert.ok(css.includes('@font-face'));
  assert.ok(css.includes('inter-var.woff2'));
  assert.ok(css.includes('overflow-x: hidden'));
  assert.ok(css.includes('font-variant-numeric: tabular-nums'));
});

test('프리셋 정의 4종이 HTML 버튼·엔진 테스트와 일치', () => {
  for (const id of ['intern', 'starter', 'mid', 'senior']) {
    assert.ok(html.includes(`data-preset="${id}"`), `preset button ${id}`);
    assert.ok(appJs.includes(`${id}:`), `preset state ${id}`);
  }
  assert.ok(html.includes('data-price="5500"'));
  assert.ok(html.includes('data-price="22000"'));
  assert.ok(html.includes('data-price="17000"'));
  assert.ok(html.includes('data-price="700000"'));
  assert.ok(html.includes('data-price="1500000"'));
  assert.ok(html.includes('data-price="2500000"'));
  assert.ok(html.includes('id="customAmount"'));
});
