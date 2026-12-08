// Built-by credit: render + hover-trail + reduced-motion + phone probe.
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer-core';
import { CHROME, EVIDENCE } from './lib.mjs';

const OUT = path.join(EVIDENCE, 'builtby');
fs.mkdirSync(OUT, { recursive: true });
const URL = 'http://localhost:8090/';

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--font-render-hinting=none'] });
const report = {};

async function open(opts = {}) {
  const page = await browser.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.setViewport({ width: opts.w || 1440, height: opts.h || 900, deviceScaleFactor: 1 });
  if (opts.reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.evaluate(() => new Promise((r) => setTimeout(r, 400)));
  return { page, errs };
}

async function footerShot(page, name) {
  const el = await page.$('#footer-builtby');
  await el.scrollIntoView();
  await page.evaluate(() => window.scrollBy(0, 120));
  await page.evaluate(() => new Promise((r) => setTimeout(r, 500)));
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
}

{
  const { page, errs } = await open();
  await footerShot(page, 'builtby-1440-idle.png');
  const box = await page.evaluate(() => {
    const el = document.getElementById('footer-builtby');
    const r = el.getBoundingClientRect();
    const w = el.querySelector('.builtby__word');
    return {
      text: w.textContent,
      rect: { x: r.x, y: r.y, w: r.width, h: r.height },
      font: getComputedStyle(w).fontFamily,
      size: getComputedStyle(w).fontSize,
      color: getComputedStyle(w).color,
      varBx: getComputedStyle(el).getPropertyValue('--bx').trim()
    };
  });
  // hover the right edge of the credit, settle, shoot
  await page.mouse.move(box.rect.x + box.rect.w - 2, box.rect.y + box.rect.h / 2);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 450)));
  const hover = await page.evaluate(() => {
    const el = document.getElementById('footer-builtby');
    const near = getComputedStyle(el.querySelector('.builtby__ghost--near'));
    return {
      cls: el.className,
      bx: el.style.getPropertyValue('--bx'),
      by: el.style.getPropertyValue('--by'),
      nearTransform: near.transform,
      nearOpacity: near.opacity,
      nearFilter: near.filter
    };
  });
  await page.screenshot({ path: path.join(OUT, 'builtby-1440-hover-right.png') });
  // measure steady-state pointer cost: 120 synthetic moves, rAF deltas
  const perf = await page.evaluate(async ({ x, y, w }) => {
    const el = document.getElementById('footer-builtby');
    const r = el.getBoundingClientRect();
    const frames = [];
    let last = performance.now();
    const moves = 120;
    for (let i = 0; i < moves; i++) {
      const ev = new PointerEvent('pointermove', {
        pointerType: 'mouse', bubbles: true,
        clientX: r.left + (i % 2 ? 3 : r.width - 3),
        clientY: r.top + r.height / 2
      });
      el.dispatchEvent(ev);
      await new Promise((res) => requestAnimationFrame(res));
      const now = performance.now();
      frames.push(now - last);
      last = now;
    }
    const ds = frames.slice(2).sort((a, b) => a - b);
    const q = (p) => +ds[Math.floor(ds.length * p)].toFixed(2);
    return { n: ds.length, median: q(0.5), p95: q(0.95), max: +ds[ds.length - 1].toFixed(1) };
  }, { x: box.rect.x, y: box.rect.y, w: box.rect.w });
  report.desktop = { ...box, hover, perf, errors: errs };
  await page.close();
}

{
  const { page, errs } = await open({ reduced: true });
  await footerShot(page, 'builtby-1440-reduced.png');
  report.reduced = await page.evaluate(() => {
    const el = document.getElementById('footer-builtby');
    const near = el.querySelector('.builtby__ghost--near');
    return {
      ghosts: getComputedStyle(near).display,
      text: el.querySelector('.builtby__word').textContent,
      shadow: getComputedStyle(el.querySelector('.builtby__word')).textShadow
    };
  });
  report.reduced.errors = errs;
  await page.close();
}

{
  const { page, errs } = await open({ w: 390, h: 844 });
  await footerShot(page, 'builtby-390.png');
  const b = await page.evaluate(() => {
    const el = document.getElementById('footer-builtby');
    const r = el.getBoundingClientRect();
    return {
      text: el.querySelector('.builtby__word').textContent,
      rect: { x: r.x, y: r.y, w: r.width, h: r.height },
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      fontSize: getComputedStyle(el.querySelector('.builtby__word')).fontSize
    };
  });
  report.phone = { ...b, errors: errs };
  await page.close();
}

await browser.close();
fs.writeFileSync(path.join(OUT, 'builtby.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
