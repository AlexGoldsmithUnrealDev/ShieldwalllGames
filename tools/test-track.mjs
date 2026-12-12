// Tests for scripts/track.js (website analytics). Same file in both website repos.
//   VitusSite:       node build/test-track.mjs
//   ShieldwallGames: node tools/test-track.mjs
// Serves this repository on its preview origin (127.0.0.1:8766 for Vitus, :8765 for
// Shieldwall), catches what track.js sends to the test collector, and checks every
// batch against the event format in the app repo (workers/analytics/webEventSchema.mts;
// the rules below MUST MIRROR it). Needs Playwright (preinstalled on the build machine).
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = existsSync(join(root, 'build', 'build.mjs')) ? 'brothervitus' : 'shieldwall';
const PORT = SITE === 'brothervitus' ? 8766 : 8765;
const BASE = `http://127.0.0.1:${PORT}`;
const TEST_URL = 'https://test-analytics.brothervitus.co.uk/e';
const LIVE_URL = 'https://analytics.brothervitus.co.uk/e';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/* ---------- The event format (MUST MIRROR webEventSchema.mts) ---------- */
const BASE_FIELDS = ['type', 'layer', 'path', 'anchor', 'ts', 'ref', 'utm_source', 'utm_medium', 'utm_campaign', 'visit_id', 'returning_id', 'seq'];
const TYPE_FIELDS = {
  pageview: { required: [], optional: ['prev_path', 'ref_host', 'is_entry', 'load_ms'] },
  engage: { required: ['visible_ms', 'scroll_pct', 'clicks'], optional: [] },
  section: { required: ['section', 'visible_ms'], optional: [] },
  click: { required: ['element'], optional: ['target', 'x_pct', 'y_pct'] },
  rage_click: { required: ['element'], optional: [] },
  dead_click: { required: ['element'], optional: [] },
  quick_exit: { required: [], optional: [] },
  error: { required: ['message'], optional: ['file', 'line'] },
  slow_load: { required: ['load_ms'], optional: [] },
  consent: { required: ['action'], optional: [] },
  form: { required: ['form', 'action'], optional: [] },
  video: { required: ['action'], optional: ['position_s', 'chapter'] },
  ui: { required: ['control'], optional: ['option'] },
  outbound: { required: ['target'], optional: [] },
};
const ACTIONS = {
  consent: ['shown', 'accepted', 'rejected', 'settings'],
  form: ['shown', 'started', 'sent'],
  video: ['start', 'pause', 'q25', 'q50', 'q75', 'q100', 'chapter'],
};
const HOST = /^[a-z0-9.-]+$/;
const ID = /^[A-Za-z0-9_-]{16,64}$/;
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function checkBatch(body) {
  const errs = [];
  if (Buffer.byteLength(body) > 16384) errs.push('body over 16 KB');
  let b;
  try { b = JSON.parse(body); } catch { return ['body is not JSON']; }
  for (const k of Object.keys(b)) if (!['v', 'site', 'h', 'w', 'events'].includes(k)) errs.push(`unknown batch key ${k}`);
  if (b.v !== 1) errs.push('v is not 1');
  if (b.site !== SITE) errs.push(`site ${b.site} does not match the origin`);
  if (b.h !== true) errs.push('h is not true');
  if (b.w !== undefined && !int(b.w, 0, 100000)) errs.push('w is not a width');
  if (!Array.isArray(b.events) || b.events.length < 1 || b.events.length > 50) errs.push('events not 1 to 50');
  for (const e of b.events || []) errs.push(...checkEvent(e).map((x) => `${e.type}: ${x}`));
  return errs;
}

function checkEvent(e) {
  const errs = [], spec = TYPE_FIELDS[e.type];
  if (!spec) return [`unknown type ${e.type}`];
  for (const k of Object.keys(e)) if (!BASE_FIELDS.includes(k) && !spec.required.includes(k) && !spec.optional.includes(k)) errs.push(`field ${k} not allowed`);
  for (const k of spec.required) if (e[k] === undefined) errs.push(`missing ${k}`);
  if (e.layer !== 1 && e.layer !== 2) errs.push('layer');
  if (!/^[A-Za-z0-9._~%/+-]{1,200}$/.test(e.path || '')) errs.push(`path ${e.path}`);
  if (e.anchor !== undefined && !/^[a-z0-9_-]+$/.test(e.anchor)) errs.push('anchor');
  if (e.ts !== undefined && !Number.isInteger(e.ts)) errs.push('ts');
  if (e.ref !== undefined && !/^[A-Za-z0-9_-]{1,64}$/.test(e.ref)) errs.push('ref');
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign']) if (e[k] !== undefined && !/^[A-Za-z0-9 ._+-]{1,64}$/.test(e[k])) errs.push(k);
  const ids = ['visit_id', 'returning_id', 'seq'].filter((k) => e[k] !== undefined);
  if (e.layer === 1 && ids.length) errs.push('layer 1 carries visit ids');
  if (e.layer === 2 && ids.length !== 3) errs.push('layer 2 without all three ids');
  if (e.visit_id !== undefined && !ID.test(e.visit_id)) errs.push('visit_id');
  if (e.returning_id !== undefined && !ID.test(e.returning_id)) errs.push('returning_id');
  if (e.seq !== undefined && !int(e.seq, 0, 100000)) errs.push('seq');
  if (e.is_entry !== undefined && (e.layer !== 2 || typeof e.is_entry !== 'boolean')) errs.push('is_entry');
  if (e.prev_path !== undefined && !/^[A-Za-z0-9._~%/+-]{1,200}$/.test(e.prev_path)) errs.push('prev_path');
  if (e.ref_host !== undefined && !HOST.test(e.ref_host)) errs.push('ref_host');
  for (const k of ['load_ms', 'visible_ms', 'clicks', 'line', 'position_s']) if (e[k] !== undefined && !int(e[k], 0, 1e9)) errs.push(k);
  for (const k of ['scroll_pct', 'x_pct', 'y_pct']) if (e[k] !== undefined && !(typeof e[k] === 'number' && e[k] >= 0 && e[k] <= 100)) errs.push(k);
  if (e.element !== undefined && (typeof e.element !== 'string' || !e.element || e.element.length > 80)) errs.push('element');
  if (e.target !== undefined && !(e.type === 'outbound' ? (HOST.test(e.target) || ['download', 'phone-app'].includes(e.target)) : (HOST.test(e.target) || /^\/[A-Za-z0-9._~%/+-]*$/.test(e.target)))) errs.push(`target ${e.target}`);
  if (e.message !== undefined && (typeof e.message !== 'string' || e.message.length > 120)) errs.push('message');
  if (e.section !== undefined && (typeof e.section !== 'string' || !e.section)) errs.push('section');
  if (ACTIONS[e.type] && !ACTIONS[e.type].includes(e.action)) errs.push(`action ${e.action}`);
  if (e.form !== undefined && !/^[a-z0-9_-]{1,40}$/.test(e.form)) errs.push('form');
  if (e.control !== undefined && !/^[a-z0-9_:-]{1,60}$/.test(e.control)) errs.push(`control ${e.control}`);
  if (e.option !== undefined && (typeof e.option !== 'string' || e.option.length > 60)) errs.push('option');
  if (e.chapter !== undefined && typeof e.chapter !== 'string') errs.push('chapter');
  return errs;
}

/* ---------- A static server for this repository ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.vtt': 'text/vtt', '.ico': 'image/x-icon', '.txt': 'text/plain' };
function fileFor(pathname) {
  let p = join(root, decodeURIComponent(pathname));
  if (!p.startsWith(root)) return null;
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  return existsSync(p) ? p : null;
}
const server = createServer((req, res) => {
  const f = fileFor(new URL(req.url, BASE).pathname);
  if (!f) { res.writeHead(404, { 'content-type': TYPES['.html'] }); res.end(readFileSync(join(root, '404.html'))); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' });
  res.end(readFileSync(f));
});
await new Promise((ok, fail) => { server.once('error', fail); server.listen(PORT, '127.0.0.1', ok); })
  .catch((e) => { console.error(`Port ${PORT} is busy (${e.code}). Stop the preview server and run again.`); process.exit(2); });

/* ---------- Harness ---------- */
const browser = await chromium.launch();
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.log(`  FAIL ${msg}`); } return cond; };

async function session({ gpc = false, live = false } = {}) {
  const ctx = await browser.newContext({ userAgent: UA, viewport: { width: 1280, height: 900 } });
  const sent = { test: [], live: [] };
  await ctx.route(TEST_URL, (r) => { sent.test.push(r.request().postData() || ''); r.fulfill({ status: 204 }); });
  await ctx.route(LIVE_URL, (r) => { sent.live.push(r.request().postData() || ''); r.fulfill({ status: 204 }); });
  // No third-party requests in tests (MailerLite and the like).
  await ctx.route((u) => !u.href.startsWith(BASE) && !u.href.startsWith('https://brothervitus.co.uk') && !u.href.startsWith('https://shieldwallgames.co.uk') && !u.href.includes('analytics.brothervitus.co.uk'), (r) => r.abort());
  if (live) {
    // Serve this repository as the live site, to check nothing is sent before switch-on.
    const liveHost = SITE === 'brothervitus' ? 'https://brothervitus.co.uk' : 'https://shieldwallgames.co.uk';
    await ctx.route(`${liveHost}/**`, (r) => {
      const f = fileFor(new URL(r.request().url()).pathname);
      return f ? r.fulfill({ status: 200, contentType: TYPES[extname(f)] || 'application/octet-stream', body: readFileSync(f) }) : r.fulfill({ status: 404, body: '' });
    });
  }
  if (gpc) await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const events = () => sent.test.flatMap((b) => JSON.parse(b).events);
  const storage = () => page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
  // Leaving: hide the page as a tab switch or close would (Playwright cannot catch beacons
  // sent while a page unloads), then move on.
  const hideNow = async () => {
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    }).catch(() => {});
    await page.waitForTimeout(300);
  };
  const leave = async () => { await hideNow(); await page.goto('about:blank'); };
  const humanise = async () => { await page.mouse.move(200, 300); await page.mouse.move(260, 340); };
  return { ctx, page, sent, events, storage, leave, hideNow, humanise, errors };
}

function validateAll(s, label) {
  for (const body of s.sent.test) {
    const errs = checkBatch(body);
    ok(!errs.length, `${label}: batch refused by the format: ${errs.slice(0, 5).join('; ')}`);
  }
}

const PAGES = SITE === 'brothervitus'
  ? { home: '/', download: '/download.html', second: '/pricing.html', video: '/demo.html' }
  : { home: '/', download: '/', second: '/ashborn/', video: null };

/* ---------- 1. Every page: well-formed events, no errors ---------- */
console.log(`Testing track.js on ${SITE} (${BASE})`);
{
  const files = SITE === 'brothervitus'
    ? JSON.parse(JSON.stringify(require('node:fs').readdirSync(root).filter((f) => f.endsWith('.html')))).concat(require('node:fs').readdirSync(join(root, 'features')).map((f) => `features/${f}`))
    : ['index.html', 'ashborn/index.html', '404.html', 'privacy.html', 'terms.html', 'refunds.html', 'eula.html', 'subprocessors.html', 'support.html'];
  const s = await session();
  let pages = 0;
  for (const f of files) {
    const html = readFileSync(join(root, f), 'utf8');
    if (!html.includes('scripts/track.js')) {
      ok(/http-equiv="refresh"/.test(html), `${f} has no track.js and is not a redirect`);
      continue;
    }
    ok(html.indexOf('scripts/track.js" defer') < html.indexOf('scripts/consent.js" defer'), `${f}: track.js loads before consent.js`);
    ok(/connect-src[^;"]*https:\/\/analytics\.brothervitus\.co\.uk/.test(html) && /connect-src[^;"]*https:\/\/test-analytics\.brothervitus\.co\.uk/.test(html), `${f}: CSP connect-src lists the collector`);
    const before = s.sent.test.length;
    await s.page.goto(`${BASE}/${f.replace(/index\.html$/, '')}`, { waitUntil: 'load' });
    await s.humanise();
    await s.page.mouse.wheel(0, 1400);
    await s.page.waitForTimeout(300);
    await s.page.mouse.click(5, 450);
    await s.leave();
    const evs = s.sent.test.slice(before).flatMap((b) => JSON.parse(b).events);
    ok(evs.some((e) => e.type === 'pageview'), `${f}: page view sent`);
    ok(evs.some((e) => e.type === 'engage'), `${f}: engage sent`);
    pages++;
  }
  validateAll(s, 'all pages');
  ok(!s.errors.length, `script errors: ${s.errors.join(' | ')}`);
  console.log(`  ${pages} pages, ${s.sent.test.length} batches, ${s.events().length} events checked`);
  await s.ctx.close();
}

/* ---------- 2. Layer 1: ref label on every event, clean addresses, nothing stored ---------- */
{
  const s = await session();
  await s.page.goto(`${BASE}${PAGES.download}?ref=creator_ash-1&utm_source=youtube&utm_medium=video&utm_campaign=launch&email=me%40example.com&secret=xyz#bogus`, { waitUntil: 'load' });
  await s.humanise();
  await s.page.mouse.wheel(0, 900);
  await s.page.waitForTimeout(1300);
  if (SITE === 'brothervitus') {
    await s.page.locator('#platforms a[href$=".exe"]').first().evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()));
    await s.page.locator('#platforms a[href$=".exe"]').first().click();
  } else {
    await s.page.locator('a[href*="brothervitus.co.uk"]').first().evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()));
    await s.page.locator('a[href*="brothervitus.co.uk"]').first().click();
  }
  const store = await s.storage();
  await s.leave();
  const evs = s.events();
  ok(evs.length >= 4, `layer 1: events sent (${evs.length})`);
  ok(evs.every((e) => e.layer === 1 && e.visit_id === undefined), 'layer 1: no visit ids before a choice');
  ok(evs.every((e) => e.ref === 'creator_ash-1' && e.utm_source === 'youtube' && e.utm_medium === 'video' && e.utm_campaign === 'launch'), 'layer 1: ref label and campaign tags on every event');
  const out = evs.find((e) => e.type === 'outbound');
  ok(out && out.target === (SITE === 'brothervitus' ? 'download' : 'brothervitus.co.uk') && out.ref === 'creator_ash-1', `layer 1: outbound ${SITE === 'brothervitus' ? 'download' : 'link'} click carries the ref label`);
  const all = s.sent.test.join('\n');
  ok(!/secret|xyz|example\.com|email|bogus/.test(all), 'layer 1: other query parameters and unknown # never sent');
  ok(!Object.keys(store.local).length && !Object.keys(store.session).length, `layer 1: nothing stored on the device (${JSON.stringify(store)})`);
  ok(evs.some((e) => e.type === 'consent' && e.action === 'shown'), 'cookie banner shown is counted');
  validateAll(s, 'layer 1');
  await s.ctx.close();
}

/* ---------- 3. No human signal: nothing sent ---------- */
{
  const s = await session();
  await s.page.goto(`${BASE}${PAGES.home}`, { waitUntil: 'load' });
  await s.page.waitForTimeout(500);
  await s.leave();
  ok(s.sent.test.length === 0, `no human signal: nothing sent (${s.sent.test.length} batches)`);
  await s.ctx.close();
}

/* ---------- 4. Layer 2 after Accept all; withdrawn with Reject all ---------- */
{
  const s = await session();
  await s.page.goto(`${BASE}${PAGES.home}`, { waitUntil: 'load' });
  await s.humanise();
  await s.page.click('[data-consent-choice="accept"]');
  await s.page.mouse.wheel(0, 600);
  await s.page.waitForTimeout(300);
  await s.hideNow();
  await s.page.goto(`${BASE}${PAGES.second}`, { waitUntil: 'load' });
  await s.humanise();
  let store = await s.storage();
  ok(store.session['sw-visit'] && store.local['sw-returning'], 'layer 2: visit and returning ids stored after Accept all');
  // Withdraw.
  await s.page.click('[data-cookie-settings]');
  await s.page.click('[data-consent-choice="reject"]');
  store = await s.storage();
  ok(!store.session['sw-visit'] && !store.local['sw-returning'], 'withdrawn: both ids deleted at once');
  await s.page.mouse.wheel(0, 500);
  await s.page.mouse.click(5, 400);
  await s.leave();
  const evs = s.events();
  const acc = evs.find((e) => e.type === 'consent' && e.action === 'accepted');
  ok(acc && acc.layer === 2, 'layer 2: starts with the Accept all event');
  const l2 = evs.filter((e) => e.layer === 2);
  ok(l2.length >= 3 && new Set(l2.map((e) => e.visit_id)).size === 1, 'layer 2: one visit id across two pages');
  ok(l2.every((e, i) => i === 0 || e.seq > l2[i - 1].seq || e.ts >= l2[i - 1].ts), 'layer 2: sequence numbers rise');
  const pv2 = evs.find((e) => e.type === 'pageview' && e.layer === 2);
  ok(pv2 && pv2.is_entry === false, 'layer 2: second page is not an entry');
  ok(evs.some((e) => e.type === 'consent' && e.action === 'settings'), 'Cookie settings counted');
  const rej = evs.findIndex((e) => e.type === 'consent' && e.action === 'rejected');
  ok(rej > -1 && evs.slice(rej).every((e) => e.layer === 1), 'withdrawn: layer 1 only after Reject all');
  validateAll(s, 'layer 2');
  await s.ctx.close();
}

/* ---------- 5. Global Privacy Control: never layer 2 ---------- */
{
  const s = await session({ gpc: true });
  await s.page.goto(`${BASE}${PAGES.home}`, { waitUntil: 'load' });
  await s.humanise();
  await s.page.click('[data-consent-choice="accept"]');
  await s.page.mouse.click(5, 400);
  const store = await s.storage();
  await s.leave();
  ok(s.events().length && s.events().every((e) => e.layer === 1), 'GPC: every event layer 1 after Accept all');
  ok(!store.session['sw-visit'] && !store.local['sw-returning'], 'GPC: no ids stored');
  await s.ctx.close();
}

/* ---------- 6. Sign-up form: shown, started, sent; never the typed value ---------- */
{
  const s = await session();
  await s.page.goto(`${BASE}${PAGES.home}`, { waitUntil: 'load' });
  await s.humanise();
  await s.page.click('[data-consent-choice="reject"]');
  // MailerLite is blocked in tests: put a form of the same kind into the first slot.
  await s.page.evaluate(() => {
    const box = document.querySelector('[data-track-form]');
    const f = document.createElement('form');
    f.innerHTML = '<label for="t-mail">Email</label><input id="t-mail" type="email" name="fields[email]"><button type="submit">Subscribe</button>';
    f.addEventListener('submit', (e) => e.preventDefault());
    box.appendChild(f);
  });
  await s.page.waitForTimeout(100);
  await s.page.fill('#t-mail', 'typed.person@example.com');
  await s.page.click('form button[type=submit]');
  await s.leave();
  const evs = s.events().filter((e) => e.type === 'form');
  ok(['shown', 'started', 'sent'].every((a) => evs.some((e) => e.action === a)), `form: shown, started and sent (${evs.map((e) => e.action)})`);
  ok(!s.sent.test.join('').includes('typed.person'), 'form: the typed value is never sent');
  validateAll(s, 'form');
  await s.ctx.close();
}

/* ---------- 7. Sections, ui controls, rage and dead clicks, quick exit ---------- */
{
  const s = await session();
  await s.page.goto(`${BASE}${PAGES.home}`, { waitUntil: 'load' });
  await s.humanise();
  await s.page.click('[data-consent-choice="reject"]');
  for (let i = 0; i < 4; i++) { await s.page.mouse.wheel(0, 700); await s.page.waitForTimeout(1200); }
  for (let i = 0; i < 3; i++) await s.page.mouse.click(8, 500, { delay: 10 });
  const sw = SITE === 'brothervitus' ? '[data-mega]' : '[data-list="list-ashborn"]';
  if (await s.page.locator(sw).first().isVisible()) await s.page.locator(sw).first().click();
  await s.leave();
  const evs = s.events();
  ok(evs.filter((e) => e.type === 'section').length >= 2 && evs.filter((e) => e.type === 'section').every((e) => e.visible_ms >= 1000), 'sections: timed boxes sent, each 1 s or more');
  ok(evs.some((e) => e.type === 'rage_click'), 'rage click detected');
  ok(evs.some((e) => e.type === 'dead_click'), 'dead click detected');
  ok(evs.some((e) => e.type === 'ui'), `ui control counted (${evs.filter((e) => e.type === 'ui').map((e) => e.control + '=' + e.option)})`);
  ok(evs.some((e) => e.type === 'click' && e.x_pct !== undefined && e.y_pct !== undefined), 'click positions sent');
  validateAll(s, 'sections');
  await s.ctx.close();

  const q = await session();
  await q.page.goto(`${BASE}${PAGES.second}`, { waitUntil: 'load' });
  await q.humanise();
  await q.leave();
  ok(q.events().some((e) => e.type === 'quick_exit'), 'quick exit within 5 s');
  await q.ctx.close();
}

/* ---------- 8. Video chapters (Vitus demo page) ---------- */
if (PAGES.video) {
  const s = await session();
  await s.page.goto(`${BASE}${PAGES.video}`, { waitUntil: 'load' });
  await s.humanise();
  await s.page.locator('.chapter').nth(2).click();
  await s.leave();
  const ch = s.events().find((e) => e.type === 'video' && e.action === 'chapter');
  ok(ch && ch.chapter === 'Plan and test a story', `video: chapter choice counted (${ch && ch.chapter})`);
  validateAll(s, 'video');
  await s.ctx.close();
}

/* ---------- 9. The public site sends nothing until switch-on ---------- */
{
  const s = await session({ live: true });
  const live = SITE === 'brothervitus' ? 'https://brothervitus.co.uk/' : 'https://shieldwallgames.co.uk/';
  await s.page.goto(live, { waitUntil: 'load' });
  await s.humanise();
  await s.page.mouse.click(5, 400);
  await s.leave();
  const on = /var LIVE = true;/.test(readFileSync(join(root, 'scripts', 'track.js'), 'utf8'));
  ok(on ? s.sent.live.length > 0 : s.sent.live.length === 0 && s.sent.test.length === 0, `public site: ${on ? 'sends to the live collector' : 'sends nothing while LIVE is false'} (${s.sent.live.length} live, ${s.sent.test.length} test)`);
  await s.ctx.close();
}

await browser.close();
server.close();
console.log(failures ? `${failures} check(s) failed` : 'All track.js checks passed');
process.exit(failures ? 1 : 0);
