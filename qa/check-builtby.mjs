// Built-by credit: logo-stage placement + hover trail + reduced motion + phone.
// Desktop shows the line in the empty band above the docked mark; the phone
// edition (which hides the whole logo stage) keeps it under the footer
// signature. One visible instance per edition.
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer-core';
import { CHROME, EVIDENCE } from './lib.mjs';

const OUT = path.join(EVIDENCE, 'builtby');
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.BUILTBY_URL || 'http://localhost:8123/';
const TAG = process.env.BUILTBY_TAG || '';

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--font-render-hinting=none'] });
const report = {};

async function open(opts = {}) {
  const page = await browser.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.setViewport({ width: opts.w || 1440, height: opts.h || 900, deviceScaleFactor: opts.dpr || 1 });
  if (opts.reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const target = opts.qa !== undefined ? URL + '?qa=' + opts.qa : URL;
  await page.goto(target, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 400)));
  return { page, errs };
}

const readHeroCredit = () => {
  const el = document.getElementById('hero-builtby');
  const r = el.getBoundingClientRect();
  const word = el.querySelector('.builtby__word');
  const mark = document.getElementById('hero-markbox').getBoundingClientRect();
  const footerCredit = document.getElementById('footer-builtby');
  return {
    text: word.textContent,
    copies: el.querySelectorAll('.builtby__trail').length,
    echoes: +(el.querySelector('.builtby__trail')?.dataset.copies || 0),
    rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) },
    centerX: +(r.x + r.width / 2).toFixed(1),
    opacity: +getComputedStyle(el).opacity,
    belowMarkTop: +(mark.top - r.bottom).toFixed(1),
    font: getComputedStyle(word).fontFamily,
    size: getComputedStyle(word).fontSize,
    color: getComputedStyle(word).color,
    footerDisplay: getComputedStyle(footerCredit).display,
    overflowX: document.documentElement.scrollWidth - window.innerWidth
  };
};

/* ---- desktop, end of the logo sequence ---- */
{
  const { page, errs } = await open({ qa: 1 });
  await page.screenshot({ path: path.join(OUT, TAG + 'builtby-1440-idle.png') });
  const idle = await page.evaluate(readHeroCredit);

  // hover the right edge of the credit, settle, shoot
  await page.mouse.move(idle.rect.x + idle.rect.w - 2, idle.rect.y + idle.rect.h / 2);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 450)));
  const hover = await page.evaluate(() => {
    const el = document.getElementById('hero-builtby');
    const stack = el.querySelector('.builtby__copies');
    const trail = el.querySelector('.builtby__trail');
    let lit = -1;
    try {
      const cx = trail.getContext('2d');
      const img = cx.getImageData(0, 0, trail.width, trail.height);
      const da = img.data; lit = 0;
      for (let i = 3; i < da.length; i += 4) if (da[i] > 6) lit++;
    } catch (e) { lit = -1; }
    return {
      cls: el.className,
      copies: trail ? 1 : 0,
      echoes: +(trail?.dataset.copies || 0),
      bx: trail?.dataset.bx,
      by: trail?.dataset.by,
      stackFilter: getComputedStyle(stack).filter,
      canvas: trail ? trail.width + 'x' + trail.height : 'missing',
      lit
    };
  });
  await page.screenshot({ path: path.join(OUT, TAG + 'builtby-1440-hover-right.png') });

  // steady-state pointer cost: 120 synthetic moves, rAF deltas
  const perf = await page.evaluate(async () => {
    const el = document.getElementById('hero-builtby');
    const r = el.getBoundingClientRect();
    const frames = [];
    let last = performance.now();
    for (let i = 0; i < 120; i++) {
      el.dispatchEvent(new PointerEvent('pointermove', {
        pointerType: 'mouse', bubbles: true,
        clientX: r.left + (i % 2 ? 3 : r.width - 3),
        clientY: r.top + r.height / 2
      }));
      await new Promise((res) => requestAnimationFrame(res));
      const now = performance.now();
      frames.push(now - last);
      last = now;
    }
    const ds = frames.slice(2).sort((a, b) => a - b);
    const q = (p) => +ds[Math.floor(ds.length * p)].toFixed(2);
    return { n: ds.length, median: q(0.5), p95: q(0.95), max: +ds[ds.length - 1].toFixed(1) };
  });

  report.desktop = { ...idle, hover, perf, errors: errs };
  await page.close();
}

/* placement holds at the other desktop widths */
report.widths = {};
for (const [w, h] of [[1280, 800], [1920, 1080]]) {
  const { page } = await open({ w, h, qa: 1 });
  report.widths[w + 'x' + h] = await page.evaluate(readHeroCredit);
  await page.screenshot({ path: path.join(OUT, TAG + 'builtby-' + w + 'x' + h + '.png') });
  await page.close();
}

/* at p=0.8 the credit must still be fully hidden */
{
  const { page } = await open({ qa: 0.8 });
  report.midSequence = await page.evaluate(() => {
    const el = document.getElementById('hero-builtby');
    return { opacity: +getComputedStyle(el).opacity };
  });
  await page.close();
}

/* ---- reduced motion: static line under the settled wordmark ---- */
{
  const { page, errs } = await open({ reduced: true });
  await page.evaluate(() => {
    const el = document.getElementById('hero-builtby');
    if (el) el.scrollIntoView({ block: 'center' });
  });
  await page.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  await page.screenshot({ path: path.join(OUT, TAG + 'builtby-1440-reduced.png') });
  report.reduced = await page.evaluate(() => {
    const el = document.getElementById('hero-builtby');
    const stack = el.querySelector('.builtby__copies');
    const r = el.getBoundingClientRect();
    return {
      copies: getComputedStyle(stack).display,
      text: el.querySelector('.builtby__word').textContent,
      opacity: +getComputedStyle(el).opacity,
      position: getComputedStyle(el).position,
      rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }
    };
  });
  report.reduced.errors = errs;
  await page.close();
}

/* ---- phone: footer line stays, logo stage is hidden ---- */
{
  const { page, errs } = await open({ w: 390, h: 844 });
  const el = await page.$('#footer-builtby');
  await el.scrollIntoView();
  await page.evaluate(() => window.scrollBy(0, 140));
  await page.evaluate(() => new Promise((r) => setTimeout(r, 400)));
  await page.screenshot({ path: path.join(OUT, TAG + 'builtby-390.png') });
  report.phone = await page.evaluate(() => {
    const el = document.getElementById('footer-builtby');
    const r = el.getBoundingClientRect();
    return {
      text: el.querySelector('.builtby__word').textContent,
      rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) },
      display: getComputedStyle(el).display,
      heroDisplay: getComputedStyle(document.getElementById('hero-builtby')).display,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      fontSize: getComputedStyle(el.querySelector('.builtby__word')).fontSize
    };
  });
  report.phone.errors = errs;
  await page.close();
}

await browser.close();
fs.writeFileSync(path.join(OUT, TAG + 'builtby.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
