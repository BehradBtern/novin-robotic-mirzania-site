/* Spacing evidence: before/after captures + computed metrics.
   Usage: node qa/spacing-shots.mjs <before|after>
   Writes qa/evidence/spacing/<label>-*.png and <label>-metrics.json */
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer-core';
import { serve, openPage, shot, evPath, writeJson, delay, CHROME, ROOT, PORT } from './lib.mjs';

const LABEL = process.argv[2] || 'before';
const server = await serve(ROOT, PORT);
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  protocolTimeout: 120000,
  args: ['--no-first-run', '--disable-gpu-sandbox']
});

const px = (v) => Math.round(parseFloat(v) * 100) / 100;

async function metrics(page) {
  return page.evaluate(() => {
    const g = (sel, props) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      const out = {};
      for (const p of props) out[p] = cs[p];
      const r = el.getBoundingClientRect();
      out._rect = { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
      return out;
    };
    const rows = Array.from(document.querySelectorAll('.hp-row')).map((r) => {
      const pick = (sel) => {
        const el = r.querySelector(sel);
        if (!el) return null;
        const b = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return { top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), left: +b.left.toFixed(1), h: +b.height.toFixed(1), fs: cs.fontSize, lh: cs.lineHeight, ls: cs.letterSpacing };
      };
      const cs = getComputedStyle(r);
      return { padTop: cs.paddingTop, padBottom: cs.paddingBottom, gap: cs.columnGap, flag: pick('.hp-flag'), name: pick('.hp-name'), rank: pick('.hp-rank'), year: pick('.hp-year') };
    });
    return {
      fontAdjust: getComputedStyle(document.body).fontSizeAdjust,
      bodyLineHeight: getComputedStyle(document.body).lineHeight,
      region: getComputedStyle(document.documentElement).getPropertyValue('--region').trim(),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      gallery: {
        head: g('.gallery__head', ['paddingLeft']),
        kicker: g('.gallery__kicker', ['marginBottom', 'fontSize', 'letterSpacing', 'lineHeight']),
        title: g('.gallery__title', ['marginTop', 'fontSize', 'lineHeight', 'letterSpacing']),
        hint: g('.gallery__hint', ['marginTop', 'fontSize', 'lineHeight']),
        stage: g('.gallery__stage', ['marginTop'])
      },
      places: {
        kicker: g('.hp-kicker', ['marginBottom', 'fontSize', 'letterSpacing']),
        row: g('.hp-row', ['paddingTop', 'paddingBottom', 'columnGap']),
        flag: g('.hp-flag', ['marginRight', 'width', 'height']),
        name: g('.hp-name', ['fontSize', 'lineHeight', 'letterSpacing']),
        rank: g('.hp-rank', ['marginLeft', 'fontSize', 'letterSpacing']),
        year: g('.hp-year', ['marginRight', 'width', 'fontSize', 'letterSpacing']),
        rows
      },
      heroSide: {
        kicker: g('#hero-side-left .hero__side-kicker', ['marginBottom', 'fontSize', 'letterSpacing', 'lineHeight']),
        title: g('#hero-side-left .hero__side-title', ['marginTop', 'fontSize', 'lineHeight', 'letterSpacing']),
        body: g('#hero-side-left .hero__side-body', ['marginTop', 'fontSize', 'lineHeight', 'letterSpacing'])
      },
      footer: {
        padding: g('.footer', ['paddingTop', 'paddingBottom']),
        grid: g('.footer__grid', ['columnGap', 'rowGap']),
        logo: g('.footer__logo', ['width']),
        blurb: g('.footer__blurb', ['marginTop', 'fontSize', 'lineHeight']),
        label: g('.footer__label', ['fontSize', 'letterSpacing', 'lineHeight']),
        list: g('.footer__list', ['marginTop', 'rowGap']),
        signature: g('.footer__signature', ['marginTop']),
        photocredit: g('.footer__photocredit', ['marginBottom', 'marginTop']),
        legal: g('.footer__legal', ['marginTop', 'paddingTop', 'columnGap', 'rowGap'])
      }
    };
  });
}

async function phoneMetrics(page) {
  return page.evaluate(() => {
    const g = (sel, props) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      const out = {};
      for (const p of props) out[p] = cs[p];
      const r = el.getBoundingClientRect();
      out._rect = { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
      return out;
    };
    return {
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      hero: {
        mark: g('.m-hero__mark', ['width']),
        kicker: g('.m-hero__kicker', ['marginTop', 'fontSize', 'letterSpacing']),
        title: g('.m-hero__title', ['marginTop', 'fontSize', 'lineHeight', 'letterSpacing']),
        tagline: g('.m-hero__tagline', ['marginTop', 'fontSize', 'lineHeight']),
        meta: g('.m-hero__meta', ['marginTop', 'fontSize', 'letterSpacing']),
        cue: g('.m-hero__cue', ['marginTop'])
      },
      section: g('.m-section', ['paddingTop', 'paddingBottom']),
      title: g('.m-title', ['marginTop', 'fontSize', 'lineHeight']),
      lede: g('.m-lede', ['marginTop', 'fontSize', 'lineHeight']),
      body: g('.m-body', ['marginTop', 'fontSize', 'lineHeight']),
      stats: g('.m-stats', ['marginTop']),
      flags: g('.m-flags', ['marginTop', 'rowGap', 'columnGap']),
      medals: g('.m-medals__grid', ['marginTop', 'rowGap', 'columnGap']),
      contactList: g('.m-contact__list', ['marginTop']),
      contactRow: g('.m-contact__row', ['paddingTop', 'paddingBottom', 'columnGap']),
      contactLabel: g('.m-contact__label', ['fontSize', 'letterSpacing', 'lineHeight']),
      footer: {
        padding: g('.footer', ['paddingTop', 'paddingBottom']),
        grid: g('.footer__grid', ['rowGap']),
        signature: g('.footer__signature', ['marginTop']),
        legal: g('.footer__legal', ['marginTop', 'paddingTop'])
      }
    };
  });
}

const out = { label: LABEL, at: new Date().toISOString(), desktop: null, phone: null, shots: [] };

async function grab(name, opts, after) {
  const page = await openPage(browser, opts);
  await delay(900);
  if (after) { await after(page); await delay(900); }
  const p = evPath('spacing', name + '.png');
  await page.screenshot({ path: p });
  out.shots.push(path.relative(ROOT, p).replace(/\\/g, '/'));
  return page;
}

/* ---------- desktop 1440x900 ---------- */
let page = await grab(LABEL + '-1440-side', { w: 1440, h: 900, qa: 0.5 });
out.desktop = await metrics(page);
await page.close();

page = await grab(LABEL + '-1440-places', { w: 1440, h: 900, qa: 0.696 });
await page.close();

page = await grab(LABEL + '-1440-gallery', { w: 1440, h: 900, qa: 0.86 });
await page.close();

page = await grab(LABEL + '-1440-footer', { w: 1440, h: 900, qa: 1 }, async (p) => {
  await p.evaluate(() => document.getElementById('footer').scrollIntoView({ block: 'end' }));
});
out.desktopFooter = await metrics(page);
await page.close();

/* ---------- phone 390x844 ---------- */
page = await grab(LABEL + '-390-top', { w: 390, h: 844, qa: 0 });
out.phone = await phoneMetrics(page);
await page.close();

for (const [name, id] of [['story', 'm-story'], ['medals', 'm-medals'], ['contact', 'm-contact'], ['footer', 'footer']]) {
  page = await grab(LABEL + '-390-' + name, { w: 390, h: 844, qa: 0 }, async (p) => {
    await p.evaluate((sel) => document.getElementById(sel).scrollIntoView({ block: 'start' }), id);
  });
  if (name === 'footer') out.phoneFooter = await phoneMetrics(page);
  await page.close();
}

/* phone full page for section rhythm */
page = await openPage(browser, { w: 390, h: 844, qa: 0 });
await delay(900);
await page.screenshot({ path: evPath('spacing', LABEL + '-390-full.png'), fullPage: true });
out.shots.push('qa/evidence/spacing/' + LABEL + '-390-full.png');
await page.close();

writeJson(evPath('spacing', LABEL + '-metrics.json'), out);
console.log(JSON.stringify({ label: LABEL, shots: out.shots.length, overflow: out.desktop && out.desktop.overflowX }, null, 2));
await browser.close();
server.close();
process.exit(0);
