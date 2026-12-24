// qa/academy-qa.mjs — acceptance QA for the standalone academy preview
// (/academy/courses.html + /academy/admin/index.html), checked against
// academy/SPEC.md and academy/data/courses.json.
//
// Run from the repo root:  node qa/academy-qa.mjs
// Starts its own static server on port 8140 (override with ACADEMY_QA_PORT),
// drives headless Chrome via puppeteer-core, writes:
//   qa/academy-qa-report.md
//   qa/academy-qa-summary.json
//   qa/evidence/academy/*.png + *.json
//
// Read-only against the build: no file under academy/ or the live site is touched.
// Optional: ACADEMY_QA_ONLY=public runs just the public page; ACADEMY_QA_WAIT_MS
// changes how long it waits for build files to appear.
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import puppeteer from 'puppeteer-core';
import { serve, ROOT, CHROME, TMP, mkdirp, ensureAdminTestEnv } from './lib.mjs';
import { resetRateLimits } from '../lib/admin-api.mjs';
import { createSessionToken } from '../lib/admin-auth.mjs';

const PORT = Number(process.env.ACADEMY_QA_PORT || 8140);
const BASE = 'http://localhost:' + PORT;
const EV = path.join(ROOT, 'qa', 'evidence', 'academy');
const REPORT = path.join(ROOT, 'qa', 'academy-qa-report.md');
const SUMMARY = path.join(ROOT, 'qa', 'academy-qa-summary.json');
const SEED_FILE = path.join(ROOT, 'academy', 'data', 'courses.json');
const STORE_KEY = 'nrm.academy.courses.v1';

const PUBLIC_URL = BASE + '/academy/courses.html';
const ADMIN_URL = BASE + '/academy/admin/index.html';

mkdirp(EV);
mkdirp(TMP);

/* ============================== results ============================== */
const results = [];
const defects = [];
function add(area, criterion, ok, detail, evidence = [], repro = '') {
  const status = ok === null ? 'SKIP' : ok ? 'PASS' : 'FAIL';
  results.push({ area, criterion, status, detail: String(detail).slice(0, 2000), evidence, repro });
  if (status === 'FAIL') defects.push({ area, criterion, detail: String(detail).slice(0, 1200), repro });
  console.log('[' + status + '] ' + area + ' :: ' + criterion + ' — ' + String(detail).slice(0, 300));
}
function info(area, criterion, detail) { add(area, criterion, null, detail); }

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/* ============================ colour maths =========================== */
function hexToRgb(h) {
  const s = h.replace('#', '');
  const n = parseInt(s.length === 3 ? s.split('').map((c) => c + c).join('') : s, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function luminance({ r, g, b }) {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a, b) {
  const l1 = luminance(a), l2 = luminance(b);
  const hi = Math.max(l1, l2), lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/* ============================== server =============================== */
let server = null, browser = null;
let adminCreds = null; // ephemeral QA sign-in, generated in memory by qa/lib.mjs
const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
const seedCourses = seed.courses;
const running = seedCourses.filter((c) => c.published === true && c.status === 'running');
const expectedOrder = [...running].sort((a, b) => {
  if (!!b.featured !== !!a.featured) return b.featured ? 1 : -1;
  return a.startDate.localeCompare(b.startDate);
}).map((c) => c.title);
const hiddenTitles = seedCourses
  .filter((c) => !(c.published === true && c.status === 'running'))
  .map((c) => c.title);

/* ============================ page factory =========================== */
async function newPage(opts = {}) {
  const { w = 1440, h = 900, reduced = false, url = PUBLIC_URL, route = null, hookDownloads = false } = opts;
  const page = await browser.newPage();
  const log = { errors: [], pageerrors: [], failed: [], requests: [], dialogs: [] };
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.pageerrors.push(e.message));
  page.on('request', (r) => log.requests.push(r.url()));
  page.on('requestfailed', (r) => log.failed.push(r.url() + ' :: ' + (r.failure() ? r.failure().errorText : '')));
  page.on('dialog', async (d) => { log.dialogs.push({ type: d.type(), message: d.message() }); await d.dismiss().catch(() => {}); });
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);

  if (hookDownloads) {
    await page.evaluateOnNewDocument(() => {
      window.__dl = [];
      const origCreate = URL.createObjectURL.bind(URL);
      URL.createObjectURL = function (blob) {
        const u = origCreate(blob);
        try { blob.text().then((t) => window.__dl.push({ url: u, name: null, text: t })).catch(() => {}); } catch (e) {}
        return u;
      };
      const origClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.hasAttribute('download')) {
          const rec = { url: this.href, name: this.getAttribute('download') || '', text: null };
          window.__dl.push(rec);
          if (this.href.startsWith('data:')) {
            try { rec.text = decodeURIComponent(this.href.split(',')[1] || ''); } catch (e) {}
          }
        }
        return origClick.call(this);
      };
    });
  }

  if (route) {
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      if (/\/academy\/data\/courses\.json(\?|$)/.test(req.url())) {
        try { route.handle(req); } catch (e) { req.continue(); }
        return;
      }
      req.continue();
    });
  }

  await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
  await delay(350);
  page.qa = log;
  return page;
}

async function shot(page, name, fullPage = false) {
  const p = path.join(EV, name);
  try {
    await page.screenshot({ path: p, fullPage, timeout: 20000 });
  } catch (e) {
    await page.screenshot({ path: p, timeout: 10000 }).catch(() => {});
  }
  return 'qa/evidence/academy/' + name;
}

/* ============================ DOM helpers ============================ */
async function bodyText(page) {
  return page.evaluate(() => document.body.innerText || '');
}

async function waitText(page, re, timeout = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const t = await bodyText(page).catch(() => '');
    if (re.test(t)) return true;
    await delay(120);
  }
  return false;
}

/** First visible element handle matching one of the selectors. */
async function anyHandle(page, selectors) {
  for (const sel of selectors) {
    const h = await page.$(sel).catch(() => null);
    if (h) {
      const ok = await h.evaluate((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      }).catch(() => false);
      if (ok) return h;
      await h.dispose().catch(() => {});
    }
  }
  return null;
}

/** Visible handle for `selector` (when the page renders the same control twice, e.g. table + cards). */
async function visibleHandle(page, selector) {
  for (const h of await page.$$(selector)) {
    const ok = await h.evaluate((el) => {
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    }).catch(() => false);
    if (ok) return h;
    await h.dispose();
  }
  return null;
}

/** Button/link/summary/[role=button] whose text (or aria-label) matches re. */
async function textControl(page, re, { root = 'body', tag = 'button, a, summary, [role=button]' } = {}) {
  const roots = root.split(',').map((s) => s.trim()).filter(Boolean);
  let handles = [];
  for (const r of roots) {
    const found = await page.$$(r + ' ' + tag).catch(() => []);
    handles = handles.concat(found);
  }
  const matches = [];
  for (const h of handles) {
    const t = await h.evaluate((el) => ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '')).replace(/\s+/g, ' ').trim()).catch(() => '');
    if (re.test(t)) {
      const vis = await h.evaluate((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      }).catch(() => false);
      if (vis) matches.push({ h, t });
    }
  }
  if (!matches.length) return null;
  matches.sort((a, b) => a.t.length - b.t.length);
  return matches[0].h;
}

/** Field (input/select/textarea) by its visible label text. */
async function fieldByLabel(page, re, root = 'body') {
  const handle = await page.evaluateHandle(({ src, rootSel }) => {
    const re = new RegExp(src, 'i');
    const scope = document.querySelector(rootSel) || document;
    const isField = (el) => el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
    // pass 1: real <label for="…"> elements
    for (const l of scope.querySelectorAll('label[for]')) {
      const t = (l.textContent || '').replace(/\s+/g, ' ').trim();
      if (t.length < 60 && re.test(t)) {
        const el = document.getElementById(l.htmlFor);
        if (isField(el)) return el;
      }
    }
    // pass 2: labels that wrap their control
    for (const l of scope.querySelectorAll('label')) {
      const t = (l.textContent || '').replace(/\s+/g, ' ').trim();
      if (t.length < 60 && re.test(t)) {
        const el = l.querySelector('input, select, textarea');
        if (isField(el)) return el;
      }
    }
    // last resort: id/name/placeholder/aria-label containing the first word
    const word = src.replace(/[^a-z0-9]/gi, '').slice(0, 12);
    if (!word) return null;
    for (const el of scope.querySelectorAll('input, select, textarea')) {
      const hay = [el.id, el.name, el.placeholder, el.getAttribute('aria-label')].join(' ');
      if (new RegExp(word, 'i').test(hay)) return el;
    }
    return null;
  }, { src: re.source, rootSel: root });
  const el = handle.asElement();
  if (!el) { await handle.dispose(); return null; }
  return el;
}

/** Set an input/textarea/select value directly and fire the events the page listens for.
 *  (Keyboard typing is unreliable for en-dash times and date inputs in headless Chrome.) */
async function setField(page, handle, value) {
  await handle.evaluate((el, v) => {
    el.scrollIntoView({ block: 'center' });
    el.focus();
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.blur();
  }, String(value));
}

async function setChecked(page, handle, checked) {
  await handle.evaluate((el, want) => {
    if (el.checked === want) return;
    el.click();
  }, checked);
}

async function selectByLabel(page, re, value, root = 'body') {
  const el = await fieldByLabel(page, re, root);
  if (!el) return false;
  const ok = await el.evaluate((node, v) => {
    const opt = [...node.options].find((o) => o.value === v || new RegExp('^' + v + '$', 'i').test(o.textContent.trim()));
    if (!opt) return false;
    node.value = opt.value;
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }, value);
  await el.dispose();
  return ok;
}

async function isOpenDialog(page) {
  return page.evaluate(() => {
    const d = [...document.querySelectorAll('dialog')].find((x) => x.open);
    if (d) return { kind: 'dialog', id: d.id, text: d.innerText.slice(0, 400) };
    const m = [...document.querySelectorAll('[role=dialog], [aria-modal=true]')].find((x) => {
      if (x.tagName === 'DIALOG') return false;
      const cs = getComputedStyle(x); const r = x.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0;
    });
    return m ? { kind: 'modal', text: m.innerText.slice(0, 400) } : null;
  });
}

async function activeElement(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return null;
    return {
      tag: el.tagName,
      id: el.id || null,
      text: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80),
      cls: typeof el.className === 'string' ? el.className : ''
    };
  });
}

async function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/* ============================ public page ============================ */
function envelope(courses) {
  return JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), institute: seed.institute, demo: true, courses });
}

/** Find the element that best represents a course title (smallest match). */
async function titleRects(page, titles) {
  return page.evaluate((list) => {
    const out = [];
    for (const title of list) {
      const all = [...document.querySelectorAll('h1,h2,h3,h4,h5,article,li,div,section,a,figure')];
      const cands = all.filter((el) => (el.textContent || '').replace(/\s+/g, ' ').trim().includes(title));
      if (!cands.length) { out.push({ title, found: false }); continue; }
      cands.sort((a, b) => (a.textContent.length - b.textContent.length) || (a.querySelectorAll('*').length - b.querySelectorAll('*').length));
      const el = cands[0];
      const r = el.getBoundingClientRect();
      out.push({ title, found: true, top: Math.round(r.top + window.scrollY), left: Math.round(r.left), tag: el.tagName, cls: String(el.className).slice(0, 80) });
    }
    return out;
  }, titles);
}

function visualOrder(rects) {
  return [...rects].sort((a, b) => {
    if (!a.found) return 1; if (!b.found) return -1;
    if (Math.abs(a.top - b.top) > 40) return a.top - b.top;
    return a.left - b.left;
  }).map((r) => r.title);
}

async function runPublicChecks() {
  /* ---------- E1: main-site wiring is limited to the closing call to action ---------- */
  try {
    const status = execSync('git status --porcelain', { cwd: ROOT, encoding: 'utf8' });
    let diffStat = '';
    try { diffStat = execSync('git diff --stat', { cwd: ROOT, encoding: 'utf8' }).trim(); } catch (e) {}
    const lines = status.split(/\r?\n/).filter(Boolean);
    const EXPECT_MOD = ['assets/css/mobile.css', 'assets/css/style.css', 'assets/js/main.js', 'content.js', 'index.html'];
    /* QA's own outputs are tracked too; a re-run refreshes them without being a main-site edit. */
    const QA_FILES = ['qa/academy-qa.mjs', 'qa/academy-qa-report.md', 'qa/academy-qa-summary.json', 'qa/liquid-glass-fidelity.py', 'qa/liquid-glass-fidelity.md', 'qa/perf-liquid-glass.mjs', 'qa/qa-log.md', 'qa/qa-report.md', 'qa/qa-summary.json'];
    const allowedUntracked = (p) => p === 'academy/' || p.startsWith('academy/') || p === 'qa/perf-liquid-glass.mjs' || p === 'assets/js/bg-gradient-ascii.js' || QA_FILES.includes(p) || p.startsWith('qa/evidence/') || p.startsWith('qa/.tmp/') || p === 'qa/';
    const untracked = [];
    const modified = [];
    const deleted = [];
    const unexpected = [];
    /* files this round removes on purpose (all part of the academy glass rework) */
    const ALLOWED_DEL = ['academy/assets/liquid-glass-lens.png', 'tools/make-liquid-glass-lens.py'];
    for (const l of lines) {
      const p = l.slice(3).trim().replace(/^"|"$/g, '').replace(/\\/g, '/');
      if (l.startsWith('??')) {
        untracked.push(p);
        if (!allowedUntracked(p)) unexpected.push(l);
      } else if (l.slice(0, 2).includes('D')) {
        deleted.push(p);
        if (!ALLOWED_DEL.includes(p)) unexpected.push(l);
      } else {
        modified.push(p);
        if ((!EXPECT_MOD.includes(p) && !QA_FILES.includes(p) && !p.startsWith('academy/')) || !l.startsWith(' M')) unexpected.push(l);
      }
    }
    /* Any dirty main-site file must be one of the five CTA files (E1's release
       scope); academy/ includes the admin panel and public courses page. A
       clean tree means the v1.6.x change is already committed; a subset is
       fine when a later pass only retunes one of them (type, say). */
    const mainModified = modified.filter((p) => !QA_FILES.includes(p) && !p.startsWith('academy/'));
    const missingMod = EXPECT_MOD.filter((f) => !mainModified.includes(f));
    const mainScopeOk = mainModified.every((p) => EXPECT_MOD.includes(p));
    const read = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return ''; } };
    const index = read('index.html'), content = read('content.js'), mainJs = read('assets/js/main.js');
    const style = read('assets/css/style.css'), mobile = read('assets/css/mobile.css');
    const allLive = [index, content, mainJs, style, mobile, read('assets/js/mobile.js'), read('server.js'), read('sitemap.xml'), read('vercel.json'), read('package.json')].join('\n');
    const liveChecks = {
      indexHeroLink: /<a[^>]*id="hero-courses"[^>]*href="academy\/courses\.html"/.test(index),
      indexFootLink: /<a[^>]*id="footer-courses"[^>]*href="academy\/courses\.html"/.test(index),
      contentCopy: /coursesCta:\s*"See what's in session"/.test(content) && /coursesHref:\s*"academy\/courses\.html"/.test(content),
      mainJsWiring: /data-courses-cta/.test(mainJs) && /coursesHeroEl/.test(mainJs) && /coursesCta__word|\.courses-cta__word/.test(mainJs),
      styleWiring: /\.hero__courses\b/.test(style) && /\.footer__courses\b/.test(style) && /hero__courses\.is-live/.test(style),
      mobileWiring: /\.footer__courses\b/.test(mobile),
      noOldCredit: !/builtby|builtBy|built and designed|BTeMT|builtMark|hero-builtby|footer-builtby/i.test(allLive),
      noHangout: !/Hangout|hangout/i.test(style) && !/Hangout|hangout/i.test(mobile),
      academyRefs: ['index.html', 'content.js'].filter((f) => /academy/i.test(read(f))).sort().join(',') === 'content.js,index.html'
    };
    const liveOk = Object.values(liveChecks).every(Boolean);
    const ok = unexpected.length === 0 && mainScopeOk && liveOk;
    add('E1', 'main-site wiring is limited to the closing "See what\'s in session" CTA (desktop stage + phone footer); no old credit or Hangout left', ok,
      JSON.stringify({ modified, deleted, mainModified, missingMod, unexpected, liveChecks }), ['git status --porcelain', 'git diff'],
      'any main-site edits are confined to index.html, content.js, assets/js/main.js, assets/css/style.css and assets/css/mobile.css; both CTA links point at academy/courses.html; the old credit strings and Hangout font-face are gone');
    fs.writeFileSync(path.join(EV, 'git-state.json'), JSON.stringify({ status, diffStat, modified, untracked, liveChecks }, null, 2));
  } catch (e) { add('E1', 'main-site wiring limited to the closing CTA', false, 'exception: ' + e.message, [], ''); }

  /* ---------- P1/P2/P3: render set, exclusions, summary ---------- */
  let page = await newPage({ w: 1440, h: 900 });
  try {
    const text = await bodyText(page);
    const rects = await titleRects(page, expectedOrder);
    const missing = rects.filter((r) => !r.found).map((r) => r.title);
    const vOrder = visualOrder(rects);
    const orderOk = vOrder.join('|') === expectedOrder.join('|');
    add('P1', 'public page renders exactly the 5 published running courses in spec order', missing.length === 0 && orderOk,
      JSON.stringify({ expected: expectedOrder, visualOrder: vOrder, missing }), ['qa/evidence/academy/public-1440x900.png'],
      'open /academy/courses.html; cards are featured first, then start date');

    const leaked = hiddenTitles.filter((t) => text.includes(t));
    add('P2', 'upcoming / draft / ended courses are not on the public page', leaked.length === 0,
      JSON.stringify({ hidden: hiddenTitles, leaked }), [], 'seed has 1 upcoming, 1 draft, 1 ended; none of their titles may render');

    const summary = await page.evaluate(() => {
      const ledger = document.getElementById('ledger');
      if (ledger && ledger.innerText.trim()) return ledger.innerText.replace(/\s+/g, ' ').trim();
      const els = [...document.querySelectorAll('p, div, span, h2, h3, li')].filter((el) => {
        const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
        const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
        return t.length > 0 && t.length < 180 && /in session/i.test(t) && /\d/.test(t) && cs.display !== 'none';
      });
      els.sort((a, b) => (a.textContent.length - b.textContent.length));
      const el = els[0];
      if (!el) return null;
      const box = el.parentElement && el.parentElement.textContent.length < 220 ? el.parentElement : el;
      return box.textContent.replace(/\s+/g, ' ').trim();
    });
    const summaryOk = !!summary && /5/.test(summary) && /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/i.test(summary);
    add('P3', 'live summary line states the running count and term window', summaryOk, JSON.stringify({ summary }), [],
      'summary line derives from data, e.g. "5 courses in session · Nov 2026 – Feb 2027"');
  } catch (e) { add('P1', 'public render', false, 'exception: ' + e.message, [], ''); }
  try {
    /* ---------- P4: filter chips (facet chosen from the running set) ---------- */
    const chips = await page.evaluate(() => Array.from(document.querySelectorAll('[aria-pressed]')).filter((el) => {
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      return cs.display !== 'none' && r.width > 0;
    }).map((el) => ({ label: (el.textContent || '').replace(/\s+/g, ' ').trim(), pressed: el.getAttribute('aria-pressed') })));

    /* Category chips once at least two categories hold two or more running
       courses; otherwise the page filters by level so every chip splits the set. */
    const catCounts = new Map();
    running.forEach((c) => { const k = String(c.category || '').trim(); if (k) catCounts.set(k, (catCounts.get(k) || 0) + 1); });
    const facet = [...catCounts.values()].filter((n) => n >= 2).length >= 2 ? 'category' : 'level';
    const LEVEL_ORDER = ['Beginner', 'Intermediate', 'Advanced', 'All levels'];
    const facetValues = [...new Set(running.map((c) => String(c[facet] || '').trim()).filter(Boolean))];
    if (facet === 'level') facetValues.sort((a, b) => (LEVEL_ORDER.indexOf(a) + 1 || 99) - (LEVEL_ORDER.indexOf(b) + 1 || 99));
    const expectedChips = ['All', ...facetValues];
    const labels = chips.map((c) => c.label.toLowerCase());
    const hasAll = labels.some((l) => /^all\b/.test(l));
    const chipsOk = chips.length === expectedChips.length && hasAll && facetValues.every((v) => labels.includes(v.toLowerCase()));
    const allPressed = chips.filter((c) => c.pressed === 'true').length === 1;
    const chipRows = await page.evaluate(() => new Set(Array.from(document.querySelectorAll('#chips .chip')).map((el) => Math.round(el.getBoundingClientRect().top / 8))).size);

    const targetValue = facetValues[0];
    const targetExpected = running.filter((c) => String(c[facet] || '').trim() === targetValue).map((c) => c.title);
    const targetOthers = expectedOrder.filter((t) => !targetExpected.includes(t));
    const chipEl = (await page.evaluateHandle((v) => Array.from(document.querySelectorAll('#chips .chip')).find((el) => el.textContent.trim() === v) || null, targetValue)).asElement();
    let filterOk = false, filterCount = null, pressedAfter = null, statusText = null;
    if (chipEl) {
      await chipEl.click();
      await delay(300);
      const text = await bodyText(page);
      filterCount = expectedOrder.filter((t) => text.includes(t)).length;
      const still = hiddenTitles.filter((t) => text.includes(t)).length;
      pressedAfter = await chipEl.evaluate((el) => el.getAttribute('aria-pressed'));
      statusText = await page.evaluate(() => (document.getElementById('filter-status') || {}).textContent || null);
      filterOk = filterCount === targetExpected.length && targetExpected.every((t) => text.includes(t)) &&
        targetOthers.every((t) => !text.includes(t)) && still === 0 && pressedAfter === 'true';
    }
    add('P4', 'filter chips: All + each running ' + facet + ', one row, aria-pressed, filtering narrows the set to ' + targetExpected.length + ' of ' + running.length, chipsOk && allPressed && chipRows === 1 && filterOk,
      JSON.stringify({ chips, expectedChips, facet, chipRows, targetValue, filterCount, pressedAfter, statusText }), [],
      'with the seed the categories are too thin to split, so chips filter by level: click "' + targetValue + '"; only ' + targetExpected.length + ' cards remain and that chip is aria-pressed=true');

    // back to All
    const allChipEl = (await page.evaluateHandle(() => Array.from(document.querySelectorAll('#chips .chip')).find((el) => /^all\b/i.test(el.textContent.trim())) || null)).asElement();
    if (allChipEl) { await allChipEl.click(); await delay(250); }
    const backText = await bodyText(page);
    const restored = expectedOrder.filter((t) => backText.includes(t)).length;
    add('P4b', 'All chip restores the full set', restored === 5, JSON.stringify({ restored }), [],
      'after filtering, click All; five cards return');
  } catch (e) { add('P4', 'filter chips', false, 'exception: ' + e.message, [], ''); }

  try {
    /* ---------- P5: details expander keyboard ---------- */
    const kind = await page.evaluate(() => {
      if (document.querySelector('details')) return 'details';
      if (document.querySelector('button[aria-expanded]')) return 'button';
      return null;
    });
    let openOk = false, closeOk = false, ariaOk = false;
    if (kind === 'details') {
      const h = await page.$('details');
      const summary = await h.$('summary');
      await summary.focus();
      await page.keyboard.press('Enter');
      await delay(250);
      openOk = await h.evaluate((el) => el.open);
      /* native <details> exposes its expanded state without aria-expanded; a
         scripted expander must carry aria-expanded. Accept either. */
      const expanded = await h.evaluate((el) => el.getAttribute('aria-expanded') ||
        (el.querySelector('summary') || { getAttribute: () => null }).getAttribute('aria-expanded'));
      ariaOk = openOk && (expanded === null || expanded === 'true');
      await page.keyboard.press('Space');
      await delay(250);
      closeOk = await h.evaluate((el) => !el.open);
      await page.keyboard.press('Enter');
      await delay(250);
      await h.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await delay(200);
      await shot(page, 'public-expanded-1440x900.png');
      await shot(page, 'public-expanded-1440x900-full.png', true);
    } else if (kind === 'button') {
      const b = await page.$('button[aria-expanded]');
      await b.focus();
      await page.keyboard.press('Enter');
      await delay(250);
      openOk = (await b.evaluate((el) => el.getAttribute('aria-expanded'))) === 'true';
      ariaOk = openOk;
      await page.keyboard.press('Space');
      await delay(250);
      closeOk = (await b.evaluate((el) => el.getAttribute('aria-expanded'))) === 'false';
      await page.keyboard.press('Enter');
      await delay(250);
      await b.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await delay(200);
      await shot(page, 'public-expanded-1440x900.png');
      await shot(page, 'public-expanded-1440x900-full.png', true);
    }
    const expandedText = await page.evaluate(() => {
      const d = document.querySelector('details[open]');
      const b = document.querySelector('button[aria-expanded=true]');
      const el = d || b;
      if (!el) return null;
      const panel = el.querySelector('ul, ol, [class*=syllabus], [id]') || el.parentElement;
      return (panel ? panel.innerText : el.innerText).slice(0, 300);
    });
    add('P5', 'details expander is keyboard operable and exposes its expanded state', openOk && closeOk && ariaOk,
      JSON.stringify({ kind, openOk, closeOk, ariaOk, sample: expandedText }), ['qa/evidence/academy/public-expanded-1440x900.png'],
      'Tab to the first "Details & syllabus", press Enter to open, Space to close');
  } catch (e) { add('P5', 'details expander', false, 'exception: ' + e.message, [], ''); }

  try {
    /* ---------- P6: progress bars ---------- */
    const bars = await page.evaluate(() => [...document.querySelectorAll('[role=progressbar]')].map((el) => {
      const card = el.closest('.card');
      const fill = el.querySelector('.bar__fill');
      return {
        now: el.getAttribute('aria-valuenow'), min: el.getAttribute('aria-valuemin'), max: el.getAttribute('aria-valuemax'),
        label: el.getAttribute('aria-label') || el.getAttribute('aria-labelledby'),
        spoken: el.getAttribute('aria-valuetext'),
        visible: card ? ((card.querySelector('.card__session') || {}).textContent || '').trim() : '',
        fill: fill ? fill.style.width : null
      };
    }));
    /* "Session N of M" is the session now in progress (completed + 1, capped
       at planned); the fill width, aria-valuenow and the visible label must
       all report that same N. */
    const expectedBars = running.map((c) => {
      const planned = c.sessions.planned;
      const current = Math.min(planned, Math.max(0, Number(c.sessions.completed) || 0) + 1);
      return { now: String(current), max: String(planned), fill: Math.round((current / planned) * 100) + '%' };
    });
    const barsOk = bars.length === expectedBars.length && bars.every((b) => b.now !== null && b.max !== null && b.min === '0' &&
      Number(b.now) >= 0 && Number(b.now) <= Number(b.max) &&
      b.visible === 'Session ' + b.now + ' of ' + b.max && b.spoken === b.visible &&
      b.fill === Math.round((Number(b.now) / Number(b.max)) * 100) + '%') &&
      expectedBars.every((e) => bars.some((b) => b.now === e.now && b.max === e.max && b.fill === e.fill));
    add('P6', 'progress bars: visible "Session N of M", aria-valuenow/valuetext and fill width all report the same session', barsOk,
      JSON.stringify({ bars, expectedBars }), [], 'each card shows "Session N of M" (N = completed + 1, capped at planned); role=progressbar now/max and .bar__fill width match that N');
  } catch (e) { add('P6', 'progress bars', false, 'exception: ' + e.message, [], ''); }

  try {
    /* ---------- P7: seats text ---------- */
    const text = await bodyText(page);
    const seatsOk = /3 seats? left/i.test(text) && /Full\s*[—–-]\s*enquire/i.test(text) && !/waitlist/i.test(text);
    const negative = /-\s*\d+\s+seats?/i.test(text) || /−\s*\d+\s+seats?/i.test(text);
    add('P7', 'seats state shows "3 seats left" (15/18) and "Full — enquire" (14/14), never negative or a promised waitlist', seatsOk && !negative,
      JSON.stringify({ threeLeft: (text.match(/\d+\s+seats?\s+left/gi) || []), full: (text.match(/Full\s*[—–-]\s*\w+/gi) || []), negative, mentionsWaitlist: /waitlist/i.test(text) }),
      [], 'seed: Applied 15/18, Micro 13/16, Vision 14/14');

    /* ---------- P8: dates human readable ---------- */
    /* dates are glued with non-breaking spaces (21\u00A0Nov\u00A02026) so a key-fact
       cell can only wrap a range at its dash; compare on plain spaces */
    const plainText = text.replace(/\u00A0/g, ' ');
    const iso = plainText.match(/\b20\d\d-\d\d-\d\d\b/g) || [];
    const human = /21 Nov 2026/.test(plainText);
    add('P8', 'dates render as "21 Nov 2026", not raw ISO', iso.length === 0 && human,
      JSON.stringify({ isoHits: iso.slice(0, 5), has21Nov2026: human, nonBreakingDates: /\d\u00A0[A-Z][a-z]{2}\u00A0\d{4}/.test(text) }), [], 'body text only (datetime attributes are fine); dates use non-breaking spaces inside the day-month-year');
  } catch (e) { add('P7', 'seats/dates', false, 'exception: ' + e.message, [], ''); }

  try {
    /* ---------- P11/P12: headings + metadata ---------- */
    const meta = await page.evaluate(() => ({
      lang: document.documentElement.getAttribute('lang'),
      description: (document.querySelector('meta[name=description]') || {}).content || '',
      themeColor: (document.querySelector('meta[name=theme-color]') || {}).content || '',
      headings: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter((el) => {
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.closest('[hidden]');
      }).map((el) => ({ level: Number(el.tagName[1]), text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) })),
      title: document.title
    }));
    let orderOk = true, jump = null;
    for (let i = 1; i < meta.headings.length; i++) {
      if (meta.headings[i].level - meta.headings[i - 1].level > 1) { orderOk = false; jump = [meta.headings[i - 1], meta.headings[i]]; }
    }
    const h1s = meta.headings.filter((h) => h.level === 1).length;
    const metaOk = meta.lang === 'en' && meta.description.trim().length > 20 && /#17191B/i.test(meta.themeColor);
    add('P11', 'heading order h1 → h2 → h3, exactly one h1', orderOk && h1s === 1,
      JSON.stringify({ headings: meta.headings.slice(0, 12), jump }), [], 'no level may be skipped');
    add('P12', 'lang=en, meta description, theme-color #17191B', metaOk,
      JSON.stringify({ lang: meta.lang, description: meta.description.slice(0, 90), themeColor: meta.themeColor, title: meta.title }), [],
      'head metadata from SPEC item 7');
  } catch (e) { add('P11', 'headings/metadata', false, 'exception: ' + e.message, [], ''); }

  try {
    /* ---------- P13: footer closing link (replaces the studio credit) ---------- */
    const credit = await page.evaluate(() => {
      const all = [...document.querySelectorAll('footer.colophon a.colophon__courses')];
      const visible = all.filter((a) => { const cs = getComputedStyle(a); const r = a.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0; });
      const cta = visible[0] || all[0];
      if (!cta) return { found: false };
      const cs = getComputedStyle(cta);
      const txt = cta.innerText.replace(/\s+/g, ' ').trim();
      return {
        found: true, links: all.length, visibleCount: visible.length, text: txt,
        href: cta.getAttribute('href'), tag: cta.tagName,
        font: cs.fontFamily, weight: Number(cs.fontWeight), fontSize: parseFloat(cs.fontSize),
        color: cs.color, inFooter: !!cta.closest('footer.colophon'),
        horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        selfLink: (cta.getAttribute('href') || '').startsWith('#'),
        legacyCredit: /built and designed|BTeMT/i.test(document.body.innerText) || !!document.querySelector('.builtby__mark, .builtby__mark-part'),
        cormorantLoaded: document.fonts ? document.fonts.check('600 16px "Cormorant Garamond"') : null
      };
    });
    const homeHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const homeContact = /id="contact"/.test(homeHtml) && /id="m-contact"/.test(homeHtml);
    const ok = credit.found && credit.tag === 'A' && credit.links === 2 && credit.visibleCount === 1 &&
      credit.text === 'Enquire about a course →' && credit.href === '/index.html#contact' &&
      homeContact && !credit.selfLink && credit.inFooter &&
      /cormorant/i.test(credit.font) && credit.weight >= 600 && credit.fontSize >= 19 &&
      !credit.legacyCredit && credit.cormorantLoaded && credit.horizontalOverflow <= 1;
    add('P13', 'footer closing link: "Enquire about a course →" to the main site contact (desktop /index.html#contact, phone /index.html#m-contact), Cormorant Garamond 600 19px+; no studio credit left', ok,
      JSON.stringify(credit), ['qa/evidence/academy/public-1440x900.png'], 'the footer ends with one visible link reading "Enquire about a course →" pointing at /index.html#contact on desktop (and /index.html#m-contact on phones), never back at #main; the old "built and designed by BTeMT\'S studio" credit and its markup are gone');
  } catch (e) { add('P13', 'footer closing link', false, 'exception: ' + e.message, [], ''); }

  try {
    /* ---------- P13b: one featured card fills the grid; captions never collide ---------- */
    const readLayout = async (pg) => {
      await delay(500);
      return pg.evaluate(() => {
        const grid = document.getElementById('grid');
        const gcs = getComputedStyle(grid);
        const tracks = gcs.gridTemplateColumns.split(' ').filter(Boolean);
        const gap = parseFloat(gcs.columnGap) || 0;
        const colW = parseFloat(tracks[0]) || 0;
        const cards = [...grid.querySelectorAll('.card')];
        /* rows = clusters of card tops (24px tolerance for sub-pixel layout) */
        const rowTops = [];
        cards.map((c) => c.getBoundingClientRect().top + window.scrollY).sort((a, b) => a - b)
          .forEach((t) => { if (!rowTops.length || t - rowTops[rowTops.length - 1] > 24) rowTops.push(t); });
        const tops = rowTops;
        const featured = cards.filter((c) => c.classList.contains('card--featured'))
          .map((c) => ((c.querySelector('.card__title') || {}).textContent || '').trim());
        const filled = cards.reduce((n, c) => n + Math.max(1, Math.round((c.getBoundingClientRect().width + gap) / (colW + gap))), 0);
        const collisions = [];
        cards.forEach((card) => {
          const title = ((card.querySelector('.card__title') || {}).textContent || '').trim();
          card.querySelectorAll('.card__row').forEach((row) => {
            const dt = row.querySelector('dt'), dd = row.querySelector('dd');
            if (!dt || !dd) return;
            const a = dt.getBoundingClientRect(), b = dd.getBoundingClientRect();
            if (a.right > b.left + 0.5 || dt.scrollWidth > dt.clientWidth + 1) {
              collisions.push({ title, label: dt.textContent.trim(), dtRight: Math.round(a.right), ddLeft: Math.round(b.left), dtScroll: dt.scrollWidth, dtClient: dt.clientWidth });
            }
          });
        });
        return { cols: tracks.length, rows: tops.length, cards: cards.length, filled, featured, collisions };
      });
    };
    const lay1440 = await readLayout(page);
    const p768 = await newPage({ w: 768, h: 1024 });
    const lay768 = await readLayout(p768);
    await p768.close();
    const p390 = await newPage({ w: 390, h: 844 });
    const lay390 = await readLayout(p390);
    await p390.close();
    const complete = (l) => l.cols > 0 && l.cards === running.length && l.filled === l.cols * l.rows;
    const oneFeatured = [lay1440, lay768, lay390].every((l) => l.featured.length === 1 && l.featured[0] === expectedOrder[0]);
    const ok = complete(lay1440) && complete(lay768) && complete(lay390) && oneFeatured &&
      [lay1440, lay768, lay390].every((l) => l.collisions.length === 0);
    add('P13b', 'only the lead course is featured, every grid row is completely filled, and card captions never touch their values', ok,
      JSON.stringify({ lay1440, lay768, lay390 }), ['qa/evidence/academy/public-1440x900.png', 'qa/evidence/academy/public-390x844-full.png'],
      'at 1440/768/390 every card row fills all its columns (5 cards, only the lead spans 2 on desktop), one card carries "In focus", and no dt crosses into its dd');
  } catch (e) { add('P13b', 'grid fill + caption collision', false, 'exception: ' + e.message, [], ''); }

  try {
    /* ---------- P21: key-facts typography pass (Lens's fine-print item) ---------- */
    /* the Liquid Glass cards lift their secondary ink locally so labels stay AA on the clearer pane */
const INK1 = 'rgb(242, 245, 245)', INK2 = 'rgb(234, 240, 241)', INK3 = 'rgb(224, 232, 234)';
    const readFacts = async (pg) => {
      await delay(400);
      return pg.evaluate(() => {
        const cards = [...document.querySelectorAll('#grid .card')];
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          interLoaded: document.fonts ? [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Inter' && f.status === 'loaded') : false,
          interCheck: document.fonts ? document.fonts.check('600 10px "Inter"') : false,
          cards: cards.map((card) => {
            const meta = card.querySelector('.card__meta');
            const mcs = meta ? getComputedStyle(meta) : null;
            const cells = [...card.querySelectorAll('.card__fact')].map((cell) => {
              const dt = cell.querySelector('dt'), dd = cell.querySelector('dd');
              const dcs = getComputedStyle(dt), vcs = getComputedStyle(dd);
              const cr = cell.getBoundingClientRect(), dr = dd.getBoundingClientRect(), lr = dt.getBoundingClientRect();
              return {
                label: dt.textContent.trim(), value: dd.textContent.trim(),
                dtFont: dcs.fontFamily.split(',')[0].replace(/["']/g, ''), dtWeight: Number(dcs.fontWeight), dtSize: parseFloat(dcs.fontSize),
                dtTransform: dcs.textTransform, dtAdjust: dcs.fontSizeAdjust, dtColor: dcs.color,
                ddWeight: Number(vcs.fontWeight), ddSize: parseFloat(vcs.fontSize), ddColor: vcs.color,
                overflow: dd.scrollWidth - dd.clientWidth,
                inside: dr.left >= cr.left - 0.5 && dr.right <= cr.right + 0.5,
                labelAbove: lr.bottom <= dr.top + 1,
                col: Math.round(cr.left), row: Math.round(cr.top),
              };
            });
            const lead = card.querySelector('.card__row');
            const ldt = lead ? lead.querySelector('dt') : null, ldd = lead ? lead.querySelector('dd') : null;
            return {
              title: (card.querySelector('.card__title') || {}).textContent.trim(),
              cols: mcs ? mcs.gridTemplateColumns.split(' ').filter(Boolean).length : 0,
              cells,
              lead: lead ? {
                label: ldt.textContent.trim(), value: ldd.textContent.trim(),
                dtFont: getComputedStyle(ldt).fontFamily.split(',')[0].replace(/["']/g, ''),
                dtSize: parseFloat(getComputedStyle(ldt).fontSize), dtWeight: Number(getComputedStyle(ldt).fontWeight),
                ddSize: parseFloat(getComputedStyle(ldd).fontSize), ddColor: getComputedStyle(ldd).color,
                collide: ldt.getBoundingClientRect().right > ldd.getBoundingClientRect().left + 0.5,
              } : null,
            };
          }),
        };
      });
    };
    const factRows = [];
    for (const [w, h] of [[1440, 900], [768, 1024], [390, 844], [320, 568]]) {
      const pg = w === 1440 ? page : await newPage({ w, h });
      const r = await readFacts(pg);
      if (w !== 1440) await pg.close();
      const cellOk = (c) => c.dtFont === 'Inter' && c.dtWeight === 600 && c.dtSize === 10 && c.dtTransform === 'uppercase' &&
        c.dtAdjust === 'none' && c.dtColor === INK3 && c.ddWeight >= 500 && c.ddSize >= 16 && c.ddColor === INK1 &&
        c.overflow <= 1 && c.inside && c.labelAbove;
      const cardsOk = r.cards.length === running.length && r.cards.every((c) => {
        const labels = c.cells.map((x) => x.label);
        const twoCols = new Set(c.cells.map((x) => x.col)).size === 2;
        const twoRows = new Set(c.cells.map((x) => x.row)).size === 2;
        return c.cols === 2 && c.cells.length === 4 && labels.join('|') === 'Schedule|Term|Format|Fee' &&
          twoCols && twoRows && c.cells.every(cellOk) &&
          c.lead && c.lead.label === 'Instructor' && c.lead.dtFont === 'Inter' && c.lead.dtWeight === 600 &&
          c.lead.dtSize === 10 && c.lead.ddSize === 15 && c.lead.ddColor === INK2 && !c.lead.collide;
      });
      const firstTerm = r.cards[0] ? (r.cards[0].cells.find((x) => x.label === 'Term') || {}).value : '';
      const termNbsp = firstTerm === '21\u00A0Nov\u00A02026 — 27\u00A0Jan\u00A02027';
      const first = r.cards[0];
      factRows.push({
        vp: w + 'x' + h, ok: r.overflow <= 1 && r.interLoaded && r.interCheck && termNbsp && cardsOk,
        overflow: r.overflow, interLoaded: r.interLoaded, interCheck: r.interCheck, termNbsp,
        ddSizes: [...new Set(r.cards.flatMap((c) => c.cells.map((x) => x.ddSize)))],
        sample: first ? {
          cols: first.cols, lead: first.lead,
          cells: first.cells.map((x) => ({ l: x.label, v: x.value, dt: [x.dtFont, x.dtWeight, x.dtSize, x.dtAdjust, x.dtColor], dd: [x.ddWeight, x.ddSize, x.ddColor], ov: x.overflow }))
        } : null,
      });
    }
    add('P21', 'key facts read at body size: a 2x2 grid of Schedule/Term/Format/Fee in 17px ink-1 (16px on phones) under 10px Inter 600 micro-labels, instructor kept as a quiet byline, dates glued with non-breaking spaces', factRows.every((r) => r.ok),
      JSON.stringify(factRows.map((r) => ({ vp: r.vp, ok: r.ok, ddSizes: r.ddSizes, termNbsp: r.termNbsp, inter: [r.interLoaded, r.interCheck], overflow: r.overflow }))),
      ['qa/evidence/academy/public-1440x900.png', 'qa/evidence/academy/public-390x844-full.png'],
      'every card: dl.card__meta is 2 columns with four .card__fact cells (dt Inter 600 10px ink-3, dd >= 16px weight >= 500 ink-1, no overflow or overlap), instructor row stays 15px ink-2, Inter is loaded, and Term = "21\u00A0Nov\u00A02026 — 27\u00A0Jan\u00A02027"; checked at 1440/768/390/320');
  } catch (e) { add('P21', 'key-facts typography', false, 'exception: ' + e.message, [], ''); }

  try {
    /* ---------- P22: ledger carries the timezone note; filter row is tidy ---------- */
    const readTidy = (pg) => pg.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top + scrollY), b: Math.round(r.bottom + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };
      const ledger = q('#ledger'), tz = q('#ledger-tz'), chips = q('#chips'), grid = q('#grid'), status = q('#filter-status'), count = q('#ledger-count');
      return {
        tzText: tz ? tz.textContent.replace(/\u00A0/g, ' ').trim() : null,
        tzInLedger: !!(tz && ledger && ledger.contains(tz)),
        tzHidden: tz ? (tz.hidden || getComputedStyle(tz).display === 'none' || tz.getBoundingClientRect().width === 0) : null,
        ledger: box(ledger), tz: box(tz), count: box(count), chips: box(chips), grid: box(grid),
        statusText: status ? status.textContent.trim() : null,
        statusHidden: status ? (status.hidden || getComputedStyle(status).display === 'none' || status.getBoundingClientRect().width === 0) : null,
        statusBox: box(status),
        gapLedgerChips: ledger && chips ? Math.round(chips.getBoundingClientRect().top - ledger.getBoundingClientRect().bottom) : null,
        gapChipsGrid: chips && grid ? Math.round(grid.getBoundingClientRect().top - chips.getBoundingClientRect().bottom) : null,
      };
    });
    const tidy1440 = await readTidy(page);
    const p390t = await newPage({ w: 390, h: 844 });
    const tidy390 = await readTidy(p390t);
    const chip390 = (await p390t.evaluateHandle(() => document.querySelectorAll('#chips .chip')[1] || null)).asElement();
    let filtered390 = null;
    if (chip390) {
      await chip390.click(); await delay(400);
      const f = await readTidy(p390t);
      filtered390 = { statusText: f.statusText, statusHidden: f.statusHidden, tzHidden: f.tzHidden, gapChipsGrid: f.gapChipsGrid, statusBox: f.statusBox, chips: f.chips };
    }
    await p390t.close();

    const chip1440 = (await page.evaluateHandle(() => document.querySelectorAll('#chips .chip')[1] || null)).asElement();
    let filtered1440 = null, restored1440 = null;
    if (chip1440) {
      await chip1440.click(); await delay(400);
      const f = await readTidy(page);
      filtered1440 = { statusText: f.statusText, statusHidden: f.statusHidden, tzHidden: f.tzHidden, gapLedgerChips: f.gapLedgerChips, gapChipsGrid: f.gapChipsGrid, statusBox: f.statusBox, chips: f.chips };
      await page.evaluate(() => { const b = [...document.querySelectorAll('#chips .chip')].find((x) => /^All$/i.test(x.textContent.trim())); if (b) b.click(); });
      await delay(400);
      const r = await readTidy(page);
      restored1440 = { statusText: r.statusText, statusHidden: r.statusHidden, tzHidden: r.tzHidden, gapLedgerChips: r.gapLedgerChips, gapChipsGrid: r.gapChipsGrid };
    }
    const tzOk = (t) => t.tzText === 'All times Tehran (UTC+3:30)' && t.tzInLedger && t.tzHidden === false;
    const deskOk = tzOk(tidy1440) && tidy1440.statusHidden === true && !tidy1440.statusText &&
      tidy1440.tz.t <= tidy1440.count.b && Math.abs(tidy1440.ledger.r - tidy1440.tz.r) <= 2 &&
      tidy1440.gapLedgerChips >= 16 && tidy1440.gapLedgerChips <= 32 &&
      tidy1440.gapChipsGrid >= 10 && tidy1440.gapChipsGrid <= 22;
    const phoneOk = tzOk(tidy390) && tidy390.statusHidden === true && !tidy390.statusText &&
      Math.abs(tidy390.tz.l - tidy390.ledger.l) <= 1 && tidy390.tz.t >= tidy390.count.b - 2 &&
      tidy390.gapLedgerChips >= 14 && tidy390.gapLedgerChips <= 30 &&
      tidy390.gapChipsGrid >= 8 && tidy390.gapChipsGrid <= 22;
    const filteredOk = !!filtered390 && filtered390.statusHidden === false && /^Showing \d+ of 5 — \w+/.test(filtered390.statusText) &&
      !/Tehran/i.test(filtered390.statusText) && filtered390.tzHidden === false && filtered390.gapChipsGrid <= 48 &&
      !!filtered1440 && filtered1440.statusHidden === false && /^Showing \d+ of 5 — \w+/.test(filtered1440.statusText) &&
      !/Tehran/i.test(filtered1440.statusText) && filtered1440.tzHidden === false &&
      Math.abs(filtered1440.statusBox.t - (filtered1440.chips.t + (filtered1440.chips.h - filtered1440.statusBox.h) / 2)) <= 8 &&
      filtered1440.gapLedgerChips >= 16 && filtered1440.gapLedgerChips <= 32 &&
      !!restored1440 && restored1440.statusHidden === true && !restored1440.statusText && restored1440.tzHidden === false;
    add('P22', 'filter row is tidy: the timezone note lives in the ledger (right end on desktop, stacked left on phones), nothing sits under the All view, and the status line appears only while a filter is active', deskOk && phoneOk && filteredOk,
      JSON.stringify({
        d1440: { tz: tidy1440.tz, ledger: tidy1440.ledger, count: tidy1440.count, gaps: [tidy1440.gapLedgerChips, tidy1440.gapChipsGrid], status: [tidy1440.statusText, tidy1440.statusHidden] },
        m390: { tz: tidy390.tz, ledger: tidy390.ledger, count: tidy390.count, gaps: [tidy390.gapLedgerChips, tidy390.gapChipsGrid], status: [tidy390.statusText, tidy390.statusHidden] },
        filtered390, filtered1440, restored1440,
      }), ['qa/evidence/academy/public-1440x900.png', 'qa/evidence/academy/public-390x844.png'],
      'ledger-to-chips gap ~23px and chips-to-cards ~16px at 1440 (was 54/26); #ledger-tz sits at the right end of the ledger on desktop and stacks under the count on phones; #filter-status is hidden on All and reads "Showing N of 5 — <facet>" only while filtered');
  } catch (e) { add('P22', 'tidy filter row + timezone note', false, 'exception: ' + e.message, [], ''); }

  try {
    /* ---------- P19: one quiet Enquire link per card to the main site's contact ---------- */
    const readEnquire = (pg) => pg.evaluate(() => [...document.querySelectorAll('#grid .card')].map((card) => {
      const links = [...card.querySelectorAll('.card__enquire-link')];
      const visible = links.filter((a) => { const cs = getComputedStyle(a); const r = a.getBoundingClientRect(); return cs.display !== 'none' && r.width > 0; });
      return {
        title: ((card.querySelector('.card__title') || {}).textContent || '').trim(),
        total: links.length, visibleCount: visible.length,
        href: visible[0] ? visible[0].getAttribute('href') : null,
        label: visible[0] ? visible[0].getAttribute('aria-label') : null,
        text: visible[0] ? visible[0].innerText.replace(/\s+/g, ' ').trim() : null,
        target: visible[0] ? visible[0].target : null
      };
    }));
    const enquire = await readEnquire(page);
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const anchorsExist = /id="contact"/.test(indexHtml) && /id="m-contact"/.test(indexHtml);
    const phoneP = await newPage({ w: 390, h: 844 });
    const phoneEnquire = await readEnquire(phoneP);
    const phoneFoot = await phoneP.evaluate(() => {
      const all = [...document.querySelectorAll('footer.colophon a.colophon__courses')];
      const visible = all.filter((a) => { const cs = getComputedStyle(a); const r = a.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0; });
      return {
        links: all.length, visibleCount: visible.length,
        href: visible[0] ? visible[0].getAttribute('href') : null,
        text: visible[0] ? visible[0].innerText.replace(/\s+/g, ' ').trim() : null
      };
    });
    await phoneP.close();
    const deskOk = enquire.length === running.length && enquire.every((e) => e.visibleCount === 1 && e.href === '/index.html#contact' && /^Enquire about /i.test(e.label || '') && /^Enquire about this course\b/.test(e.text || '') && !e.target && !/Inquire/i.test(e.text || ''));
    const phoneOk = phoneEnquire.length === running.length && phoneEnquire.every((e) => e.visibleCount === 1 && e.href === '/index.html#m-contact');
    const phoneFootOk = phoneFoot.links === 2 && phoneFoot.visibleCount === 1 && phoneFoot.href === '/index.html#m-contact' && phoneFoot.text === 'Enquire about a course →';
    add('P19', 'each card and the footer end with one quiet "Enquire about this course →" / "Enquire about a course →" link (British spelling) to the main site contact section (desktop #contact, phone #m-contact)', deskOk && phoneOk && phoneFootOk && anchorsExist,
      JSON.stringify({ enquire, phoneEnquire, phoneFoot, anchorsExist }), [], 'one visible Enquire link per card at 1440 (href /index.html#contact) and at 390 (href /index.html#m-contact), and the phone footer CTA points at /index.html#m-contact; both anchors exist in index.html');
  } catch (e) { add('P19', 'enquire links', false, 'exception: ' + e.message, [], ''); }

  try {
    /* ---------- P9/P10: console + overflow at 3 viewports ---------- */
    const rows = [];
    for (const [w, h] of [[390, 844], [768, 1024], [1440, 900]]) {
      const p = w === 1440 ? page : await newPage({ w, h });
      const of = await overflow(p);
      const errs = p.qa.errors.slice(), pe = p.qa.pageerrors.slice(), failed = p.qa.failed.slice();
      const external = p.qa.requests.filter((u) => !u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:'));
      rows.push({ vp: w + 'x' + h, overflow: of, errors: errs, pageerrors: pe, failed, external });
      if (w === 390) { await shot(p, 'public-390x844.png'); await shot(p, 'public-390x844-full.png', true); }
      if (w === 768) await shot(p, 'public-768x1024.png');
      if (w !== 1440) await p.close();
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await delay(150);
    await shot(page, 'public-1440x900.png');
    await shot(page, 'public-1440x900-full.png', true);
    const ok = rows.every((r) => r.overflow <= 1 && !r.errors.length && !r.pageerrors.length && !r.failed.length && !r.external.length);
    add('P9', 'no console errors, page errors or failed requests on the public page', ok,
      JSON.stringify(rows), ['qa/evidence/academy/public-1440x900.png'], 'load at 390/768/1440 and inspect console + network');
    add('P10', 'no horizontal overflow at 390/768/1440', rows.every((r) => r.overflow <= 1),
      JSON.stringify(rows.map((r) => ({ vp: r.vp, overflow: r.overflow }))), ['qa/evidence/academy/public-390x844.png'],
      'documentElement.scrollWidth - clientWidth <= 1');
    fs.writeFileSync(path.join(EV, 'public-viewports.json'), JSON.stringify(rows, null, 2));
  } catch (e) { add('P9', 'public console/overflow', false, 'exception: ' + e.message, [], ''); }

  try {
    /* ---------- P17: reduced motion ---------- */
    const p = await newPage({ w: 1440, h: 900, reduced: true });
    const anim = await p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => ({
      name: a.animationName || 'unknown',
      duration: a.effect ? a.effect.getTiming().duration : null,
      iterations: a.effect ? a.effect.getTiming().iterations : null
    })));
    const infinite = anim.filter((a) => a.iterations === Infinity || a.iterations === 'Infinity');
    const of = await overflow(p);
    add('P17', 'prefers-reduced-motion leaves the page static (no running/infinite animations)', infinite.length === 0 && of <= 1,
      JSON.stringify({ running: anim.slice(0, 10), infinite }), [], 'emulate reduce, check document.getAnimations()');
    await p.close();
  } catch (e) { add('P17', 'reduced motion', false, 'exception: ' + e.message, [], ''); }

  await page.close();
}

/* -------------------- public page data-driven states ------------------ */
async function runPublicStates() {
  try {
    const route = { mode: 'empty' };
    const handler = (req) => {
      if (route.mode === 'abort') return req.abort('failed');
      if (route.mode === 'empty') {
        const onlyHidden = seedCourses.filter((c) => !(c.published === true && c.status === 'running'));
        return req.respond({ status: 200, contentType: 'application/json', body: envelope(onlyHidden) });
      }
      if (route.mode === 'over') {
        const courses = seedCourses.map((c) => c.id === 'crs_applied-robotics-foundations' ? { ...c, enrolled: 20 } : c);
        return req.respond({ status: 200, contentType: 'application/json', body: envelope(courses) });
      }
      if (route.mode === 'edge') {
        const base = running[0];
        const mk = (n, over) => ({ ...base, id: 'crs_edge-' + n, title: 'Edge Course ' + n, featured: false, ...over });
        const courses = [
          mk(1, { category: '  Robotics  ', level: ' Beginner ', startDate: '2026-02-30', endDate: '2026-06-30' }),
          mk(2, { category: 'Robotics', level: 'Beginner' }),
          mk(3, { category: '  Vision  ', level: 'Intermediate' }),
          mk(4, { category: 'Vision', level: 'Intermediate' }),
          mk(5, { category: '__proto__', level: 'Advanced' }),
          mk(6, { category: '__proto__', level: 'Advanced' }),
          mk(7, { category: 'toString', level: 'Advanced' })
        ];
        return req.respond({ status: 200, contentType: 'application/json', body: envelope(courses) });
      }
      return req.continue();
    };
    const page = await newPage({ route: { handle: handler }, w: 1440, h: 900 });
    const text = await bodyText(page);
    const emptyOk = /no courses are running/i.test(text) && expectedOrder.filter((t) => text.includes(t)).length === 0;
    add('P14', 'empty state when the running set is empty', emptyOk, JSON.stringify({ text: text.replace(/\s+/g, ' ').slice(0, 300) }), [],
      'intercept data/courses.json with only upcoming/draft/ended courses');
    await page.close();

    /* error + retry */
    route.mode = 'abort';
    const p2 = await newPage({ route: { handle: handler }, w: 1440, h: 900 });
    const errText = await bodyText(p2);
    const retry = await textControl(p2, /retry|try again/i, { root: 'body' });
    const errorOk = /could not|couldn.t|unable|error|failed|something went wrong/i.test(errText) && !!retry;
    route.mode = 'pass';
    let recovered = false;
    if (retry) {
      await retry.click();
      recovered = await waitText(p2, /Applied Robotics Foundations/, 8000);
    }
    add('P15', 'error state with Retry, and Retry recovers after the request succeeds', errorOk && recovered,
      JSON.stringify({ errorOk, hasRetry: !!retry, recovered, text: errText.replace(/\s+/g, ' ').slice(0, 220) }), [],
      'abort data/courses.json, expect an error message + Retry; restore the route and click Retry');
    await p2.close();

    /* over-capacity enrolment never goes negative */
    route.mode = 'over';
    const p3 = await newPage({ route: { handle: handler }, w: 1440, h: 900 });
    const t3 = await bodyText(p3);
    const neg = /-\s*\d+\s+seats?/i.test(t3) || /−\s*\d+\s+seats?/i.test(t3);
    const full = /Full\s*[—–-]\s*enquire/i.test(t3);
    add('P16', 'enrolled > capacity clamps seats to "Full — enquire", never negative', full && !neg && !/waitlist/i.test(t3),
      JSON.stringify({ full, neg, seats: t3.match(/[^\n]{0,30}seats?[^\n]{0,30}/gi) }), [],
      'intercept the seed with Applied enrolled=20, capacity=18');
    await p3.close();

    /* trimmed / prototype-named categories and an impossible calendar date */
    route.mode = 'edge';
    const p4 = await newPage({ route: { handle: handler }, w: 1440, h: 900 });
    const edgeTitles = ['Edge Course 1', 'Edge Course 2', 'Edge Course 3', 'Edge Course 4', 'Edge Course 5', 'Edge Course 6', 'Edge Course 7'];
    const edgeChips = await p4.evaluate(() => Array.from(document.querySelectorAll('#chips .chip')).map((el) => el.textContent.trim()));
    const beforeClick = (await bodyText(p4)).replace(/\u00A0/g, ' ');
    const dateOk = beforeClick.includes('Edge Course 1') && !/Mar 2026/.test(beforeClick) && !/2026-02-30/.test(beforeClick) && beforeClick.includes('30 Jun 2026');
    const clickChip = async (label) => {
      const h = (await p4.evaluateHandle((v) => Array.from(document.querySelectorAll('#chips .chip')).find((el) => el.textContent.trim() === v) || null, label)).asElement();
      if (!h) return null;
      await h.click();
      await delay(280);
      const t = await bodyText(p4);
      return edgeTitles.filter((x) => t.includes(x));
    };
    const protoShown = await clickChip('__proto__');
    const visionShown = await clickChip('Vision');
    const protoOk = !!protoShown && protoShown.length === 2 && protoShown.includes('Edge Course 5') && protoShown.includes('Edge Course 6');
    const trimmedOk = !!visionShown && visionShown.length === 2 && visionShown.includes('Edge Course 3') && visionShown.includes('Edge Course 4');
    const chipsEdgeOk = ['All', 'Robotics', 'Vision', '__proto__', 'toString'].every((v) => edgeChips.includes(v)) && edgeChips.length === 5;
    add('P20', 'robust data: trimmed and prototype-named categories filter correctly; an impossible date (2026-02-30) is not rolled over to 2 Mar 2026', dateOk && chipsEdgeOk && protoOk && trimmedOk,
      JSON.stringify({ edgeChips, dateOk, protoShown, visionShown }), [],
      'serve categories "  Robotics  ", "  Vision  ", "__proto__", "toString" and startDate 2026-02-30; chips trim to 4 categories, "__proto__" shows its 2 cards, "Vision" shows both padded and plain, and no March date appears');
    await p4.close();
  } catch (e) { add('P14', 'public data states', false, 'exception: ' + e.message, [], ''); }
}

/* ============================ admin panel ============================ */
const ADMIN_SEL = {
  user: ['#username', 'input[name=username]', 'input[autocomplete=username]'],
  pass: ['#password', 'input[name=password]', 'input[autocomplete=current-password]'],
  submit: ['#login-submit', '#gate-form button[type=submit]', '.gate__submit']
};
const SESSION_COOKIE = 'nrm_admin_session';

async function adminStore(page) {
  return page.evaluate((k) => {
    const raw = localStorage.getItem(k);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return { parseError: e.message, raw: raw.slice(0, 200) }; }
  }, STORE_KEY);
}

async function adminTitles(page) {
  return page.evaluate(() => document.body.innerText);
}

async function tileMap(page) {
  /* The admin exposes the overview tiles by id (#tile-total, #tile-running,
     #tile-upcoming, #tile-drafts, #tile-enrolled). */
  return page.evaluate(() => {
    const byId = {};
    for (const id of ['tile-total', 'tile-running', 'tile-upcoming', 'tile-drafts', 'tile-ended', 'tile-enrolled']) {
      const el = document.getElementById(id);
      if (el) byId[id.replace('tile-', '')] = (el.textContent || '').replace(/\s+/g, ' ').trim();
    }
    return byId;
  });
}

async function adminVisible(page) {
  return page.evaluate(() => {
    const app = document.getElementById('app');
    return !!(app && !app.hidden);
  });
}

function atLogin(page) {
  const p = new URL(page.url()).pathname;
  return p === '/academy/admin/login' || p === '/academy/admin/login.html';
}

async function enterAdmin(page, username = adminCreds.username, password = adminCreds.password) {
  if (await adminVisible(page).catch(() => false)) return true;
  if (!atLogin(page)) {
    await page.goto(BASE + '/academy/admin/login', { waitUntil: 'networkidle0', timeout: 30000 }).catch(() => {});
    await delay(200);
  }
  const userInput = await anyHandle(page, ADMIN_SEL.user);
  const passInput = await anyHandle(page, ADMIN_SEL.pass);
  if (!userInput || !passInput) return false;
  await setField(page, userInput, username);
  await setField(page, passInput, password);
  const submit = await anyHandle(page, ADMIN_SEL.submit) || await textControl(page, /^sign in$/i);
  if (submit) await submit.click(); else await passInput.press('Enter');
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    if (!atLogin(page) && await adminVisible(page).catch(() => false)) { await delay(350); return true; }
    await delay(120);
  }
  return false;
}

async function openAdmin(browser, { w = 1440, h = 900, clear = false } = {}) {
  const page = await newPage({ w, h, url: ADMIN_URL, hookDownloads: true });
  if (clear) {
    await page.evaluate((k) => { localStorage.removeItem(k); sessionStorage.clear(); }, STORE_KEY).catch(() => {});
  }
  return page;
}

async function runAdminChecks() {
  let page = null;
  try {
    resetRateLimits();
    let expectedAuthConsoleErrors = 0;

    /* ---------- A1: the admin document is only served to a signed-in session ---------- */
    page = await openAdmin(browser, { clear: true });
    const firstUrl = new URL(page.url());
    const gateText = (await bodyText(page)).replace(/\s+/g, ' ');
    const loginUser = await anyHandle(page, ADMIN_SEL.user);
    const loginPass = await anyHandle(page, ADMIN_SEL.pass);
    const labelsOk = await page.evaluate(() => {
      const u = document.getElementById('username'), p = document.getElementById('password');
      const hasLabel = (el) => !!el && [...document.querySelectorAll('label')].some((l) => l.htmlFor === el.id && l.textContent.trim().length > 2);
      return hasLabel(u) && hasLabel(p);
    });
    const loginCta = await page.evaluate(() => {
      const a = document.querySelector('#gate .gate__foot a');
      return a ? { text: a.innerText.replace(/[\s\u2192]+$/u, '').trim(), href: a.getAttribute('href') } : null;
    });
    const noClientGate = !/access code|passcode|1405|demo preview|not real security|demo access code/i.test(gateText);
    const firstNext = firstUrl.searchParams.get('next');
    const redirectOk = firstUrl.pathname === '/academy/admin/login' &&
      (firstNext === '/academy/admin/index.html' || firstNext === '/academy/admin/');
    const appHidden = !(await adminVisible(page));
    const a1Ok = redirectOk && !!loginUser && !!loginPass && labelsOk && noClientGate && appHidden && gateText.trim().length > 40;
    await shot(page, 'admin-login-1440x900.png');
    add('A1', 'unauthenticated navigation to the admin is redirected to the server-backed sign-in page (no client passcode gate or demo code)', a1Ok,
      JSON.stringify({ url: page.url(), hasUser: !!loginUser, hasPass: !!loginPass, labelsOk, noClientGate, appHidden, text: gateText.slice(0, 320) }),
      ['qa/evidence/academy/admin-login-1440x900.png'],
      'open /academy/admin/index.html without a session; the server answers 302 to /academy/admin/login?next=… and only the sign-in form is shown');

    /* ---------- A1b: wrong credentials ---------- */
    let a1bOk = false, a1bDetail = {};
    if (loginUser && loginPass) {
      await setField(page, loginUser, adminCreds.username);
      await setField(page, loginPass, 'definitely-wrong-password');
      const submit = await anyHandle(page, ADMIN_SEL.submit) || await textControl(page, /^sign in$/i);
      if (submit) await submit.click(); else await loginPass.press('Enter');
      await waitText(page, /incorrect username or password|too many sign-in attempts/i, 6000);
      await delay(300);
      const err1 = await page.evaluate(() => { const e = document.getElementById('login-error'); return e && !e.hidden ? e.textContent.trim() : ''; });
      const stillLogin1 = atLogin(page);
      const appHidden1 = !(await adminVisible(page));
      await shot(page, 'admin-login-error-1440x900.png');

      const u2 = await anyHandle(page, ADMIN_SEL.user);
      const p2 = await anyHandle(page, ADMIN_SEL.pass);
      let err2 = '';
      if (u2 && p2) {
        await setField(page, u2, 'nobody-' + Date.now());
        await setField(page, p2, adminCreds.password + '-wrong');
        const submit2 = await anyHandle(page, ADMIN_SEL.submit) || await textControl(page, /^sign in$/i);
        if (submit2) await submit2.click(); else await p2.press('Enter');
        await waitText(page, /incorrect username or password|too many sign-in attempts/i, 6000);
        await delay(300);
        err2 = await page.evaluate(() => { const e = document.getElementById('login-error'); return e && !e.hidden ? e.textContent.trim() : ''; });
      }
      const stillLogin2 = atLogin(page);
      const noSessionCookie = !(await page.cookies()).some((c) => c.name === SESSION_COOKIE);
      const sameGeneric = /^incorrect username or password\.?$/i.test(err1) && /^incorrect username or password\.?$/i.test(err2);
      a1bOk = stillLogin1 && appHidden1 && stillLogin2 && noSessionCookie && sameGeneric;
      a1bDetail = { err1, err2, stillLogin1, appHidden1, stillLogin2, noSessionCookie };
      /* Chromium logs each intentional 401 fetch from the wrong-credential test;
         remember how many are expected so A16 only fails on new console errors. */
      expectedAuthConsoleErrors = page.qa.errors.length;
    }
    add('A1b', 'wrong password and unknown username get the same generic error, set no session cookie and never reveal the panel', a1bOk,
      JSON.stringify(a1bDetail), ['qa/evidence/academy/admin-login-error-1440x900.png'],
      'submit a wrong password, then an unknown username; both stay on /academy/admin/login with "Incorrect username or password." and no session cookie');

    /* ---------- A2: valid credentials ---------- */
    const entered = await enterAdmin(page, adminCreds.username, adminCreds.password);
    let cookie = null, clientHidden = null, apiDetail = null;
    if (entered) {
      cookie = (await page.cookies()).find((c) => c.name === SESSION_COOKIE) || null;
      clientHidden = await page.evaluate(() => ({
        docCookie: document.cookie,
        lsKeys: Object.keys(localStorage),
        lsValues: Object.values(localStorage),
        ssKeys: Object.keys(sessionStorage),
        ssValues: Object.values(sessionStorage)
      }));
      apiDetail = await page.evaluate(async () => {
        const s = await fetch('/api/auth/session', { headers: { Accept: 'application/json' }, cache: 'no-store' });
        const sj = await s.json().catch(() => null);
        const a = await fetch('/api/admin/status', { headers: { Accept: 'application/json' }, cache: 'no-store' });
        const aj = await a.json().catch(() => null);
        return { sStatus: s.status, sj, aStatus: a.status, aj };
      });
    }
    const cookieOk = !!cookie && cookie.httpOnly === true && cookie.sameSite === 'Strict' && cookie.path === '/' &&
      cookie.secure === false && cookie.session === false && cookie.expires * 1000 > Date.now() + 60000;
    const clientClean = !!clientHidden && !/nrm_admin_session/.test(clientHidden.docCookie) &&
      !/unlocked|admin_session|password|token/i.test(clientHidden.ssKeys.concat(clientHidden.ssValues, clientHidden.lsKeys).join(' '));
    const apiOk = !!apiDetail && apiDetail.sStatus === 200 && !!apiDetail.sj && apiDetail.sj.authenticated === true &&
      apiDetail.sj.user === adminCreds.username && apiDetail.aStatus === 200 && !!apiDetail.aj && apiDetail.aj.ok === true && apiDetail.aj.scope === 'academy-admin';
    const a2Ok = entered && cookieOk && clientClean && apiOk;
    add('A2', 'valid credentials sign in: the server sets an HttpOnly, SameSite=Strict session cookie and opens both the panel and /api/admin/status', a2Ok,
      JSON.stringify({ entered, cookie: cookie ? { httpOnly: cookie.httpOnly, sameSite: cookie.sameSite, secure: cookie.secure, path: cookie.path, session: cookie.session, expires: cookie.expires } : null, clientClean, apiDetail }),
      ['qa/evidence/academy/admin-1440x900.png'],
      'sign in with the configured QA credentials; /api/auth/session and /api/admin/status answer 200, document.cookie cannot read the session and no unlock flag is stored');
    await delay(500);
    await shot(page, 'admin-1440x900.png');
    await shot(page, 'admin-1440x900-full.png', true);

    /* the sign-in footer and the admin footer both replace the old studio credit with the link */
    const adminCta = await page.evaluate(() => {
      const a = document.querySelector('#app .foot__courses, .foot .foot__courses');
      const txt = document.body.innerText.replace(/\s+/g, ' ');
      return a ? {
        text: a.innerText.replace(/[\s\u2192]+$/u, '').trim(), href: a.getAttribute('href'),
        legacyCredit: /built and designed|BTeMT/i.test(txt) || !!document.querySelector('.credit, .credit-word, .builtby__mark')
      } : null;
    });
    const ctaOk = !!loginCta && loginCta.text === 'See available courses' && loginCta.href === '/academy/courses.html' &&
      !!adminCta && adminCta.text === 'See available courses' && adminCta.href === '/academy/courses.html' && !adminCta.legacyCredit;
    add('A1c', 'sign-in page and admin footer replace the studio credit with the "See available courses" link to /academy/courses.html', ctaOk,
      JSON.stringify({ loginCta, adminCta }), ['qa/evidence/academy/admin-1440x900.png'],
      'the sign-in page shows the link under the session note; the admin footer shows it; no studio credit text or markup remains');

    /* refresh and a new tab keep the session; a fresh browser context gets the login page */
    let sessionKept = false, secondTab = false, isolatedRedirect = false, sessionStatus = 0;
    if (entered) {
      await page.reload({ waitUntil: 'networkidle0' });
      await delay(700);
      sessionKept = !atLogin(page) && await adminVisible(page);
      sessionStatus = await page.evaluate(async () => (await fetch('/api/auth/session', { cache: 'no-store' })).status);
      const page2 = await browser.newPage();
      try {
        await page2.goto(ADMIN_URL, { waitUntil: 'networkidle0', timeout: 30000 });
        await delay(500);
        secondTab = !atLogin(page2) && await adminVisible(page2);
      } finally { await page2.close().catch(() => {}); }
      const ctx = await browser.createBrowserContext();
      const page3 = await ctx.newPage();
      try {
        await page3.goto(ADMIN_URL, { waitUntil: 'networkidle0', timeout: 30000 });
        await delay(350);
        isolatedRedirect = atLogin(page3) && !(await adminVisible(page3)) && !!(await page3.$('#username'));
      } finally { await page3.close().catch(() => {}); await ctx.close().catch(() => {}); }
    }
    add('A2b', 'the signed session survives a reload and new tabs (shared HttpOnly cookie); a browser context without it still lands on sign-in', sessionKept && sessionStatus === 200 && secondTab && isolatedRedirect,
      JSON.stringify({ sessionKept, sessionStatus, secondTab, isolatedRedirect }), [],
      'reload the panel and open a second tab in the same browser → still signed in; open a separate browser context → redirected to /academy/admin/login');

    /* ---------- A4: overview tiles + data-state chip ---------- */
    const tiles = await tileMap(page);
    const enrolledSum = running.reduce((n, c) => n + c.enrolled, 0);
    const seatsSum = running.reduce((n, c) => n + c.capacity, 0);
    const expectedTiles = { total: '8', running: '5', upcoming: '1', drafts: '1', enrolled: enrolledSum + ' / ' + seatsSum };
    const tileRows = Object.entries(expectedTiles).map(([k, v]) => ({ key: k, expected: v, got: tiles[k] === undefined ? null : tiles[k] }));
    const tilesOk = tileRows.every((r) => r.got !== null && r.got.replace(/\s+/g, ' ').startsWith(r.expected));
    add('A4', 'overview tiles match the seed (8 total / 5 running / 1 upcoming / 1 draft / ' + enrolledSum + ' of ' + seatsSum + ' seats)', tilesOk,
      JSON.stringify({ tiles, tileRows }), [], 'compare the tiles with academy/data/courses.json: published+running = 5; enrolled 15+13+14+8+6=56; seats 18+16+14+12+10=70');
    const chipBefore = await page.evaluate(() => (document.getElementById('data-chip') || {}).textContent || null);
    add('A4b', 'data-state chip reads "Sample data" before any edit', /sample data/i.test(chipBefore || ''), JSON.stringify({ chipBefore }), [],
      'fresh browser storage → chip says Sample data');

    /* ---------- A5: search ---------- */
    const search = await anyHandle(page, ['#search', 'input[type=search]']);
    let searchOk = false, searchVisible = null;
    if (search) {
      await setField(page, search, 'Kaveh');
      await delay(400);
      const t = await adminTitles(page);
      searchVisible = seedCourses.map((c) => c.title).filter((x) => t.includes(x));
      searchOk = searchVisible.length === 2 && searchVisible.includes('Robot Vision with OpenCV') && searchVisible.includes('ROS 2 for Mobile Robots');
      await setField(page, search, '');
      await delay(300);
    }
    add('A5', 'search filters by instructor (Kaveh → 2 courses)', searchOk, JSON.stringify({ found: !!search, searchVisible }), [],
      'type "Kaveh" into the search box; only the two courses he teaches remain');

    /* ---------- A6: status filter ---------- */
    let statusOk = false, statusDetail = {};
    const selEl = await page.$('#status-filter');
    if (selEl) {
      statusOk = await selEl.evaluate((s) => {
        const opt = [...s.options].find((o) => /^draft/i.test(o.textContent.trim()));
        if (!opt) return false;
        s.value = opt.value;
        s.dispatchEvent(new Event('input', { bubbles: true }));
        s.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      });
      await delay(400);
      const t = await adminTitles(page);
      statusDetail = { draftShown: t.includes('ROS 2 for Mobile Robots'), othersHidden: !t.includes('Applied Robotics Foundations') && !t.includes('Line-Follower Robots') };
      statusOk = statusOk && statusDetail.draftShown && statusDetail.othersHidden;
      await selEl.evaluate((s) => {
        const opt = [...s.options].find((o) => /^all/i.test(o.textContent.trim())) || s.options[0];
        s.value = opt.value;
        s.dispatchEvent(new Event('input', { bubbles: true }));
        s.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await delay(300);
    }
    add('A6', 'status filter narrows to drafts, All restores', statusOk, JSON.stringify(statusDetail), [],
      'choose Draft in the status filter; only "ROS 2 for Mobile Robots" is listed');

    /* ---------- A6b-g: admin controls added for more control (visibility, sort, quick toggles, bulk, shortcuts, copy) ---------- */
    const qaWait = (ms) => delay(ms);
    const qaLastToast = () => page.evaluate(() => { const t = document.querySelectorAll('#toasts .toast'); return t.length ? t[t.length - 1].textContent.replace(/\s+/g, ' ').trim() : ''; });
    const qaRowTitles = () => page.evaluate(() => [...document.querySelectorAll('#course-tbody tr')].map((r) => { const t = r.querySelector('.c-title'); return t ? t.textContent.trim() : ''; }));
    const qaSelect = async (selector, value) => {
      const h = await page.$(selector);
      if (!h) return false;
      const ok = await h.evaluate((s, v) => {
        const opt = [...s.options].find((o) => o.value === v);
        if (!opt) return false;
        s.value = v;
        s.dispatchEvent(new Event('input', { bubbles: true }));
        s.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }, value);
      await h.dispose();
      await delay(350);
      return ok;
    };
    const qaStore = async () => { try { return await adminStore(page); } catch (e) { return { error: e.message }; } };

    // A6b: visibility filter (public = running + published; Not public = everything else)
    let visOk = false, visDetail = {};
    try {
      const publicNow = seedCourses.filter((c) => c.published === true && c.status === 'running').map((c) => c.title);
      const hiddenNow = seedCourses.filter((c) => !(c.published === true && c.status === 'running')).map((c) => c.title);
      if (await qaSelect('#visibility-filter', 'public')) {
        const shown = await qaRowTitles();
        const summary = (await page.$eval('#list-summary', (e) => e.textContent).catch(() => '')) || '';
        const pubOk = shown.length === publicNow.length && publicNow.every((t) => shown.includes(t)) && new RegExp('Showing ' + publicNow.length + ' of 8 courses').test(summary);
        await qaSelect('#visibility-filter', 'hidden');
        const shown2 = await qaRowTitles();
        const hidOk = shown2.length === hiddenNow.length && hiddenNow.every((t) => shown2.includes(t));
        await qaSelect('#visibility-filter', 'all');
        const after = await qaRowTitles();
        visDetail = { pubOk, hidOk, publicShown: shown.length, publicExpected: publicNow.length, hiddenShown: shown2.length, hiddenExpected: hiddenNow.length, restored: after.length, summary };
        visOk = pubOk && hidOk && after.length === 8;
      }
    } catch (e) { visDetail = { error: e.message }; }
    add('A6b', 'visibility filter: Public lists only running+published courses, Not public lists the rest, All restores 8', visOk, JSON.stringify(visDetail), [],
      'choose Public in the Visibility filter → only the 5 running, published courses remain; Not public → the other 3; All → 8 again');

    // A6c: sorting every sort key, direction toggle and reset
    const qaNorm = (s) => String(s == null ? '' : s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
    const qaExpectedOrder = (key, dir) => {
      const rows = seedCourses.map((c, i) => ({ c, i }));
      if (key !== 'default') {
        rows.sort((A, B) => {
          const a = A.c, b = B.c; let cmp = 0;
          if (key === 'title') { const at = qaNorm(a.title), bt = qaNorm(b.title); cmp = at < bt ? -1 : at > bt ? 1 : 0; }
          else if (key === 'start') cmp = a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0;
          else if (key === 'updated') cmp = (Date.parse(a.updatedAt) || 0) - (Date.parse(b.updatedAt) || 0);
          else if (key === 'enrollment') cmp = (a.enrolled * b.capacity) - (b.enrolled * a.capacity);
          else if (key === 'seats') cmp = Math.max(0, a.capacity - a.enrolled) - Math.max(0, b.capacity - b.enrolled);
          if (cmp === 0) cmp = A.i - B.i;
          return dir === 'desc' ? -cmp : cmp;
        });
      } else if (dir === 'desc') rows.reverse();
      return rows.map((r) => r.c.title);
    };
    let sortOk = false, sortDetail = {};
    try {
      const sortDefaults = { 'default': 'asc', title: 'asc', start: 'asc', updated: 'desc', enrollment: 'desc', seats: 'asc' };
      const perKey = {};
      let allOk = true;
      for (const key of ['title', 'start', 'updated', 'enrollment', 'seats', 'default']) {
        if (!(await qaSelect('#sort-by', key))) { allOk = false; perKey[key] = 'select missing'; continue; }
        const got = await qaRowTitles();
        const exp = qaExpectedOrder(key, sortDefaults[key]);
        let ok = JSON.stringify(got) === JSON.stringify(exp);
        await qaSelect('#sort-by', key); // re-selecting resets direction to the key's default
        const dirBtn = await visibleHandle(page, '#sort-dir');
        if (dirBtn) await dirBtn.click();
        await delay(400);
        const got2 = await qaRowTitles();
        const flipped = sortDefaults[key] === 'asc' ? 'desc' : 'asc';
        const exp2 = qaExpectedOrder(key, flipped);
        const ok2 = JSON.stringify(got2) === JSON.stringify(exp2);
        const aria = await page.$eval('#sort-dir', (b) => b.getAttribute('aria-label') || '').catch(() => '');
        const ariaOk = new RegExp(flipped === 'asc' ? 'ascending' : 'descending', 'i').test(aria);
        const summary = (await page.$eval('#list-summary', (e) => e.textContent).catch(() => '')) || '';
        const sumOk = /Sorted by /.test(summary);
        perKey[key] = { asc: ok, flipped: ok2, ariaOk, sumOk };
        allOk = allOk && ok && ok2 && ariaOk && sumOk;
      }
      await qaSelect('#sort-by', 'default');
      const back = await qaRowTitles();
      const backOk = JSON.stringify(back) === JSON.stringify(seedCourses.map((c) => c.title));
      sortDetail = { perKey, backOk };
      sortOk = allOk && backOk;
    } catch (e) { sortDetail = { error: e.message }; }
    add('A6c', 'sorting: all six sort keys order rows correctly, the direction toggle reverses each, aria-label + summary follow, Default restores seed order', sortOk, JSON.stringify(sortDetail), [],
      'pick each option in Sort by and compare the row order with the seed data; click the direction button → order reverses and the summary says descending; back to Default → original order');

    // A6d: one-click Publish/Hide and Feature/Unfeature on a row + Undo
    let rowToggleOk = false, rowToggleDetail = {};
    try {
      const c0 = seedCourses[0];
      const pubSel = `#course-tbody tr[data-id="${c0.id}"] button[data-action="toggle-publish"]`;
      const featSel = `#course-tbody tr[data-id="${c0.id}"] button[data-action="toggle-featured"]`;
      const step = async (selector, field) => {
        const btn = await visibleHandle(page, selector);
        if (!btn) return { error: 'button missing: ' + selector };
        const labelBefore = await page.$eval(selector, (b) => b.textContent.trim());
        await btn.click();
        await delay(500);
        const st1 = await qaStore();
        const c1 = st1 && st1.courses ? st1.courses.find((c) => c.id === c0.id) : null;
        const labelAfter = await page.$eval(selector, (b) => b.textContent.trim());
        const toast1 = await qaLastToast();
        const undoShown = await page.evaluate(() => { const b = document.getElementById('undo-bar'); return !!b && !b.hidden; });
        const chip1 = await page.evaluate(() => (document.getElementById('data-chip') || {}).textContent || '');
        const undoBtn = await visibleHandle(page, '#btn-undo');
        if (undoBtn) await undoBtn.click();
        await delay(500);
        const st2 = await qaStore();
        const c2 = st2 && st2.courses ? st2.courses.find((c) => c.id === c0.id) : null;
        const labelRestored = await page.$eval(selector, (b) => b.textContent.trim()).catch(() => null);
        const undoHidden = await page.evaluate(() => { const b = document.getElementById('undo-bar'); return !b || b.hidden; });
        const chip2 = await page.evaluate(() => (document.getElementById('data-chip') || {}).textContent || '');
        const toast2 = await qaLastToast();
        const restoredFlag = st2 === null || (!!c2 && c2[field] === (c0[field] === true));
        return { toggled: !!c1 && c1[field] === !(c0[field] === true), labelBefore, labelAfter, labelRestored, toast1, undoShown, chip1, restored: restoredFlag && labelRestored === labelBefore && labelAfter !== labelBefore, storeCleared: st2 === null, undoHidden, chip2, toast2 };
      };
      const pub = await step(pubSel, 'published');
      const feat = await step(featSel, 'featured');
      rowToggleDetail = { pub, feat };
      rowToggleOk = !pub.error && !feat.error && pub.toggled && /^(Published|Unpublished) /.test(pub.toast1) && pub.undoShown && /edited/i.test(pub.chip1) && pub.restored && pub.storeCleared && pub.undoHidden && /sample data/i.test(pub.chip2) && /^Undid: /.test(pub.toast2) &&
        feat.toggled && /^(Featured|Unfeatured|Removed) /.test(feat.toast1) && feat.undoShown && feat.restored && feat.storeCleared && feat.undoHidden && /sample data/i.test(feat.chip2);
    } catch (e) { rowToggleDetail = { error: e.message }; }
    add('A6d', 'quick row toggles: Publish/Hide and Feature/Unfeature flip only that course, offer Undo, and Undo restores the sample state', rowToggleOk, JSON.stringify(rowToggleDetail), [],
      'click Publish/Hide (or Feature/Unfeature) on the first row → the store flips that one flag and the chip turns edited; click Undo → the flag is back and the chip says Sample data');

    // A6e: bulk selection and bulk actions with Undo
    let bulkOk = false, bulkDetail = {};
    try {
      const ids = [seedCourses[0].id, seedCourses[1].id];
      for (const id of ids) {
        const cb = await page.$(`#course-tbody input[data-select-id="${id}"]`);
        if (cb) { await cb.click(); await cb.dispose(); }
        await delay(180);
      }
      const count1 = await page.$eval('#selection-count', (e) => e.textContent.trim()).catch(() => '');
      const barShown = await page.evaluate(() => { const b = document.getElementById('bulk-bar'); return !!b && !b.hidden; });
      const featBtn = await visibleHandle(page, '#bulk-feature');
      if (featBtn) await featBtn.click();
      await delay(500);
      const stF = await qaStore();
      const featToast = await qaLastToast();
      const allFeat = !!stF && stF.courses && ids.every((id) => { const c = stF.courses.find((x) => x.id === id); return c && c.featured === true; });
      const undo1 = await visibleHandle(page, '#btn-undo');
      if (undo1) await undo1.click();
      await delay(500);
      const stU = await qaStore();
      const countAfterUndo = await page.$eval('#selection-count', (e) => e.textContent.trim()).catch(() => '');
      // select all via the header checkbox, then bulk Hide
      const sa = await visibleHandle(page, '#select-all');
      if (sa) await sa.click();
      await delay(350);
      const countAll = await page.$eval('#selection-count', (e) => e.textContent.trim()).catch(() => '');
      const checkedAll = await page.$$eval('#course-tbody input[data-select-id]', (els) => els.length === 8 && els.every((e) => e.checked));
      const hideBtn = await visibleHandle(page, '#bulk-hide');
      if (hideBtn) await hideBtn.click();
      await delay(500);
      const stH = await qaStore();
      const hideToast = await qaLastToast();
      const allUnpublished = !!stH && stH.courses && stH.courses.length === 8 && stH.courses.every((c) => c.published === false);
      const undo2 = await visibleHandle(page, '#btn-undo');
      if (undo2) await undo2.click();
      await delay(500);
      const stR = await qaStore();
      const countAfterUndo2 = await page.$eval('#selection-count', (e) => e.textContent.trim()).catch(() => '');
      bulkDetail = { count1, barShown, featToast, allFeat, countAfterUndo, storeClearedAfterUndo: stU === null, countAll, checkedAll, hideToast, allUnpublished, storeClearedAfterHideUndo: stR === null, countAfterUndo2 };
      bulkOk = count1 === '2 courses selected' && barShown && allFeat && /^Featured 2 courses\./.test(featToast) && stU === null && countAfterUndo === '0 selected' &&
        countAll === '8 courses selected' && checkedAll && allUnpublished && /^Unpublished 8 courses\./.test(hideToast) && stR === null && countAfterUndo2 === '0 selected';
    } catch (e) { bulkDetail = { error: e.message }; }
    add('A6e', 'bulk controls: ticking rows updates the count, Feature applies to the ticked courses, select-all ticks all 8, Hide unpublishes all 8, Undo restores each time', bulkOk, JSON.stringify(bulkDetail), [],
      'tick two rows → “2 courses selected” → Feature → both featured, Undo clears it; tick the header checkbox → 8 selected → Hide → all unpublished, Undo → sample state restored');

    // A6f: keyboard shortcuts dialog + / and N shortcuts
    let scOk = false, scDetail = {};
    try {
      const scBtn = await visibleHandle(page, '#btn-shortcuts');
      if (scBtn) {
        await scBtn.click();
        await delay(400);
        const open1 = await page.evaluate(() => { const d = document.getElementById('shortcuts-dialog'); return !!(d && d.open); });
        const rows = await page.$$eval('#shortcuts-dialog .shortcuts__row', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
        await page.keyboard.press('Escape');
        await delay(500);
        const closed1 = await page.evaluate(() => { const d = document.getElementById('shortcuts-dialog'); return !(d && d.open); });
        const ae = await activeElement(page);
        const scBtn2 = await visibleHandle(page, '#btn-shortcuts');
        if (scBtn2) { await scBtn2.click(); await delay(400); }
        const scClose = await visibleHandle(page, '#shortcuts-close');
        if (scClose) await scClose.click();
        await delay(500);
        const closed2 = await page.evaluate(() => { const d = document.getElementById('shortcuts-dialog'); return !(d && d.open); });
        await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
        await page.keyboard.press('/');
        await delay(350);
        const slashFocus = await activeElement(page);
        await page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
        await page.keyboard.press('n');
        await delay(500);
        const newOpen = await page.evaluate(() => { const d = document.getElementById('course-dialog'); return !!(d && d.open); });
        await page.keyboard.press('Escape');
        await delay(500);
        const newClosed = await page.evaluate(() => { const d = document.getElementById('course-dialog'); return !(d && d.open); });
        const aeAfterNew = await activeElement(page);
        scDetail = { open1, rowCount: rows.length, closed1, focusAfterEsc: ae && ae.id, closed2, slashFocus: slashFocus && slashFocus.id, newOpen, newClosed, focusAfterNew: aeAfterNew && aeAfterNew.id };
        scOk = open1 && rows.length === 5 && closed1 && !!ae && ae.id === 'btn-shortcuts' && closed2 && !!slashFocus && slashFocus.id === 'search' && newOpen && newClosed;
      }
    } catch (e) { scDetail = { error: e.message }; }
    add('A6f', 'keyboard shortcuts: the Shortcuts dialog opens and closes with focus return, “/” focuses search and N opens New course (Esc closes it cleanly)', scOk, JSON.stringify(scDetail), [],
      'open Keyboard shortcuts → 5 rows → Esc → focus back on the button; press / → search is focused; press N → New course opens; Esc → closes');

    // A6g: Copy JSON
    let copyOk = false, copyDetail = {};
    try {
      await browser.defaultBrowserContext().overridePermissions(BASE, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']).catch(() => {});
      const copyBtn = await visibleHandle(page, '#btn-copy');
      if (copyBtn) {
        await copyBtn.click();
        await delay(700);
        const toastTxt = await qaLastToast();
        let clip = '';
        try { clip = await page.evaluate(() => navigator.clipboard.readText()); } catch (e) { copyDetail.readError = e.message; }
        let env = null; try { env = JSON.parse(clip); } catch (e) {}
        copyDetail = Object.assign(copyDetail, { toastTxt, clipLen: clip.length, parsed: !!env, count: env && env.courses ? env.courses.length : null, firstTitle: env && env.courses && env.courses[0] && env.courses[0].title });
        copyOk = /Copied courses\.json to the clipboard/.test(toastTxt) && /8 courses/.test(toastTxt) && !!env && Array.isArray(env.courses) && env.courses.length === 8 && env.courses[0].id === seedCourses[0].id;
      }
    } catch (e) { copyDetail = { error: e.message }; }
    add('A6g', 'Copy JSON copies the full 8-course courses.json envelope to the clipboard and confirms it in a toast', copyOk, JSON.stringify(copyDetail), [],
      'click Copy JSON → toast “Copied courses.json to the clipboard — 8 courses.”; the clipboard text parses as the courses envelope with 8 courses');

    // A6h: animated shader plane on the sign-in page + admin panel
    let shaderOk = false, shaderDetail = {};
    let shaderCtx = null;
    try {
      const shaderInfoOf = (pg) => pg.evaluate(async () => {
        const host = document.getElementById('page-bg');
        const canvas = host && host.querySelector('canvas');
        const hs = host ? getComputedStyle(host) : null;
        const cs = canvas ? getComputedStyle(canvas) : null;
        const f0 = window.__bgFrames || 0;
        await new Promise((r) => setTimeout(r, 650));
        const f1 = window.__bgFrames || 0;
        const card = document.querySelector('.gate__card');
        const ccs = card ? getComputedStyle(card) : null;
        const panels = ['.toolbar', '.table-wrap', '.tile'].map((s) => document.querySelector(s)).filter(Boolean).map((el) => getComputedStyle(el).backgroundColor);
        let mode = null;
        if (canvas) {
          try { mode = canvas.getContext('2d') ? '2d' : (canvas.getContext('webgl2') ? 'webgl2' : '?'); } catch (e) { mode = 'err'; }
        }
        return {
          host: !!host, ready: !!(host && host.dataset.ready === 'true'), canvas: !!canvas, mode,
          ascii: !!(window.__bgAscii && window.__bgAscii.cols > 0 && window.__bgAscii.rows > 0 && window.__bgAscii.glyphs >= 8),
          pos: hs && hs.position, z: hs && hs.zIndex, pe: hs && hs.pointerEvents, aria: host && host.getAttribute('aria-hidden'),
          opacity: cs && cs.opacity, frames: f1 - f0,
          cardBlur: !!(ccs && /blur\(/.test(ccs.backdropFilter || ccs.webkitBackdropFilter || '')),
          panelsTranslucent: panels.length === 3 && panels.every((c) => /^rgba\(.*0\.\d+\)$/.test(c)),
          overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth)
        };
      });
      shaderCtx = await browser.createBrowserContext();
      const sp = await shaderCtx.newPage();
      await sp.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
      await sp.goto(BASE + '/academy/admin/login', { waitUntil: 'domcontentloaded' });
      await sp.waitForSelector('#gate-form', { timeout: 10000 });
      await delay(700);
      const login = await shaderInfoOf(sp);
      const admin = await shaderInfoOf(page);
      await sp.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await sp.reload({ waitUntil: 'domcontentloaded' });
      await sp.waitForSelector('#gate-form', { timeout: 10000 });
      await delay(700);
      const rm = await shaderInfoOf(sp);
      const flat = await shaderCtx.newPage();
      await flat.goto(BASE + '/academy/admin/login?bg=0', { waitUntil: 'domcontentloaded' });
      await flat.waitForSelector('#gate-form', { timeout: 10000 });
      await delay(500);
      const flatInfo = await flat.evaluate(() => ({ canvas: !!document.querySelector('#page-bg canvas'), frames: window.__bgFrames || 0 }));
      shaderDetail = { login, admin, rm, flatInfo };
      shaderOk = login.canvas && login.mode === '2d' && login.ascii && login.ready && login.frames >= 5 && login.pos === 'fixed' && login.z === '0' && login.pe === 'none' && login.aria === 'true' && login.cardBlur && login.overflow === 0
        && admin.canvas && admin.mode === '2d' && admin.ascii && admin.ready && admin.frames >= 5 && admin.pos === 'fixed' && admin.pe === 'none' && admin.panelsTranslucent && admin.overflow === 0
        && rm.canvas && rm.ascii && rm.ready && rm.frames === 0 && rm.opacity === '0.86'
        && !flatInfo.canvas && flatInfo.frames === 0;
      await sp.close(); await flat.close();
    } catch (e) { shaderDetail = { error: e.message }; }
    finally { if (shaderCtx) await shaderCtx.close().catch(() => {}); }
    add('A6h', 'animated ASCII background plane runs on the sign-in page (frosted card) and admin panel (translucent panels), pauses to one static frame under reduced motion, and ?bg=0 keeps the flat stage', shaderOk, JSON.stringify(shaderDetail), [],
      'sign-in + admin: #page-bg is fixed/inert/aria-hidden with a 2D ASCII canvas (window.__bgAscii grid, 16 glyphs) drawing frames (~20 in 650ms); the sign-in card is frosted and admin panels are translucent; reduced motion draws 0 extra frames at opacity .86; ?bg=0 appends no canvas');

    /* ---------- A7/A8: create + validation ---------- */
    const newBtn = (await visibleHandle(page, '#btn-new')) || (await textControl(page, /new course|add course|create course/i, { root: 'body' }));
    let createOk = false, validationOk = false, focusOk = false, overCapOk = false, createId = null;
    let invalid = null, formSummary = null, overCap = null;
    if (newBtn) {
      await newBtn.click();
      await delay(500);
      await shot(page, 'admin-dialog-1440x900.png');
      const dlg = await isOpenDialog(page);

      // 1) save with everything empty
      let save = (await visibleHandle(page, '#course-save')) || (await textControl(page, /^save|save course|create course|add course/i, { root: 'dialog[open]' }));
      if (save) await save.click();
      await delay(500);
      const dlgAfter = await isOpenDialog(page);
      invalid = await page.evaluate(() => {
        const el = document.querySelector('#course-form [aria-invalid="true"], dialog[open] [aria-invalid="true"]');
        if (!el) return null;
        const errId = (el.getAttribute('aria-describedby') || '').split(/\s+/)[0];
        const errEl = errId ? document.getElementById(errId) : null;
        return {
          id: el.id, tag: el.tagName, describedby: el.getAttribute('aria-describedby'),
          message: errEl ? errEl.innerText.trim() : null, errShown: !!(errEl && !errEl.hidden),
          active: el === document.activeElement
        };
      });
      formSummary = await page.evaluate(() => { const s = document.getElementById('form-summary'); return s && !s.hidden ? s.innerText.trim() : null; });
      validationOk = !!dlg && !!dlgAfter && !!invalid && invalid.errShown && !!invalid.message;
      focusOk = validationOk && !!invalid.active;

      // 2) fill every required field, forcing enrolled > capacity
      const fillById = async (id, val) => {
        const f = await anyHandle(page, ['#' + id]);
        if (!f) { console.log('  (no field ' + id + ')'); return false; }
        await setField(page, f, val); await f.dispose().catch(() => {}); return true;
      };
      const fillers = [
        ['f-title', 'QA Test Course'], ['f-category', 'Foundations'],
        ['f-summary', 'A QA-created course used to verify the admin round-trip.'],
        ['f-description', 'Created by the academy QA harness.'], ['f-instructor', 'QA Harness'],
        ['f-language', 'English'], ['f-time', '16:00–18:00'], ['f-start', '2027-05-01'], ['f-end', '2027-07-01'],
        ['f-planned', '10'], ['f-completed', '2'], ['f-capacity', '10'], ['f-enrolled', '20'],
        ['f-location', 'QA Lab'], ['f-fee', '1,000,000 toman'], ['f-syllabus', 'QA topic one\nQA topic two'],
        ['f-status', 'running']
      ];
      for (const [id, val] of fillers) await fillById(id, val);
      const sat = await anyHandle(page, ['#f-day-sat']);
      if (sat) await setChecked(page, sat, true);
      const pub = await anyHandle(page, ['#f-published']);
      if (pub) await setChecked(page, pub, true);
      await delay(200);
      const cap = null, enr = await anyHandle(page, ['#f-enrolled']);
      save = (await visibleHandle(page, '#course-save')) || (await textControl(page, /^save|save course|create course|add course/i, { root: 'dialog[open]' }));
      if (save) await save.click();
      await delay(550);
      const stillOpen = await isOpenDialog(page);
      overCap = await page.evaluate(() => {
        const err = document.getElementById('f-enrolled-err');
        const input = document.getElementById('f-enrolled');
        const text = err && !err.hidden ? err.innerText.trim() : '';
        return { text, invalid: input ? input.getAttribute('aria-invalid') : null, active: input === document.activeElement };
      });
      overCapOk = !!stillOpen && /capacity|enrolled/i.test(overCap.text) && overCap.invalid === 'true';

      if (enr) await setField(page, enr, '5');
      await delay(200);
      save = (await visibleHandle(page, '#course-save')) || (await textControl(page, /^save|save course|create course|add course/i, { root: 'dialog[open]' }));
      if (save) await save.click();
      await delay(900);
      const closed = !(await isOpenDialog(page));
      const t = await adminTitles(page);
      const store = await adminStore(page);
      const count = store && Array.isArray(store.courses) ? store.courses.length : -1;
      const created = store && Array.isArray(store.courses) ? store.courses.find((c) => c.title === 'QA Test Course') : null;
      createId = created ? created.id : null;
      const toastText = await page.evaluate(() => (document.getElementById('toasts') || {}).innerText || '');
      const chipAfter = await page.evaluate(() => (document.getElementById('data-chip') || {}).textContent || null);
      createOk = closed && !!created && t.includes('QA Test Course') && count === 9;
      add('A8', 'create a course: save adds it to the list and the store (9 courses)', createOk,
        JSON.stringify({ closed, count, id: createId, chipAfter, toast: toastText.replace(/\s+/g, ' ').slice(0, 160), updatedAt: created ? created.updatedAt : null,
          fields: created ? { status: created.status, published: created.published, enrolled: created.enrolled, capacity: created.capacity, startDate: created.startDate, endDate: created.endDate, days: created.schedule && created.schedule.days, time: created.schedule && created.schedule.time, planned: created.sessions && created.sessions.planned, completed: created.sessions && created.sessions.completed } : null,
          saveOpenAfter: stillOpen ? 'dialog still open at final save' : null }),
        ['qa/evidence/academy/admin-dialog-1440x900.png'],
        'New course → save with an empty title (blocked) → fill fields → save → the row appears and localStorage holds 9 courses');

      // reload persistence
      await page.reload({ waitUntil: 'networkidle0' });
      await delay(700);
      const afterReload = await bodyText(page);
      const store2 = await adminStore(page);
      const chipReload = await page.evaluate(() => (document.getElementById('data-chip') || {}).textContent || null);
      add('A8b', 'created course persists after reload; data-state chip says edited', afterReload.includes('QA Test Course') && store2 && store2.courses.length === 9 && /edited/i.test(chipReload || ''),
        JSON.stringify({ inList: afterReload.includes('QA Test Course'), count: store2 ? store2.courses.length : null, chip: chipReload }), [],
        'reload the admin page; the new course is still listed and the chip reads "Edited — saved in this browser"');
    } else {
      add('A7', 'create course dialog', false, 'no "New course" button found', [], '');
    }
    add('A7', 'empty title blocks save, shows an inline error tied by aria-describedby, and moves focus to the invalid field', focusOk,
      JSON.stringify({ validationOk, focusOk, invalid, formSummary }), [], 'New course → click Create course immediately; the dialog stays, #f-title is aria-invalid, its error text is visible, and focus sits on it');
    add('A7b', 'enrolled > capacity is rejected with an inline error', overCapOk, JSON.stringify({ overCapOk, overCap }), [],
      'set capacity 10, enrolled 20 → Save stays blocked, #f-enrolled is aria-invalid with an error mentioning capacity');

    /* ---------- A9: edit persists ---------- */
    let editOk = false, editDetail = {};
    if (createOk && createId) {
      const editBtn = (await visibleHandle(page, 'button[data-action="edit"][data-id="' + createId + '"]')) || (await textControl(page, /^edit/i, { root: 'body' }));
      if (editBtn) {
        await editBtn.click();
        await delay(500);
        const d = await isOpenDialog(page);
        const tf = await anyHandle(page, ['#f-title']);
        editDetail.dialogTitle = await page.evaluate(() => (document.getElementById('course-dialog-title') || {}).textContent || null);
        editDetail.saveLabel = await page.evaluate(() => (document.getElementById('course-save') || {}).textContent || null);
        if (d && tf) {
          await setField(page, tf, 'QA Edited Course');
          const save = (await visibleHandle(page, '#course-save')) || (await textControl(page, /^save|save changes/i, { root: 'dialog[open]' }));
          if (save) await save.click();
          await delay(800);
          const t = await adminTitles(page);
          const st = await adminStore(page);
          const edited = st && Array.isArray(st.courses) ? st.courses.find((c) => c.id === createId) : null;
          await page.reload({ waitUntil: 'networkidle0' });
          await delay(700);
          const t2 = await adminTitles(page);
          editDetail = { ...editDetail, inList: t.includes('QA Edited Course'), storedTitle: edited ? edited.title : null, afterReload: t2.includes('QA Edited Course'), id: edited ? edited.id : null };
          editOk = !!edited && edited.title === 'QA Edited Course' && editDetail.inList && editDetail.afterReload;
        }
        await tf && tf.dispose && tf.dispose().catch(() => {});
      }
    }
    add('A9', 'edit a course, and the change survives a reload (same id)', editOk, JSON.stringify(editDetail), [],
      'Edit the QA course → change title → Save changes → reload → the new title is still listed under the same id');

    /* ---------- A10: duplicate ---------- */
    let dupOk = false, dupCount = null, dupIdsUnique = null, dupId = null;
    if (editOk) {
      const beforeIds = (await adminStore(page)).courses.map((c) => c.id);
      const dupBtn = (await visibleHandle(page, 'button[data-action="duplicate"][data-id="' + createId + '"]')) || (await textControl(page, /duplicate|copy/i, { root: 'body' }));
      if (dupBtn) {
        await dupBtn.click();
        await delay(700);
        const st = await adminStore(page);
        if (st && Array.isArray(st.courses)) {
          dupCount = st.courses.length;
          const ids = st.courses.map((c) => c.id);
          dupIdsUnique = new Set(ids).size === ids.length;
          const added = ids.filter((x) => !beforeIds.includes(x));
          dupId = added.length === 1 ? added[0] : null;
          dupOk = dupCount === 10 && dupIdsUnique && !!dupId;
        }
      }
    }
    add('A10', 'duplicate creates a new course with its own unique id', dupOk,
      JSON.stringify({ dupCount, dupIdsUnique, dupId, newIdPatternOk: /^crs_[a-z0-9-]+(?:-\d+)?$/.test(dupId || '') }), [],
      'Duplicate the edited course; the store holds 10 courses, all ids unique, the copy gets a new crs_… id');

    /* ---------- A11: delete with in-page confirmation ---------- */
    let delOk = false, nativeConfirm = false, confirmText = null, deletedCount = null;
    if (dupOk && dupId) {
      const before = page.qa.dialogs.length;
      const delBtn = (await visibleHandle(page, 'button[data-action="delete"][data-id="' + dupId + '"]')) || (await textControl(page, /^delete|remove/i, { root: 'body' }));
      if (delBtn) {
        await delBtn.click();
        await delay(500);
        const dlg2 = await isOpenDialog(page);
        confirmText = dlg2 ? dlg2.text.replace(/\s+/g, ' ').slice(0, 160) : null;
        nativeConfirm = page.qa.dialogs.length > before;
        if (dlg2) {
          const okBtn = (await visibleHandle(page, '#confirm-ok')) || (await textControl(page, /^(delete|remove|yes|confirm)/i, { root: 'dialog[open]' }));
          if (okBtn) { await okBtn.click(); await delay(750); }
        }
        const st = await adminStore(page);
        deletedCount = st && Array.isArray(st.courses) ? st.courses.length : null;
        delOk = !!dlg2 && !nativeConfirm && deletedCount === 9 && !!st && !st.courses.some((c) => c.id === dupId);
      }
    }
    add('A11', 'delete asks in an in-page confirmation (no native dialog), then removes the row', delOk,
      JSON.stringify({ delOk, nativeConfirm, deletedCount, confirmText }), [],
      'Delete the duplicated row → in-page confirm dialog names the course → confirm → 9 courses remain and the copy is gone');

    /* ---------- A12: export ---------- */
    let exported = null, exportOk = false, exportDetail = {};
    try {
      const expBtn = (await visibleHandle(page, '#btn-export')) || (await textControl(page, /export/i, { root: 'body' }));
      if (expBtn) {
        await expBtn.click();
        await page.waitForFunction(() => (window.__dl || []).some((d) => d.text || (d.url && d.url.startsWith('blob:'))), { timeout: 6000 }).catch(() => {});
        await delay(400);
        const dl = await page.evaluate(async () => {
          const rec = (window.__dl || []).slice().reverse().find((d) => d.text || (d.url && d.url.startsWith('blob:')));
          if (!rec) return null;
          if (rec.text) return { name: rec.name, text: rec.text };
          if (rec.url && rec.url.startsWith('blob:')) {
            try { const t = await fetch(rec.url).then((r) => r.text()); return { name: rec.name, text: t }; } catch (e) { return { name: rec.name, text: null, error: e.message }; }
          }
          return { name: rec.name, text: null, url: rec.url };
        });
        if (dl && dl.text) {
          try { exported = JSON.parse(dl.text); } catch (e) { exported = { parseError: e.message, raw: dl.text.slice(0, 300) }; }
        }
        const shapeOk = exported && exported.version === 1 && Array.isArray(exported.courses) && exported.courses.length === 9;
        const hasEdit = exported && Array.isArray(exported.courses) && exported.courses.some((c) => c.title === 'QA Edited Course');
        const fieldsOk = exported && Array.isArray(exported.courses) && exported.courses.every((c) => c.id && c.title && c.schedule && Array.isArray(c.syllabus) && typeof c.capacity === 'number');
        exportOk = shapeOk && hasEdit && fieldsOk;
        exportDetail = { shapeOk, hasEdit, fieldsOk, name: dl && dl.name, count: exported && exported.courses ? exported.courses.length : null, error: dl && dl.error };
        if (exported && exported.courses) {
          fs.writeFileSync(path.join(TMP, 'academy-export.json'), JSON.stringify(exported, null, 2));
          fs.writeFileSync(path.join(EV, 'export-sample.json'), JSON.stringify(exported, null, 2));
        }
        add('A12', 'export downloads a valid courses.json envelope containing the edits', exportOk, JSON.stringify(exportDetail), [],
          'Export JSON; parse the download: version 1, 9 courses, edited title present, courses.json filename');
      } else {
        add('A12', 'export downloads a valid envelope', false, 'no Export control found', [], '');
      }
    } catch (e) { add('A12', 'export', false, 'exception: ' + e.message, [], ''); }

    /* ---------- A13: malformed import ---------- */
    let badImportOk = false, badImportDetail = {};
    try {
      const fileInput = await page.$('#import-file, input[type=file]');
      if (fileInput) {
        const badPath = path.join(TMP, 'academy-import-bad.json');
        fs.writeFileSync(badPath, JSON.stringify({ version: 1, courses: [{ id: 'bad', title: 'Only a title' }] }));
        const before = await adminStore(page);
        await fileInput.uploadFile(badPath);
        await delay(900);
        const report = await page.evaluate(() => {
          const d = document.getElementById('report-dialog');
          const c = document.getElementById('confirm-dialog');
          return { reportOpen: !!(d && d.open), reportText: d && d.open ? d.innerText.replace(/\s+/g, ' ').slice(0, 500) : null, confirmOpen: !!(c && c.open) };
        });
        const after = await adminStore(page);
        const msg = !!report.reportText && /import failed|isn.t valid|invalid|missing|must|problems?/i.test(report.reportText);
        const unchanged = before && after && before.courses.length === after.courses.length && after.courses.length === 9;
        badImportOk = report.reportOpen && !report.confirmOpen && msg && unchanged;
        badImportDetail = { ...report, before: before && before.courses.length, after: after && after.courses.length };
        if (report.reportOpen) { const close = await visibleHandle(page, '#report-close'); if (close) await close.click(); await delay(350); }
      } else {
        add('A13', 'malformed import', false, 'no file input found', [], '');
      }
    } catch (e) { add('A13', 'malformed import', false, 'exception: ' + e.message, [], ''); }
    add('A13', 'malformed import is rejected with an in-page report and leaves the store unchanged', badImportOk,
      JSON.stringify(badImportDetail), [],
      'Import a JSON with one incomplete course; an "Import failed" report lists the problems and the 9 courses stay');

    /* ---------- A14: valid import ---------- */
    let goodImportOk = false, goodDetail = {};
    try {
      const goodPath = path.join(TMP, 'academy-export.json');
      if (fs.existsSync(goodPath)) {
        const fileInput = await page.$('#import-file, input[type=file]');
        if (fileInput) {
          await fileInput.uploadFile(goodPath);
          await delay(900);
          const confirmOpen = await page.evaluate(() => { const c = document.getElementById('confirm-dialog'); return !!(c && c.open); });
          if (confirmOpen) {
            const okBtn = await visibleHandle(page, '#confirm-ok');
            if (okBtn) { await okBtn.click(); await delay(900); }
          }
          const st = await adminStore(page);
          const t = await bodyText(page);
          goodDetail = { confirmOpen, count: st ? st.courses.length : null, hasEdited: t.includes('QA Edited Course') };
          goodImportOk = st && st.courses.length === 9 && t.includes('QA Edited Course');
        }
      }
    } catch (e) { add('A14', 'valid import', false, 'exception: ' + e.message, [], ''); }
    add('A14', 'a valid exported file imports cleanly after confirmation', goodImportOk, JSON.stringify(goodDetail), [],
      'Import the file exported in A12; the confirm dialog names 9 courses; after confirming the store holds 9 courses including the edit');

    /* ---------- A15: reset ---------- */
    let resetOk = false, resetDetail = {};
    try {
      const resetBtn = (await visibleHandle(page, '#btn-reset')) || (await textControl(page, /reset|restore/i, { root: 'body' }));
      if (resetBtn) {
        await resetBtn.click();
        await delay(500);
        const dlg5 = await isOpenDialog(page);
        resetDetail.confirmOpen = !!dlg5;
        resetDetail.confirmText = dlg5 ? dlg5.text.replace(/\s+/g, ' ').slice(0, 140) : null;
        if (dlg5) {
          const okBtn = await visibleHandle(page, '#confirm-ok');
          if (okBtn) { await okBtn.click(); await delay(900); }
        }
        const st = await adminStore(page);
        const t = await bodyText(page);
        const seedTitles = seedCourses.map((c) => c.title);
        resetDetail.storeCount = st ? st.courses.length : null;
        resetOk = !!dlg5 && (!st || (st.courses && st.courses.length === 8)) && seedTitles.every((x) => t.includes(x)) && !t.includes('QA Edited Course');
      }
    } catch (e) { add('A15', 'reset', false, 'exception: ' + e.message, [], ''); }
    add('A15', 'reset restores the 8 seed courses after an in-page confirmation', resetOk, JSON.stringify(resetDetail), [],
      'Reset to sample data → confirm → 8 seed courses are back, the QA course is gone, localStorage key is cleared');

    /* ---------- A17: Escape closes, focus return, dirty confirm ---------- */
    let escOk = false, focusReturnOk = false, dirtyOk = false, dirtyDetail = {};
    try {
      const trigger = await visibleHandle(page, '#btn-new');
      if (trigger) {
        await trigger.click();
        await delay(450);
        const opened = await isOpenDialog(page);
        await page.keyboard.press('Escape');
        await delay(500);
        const closed = !(await isOpenDialog(page));
        const ae = await activeElement(page);
        const same = !!(ae && ae.id === 'btn-new') || !!(trigger && await trigger.evaluate((el) => el === document.activeElement).catch(() => false));
        escOk = !!opened && closed;
        focusReturnOk = escOk && same;

        // dirty Escape → discard confirm → keep editing → Escape → discard
        await trigger.click();
        await delay(450);
        const tf = await anyHandle(page, ['#f-title']);
        if (tf) await setField(page, tf, 'Unsaved draft title');
        await delay(150);
        await page.keyboard.press('Escape');
        await delay(450);
        const confirm1 = await page.evaluate(() => { const c = document.getElementById('confirm-dialog'); return c && c.open ? c.innerText.replace(/\s+/g, ' ').slice(0, 120) : null; });
        const cancelBtn = await visibleHandle(page, '#confirm-cancel');
        if (cancelBtn) { await cancelBtn.click(); await delay(400); }
        const stillEditing = await page.evaluate(() => { const d = document.getElementById('course-dialog'); return !!(d && d.open); });
        await page.keyboard.press('Escape');
        await delay(450);
        const confirm2 = await page.evaluate(() => { const c = document.getElementById('confirm-dialog'); return !!(c && c.open); });
        const okBtn = await visibleHandle(page, '#confirm-ok');
        if (okBtn) { await okBtn.click(); await delay(600); }
        const closedAfter = !(await isOpenDialog(page));
        const ae2 = await activeElement(page);
        dirtyDetail = { confirm1, stillEditing, confirm2, closedAfter, focusAfter: ae2 };
        dirtyOk = !!confirm1 && /discard/i.test(confirm1) && stillEditing && confirm2 && closedAfter && ae2 && ae2.id === 'btn-new';
      }
    } catch (e) { add('A17', 'dialog keyboard', false, 'exception: ' + e.message, [], ''); }
    add('A17', 'Escape closes a clean dialog and focus returns to the "New course" trigger', focusReturnOk,
      JSON.stringify({ escOk, focusReturnOk }), [], 'focus "New course", press Enter, press Escape; the dialog closes and focus is back on #btn-new');
    add('A17b', 'Escape on a dirty dialog asks before discarding; "Keep editing" keeps it, "Discard" closes and returns focus', dirtyOk,
      JSON.stringify(dirtyDetail), [], 'New course → type a title → Escape → confirm asks "Discard…" → Cancel keeps the editor → Escape → confirm → the dialog closes and focus is on #btn-new');

    /* ---------- A16: console + overflow at 390 and 1440 ---------- */
    const expected401 = page.qa.errors.slice(0, expectedAuthConsoleErrors);
    const activeErrors = page.qa.errors.slice(expectedAuthConsoleErrors);
    const adminErr = { errors: activeErrors, expectedAuth401s: expected401.length, expectedOnly401: expected401.every((m) => /status of 401 \(Unauthorized\)/.test(m)), pageerrors: page.qa.pageerrors.slice(), failed: page.qa.failed.slice(), external: page.qa.requests.filter((u) => !u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) };
    const of1440 = await overflow(page);
    const phone = await newPage({ w: 390, h: 844, url: ADMIN_URL });
    let phoneEntered = await adminVisible(phone).catch(() => false);
    if (!phoneEntered) phoneEntered = await enterAdmin(phone, adminCreds.username, adminCreds.password);
    await delay(400);
    const phoneOnAdmin = !atLogin(phone) && await adminVisible(phone);
    const of390 = await overflow(phone);
    await shot(phone, 'admin-390x844.png');
    await shot(phone, 'admin-390x844-full.png', true);
    const phoneErr = { errors: phone.qa.errors.slice(), pageerrors: phone.qa.pageerrors.slice(), failed: phone.qa.failed.slice() };
    const ok = !adminErr.errors.length && adminErr.expectedOnly401 && !adminErr.pageerrors.length && !adminErr.failed.length && !adminErr.external.length &&
      !phoneErr.errors.length && !phoneErr.pageerrors.length && !phoneErr.failed.length && of1440 <= 1 && of390 <= 1 && phoneEntered && phoneOnAdmin;
    add('A16', 'admin: no console/network errors (beyond the two deliberate 401s from the wrong-credential test) and no horizontal overflow at 390 and 1440', ok,
      JSON.stringify({ adminErr, of1440, of390, phoneEntered, phoneOnAdmin, phoneErr }), ['qa/evidence/academy/admin-390x844.png'],
      'load and use the panel at both widths; scrollWidth overflow must be 0');
    await phone.close();

    /* ---------- A3: sign out ---------- */
    const signOut = (await visibleHandle(page, '#btn-signout')) || (await textControl(page, /sign out|log out/i, { root: 'body' }));
    let signOutOk = false, signOutDetail = { found: !!signOut };
    if (signOut) {
      await signOut.click();
      const t0 = Date.now();
      while (Date.now() - t0 < 6000 && !atLogin(page)) await delay(120);
      await delay(500);
      const backAtLogin = atLogin(page) && !!(await anyHandle(page, ADMIN_SEL.user));
      const appGone = !(await adminVisible(page));
      const cookieGone = !(await page.cookies()).some((c) => c.name === SESSION_COOKIE);
      const sessionAfter = await page.evaluate(async () => (await fetch('/api/auth/session', { cache: 'no-store' })).status);
      await page.goto(ADMIN_URL, { waitUntil: 'networkidle0' });
      await delay(350);
      const lockedAgain = atLogin(page) && !(await adminVisible(page)) && !!(await anyHandle(page, ADMIN_SEL.user));
      signOutOk = backAtLogin && appGone && cookieGone && sessionAfter === 401 && lockedAgain;
      signOutDetail = Object.assign(signOutDetail, { backAtLogin, appGone, cookieGone, sessionAfter, lockedAgain, text: (await bodyText(page)).replace(/\s+/g, ' ').slice(0, 160) });
    }
    add('A3', 'Sign out clears the session cookie, returns to sign-in and the admin refuses the next visit', signOutOk, JSON.stringify(signOutDetail), [],
      'click Sign out; the browser lands on /academy/admin/login without the cookie, /api/auth/session answers 401, and revisiting /academy/admin/index.html redirects to sign-in again');
  } catch (e) {
    add('A0', 'admin panel run', false, 'exception: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n'), [], '');
  } finally {
    if (page) await page.close().catch(() => {});
  }
}

/* ---------- A18: the 500-course cap is enforced on save and duplicate ---------- */
async function runAdminCapacityCheck() {
  let page = null;
  try {
    const big = { version: 1, updatedAt: new Date().toISOString(), institute: 'Novin Robotic Mirzania', demo: false, courses: [] };
    for (let i = 0; i < 500; i++) {
      const c = JSON.parse(JSON.stringify(seedCourses[0]));
      c.id = 'crs_qa-cap-' + String(i + 1).padStart(3, '0');
      c.title = 'Capacity Course ' + (i + 1);
      c.featured = false; c.status = 'draft'; c.published = false;
      big.courses.push(c);
    }
    page = await newPage({ w: 1440, h: 900, url: ADMIN_URL });
    await page.evaluate((k, v) => { localStorage.setItem(k, v); }, STORE_KEY, JSON.stringify(big));
    await page.reload({ waitUntil: 'networkidle0' });
    await delay(500);
    const entered = await enterAdmin(page, adminCreds.username, adminCreds.password);
    await delay(700);
    const startCount = await page.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k)).courses.length; } catch (e) { return -1; } }, STORE_KEY);
    const shown = await bodyText(page);
    const loaded = entered && startCount === 500 && shown.includes('Showing all 500 courses');

    // 1) Duplicate must refuse with an error toast and leave the store at 500.
    const dupBtn = await visibleHandle(page, 'button[data-action="duplicate"]');
    let dupOk = false, dupDetail = {};
    if (dupBtn) {
      await dupBtn.click();
      await delay(700);
      const store = await adminStore(page);
      const toastText = await page.evaluate(() => (document.getElementById('toasts') || {}).innerText || '');
      dupOk = !!store && store.courses.length === 500 && /at most 500/.test(toastText);
      dupDetail = { count: store ? store.courses.length : null, toast: toastText.replace(/\s+/g, ' ').slice(0, 160) };
    }

    // 2) Creating a 501st course must stay in the dialog with an inline capacity message.
    let createOk = false, createDetail = {};
    const newBtn = await visibleHandle(page, '#btn-new');
    if (newBtn) {
      await newBtn.click();
      await delay(450);
      const fillers = [
        ['f-title', 'Capacity Overflow Course'], ['f-category', 'Foundations'],
        ['f-summary', 'A QA course that must be refused because the store is full.'],
        ['f-description', 'Created by the academy QA harness.'], ['f-instructor', 'QA Harness'],
        ['f-language', 'English'], ['f-time', '16:00–18:00'], ['f-start', '2027-05-01'], ['f-end', '2027-07-01'],
        ['f-planned', '10'], ['f-completed', '2'], ['f-capacity', '10'], ['f-enrolled', '5'],
        ['f-location', 'QA Lab'], ['f-fee', '1,000,000 toman'], ['f-syllabus', 'QA topic one'], ['f-status', 'draft']
      ];
      for (const [id, val] of fillers) {
        const f = await anyHandle(page, ['#' + id]);
        if (f) { await setField(page, f, val); await f.dispose().catch(() => {}); }
      }
      const sat = await anyHandle(page, ['#f-day-sat']);
      if (sat) await setChecked(page, sat, true);
      await delay(200);
      const save = (await visibleHandle(page, '#course-save')) || await textControl(page, /^save|save course|create course/i, { root: 'dialog[open]' });
      if (save) await save.click();
      await delay(700);
      const dlg = await isOpenDialog(page);
      const sum = await page.evaluate(() => { const s = document.getElementById('form-summary'); return s && !s.hidden ? { text: s.innerText.trim(), focused: s === document.activeElement } : null; });
      const store = await adminStore(page);
      createOk = !!dlg && !!sum && /at most 500/i.test(sum.text) && !!store && store.courses.length === 500 && !store.courses.some((c) => c.title === 'Capacity Overflow Course');
      createDetail = { dialogOpen: !!dlg, summary: sum, count: store ? store.courses.length : null };
    }

    add('A18', 'the 500-course cap is enforced on save and duplicate, so the store can never become unreadable on reload', loaded && dupOk && createOk,
      JSON.stringify({ loaded, startCount, dupOk, dupDetail, createOk, createDetail }), [],
      'seed localStorage with 500 valid courses, enter the admin: Duplicate shows "at most 500" and the store stays at 500; New course → Save stays in the dialog with the inline cap message and nothing is written');
  } catch (e) {
    add('A18', 'course cap', false, 'exception: ' + e.message, [], '');
  } finally {
    if (page) {
      await page.evaluate((k) => { try { localStorage.removeItem(k); } catch (e) {} }, STORE_KEY).catch(() => {});
      await page.close().catch(() => {});
    }
  }
}

/* ============================== contrast ============================= */
async function runContrast() {
  const SPEC = {
    stage: '#17191B', surface: '#1F2225', hairline: '#2E3338', borderStrong: '#3E464B',
    ink1: '#F2F5F5', ink2: '#B8C4C6', ink3: '#9BA8AA',
    accent: '#56C1C9', accentHover: '#7AD3D9', accentActive: '#3FA6AE'
  };
  const pairs = [
    ['ink-1 / stage', SPEC.ink1, SPEC.stage], ['ink-1 / surface', SPEC.ink1, SPEC.surface],
    ['ink-2 / stage', SPEC.ink2, SPEC.stage], ['ink-2 / surface', SPEC.ink2, SPEC.surface],
    ['ink-3 / stage', SPEC.ink3, SPEC.stage], ['ink-3 / surface', SPEC.ink3, SPEC.surface],
    ['accent / stage', SPEC.accent, SPEC.stage], ['accent / surface', SPEC.accent, SPEC.surface],
    ['focus / stage (UI 3:1)', SPEC.accentHover, SPEC.stage]
  ];
  const rows = pairs.map(([name, fg, bg]) => {
    const r = contrast(hexToRgb(fg), hexToRgb(bg));
    return { pair: name, fg, bg, ratio: +r.toFixed(2), threshold: /UI/.test(name) ? 3 : 4.5, pass: r >= (/UI/.test(name) ? 3 : 4.5) };
  });
  const specOk = rows.every((r) => r.pass);
  add('C1', 'SPEC token contrast (body text >= 4.5:1, UI >= 3:1)', specOk,
    JSON.stringify(rows), ['qa/evidence/academy/contrast.json'], 'compute WCAG contrast for the documented token pairs');
  fs.writeFileSync(path.join(EV, 'contrast.json'), JSON.stringify({ tokens: SPEC, rows }, null, 2));

  /* rendered audit on both pages */
  const pages = [['public', PUBLIC_URL]];
  if (fs.existsSync(path.join(ROOT, 'academy', 'admin', 'index.html'))) pages.push(['admin', ADMIN_URL]);
  for (const [name, url] of pages) {
    try {
      const page = await newPage({ w: 1440, h: 900, url });
      if (name === 'admin') await enterAdmin(page, adminCreds.username, adminCreds.password);
      await delay(300);
      const samples = await page.evaluate(() => {
        const parse = (c) => {
          const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(c || '');
          return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
        };
        const bgOf = (el) => {
          const layers = [];
          let n = el;
          while (n && n.nodeType === 1) {
            const c = parse(getComputedStyle(n).backgroundColor);
            if (c && c.a > 0) { layers.push(c); if (c.a >= 0.999) break; }
            n = n.parentElement;
          }
          let out = layers.length ? { ...layers[layers.length - 1] } : { r: 255, g: 255, b: 255, a: 1 };
          if (out.a < 1) out = { r: 255, g: 255, b: 255, a: 1 };
          for (let i = layers.length - 2; i >= 0; i--) {
            const t = layers[i];
            out = { r: t.r * t.a + out.r * (1 - t.a), g: t.g * t.a + out.g * (1 - t.a), b: t.b * t.a + out.b * (1 - t.a), a: 1 };
          }
          return out;
        };
        const out = [];
        const seen = new Set();
        for (const el of document.querySelectorAll('body *')) {
          if (el.closest('[hidden], [aria-hidden=true]')) continue;
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.35) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) continue;
          if (r.bottom < 0 || r.right < 0) continue; // visually parked off-canvas (skip link, sr-only)
          const direct = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
          if (direct.length < 2) continue;
          const fg = parse(cs.color);
          if (!fg) continue;
          const bg = bgOf(el);
          const comp = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
          const key = Math.round(comp.r) + ',' + Math.round(comp.g) + ',' + Math.round(comp.b) + '|' + Math.round(bg.r) + ',' + Math.round(bg.g) + ',' + Math.round(bg.b);
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({
            text: direct.slice(0, 40), tag: el.tagName, cls: String(el.className).slice(0, 50),
            fg: comp, bg, fontSize: parseFloat(cs.fontSize), weight: +cs.fontWeight || 400
          });
        }
        return out.slice(0, 500);
      });
      const rows2 = samples.map((s) => {
        const r = contrast(s.fg, s.bg);
        const large = s.fontSize >= 24 || (s.fontSize >= 18.66 && s.weight >= 700);
        return { ...s, ratio: +r.toFixed(2), large, pass: r >= (large ? 3 : 4.5) };
      });
      const fails = rows2.filter((r) => !r.pass).sort((a, b) => a.ratio - b.ratio);
      fs.writeFileSync(path.join(EV, 'contrast-' + name + '.json'), JSON.stringify({ samples: rows2.length, fails }, null, 2));
      add('C2', 'rendered text contrast on the ' + name + ' page (4.5:1 body, 3:1 large)', fails.length === 0 && rows2.length >= 5,
        JSON.stringify({ samples: rows2.length, fails: fails.slice(0, 8).map((f) => ({ text: f.text, cls: f.cls, size: f.fontSize, ratio: f.ratio, fg: f.fg, bg: f.bg })) }),
        ['qa/evidence/academy/contrast-' + name + '.json'], 'walk visible text elements, composite colour over the nearest opaque background');
      await page.close();
    } catch (e) { add('C2', 'rendered contrast (' + name + ')', false, 'exception: ' + e.message, [], ''); }
  }
}

/* ============================ auth security ============================ */
async function httpReq(pathname, { method = 'GET', headers = {}, body, redirect = 'manual' } = {}) {
  const res = await fetch(BASE + pathname, { method, headers, body, redirect });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, setCookie: res.headers.get('set-cookie') || '' };
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };
/* flip a base64url character in the MIDDLE of the signature: the last character carries
   two padding bits that base64 decoders ignore, so changing it can decode to the identical
   signature bytes and falsely pass verification (flaky ~3% of random tokens). */
const tamperLast = (token) => {
  const dot = token.lastIndexOf('.');
  const start = dot >= 0 ? dot + 1 : 0;
  const i = start + Math.floor((token.length - start) / 2);
  return token.slice(0, i) + (token[i] === 'A' ? 'B' : 'A') + token.slice(i + 1);
};

async function runAuthSecurityChecks() {
  resetRateLimits();

  /* ---------- A19: server-side gate over HTTP ---------- */
  try {
    const doc = await httpReq('/academy/admin/index.html', { headers: { Accept: 'text/html' } });
    const loc = doc.headers.get('location') || '';
    const docRedirect = doc.status === 302 && loc === '/academy/admin/login?next=%2Facademy%2Fadmin%2Findex.html' && !/id="app"/.test(doc.text);
    const js = await httpReq('/academy/admin/admin.js');
    const css = await httpReq('/academy/admin/admin.css');
    const jsBlocked = js.status === 401 && !/STORAGE_KEY/.test(js.text);
    const cssBlocked = css.status === 401 && !/\.topbar/.test(css.text);
    const bare = await httpReq('/academy/admin/index.html');
    const bareBlocked = bare.status === 401 && !/id="app"/.test(bare.text);
    const sess = await httpReq('/api/auth/session');
    const statusApi = await httpReq('/api/admin/status');
    const unknownApi = await httpReq('/api/admin/not-a-real-route');
    const apiBlocked = sess.status === 401 && /"authenticated":false/.test(sess.text) && statusApi.status === 401 && unknownApi.status === 401 && !!statusApi.headers.get('www-authenticate');
    const variants = ['/academy//admin/index.html', '/academy/admin/../admin/index.html', '/academy%5cadmin%5cindex.html', '/ACADEMY/ADMIN/index.html', '/academy/%61dmin/index.html', '/academy/admin/%2e%2e/admin/admin.js'];
    const variantRows = [];
    for (const v of variants) {
      const r = await httpReq(v, { headers: { Accept: 'text/html' } });
      const leaked = /id="app"|STORAGE_KEY|nrm\.academy\.courses\.v1/.test(r.text);
      variantRows.push({ v, status: r.status, location: r.headers.get('location'), leaked });
    }
    const variantsBlocked = variantRows.every((r) => (r.status === 302 || r.status === 401) && !r.leaked);
    const loginPage = await httpReq('/academy/admin/login', { headers: { Accept: 'text/html' } });
    const loginJs = await httpReq('/academy/admin/login.js');
    const loginAssetsOk = loginPage.status === 200 && /id="username"/.test(loginPage.text) && !/id="app"/.test(loginPage.text) && loginJs.status === 200;
    const publicPage = await httpReq('/academy/courses.html');
    const publicOk = publicPage.status === 200 && /Courses in session/i.test(publicPage.text);
    const noStore = (r) => /no-store/.test(r.headers.get('cache-control') || '');
    const headersOk = noStore(doc) && noStore(js) && noStore(sess) && noStore(statusApi);
    /* repo-only server sources, env files and agent config must never be served as static files */
    const privatePaths = ['/lib/admin-auth.mjs', '/lib/admin-api.mjs', '/lib/admin-server.mjs', '/qa/academy-qa.mjs', '/qa/probes/live-auth-probe.mjs', '/.env.local', '/.admin-credentials.local.txt', '/.gitignore', '/server.js', '/middleware.js', '/package.json', '/vercel.json', '/academy/SPEC.md', '/.agents/skills/apple-design/SKILL.md', '/skills-lock.json', '/%2eenv.local', '/lib/../lib/admin-auth.mjs', '/api/auth/login.js'];
    const privateRows = [];
    for (const p of privatePaths) {
      const r = await httpReq(p);
      const leaked = /ADMIN_|pbkdf2_sha256|STORAGE_KEY|handleAdminRequest|createSessionToken/.test(r.text) || r.status === 200;
      privateRows.push({ p, status: r.status, leaked });
    }
    const privateBlocked = privateRows.every((r) => r.status === 404 && !r.leaked);
    const ok = docRedirect && jsBlocked && cssBlocked && bareBlocked && apiBlocked && variantsBlocked && loginAssetsOk && publicOk && headersOk && privateBlocked;
    add('A19', 'server gate: unauthenticated admin documents redirect to sign-in, admin assets and /api/admin/* return 401 (including encoded, backslash, duplicate-slash and dot-segment variants), repo sources/env stay unserved, while login assets and the public academy page stay reachable', ok,
      JSON.stringify({ docRedirect, jsBlocked, cssBlocked, bareBlocked, apiBlocked, variantsBlocked, variantRows, loginAssetsOk, publicOk, headersOk, privateBlocked, privateRows }), [],
      'request /academy/admin/index.html, admin.js, admin.css, /api/admin/status and path variants with no cookie; expect 302/401 and no admin markup or script; /academy/admin/login and /academy/courses.html still answer 200; /lib/*, env files and QA files return 404');
  } catch (e) { add('A19', 'server-side gate', false, 'exception: ' + e.message, [], ''); }

  /* ---------- A20: login endpoint hardening ---------- */
  try {
    resetRateLimits();
    const wrongPass = await httpReq('/api/auth/login', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ username: adminCreds.username, password: 'wrong-password' }) });
    const wrongUser = await httpReq('/api/auth/login', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ username: 'no-such-admin', password: 'wrong-password' }) });
    const generic = wrongPass.status === 401 && wrongUser.status === 401 && wrongPass.text === wrongUser.text && /invalid_credentials/.test(wrongPass.text) && !wrongPass.setCookie && !wrongUser.setCookie;
    const cross = await httpReq('/api/auth/login', { method: 'POST', headers: Object.assign({ Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' }, JSON_HEADERS), body: JSON.stringify({ username: adminCreds.username, password: adminCreds.password }) });
    const crossLogout = await httpReq('/api/auth/logout', { method: 'POST', headers: Object.assign({ Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' }, JSON_HEADERS), body: '{}' });
    const csrfOk = cross.status === 403 && crossLogout.status === 403 && !cross.setCookie;
    const plain = await httpReq('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ username: adminCreds.username, password: adminCreds.password }) });
    const getLogin = await httpReq('/api/auth/login');
    const malformed = await httpReq('/api/auth/login', { method: 'POST', headers: JSON_HEADERS, body: '{not json' });
    const oversized = await httpReq('/api/auth/login', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ username: adminCreds.username, password: 'x'.repeat(5000) }) });
    const methodOk = plain.status === 415 && getLogin.status === 405 && /POST/.test(getLogin.headers.get('allow') || '') && malformed.status === 400 && oversized.status === 413;
    const noStore = /no-store/.test(wrongPass.headers.get('cache-control') || '') && /no-store/.test(cross.headers.get('cache-control') || '') && /nosniff/.test(wrongPass.headers.get('x-content-type-options') || '');
    const noLeak = !wrongPass.text.includes(adminCreds.password) && !cross.text.includes(adminCreds.password) && !/pbkdf2|ADMIN_PASSWORD_HASH|ADMIN_SESSION_SECRET/.test(wrongPass.text + cross.text + oversized.text);
    resetRateLimits();
    add('A20', 'login endpoint hardening: generic 401s with no cookie, cross-site Origin rejected (403) on login and logout, JSON-only POST (415/405), bounded body (400/413), no-store + nosniff headers, nothing leaked', generic && csrfOk && methodOk && noStore && noLeak,
      JSON.stringify({ generic, wrongPass: { status: wrongPass.status, text: wrongPass.text }, csrfOk, cross: cross.status, crossLogout: crossLogout.status, methodOk, statuses: { plain: plain.status, get: getLogin.status, malformed: malformed.status, oversized: oversized.status }, noStore, noLeak }), [],
      'post wrong credentials, a cross-origin login, text/plain, GET, malformed JSON and a 5 KB body; expect 401 (same body both ways, no Set-Cookie), 403, 415, 405, 400 and 413');
  } catch (e) { add('A20', 'login endpoint hardening', false, 'exception: ' + e.message, [], ''); }

  /* ---------- A21: lockout ---------- */
  try {
    resetRateLimits();
    const wrong = [];
    for (let i = 0; i < 5; i++) {
      const r = await httpReq('/api/auth/login', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ username: adminCreds.username, password: 'wrong-' + i }) });
      wrong.push(r.status);
    }
    const locked = await httpReq('/api/auth/login', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ username: adminCreds.username, password: adminCreds.password }) });
    const retryAfter = Number(locked.headers.get('retry-after') || 0);
    const lockedOk = locked.status === 429 && /rate_limited/.test(locked.text) && retryAfter > 0 && !locked.setCookie;
    const otherUser = await httpReq('/api/auth/login', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ username: 'other-admin-' + Date.now(), password: 'wrong' }) });
    const perAccount = otherUser.status === 401;
    resetRateLimits();
    const afterReset = await httpReq('/api/auth/login', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ username: adminCreds.username, password: adminCreds.password }) });
    const resetOk = afterReset.status === 200 && /^nrm_admin_session=/.test(afterReset.setCookie);
    resetRateLimits();
    add('A21', 'failed sign-ins are rate-limited: five wrong passwords lock that IP + account for 15 minutes (429 + Retry-After) even for the right password, other accounts still answer 401, and clearing the limiter restores sign-in', wrong.slice(0, 4).every((s) => s === 401) && wrong[4] === 429 && lockedOk && perAccount && resetOk,
      JSON.stringify({ wrong, lockedStatus: locked.status, retryAfter, otherUser: otherUser.status, afterReset: afterReset.status }), [],
      'fail sign-in five times for the QA admin, then submit the correct password → 429 with Retry-After; a different username still gets 401; after the test reset the correct password signs in');
  } catch (e) { add('A21', 'rate limiting', false, 'exception: ' + e.message, [], ''); resetRateLimits(); }

  /* ---------- A22: session integrity + logout response ---------- */
  try {
    resetRateLimits();
    const login = await httpReq('/api/auth/login', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ username: adminCreds.username, password: adminCreds.password }) });
    const cookie = (login.setCookie || '').split(';')[0];
    const token = cookie.slice(cookie.indexOf('=') + 1);
    const authHeaders = { Cookie: cookie, Accept: 'application/json' };
    const sess = await httpReq('/api/auth/session', { headers: authHeaders });
    const stat = await httpReq('/api/admin/status', { headers: authHeaders });
    const adminDoc = await httpReq('/academy/admin/index.html', { headers: { Cookie: cookie, Accept: 'text/html' } });
    const adminJs = await httpReq('/academy/admin/admin.js', { headers: { Cookie: cookie } });
    const loginAuthed = await httpReq('/academy/admin/login', { headers: { Cookie: cookie, Accept: 'text/html' } });
    const authedOk = login.status === 200 && sess.status === 200 && /"authenticated":true/.test(sess.text) && stat.status === 200 && /"ok":true/.test(stat.text) && /academy-admin/.test(stat.text) && adminDoc.status === 200 && /id="app"/.test(adminDoc.text) && adminJs.status === 200 && loginAuthed.status === 302 && loginAuthed.headers.get('location') === '/academy/admin/';
    const tampered = tamperLast(token);
    const tampSess = await httpReq('/api/auth/session', { headers: { Cookie: SESSION_COOKIE + '=' + tampered, Accept: 'application/json' } });
    const tampDoc = await httpReq('/academy/admin/index.html', { headers: { Cookie: SESSION_COOKIE + '=' + tampered, Accept: 'text/html' } });
    const tampApi = await httpReq('/api/admin/status', { headers: { Cookie: SESSION_COOKIE + '=' + tampered } });
    const expiredToken = await createSessionToken(adminCreds.username, adminCreds.secret, { ttlSeconds: -60 });
    const expSess = await httpReq('/api/auth/session', { headers: { Cookie: SESSION_COOKIE + '=' + expiredToken, Accept: 'application/json' } });
    const expDoc = await httpReq('/academy/admin/index.html', { headers: { Cookie: SESSION_COOKIE + '=' + expiredToken, Accept: 'text/html' } });
    const wrongSecretToken = await createSessionToken(adminCreds.username, 'x'.repeat(48), { ttlSeconds: 600 });
    const wrongSess = await httpReq('/api/auth/session', { headers: { Cookie: SESSION_COOKIE + '=' + wrongSecretToken, Accept: 'application/json' } });
    const wrongSubject = await createSessionToken('someone-else', adminCreds.secret, { ttlSeconds: 600 });
    const subjSess = await httpReq('/api/auth/session', { headers: { Cookie: SESSION_COOKIE + '=' + wrongSubject, Accept: 'application/json' } });
    const logout = await httpReq('/api/auth/logout', { method: 'POST', headers: { Cookie: cookie, Origin: BASE, 'Content-Type': 'application/json' }, body: '{}' });
    const logoutOk = logout.status === 200 && /Max-Age=0/.test(logout.setCookie) && /HttpOnly/.test(logout.setCookie) && /SameSite=Strict/.test(logout.setCookie);
    const ok = login.status === 200 && authedOk && tampSess.status === 401 && tampDoc.status === 302 && tampApi.status === 401 && expSess.status === 401 && expDoc.status === 302 && wrongSess.status === 401 && subjSess.status === 401 && logoutOk;
    add('A22', 'session integrity: a valid signed cookie opens admin pages and /api/admin/status; tampered, expired, wrongly-signed or wrong-subject tokens are refused (401/302); logout emits a cleared HttpOnly SameSite=Strict cookie', ok,
      JSON.stringify({ authedOk, tampered: { session: tampSess.status, doc: tampDoc.status, api: tampApi.status }, expired: { session: expSess.status, doc: expDoc.status }, wrongSecret: wrongSess.status, wrongSubject: subjSess.status, logoutOk, logoutCookie: logout.setCookie }), [],
      'sign in over HTTP and reuse the cookie; alter the signature, sign with another secret or subject, or use an already-expired token → refused; POST /api/auth/logout → Set-Cookie with Max-Age=0');
  } catch (e) { add('A22', 'session integrity', false, 'exception: ' + e.message, [], ''); }

  /* ---------- A23: Vercel Routing Middleware parity ---------- */
  try {
    resetRateLimits();
    const mod = await import('../middleware.js');
    const middleware = mod.default;
    const PROD = 'https://novin-robotic-mirzania-site.vercel.app';
    const token = await createSessionToken(adminCreds.username, adminCreds.secret, { ttlSeconds: 600 });
    const call = async (p, { method = 'GET', headers = {} } = {}) => {
      const res = await middleware(new Request(PROD + p, { method, headers }));
      return { status: res.status, next: res.headers.get('x-middleware-next'), location: res.headers.get('location'), robots: res.headers.get('x-robots-tag'), text: await res.text() };
    };
    const isNext = (r) => r.next === '1';
    const pub = await call('/', { headers: { Accept: 'text/html' } });
    const doc = await call('/academy/admin/index.html', { headers: { Accept: 'text/html' } });
    const asset = await call('/academy/admin/admin.js');
    const api = await call('/api/admin/status');
    const loginPage = await call('/academy/admin/login', { headers: { Accept: 'text/html' } });
    const loginJs = await call('/academy/admin/login.js');
    const encoded = await call('/academy/%61dmin/admin.js');
    const encodedDoc = await call('/academy/%61dmin/index.html', { headers: { Accept: 'text/html' } });
    const auth = { Cookie: SESSION_COOKIE + '=' + token };
    const authDoc = await call('/academy/admin/index.html', { headers: Object.assign({ Accept: 'text/html' }, auth) });
    const authApi = await call('/api/admin/status', { headers: auth });
    const authLogin = await call('/academy/admin/login', { headers: Object.assign({ Accept: 'text/html' }, auth) });
    const bad = await call('/academy/admin/index.html', { headers: { Accept: 'text/html', Cookie: SESSION_COOKIE + '=' + tamperLast(token) } });
    const privateHits = {};
    for (const p of ['/lib/admin-auth.mjs', '/lib/admin-api.mjs', '/lib/admin-server.mjs', '/lib/%61dmin-auth.mjs', '/lib/../lib/admin-auth.mjs', '/.env.local', '/.admin-credentials.local.txt', '/qa/academy-qa.mjs', '/.agents/skills/apple-design/SKILL.md', '/skills-lock.json', '/academy/SPEC.md', '/server.js', '/middleware.js', '/package.json', '/vercel.json']) {
      const r = await call(p);
      privateHits[p] = r.status;
    }
    const privateBlocked = Object.values(privateHits).every((s) => s === 404);
    const matcherAll = Array.isArray(mod.config.matcher) && mod.config.matcher.includes('/(.*)');
    const ok = matcherAll && isNext(pub) && doc.status === 302 && /\/academy\/admin\/login\?next=/.test(doc.location || '') && asset.status === 401 && api.status === 401 && isNext(loginPage) && isNext(loginJs) && encoded.status === 401 && encodedDoc.status === 302 && isNext(authDoc) && /noindex/.test(authDoc.robots || '') && isNext(authApi) && authLogin.status === 302 && authLogin.location === PROD + '/academy/admin/' && bad.status === 302 && privateBlocked;
    add('A23', 'Vercel Routing Middleware parity: runs on every path, passes the public site and login assets, redirects/401s admin documents, assets and APIs without a valid cookie, blocks percent-encoded admin paths and repo-only sources/env (404), and passes signed-in requests with noindex headers', ok,
      JSON.stringify({ matcherAll, pub: pub.next, doc: { status: doc.status, location: doc.location }, asset: asset.status, api: api.status, loginPage: loginPage.next, loginJs: loginJs.next, encoded: { asset: encoded.status, doc: encodedDoc.status }, authDoc: { next: authDoc.next, robots: authDoc.robots }, authApi: authApi.next, authLogin: { status: authLogin.status, location: authLogin.location }, bad: bad.status, privateBlocked, privateHits }), [],
      'invoke middleware.js with Web Requests: unauthenticated admin → 302 login or 401; /academy/%61dmin/admin.js → 401; signed cookie → x-middleware-next with noindex; signed visit to /academy/admin/login → 302 /academy/admin/; /lib/*, env files, QA and agent config → 404');
  } catch (e) { add('A23', 'Vercel Routing Middleware parity', false, 'exception: ' + e.message, [], ''); }

  /* ---------- A24: shipped-source hygiene ---------- */
  try {
    const read = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return ''; } };
    const adminFiles = ['academy/admin/index.html', 'academy/admin/admin.js', 'academy/admin/login.html', 'academy/admin/login.js', 'academy/admin/admin.css', 'academy/admin/login.css'];
    const shipped = adminFiles.concat(['middleware.js', 'lib/admin-auth.mjs', 'lib/admin-api.mjs', 'lib/admin-server.mjs', 'api/auth/login.js', 'api/auth/logout.js', 'api/auth/session.js', 'api/admin/status.js', 'server.js']);
    const texts = {}; for (const f of shipped) texts[f] = read(f);
    const missingFiles = shipped.filter((f) => !texts[f]);
    const adminBundle = adminFiles.map((f) => texts[f]).join('\n');
    const noClientUnlock = !/1405|ACCESS_CODE|SESSION_KEY|SESSION_VALUE|passcode|sessionUnlockedMemory|nrm\.academy\.admin\.session/.test(adminBundle);
    const noDemoClaim = !/not real security|demo access code|demo preview|demo only/i.test(adminBundle);
    const noAdminGateCss = !/\.gate\b/.test(texts['academy/admin/admin.css']) && /\.gate\b/.test(texts['academy/admin/login.css']);
    const adminJsNoSessionStorage = !/sessionStorage/.test(texts['academy/admin/admin.js']);
    const noSecretsEmbedded = !shipped.some((f) => texts[f].includes(adminCreds.password) || texts[f].includes(adminCreds.hash) || texts[f].includes('ADMIN_SESSION_SECRET='));
    const authLib = texts['lib/admin-auth.mjs'];
    const apiLib = texts['lib/admin-api.mjs'];
    const mw = texts['middleware.js'];
    const primitives = /PBKDF2/.test(authLib) && /timingSafeEqualBytes/.test(authLib) && /HMAC/.test(authLib) && /HttpOnly/.test(authLib) && /SameSite=Strict/.test(authLib) && /options\.secure \? '; Secure'/.test(authLib) &&
      /Retry-After/.test(apiLib) && /429/.test(apiLib) && /no-store/.test(apiLib) && /Sec-Fetch-Site/.test(apiLib) && /getSessionFromCookieHeader/.test(mw);
    const ok = !missingFiles.length && noClientUnlock && noDemoClaim && noAdminGateCss && adminJsNoSessionStorage && noSecretsEmbedded && primitives;
    add('A24', 'no client-side unlock code, demo-passcode copy or embedded secret remains; shipped code uses PBKDF2-SHA256 + timing-safe compare, HMAC-SHA256 HttpOnly/SameSite=Strict cookies (Secure on HTTPS), no-store and Retry-After', ok,
      JSON.stringify({ missingFiles, noClientUnlock, noDemoClaim, noAdminGateCss, adminJsNoSessionStorage, noSecretsEmbedded, primitives }), [],
      'scan the shipped admin bundle, middleware, lib and api files: no 1405/passcode/unlock flag/sessionStorage auth, credentials are not embedded, and the server primitives are present');
  } catch (e) { add('A24', 'shipped-source hygiene', false, 'exception: ' + e.message, [], ''); }
}

/* --------------- Clear glass course cards (main-page material) --------------- */
/* G1-G5: the course cards carry the main page's glass (the phone edition's
   grouped panels: --m-glass white wash 5.5%->1.8%, --m-edge hairline 8.5%,
   --m-highlight 1px top inset, --m-shadow 0 18px 42px / .24, radius 22px) at
   card scale, with no refraction zoom and no squircle. One compositor-only
   backdrop-filter (0.7px blur + stage-coloured veil on .card__lens) keeps the
   crisp ASCII field visible but calm enough for AA text; .card__tint adds the
   white wash, a restrained Contact-pill teal corner light and the pointer pool;
   ::before is the top-edge scatter (lit state); ::after a pointer-fed 1px rim
   glint. A fine pointer moves the light through --lg-x / --lg-y; reduced-
   transparency / contrast / forced-colors / no-backdrop engines get solid
   fallbacks; and real pixel-sampled contrast stays >= 4.5:1 across pointer
   lights at 1440/768/390. */
async function runGlassChecks() {
  const css = fs.readFileSync(path.join(ROOT, 'academy/css/academy.css'), 'utf8');
  const mainCss = fs.readFileSync(path.join(ROOT, 'assets/css/mobile.css'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'academy/courses.html'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'academy/js/courses.js'), 'utf8');
  const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const audit = {};

  /* ---------- G1: source contract — the main page's glass material, verbatim ---------- */
  try {
    const lensFile = path.join(ROOT, 'academy/assets/liquid-glass-lens.png');
    const toolFile = path.join(ROOT, 'tools/make-liquid-glass-lens.py');
    const blockOf = (sel) => (cssCode.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{[^}]*\\}', 'g')) || []).join('\n');
    const cardBlock = (cssCode.match(/^\.card\s*\{[^}]*\}/m) || [''])[0];
    const lensBlock = blockOf('.card__lens');
    const tintBlock = blockOf('.card__tint');
    const beforeBlock = blockOf('.card::before');
    const afterBlock = blockOf('.card::after');
    const featuredBlock = blockOf('.card--featured');
    const featuredTintBlock = blockOf('.card--featured .card__tint');
    /* the phone edition's grouped glass tokens (assets/css/mobile.css .m-page):
       the courses cards must carry the same literal recipe */
    const mainTokens = {
      radius: /--m-radius:\s*22px;/.test(mainCss),
      edge: /--m-edge:\s*rgba\(255, 255, 255, 0\.085\);/.test(mainCss),
      highlight: /--m-highlight:\s*inset 0 1px 0 rgba\(255, 255, 255, 0\.085\);/.test(mainCss),
      shadow: /--m-shadow:\s*0 18px 42px rgba\(0, 0, 0, 0\.24\);/.test(mainCss),
      fill: /--m-glass:\s*linear-gradient\(180deg, rgba\(255, 255, 255, 0\.055\) 0%, rgba\(255, 255, 255, 0\.018\) 100%\);/.test(mainCss),
      tealPill: /linear-gradient\(180deg, rgba\(86, 193, 201, 0\.2\) 0%, rgba\(86, 193, 201, 0\.08\) 100%\)/.test(mainCss)
    };
    const src = {
      /* main-page tokens copied verbatim into the academy stylesheet */
      mainPageTokensPresent: Object.values(mainTokens).every(Boolean),
      radiusToken: /--card-radius:\s*22px;/.test(cssCode),
      rimToken: /--glass-rim:\s*rgba\(255, 255, 255, 0\.085\);/.test(cssCode),
      highlightToken: /--glass-highlight:\s*inset 0 1px 0 rgba\(255, 255, 255, 0\.085\);/.test(cssCode),
      shadowToken: /--glass-shadow:\s*0 18px 42px rgba\(0, 0, 0, 0\.24\);/.test(cssCode),
      fillToken: /--glass-fill:\s*linear-gradient\(180deg, rgba\(255, 255, 255, 0\.055\) 0%, rgba\(255, 255, 255, 0\.018\) 100%\);/.test(cssCode),
      cardUsesTokens: /\.card\s*\{[^}]*border:\s*1px solid var\(--glass-rim\);[^}]*border-radius:\s*var\(--card-radius\);[^}]*box-shadow:\s*var\(--glass-highlight\), var\(--glass-shadow\);[^}]*\}/s.test(cssCode),
      /* the cards are round like the main page panels: no squircle anywhere */
      noSquircle: !/corner-shape:/.test(cssCode),
      /* no SVG displacement filter, no external lens image, generator removed */
      noSvgLens: !/url\(["']?#lg-lens/.test(cssCode) && !/glass-defs|feDisplacementMap|feImage|lg-lens-deep|lg-lens"/.test(html) &&
        !/liquid-glass-lens\.png/.test(css + html + js) && !fs.existsSync(lensFile) && !fs.existsSync(toolFile),
      lensTokens: /--lens-blur:\s*0\.7px;/.test(cardBlock) && /--lens-veil:\s*linear-gradient\(180deg, rgba\(20, 24, 26, 0\.32\) 0%, rgba\(14, 18, 20, 0\.41\) 100%\);/.test(cardBlock),
      /* optical layer: the card's box, no zoom, no mask — one gentle blur + veil */
      lensLayer: /position:\s*absolute/.test(lensBlock) && /z-index:\s*-3/.test(lensBlock) && /inset:\s*0;/.test(lensBlock) &&
        /border-radius:\s*inherit/.test(lensBlock) && /pointer-events:\s*none/.test(lensBlock) && /background:\s*var\(--lens-veil\)/.test(lensBlock) &&
        !/transform:/.test(lensBlock) && !/mask:/.test(lensBlock),
      lensBackdrop: /-webkit-backdrop-filter:\s*blur\(var\(--lens-blur\)\) saturate\(135%\) brightness\(0\.92\)/.test(lensBlock) &&
        /(?<!-webkit-)backdrop-filter:\s*blur\(var\(--lens-blur\)\) saturate\(135%\) brightness\(0\.92\)/.test(lensBlock),
      singleBackdrop: (cssCode.match(/(?<!-webkit-)backdrop-filter:\s*blur\(var\(/g) || []).length === 1,
      tintLayer: /position:\s*absolute/.test(tintBlock) && /inset:\s*0;/.test(tintBlock) && /z-index:\s*-2/.test(tintBlock) && /border-radius:\s*inherit/.test(tintBlock) && /pointer-events:\s*none/.test(tintBlock),
      tintPool: /radial-gradient\(300px circle at var\(--lg-x\) var\(--lg-y\),\s*\n\s*rgba\(255, 255, 255, 0\.05\) 0%, rgba\(214, 246, 252, 0\.02\) 30%, rgba\(255, 255, 255, 0\) 64%\)/.test(tintBlock),
      tintTeal: /radial-gradient\(110% 72% at 0% 0%,\s*\n\s*rgba\(86, 193, 201, 0\.07\) 0%, rgba\(86, 193, 201, 0\.024\) 38%, rgba\(86, 193, 201, 0\) 66%\)/.test(tintBlock),
      tintMainFill: /linear-gradient\(180deg, rgba\(255, 255, 255, 0\.055\) 0%, rgba\(255, 255, 255, 0\.018\) 100%\);\s*\n\}/.test(tintBlock),
      /* ::before carries only the top-edge scatter (no blur, no mask) */
      beforeScatter: /z-index:\s*-1;/.test(beforeBlock) && /linear-gradient\(180deg,\s*\n\s*rgba\(255, 255, 255, 0\.07\) 0%, rgba\(255, 255, 255, 0\.018\) 13%, rgba\(255, 255, 255, 0\) 34%\)/.test(beforeBlock) &&
        /opacity:\s*0\.75;/.test(beforeBlock) && !/backdrop-filter/.test(beforeBlock) && !/mask:/.test(beforeBlock),
      /* ::after is only the pointer-fed 1px rim glint (no conic ring, no teal arc) */
      rimGlint: /z-index:\s*1;/.test(afterBlock) && /padding:\s*1px;/.test(afterBlock) &&
        /radial-gradient\(260px circle at var\(--lg-x\) var\(--lg-y\),\s*\n\s*rgba\(255, 255, 255, 0\.46\) 0%, rgba\(226, 248, 252, 0\.16\) 26%, rgba\(255, 255, 255, 0\) 62%\)/.test(afterBlock) &&
        /mask-composite:\s*exclude/.test(afterBlock) && !/conic-gradient/.test(afterBlock),
      pointerProps: /@property --lg-x \{ syntax: "<length-percentage>"; inherits: true; initial-value: 22%; \}/.test(cssCode) && /@property --lg-y \{ syntax: "<length-percentage>"; inherits: true; initial-value: 2%; \}/.test(cssCode),
      pointerVars: /--lg-x 260ms/.test(cssCode) && /--lg-y 260ms/.test(cssCode),
      litState: /\.card--lit::before \{ opacity: 1; \}/.test(cssCode),
      /* the lead card: same sheet, a deeper veil/blur and more teal in the corner */
      featuredHeavier: /--lens-blur:\s*1px;/.test(featuredBlock) && /--lens-veil:\s*linear-gradient\(180deg, rgba\(20, 24, 26, 0\.36\) 0%, rgba\(14, 18, 20, 0\.45\) 100%\);/.test(featuredBlock) &&
        /border-color:\s*rgba\(255, 255, 255, 0\.11\);/.test(featuredBlock) && /rgba\(86, 193, 201, 0\.10\) 0%, rgba\(86, 193, 201, 0\.03\) 38%/.test(featuredTintBlock) &&
        /linear-gradient\(180deg, rgba\(255, 255, 255, 0\.055\) 0%, rgba\(255, 255, 255, 0\.018\) 100%\)/.test(featuredTintBlock),
      fallbackNoBackdrop: /@supports not \(\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\)/.test(cssCode) && /\.card\s*\{\s*background:\s*linear-gradient\(160deg, #232E33 0%, #1B2429 52%, #151B1F 100%\);\s*\}\s*\.card__lens\s*\{\s*display:\s*none;/.test(cssCode),
      fallbackReducedTransparency: /@media \(prefers-reduced-transparency: reduce\)/.test(cssCode) && /@media \(prefers-reduced-transparency: reduce\)\s*\{[\s\S]*?\.card__lens\s*\{[^}]*display:\s*none;[\s\S]*?\.card::after\s*\{\s*display:\s*none;\s*\}\s*\}/.test(cssCode),
      fallbackContrastMore: /@media \(prefers-contrast: more\)/.test(cssCode) && /@media \(prefers-contrast: more\)\s*\{[\s\S]*?background:\s*#12171A;[\s\S]*?border-color:\s*#93B0B5;[\s\S]*?box-shadow:\s*none;/.test(cssCode),
      fallbackForcedColors: /@media \(forced-colors: active\)/.test(cssCode) && /@media \(forced-colors: active\)\s*\{[\s\S]*?background:\s*Canvas;[\s\S]*?border-color:\s*CanvasText;[\s\S]*?box-shadow:\s*none;/.test(cssCode),
      reducedMotion: /@media \(prefers-reduced-motion: reduce\)/.test(cssCode),
      lensElements: /el\("span", "card__lens"\)/.test(js) && /el\("span", "card__tint"\)/.test(js) && /lens\.setAttribute\("aria-hidden", "true"\)/.test(js) && /tint\.setAttribute\("aria-hidden", "true"\)/.test(js),
      noInnerHtml: !/\.innerHTML\b/.test(js),
      pointerTracking: /pointermove/.test(js) && /pointerleave/.test(js) && /card--lit/.test(js) && /--lg-x/.test(js) && /hover: hover\) and \(pointer: fine\)/.test(js),
      noExternal: !/https?:\/\//.test(cssCode + '\n' + js + '\n' + html.replace(/<!--[\s\S]*?-->/g, ''))
    };
    const ok = Object.values(src).every(Boolean);
    audit.g1 = { ...src, mainTokens };
    add('G1', 'Main-page glass source contract: the phone edition\'s grouped-glass tokens are copied verbatim (22px radius, 1px rgba(255,255,255,.085) edge + 1px inset top highlight, 0 18px 42px rgba(0,0,0,.24) shadow, white 5.5%->1.8% fill); .card carries them with no squircle; .card__lens is the optical layer at the card box itself (inset 0, z -3, no zoom/mask, single backdrop-filter blur 0.7px saturate 135% brightness .92 + stage-coloured veil); .card__tint carries the pointer pool, the Contact-pill teal corner light (7% / 10% featured) and the main-page white fill; ::before is top-edge scatter only (opacity .75 -> 1 lit), ::after a pointer-fed 1px rim glint (no conic ring); @property pointer vars glide 260ms; 4 fallback blocks; lens + tint spans injected with aria-hidden; no SVG filter, no external URLs, old lens PNG and generator absent', ok,
      JSON.stringify(audit.g1), ['assets/css/mobile.css', 'academy/css/academy.css', 'academy/courses.html', 'academy/js/courses.js'],
      'compare the glass tokens of assets/css/mobile.css (.m-page) with academy/css/academy.css and confirm the old lens asset and generator are absent');
  } catch (e) { add('G1', 'Main-page glass source contract', false, 'exception: ' + e.message, [], ''); }

  /* ---------- G2: rendered material at 1440 ---------- */
  try {
    const p = await newPage({ w: 1440, h: 900 });
    await p.waitForSelector('#grid .card', { timeout: 20000 });
    await delay(1100);
    const mat = await p.evaluate(() => {
      const cards = [...document.querySelectorAll('#grid .card')];
      const read = (card) => {
        const cs = getComputedStyle(card);
        const b = getComputedStyle(card, '::before');
        const a = getComputedStyle(card, '::after');
        const l = card.querySelector('.card__lens'), t = card.querySelector('.card__tint');
        const ls = l ? getComputedStyle(l) : null, ts = t ? getComputedStyle(t) : null;
        return {
          featured: card.classList.contains('card--featured'),
          backdrop: cs.backdropFilter || cs.webkitBackdropFilter || '',
          bg: cs.backgroundImage,
          radius: parseFloat(cs.borderTopLeftRadius) || 0,
          corner: cs.cornerShape,
          isolation: cs.isolation,
          shadow: cs.boxShadow,
          border: cs.borderTopColor,
          lensFirst: card.children[0] === l && card.children[1] === t,
          lens: ls && { display: ls.display, position: ls.position, z: ls.zIndex, inset: ls.inset, radius: parseFloat(ls.borderRadius) || 0, corner: ls.cornerShape, transform: ls.transform, backdrop: ls.backdropFilter || ls.webkitBackdropFilter || '', mask: ls.maskImage || ls.webkitMaskImage || '', bg: ls.backgroundImage },
          tint: ts && { display: ts.display, z: ts.zIndex, bg: ts.backgroundImage, shadow: ts.boxShadow },
          beforeContent: b.content, beforeOpacity: parseFloat(b.opacity), beforeBg: b.backgroundImage, beforeZ: b.zIndex,
          beforeBackdrop: b.backdropFilter || b.webkitBackdropFilter || '', beforeMask: b.maskImage || b.webkitMaskImage || '',
          afterContent: a.content, afterBg: a.backgroundImage, afterMask: a.maskComposite || a.webkitMaskComposite || '', afterPad: parseFloat(a.paddingTop) || 0, afterZ: a.zIndex
        };
      };
      const res = performance.getEntriesByType('resource').map((e) => e.name);
      return {
        count: cards.length,
        cards: cards.map(read),
        svgFilters: document.querySelectorAll('#lg-lens, #lg-lens-deep, .glass-defs, svg.glass-defs, feDisplacementMap, feImage').length,
        lensAssetFetched: res.some((u) => u.includes('liquid-glass-lens.png')),
        urlBackdropSupported: CSS.supports('backdrop-filter', 'url("#x") blur(2px)')
      };
    });
    const shape = mat.cards.map((c) => {
      const l = c.lens || {}, t = c.tint || {};
      const f = c.featured;
      return {
        featured: f,
        noOwnBackdrop: c.backdrop === 'none' && c.bg === 'none',
        round: c.radius === 22 && c.corner === 'superellipse(1)',
        isolate: c.isolation === 'isolate',
        shadow: f
          ? /^rgba\(255, 255, 255, 0\.1\) 0px 1px 0px 0px inset, rgba\(0, 0, 0, 0\.28\) 0px 22px 52px 0px$/.test(c.shadow)
          : /^rgba\(255, 255, 255, 0\.08\d*\) 0px 1px 0px 0px inset, rgba\(0, 0, 0, 0\.24\) 0px 18px 42px 0px$/.test(c.shadow),
        border: f ? /^rgba\(255, 255, 255, 0\.11\)$/.test(c.border) : /^rgba\(255, 255, 255, 0\.08\d*\)$/.test(c.border),
        lens: c.lensFirst && l.display !== 'none' && l.position === 'absolute' && l.z === '-3' && l.inset === '0px' && l.radius === 22 && l.corner === 'superellipse(1)' &&
          l.transform === 'none' && l.mask === 'none' &&
          l.backdrop === (f ? 'blur(1px) saturate(1.35) brightness(0.92)' : 'blur(0.7px) saturate(1.35) brightness(0.92)') &&
          l.bg === (f ? 'linear-gradient(rgba(20, 24, 26, 0.36) 0%, rgba(14, 18, 20, 0.45) 100%)' : 'linear-gradient(rgba(20, 24, 26, 0.32) 0%, rgba(14, 18, 20, 0.41) 100%)'),
        tint: t.display !== 'none' && t.z === '-2' && t.shadow === 'none' &&
          /^radial-gradient\(300px at 22% 2%, rgba\(255, 255, 255, 0\.05\) 0%, rgba\(214, 246, 252, 0\.02\) 30%, rgba\(255, 255, 255, 0\) 64%\)/.test(t.bg) &&
          (f
            ? /radial-gradient\(110% 72% at 0% 0%, rgba\(86, 193, 201, 0\.1\) 0%, rgba\(86, 193, 201, 0\.03\) 38%, rgba\(86, 193, 201, 0\) 66%\)/.test(t.bg)
            : /radial-gradient\(110% 72% at 0% 0%, rgba\(86, 193, 201, 0\.07\) 0%, rgba\(86, 193, 201, 0\.024\) 38%, rgba\(86, 193, 201, 0\) 66%\)/.test(t.bg)) &&
          /linear-gradient\(rgba\(255, 255, 255, 0\.055\) 0%, rgba\(255, 255, 255, 0\.02\) 100%\)$/.test(t.bg),
        before: c.beforeContent === '""' && c.beforeOpacity === 0.75 && c.beforeZ === '-1' && c.beforeBackdrop === 'none' && c.beforeMask === 'none' &&
          /^linear-gradient\(rgba\(255, 255, 255, 0\.07\) 0%, rgba\(255, 255, 255, 0\.02\) 13%, rgba\(255, 255, 255, 0\) 34%\)$/.test(c.beforeBg),
        after: c.afterContent === '""' && c.afterZ === '1' && c.afterPad === 1 &&
          /^radial-gradient\(260px at 22% 2%, rgba\(255, 255, 255, 0\.46\) 0%, rgba\(226, 248, 252, 0\.16\) 26%, rgba\(255, 255, 255, 0\) 62%\)$/.test(c.afterBg) &&
          /exclude/.test(c.afterMask)
      };
    });
    const allOk = shape.every((s) => s.noOwnBackdrop && s.round && s.isolate && s.shadow && s.border && s.lens && s.tint && s.before && s.after);
    const ok = mat.count === 5 && allOk && shape.filter((s) => s.featured).length === 1 && mat.svgFilters === 0 && !mat.lensAssetFetched;
    audit.g2 = { count: mat.count, svgFilters: mat.svgFilters, lensAssetFetched: mat.lensAssetFetched, shape, sample: mat.cards.find((c) => !c.featured) || mat.cards[0] };
    add('G2', 'rendered main-page glass material: all 5 cards render the stack in order (.card__lens z -3 -> .card__tint z -2 -> ::before z -1 -> content -> ::after z 1); .card has no own background/backdrop, round 22px radius (not squircle), isolate, border 8.5% white (11% featured) and the main-page shadow (18px/42px/.24 regular; 22px/52px/.28 featured); lens computes inset 0, radius 22px, transform none, mask none, backdrop blur 0.7px (1px featured) saturate 1.35 brightness 0.92 with the stage veil gradient; tint computes pointer pool + teal corner light (7% / 10% featured) + the main-page white fill (5.5% -> 1.8%), no shadow; ::before computes top-edge scatter at opacity .75, no backdrop/mask; ::after is the 1px masked radial rim glint; no SVG filter nodes in DOM and the old lens PNG is never fetched', ok,
      JSON.stringify({ count: mat.count, svgFilters: mat.svgFilters, lensAssetFetched: mat.lensAssetFetched, shape }),
      [], 'load /academy/courses.html at 1440 and read computed styles of .card, .card__lens, .card__tint and both pseudos + resource entries');
    await p.close();
  } catch (e) { add('G2', 'rendered main-page glass material', false, 'exception: ' + e.message, [], ''); }

  /* ---------- G3: pointer light tracking, keyboard focus, reduced motion ---------- */
  try {
    const p = await newPage({ w: 1440, h: 900 });
    await p.waitForSelector('#grid .card', { timeout: 20000 });
    await delay(1000);
    await p.evaluate(() => { const c = document.querySelectorAll('#grid .card')[0]; window.scrollTo(0, Math.round(c.getBoundingClientRect().top + window.scrollY - 105)); });
    await delay(350);
    const box = await p.evaluate(() => { const r = document.querySelectorAll('#grid .card')[0].getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    await p.mouse.move(Math.round(box.x + box.w * 0.25), Math.round(box.y + box.h * 0.3));
    await delay(560);
    const moved = await p.evaluate(() => {
      const c = document.querySelectorAll('#grid .card')[0];
      return { x: c.style.getPropertyValue('--lg-x'), y: c.style.getPropertyValue('--lg-y'), lit: document.querySelectorAll('#grid .card--lit').length, litIsFirst: c.classList.contains('card--lit'), beforeOpacity: getComputedStyle(c, '::before').opacity };
    });
    await p.mouse.move(Math.round(box.x + box.w * 0.75), Math.round(box.y + box.h * 0.6));
    await delay(560);
    const moved2 = await p.evaluate(() => { const c = document.querySelectorAll('#grid .card')[0]; return { x: c.style.getPropertyValue('--lg-x'), y: c.style.getPropertyValue('--lg-y') }; });
    await p.mouse.move(4, 4);
    await delay(560);
    const left = await p.evaluate(() => { const c = document.querySelectorAll('#grid .card')[0]; return { lit: document.querySelectorAll('#grid .card--lit').length, beforeOpacity: getComputedStyle(c, '::before').opacity }; });
    await p.evaluate(() => document.querySelector('#grid .card .card__details summary').focus());
    await delay(560);
    const focused = await p.evaluate(() => { const el = document.activeElement; const c = el && el.closest ? el.closest('.card') : null; return c ? { before: getComputedStyle(c, '::before').opacity, border: getComputedStyle(c).borderTopColor } : null; });
    const px = (v) => /^\d+px$/.test(v);
    const ok = moved.lit === 1 && moved.litIsFirst && px(moved.x) && px(moved.y) && moved.beforeOpacity === '1' &&
      Math.abs(parseInt(moved2.x) - parseInt(moved.x)) > 20 && Math.abs(parseInt(moved2.y) - parseInt(moved.y)) > 20 &&
      left.lit === 0 && left.beforeOpacity === '0.75' && !!focused && focused.before === '1';
    audit.g3 = { moved, moved2, left, focused };
    add('G3', 'pointer moves the card light: hovering the featured card adds .card--lit (::before top scatter opacity .75 -> 1) and sets --lg-x/--lg-y in px that follow the pointer, gliding the soft white pool across the clear pane and the 1px rim glint (260ms); leaving the grid clears the light; keyboard focus on the details summary lights the card the same way', ok,
      JSON.stringify(audit.g3), [], 'move the mouse over the first card, then to another point, then out of the grid; focus the first card details summary');
    await p.close();

    const pr = await newPage({ w: 1440, h: 900, reduced: true });
    await pr.waitForSelector('#grid .card', { timeout: 20000 });
    await delay(900);
    const rb = await pr.evaluate(() => { const r = document.querySelectorAll('#grid .card')[0].getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    await pr.mouse.move(Math.round(rb.x + rb.w * 0.3), Math.round(rb.y + rb.h * 0.3));
    await delay(160);
    const rm = await pr.evaluate(() => { const c = document.querySelectorAll('#grid .card')[0]; return { lit: document.querySelectorAll('.card--lit').length, transform: getComputedStyle(c).transform, x: c.style.getPropertyValue('--lg-x') }; });
    await pr.close();
    audit.g3.reducedMotion = rm;
    add('G3b', 'prefers-reduced-motion keeps the light still: pointer movement adds no .card--lit, sets no --lg-x, and the card keeps transform none', rm.lit === 0 && rm.transform === 'none' && rm.x === '',
      JSON.stringify(rm), [], 'emulate prefers-reduced-motion: reduce, hover the first card');
  } catch (e) { add('G3', 'pointer light / focus / reduced motion', false, 'exception: ' + e.message, [], ''); }

  /* ---------- G4: system-preference fallbacks ---------- */
  try {
    const probe = async (features) => {
      const p = await newPage({ w: 1440, h: 900 });
      await p.waitForSelector('#grid .card', { timeout: 20000 });
      const client = await p.createCDPSession();
      await client.send('Emulation.setEmulatedMedia', { features });
      await delay(500);
      const r = await p.evaluate(() => {
        const c = document.querySelector('#grid .card');
        const cs = getComputedStyle(c), b = getComputedStyle(c, '::before'), a = getComputedStyle(c, '::after');
        const l = getComputedStyle(c.querySelector('.card__lens')), t = getComputedStyle(c.querySelector('.card__tint'));
        return {
          backdrop: cs.backdropFilter || cs.webkitBackdropFilter || '', bgColor: cs.backgroundColor, bgImage: cs.backgroundImage, border: cs.borderTopColor, shadow: cs.boxShadow,
          lensDisplay: l.display, lensBackdrop: l.backdropFilter || l.webkitBackdropFilter || '', tintDisplay: t.display, tintBg: t.backgroundImage,
          beforeBackdrop: b.backdropFilter || b.webkitBackdropFilter || '', beforeDisplay: b.display, beforeOpacity: b.opacity,
          afterDisplay: a.display, afterBg: a.backgroundImage,
          mq: {
            reducedTransparency: matchMedia('(prefers-reduced-transparency: reduce)').matches,
            contrastMore: matchMedia('(prefers-contrast: more)').matches,
            forcedColors: matchMedia('(forced-colors: active)').matches
          }
        };
      });
      await p.close();
      return r;
    };
    const rt = await probe([{ name: 'prefers-reduced-transparency', value: 'reduce' }]);
    const cm = await probe([{ name: 'prefers-contrast', value: 'more' }]);
    const fc = await probe([{ name: 'forced-colors', value: 'active' }]);
    const rtOk = rt.mq.reducedTransparency && rt.backdrop === 'none' && rt.lensDisplay === 'none' && rt.lensBackdrop === 'none' && rt.beforeBackdrop === 'none' &&
      /^linear-gradient\(160deg, rgb\(/.test(rt.bgImage) && !/rgba\(/.test(rt.bgImage) && rt.beforeOpacity === '0.4' && rt.afterDisplay === 'none' &&
      /linear-gradient\(rgba\(255, 255, 255, 0\.055\) 0%, rgba\(255, 255, 255, 0\.02\) 100%\)$/.test(rt.tintBg);
    const cmOk = cm.mq.contrastMore && cm.backdrop === 'none' && cm.lensDisplay === 'none' && cm.tintDisplay === 'none' && cm.bgColor === 'rgb(18, 23, 26)' &&
      cm.border === 'rgb(147, 176, 181)' && cm.beforeDisplay === 'none' && cm.afterDisplay === 'none' && cm.shadow === 'none';
    const fcOk = fc.mq.forcedColors && fc.backdrop === 'none' && fc.lensDisplay === 'none' && fc.tintDisplay === 'none' && fc.beforeDisplay === 'none' && fc.afterDisplay === 'none' && fc.shadow === 'none';
    audit.g4 = { rt, cm, fc };
    add('G4', 'glass card fallbacks: prefers-reduced-transparency -> solid opaque gradient, optical lens layer removed (display none, no blur), tint keeps only the quiet white wash, ::before dimmed to 0.4 and the rim glint removed; prefers-contrast: more -> #12171A solid, no shadow, crisp #93B0B5 border, lens + tint + both pseudos removed; forced-colors -> Canvas, layers and pseudos removed, no blur/shadow', rtOk && cmOk && fcOk,
      JSON.stringify({ rtOk, cmOk, fcOk, rt: { backdrop: rt.backdrop, lensDisplay: rt.lensDisplay, lensBackdrop: rt.lensBackdrop, beforeBackdrop: rt.beforeBackdrop, bgImage: rt.bgImage.slice(0, 150), beforeOpacity: rt.beforeOpacity, afterDisplay: rt.afterDisplay, tintBg: rt.tintBg, mq: rt.mq }, cm: { backdrop: cm.backdrop, lensDisplay: cm.lensDisplay, tintDisplay: cm.tintDisplay, bgColor: cm.bgColor, border: cm.border, beforeDisplay: cm.beforeDisplay, afterDisplay: cm.afterDisplay, shadow: cm.shadow, mq: cm.mq }, fc: { backdrop: fc.backdrop, lensDisplay: fc.lensDisplay, tintDisplay: fc.tintDisplay, bgColor: fc.bgColor, border: fc.border, beforeDisplay: fc.beforeDisplay, afterDisplay: fc.afterDisplay, shadow: fc.shadow, mq: fc.mq } }),
      [], 'emulate each media feature through CDP Emulation.setEmulatedMedia and read the first card computed styles');
  } catch (e) { add('G4', 'glass card fallbacks', false, 'exception: ' + e.message, [], ''); }

  /* ---------- G5: pixel-sampled contrast audit of the real glass ---------- */
  try {
    const auditPage = await browser.newPage();
    await auditPage.goto('about:blank');
    const VARIANTS = [['rest', null], ['glint-tl', ['22%', '16%']], ['glint-tr', ['78%', '16%']], ['glint-bl', ['22%', '84%']], ['glint-br', ['78%', '84%']]];
    const rows = [];
    for (const [vp, w, h, mobile] of [['desktop', 1440, 900, false], ['tablet', 768, 1024, false], ['phone', 390, 844, true]]) {
      const p = await browser.newPage();
      await p.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
      await p.goto(PUBLIC_URL, { waitUntil: 'networkidle2', timeout: 45000 });
      await p.waitForSelector('#grid .card', { timeout: 20000 });
      await delay(900);
      const count = await p.evaluate(() => document.querySelectorAll('#grid .card').length);
      for (let i = 0; i < count; i++) {
        await p.evaluate((idx) => { const c = document.querySelectorAll('#grid .card')[idx]; const r = c.getBoundingClientRect(); window.scrollTo(0, Math.round(r.top + window.scrollY - Math.max(20, (window.innerHeight - r.height) / 2))); }, i);
        await delay(480);
        const data = await p.evaluate((idx) => {
          const card = document.querySelectorAll('#grid .card')[idx];
          const cr = card.getBoundingClientRect();
          const items = [];
          const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
          let n;
          while ((n = walker.nextNode())) {
            const text = n.textContent.replace(/\s+/g, ' ').trim();
            if (text.length < 2) continue;
            const el = n.parentElement;
            if (!el) continue;
            if (el.closest('details:not([open])') && !el.closest('summary')) continue;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            const range = document.createRange();
            range.selectNodeContents(n);
            const rects = [...range.getClientRects()].filter((r) => r.width >= 2 && r.height >= 2).map((r) => ({ x: r.left - cr.left, y: r.top - cr.top, w: r.width, h: r.height }));
            if (!rects.length) continue;
            const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(cs.color);
            if (!m) continue;
            items.push({ text: text.slice(0, 32), cls: String(el.className || el.tagName || '').slice(0, 32), fg: [+m[1], +m[2], +m[3]], size: parseFloat(cs.fontSize), weight: +cs.fontWeight || 400, rects });
          }
          return { items };
        }, i);
        await p.evaluate((idx) => { const card = document.querySelectorAll('#grid .card')[idx]; [...card.children].forEach((c) => { if (c.classList.contains('card__lens') || c.classList.contains('card__tint')) return; c.dataset.prevVis = c.style.visibility; c.style.visibility = 'hidden'; }); }, i);
        const worst = new Map();
        for (const [vname, pos] of VARIANTS) {
          await p.evaluate((idx, pos) => {
            const card = document.querySelectorAll('#grid .card')[idx];
            if (pos) { card.style.setProperty('--lg-x', pos[0]); card.style.setProperty('--lg-y', pos[1]); card.classList.add('card--lit'); }
            else { card.style.removeProperty('--lg-x'); card.style.removeProperty('--lg-y'); card.classList.remove('card--lit'); }
          }, i, pos);
          await delay(400);
          const rect = await p.evaluate((idx) => { const r = document.querySelectorAll('#grid .card')[idx].getBoundingClientRect(); return { x: Math.floor(r.x + window.scrollX), y: Math.floor(r.y + window.scrollY), width: Math.ceil(r.width) + 1, height: Math.ceil(r.height) + 1 }; }, i);
          // compositor needs a warm-up frame before a backdrop-filter capture settles
          await p.screenshot({ clip: rect, captureBeyondViewport: false });
          await delay(180);
          const b64 = await p.screenshot({ clip: rect, captureBeyondViewport: false, encoding: 'base64' });
          const res = await auditPage.evaluate(async (b64, items) => {
            const img = new Image();
            img.src = 'data:image/png;base64,' + b64;
            await img.decode();
            const cv = document.createElement('canvas');
            cv.width = img.naturalWidth; cv.height = img.naturalHeight;
            const ctx = cv.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(img, 0, 0);
            const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
            const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
            const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
            return items.map((it) => {
              let maxL = 0, mp = [0, 0, 0];
              for (const rc of it.rects) {
                const x0 = Math.max(0, Math.floor(rc.x)), y0 = Math.max(0, Math.floor(rc.y));
                const x1 = Math.min(cv.width - 1, Math.ceil(rc.x + rc.w)), y1 = Math.min(cv.height - 1, Math.ceil(rc.y + rc.h));
                for (let yy = y0; yy <= y1; yy++) {
                  for (let xx = x0; xx <= x1; xx++) {
                    const k = (yy * cv.width + xx) * 4;
                    const L = lum(d[k], d[k + 1], d[k + 2]);
                    if (L > maxL) { maxL = L; mp = [d[k], d[k + 1], d[k + 2]]; }
                  }
                }
              }
              const fl = lum(it.fg[0], it.fg[1], it.fg[2]);
              const hi = Math.max(fl, maxL), lo = Math.min(fl, maxL);
              return { ratio: (hi + 0.05) / (lo + 0.05), bg: mp };
            });
          }, b64, data.items);
          res.forEach((r, j) => { const prev = worst.get(j); if (!prev || r.ratio < prev.ratio) worst.set(j, { ratio: r.ratio, bg: r.bg, variant: vname }); });
        }
        data.items.forEach((it, j) => {
          const w0 = worst.get(j);
          const large = it.size >= 24 || (it.size >= 18.66 && it.weight >= 700);
          rows.push({ key: vp + '-' + i, text: it.text, cls: it.cls, size: it.size, need: large ? 3 : 4.5, ratio: +w0.ratio.toFixed(2), variant: w0.variant, bg: w0.bg });
        });
        await p.evaluate((idx) => { const card = document.querySelectorAll('#grid .card')[idx]; [...card.children].forEach((c) => { if (c.dataset.prevVis === undefined) return; c.style.visibility = c.dataset.prevVis || ''; delete c.dataset.prevVis; }); card.style.removeProperty('--lg-x'); card.style.removeProperty('--lg-y'); card.classList.remove('card--lit'); }, i);
      }
      await p.close();
    }
    await auditPage.close();
    const fails = rows.filter((r) => r.ratio < r.need);
    rows.sort((a, b) => a.ratio - b.ratio);
    audit.g5 = { nodes: rows.length, fails: fails.length, worst: rows.slice(0, 8), all: rows };
    add('G5', 'glass card contrast on the real pixels: background-only screenshots of every card at 1440/768/390 under rest + 4 pointer lights (warm-up frame before each sample), brightest sampled background pixel under every visible text box, keeps WCAG AA (4.5:1 body / 3:1 large) for all lifted ink tokens (#EAF0F1 body, #E0E8EA labels, #B4F4F8 accent)', fails.length === 0 && rows.length >= 250,
      JSON.stringify({ nodes: rows.length, fails: fails.length, worst: rows.slice(0, 6) }), [], 'render each card with children hidden, screenshot its material at rest and with --lg-x/--lg-y lights, take the brightest sampled background pixel under each text rect and compare with the computed text colour');
    if (fails.length) audit.g5.failRows = fails.slice(0, 20);
  } catch (e) { add('G5', 'glass card contrast audit', false, 'exception: ' + e.message, [], ''); }

  try { fs.writeFileSync(path.join(EV, 'liquid-glass-audit.json'), JSON.stringify(audit, null, 2)); } catch (e) {}
}


/* ============================== main =============================== */
async function waitForBuild(maxMs = 180000) {
  const need = ['academy/courses.html', 'academy/css/academy.css', 'academy/js/courses.js', 'academy/admin/index.html', 'academy/admin/admin.css', 'academy/admin/admin.js'];
  const only = process.env.ACADEMY_QA_ONLY || '';
  const wanted = only === 'public' ? need.filter((f) => !f.startsWith('academy/admin/')) : need;
  const t0 = Date.now();
  let missing = wanted.filter((f) => !fs.existsSync(path.join(ROOT, f)));
  while (missing.length && Date.now() - t0 < maxMs) {
    await delay(5000);
    missing = wanted.filter((f) => !fs.existsSync(path.join(ROOT, f)));
    if (missing.length) console.log('waiting for build: ' + missing.join(', '));
  }
  return missing;
}

try {
  const missing = await waitForBuild(Number(process.env.ACADEMY_QA_WAIT_MS || 180000));
  if (missing.length) {
    add('E0', 'academy build files present', false, 'missing: ' + missing.join(', '), [],
      'run `node qa/academy-qa.mjs` once Pixel/Lin have written the files');
  } else {
    adminCreds = await ensureAdminTestEnv();
    server = await serve(ROOT, PORT, { csp: false });
    console.log('QA server on ' + BASE);
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 180000, args: ['--no-first-run', '--disable-gpu-sandbox'] });
    console.log('Chrome: ' + await browser.version());

    await runPublicChecks();
    await runPublicStates();
    await runGlassChecks();
    if ((process.env.ACADEMY_QA_ONLY || '') !== 'public') { await runAdminChecks(); await runAuthSecurityChecks(); await runAdminCapacityCheck(); }
    await runContrast();
  }
} catch (e) {
  add('E0', 'harness run', false, 'exception: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n'), [], '');
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) await new Promise((r) => server.close(r));
}

/* ============================== report ============================== */
const pass = results.filter((r) => r.status === 'PASS').length;
const fail = results.filter((r) => r.status === 'FAIL').length;
const skip = results.filter((r) => r.status === 'SKIP').length;
const verdict = fail === 0 && pass > 0 ? 'READY' : 'NOT READY';

const lines = [];
lines.push('# Academy preview — QA report');
lines.push('');
lines.push('- Verdict: **' + verdict + '** — ' + pass + ' pass, ' + fail + ' fail, ' + skip + ' skipped');
lines.push('- Generated: ' + new Date().toISOString());
lines.push('- Build: `academy/courses.html` linked from the main site\'s closing "See what\'s in session" CTA; `academy/admin/index.html` server-authenticated admin (signed HttpOnly session)');
lines.push('- Harness: `qa/academy-qa.mjs` · evidence: `qa/evidence/academy/`');
lines.push('');
lines.push('## Checks');
lines.push('');
lines.push('| Area | Check | Result | Detail |');
lines.push('| --- | --- | --- | --- |');
for (const r of results) {
  const detail = r.detail.replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 400);
  lines.push('| ' + r.area + ' | ' + r.criterion.replace(/\|/g, '\\|') + ' | ' + r.status + ' | ' + detail + ' |');
}
if (defects.length) {
  lines.push('');
  lines.push('## Defects (repro)');
  lines.push('');
  defects.forEach((d, i) => {
    lines.push('### D' + (i + 1) + ' — ' + d.criterion);
    lines.push('');
    lines.push('- Area: ' + d.area);
    lines.push('- Observed: `' + d.detail.replace(/\n/g, ' ').slice(0, 600) + '`');
    if (d.repro) lines.push('- Repro: ' + d.repro);
    lines.push('');
  });
}
lines.push('');
lines.push('## Evidence');
lines.push('');
for (const f of fs.readdirSync(EV).sort()) lines.push('- `qa/evidence/academy/' + f + '`');
lines.push('');
fs.writeFileSync(REPORT, lines.join('\n'), 'utf8');
fs.writeFileSync(SUMMARY, JSON.stringify({ verdict, pass, fail, skip, generatedAt: new Date().toISOString(), results, defects }, null, 2), 'utf8');

console.log('\n' + verdict + ' — ' + pass + ' pass, ' + fail + ' fail, ' + skip + ' skipped');
console.log('report: ' + REPORT);
if (fail) { console.log('\nFAILURES:'); for (const d of defects) console.log(' - [' + d.area + '] ' + d.criterion + ' :: ' + d.detail.slice(0, 300)); }
process.exitCode = fail ? 1 : 0;
