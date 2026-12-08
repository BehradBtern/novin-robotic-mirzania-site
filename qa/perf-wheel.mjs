// perf-wheel.mjs — real CDP wheel input (compositor scroll), 1536x864 @1.25.
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer-core';
import { serve, ROOT, PORT, CHROME, openPage, delay } from './lib.mjs';

const OLD = path.resolve(ROOT, '..', 'premorph');
const OLDPORT = PORT + 1;
const OUT = path.join(ROOT, 'qa', 'evidence', 'perf');
fs.mkdirSync(OUT, { recursive: true });
const NO_FILTER = `.hero__side,.hp-row,#gallery-title .morph-line,#hero-side-left,#hero-side-right{filter:none!important}`;

async function run(browser, { name, url, css = [] }) {
  const page = await openPage(browser, { w: 1536, h: 864, dpr: 1.25, url });
  for (const c of css) await page.addStyleTag({ content: c });
  const st = await page.evaluate(() => window.__heroState());
  const out = [];
  for (let rep = 0; rep < 3; rep++) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await delay(350);
    await page.evaluate(() => {
      window.__gaps = [];
      let last = performance.now();
      window.__stopGaps = false;
      (function raf(now) {
        window.__gaps.push(now - last); last = now;
        if (!window.__stopGaps) requestAnimationFrame(raf);
      })(last);
    });
    const perScroll = Math.ceil(st.travel / 120) + 8;
    for (let i = 0; i < perScroll; i++) {
      await page.mouse.wheel({ deltaY: 120 });
      await delay(8);
    }
    await delay(500);
    const gaps = await page.evaluate(() => { window.__stopGaps = true; return window.__gaps; });
    const g = gaps.slice(4).filter((x) => x < 400);
    const s = [...g].sort((a, b) => a - b);
    out.push({
      n: g.length,
      median: +s[Math.floor(s.length * 0.5)].toFixed(1),
      p95: +s[Math.floor(s.length * 0.95)].toFixed(1),
      max: +s[s.length - 1].toFixed(1),
      over10: g.filter((x) => x > 10).length,
      over16: g.filter((x) => x > 16).length,
      over30: g.filter((x) => x > 30).length
    });
  }
  await page.close();
  console.log(name, JSON.stringify(out));
  return { name, runs: out };
}

const s1 = await serve(ROOT, PORT, { csp: false });
const s2 = await serve(OLD, OLDPORT, { csp: false });
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true, protocolTimeout: 300000,
  args: ['--no-first-run', '--disable-gpu-sandbox']
});
const res = [];
try {
  const cur = `http://localhost:${PORT}/`, old = `http://localhost:${OLDPORT}/`;
  const warm = await openPage(browser, { w: 1536, h: 864, dpr: 1.25, url: cur });
  await warm.close();
  res.push(await run(browser, { name: 'patched', url: cur }));
  res.push(await run(browser, { name: 'premorph', url: old }));
  res.push(await run(browser, { name: 'patched no filters', url: cur, css: [NO_FILTER] }));
  res.push(await run(browser, { name: 'patched again', url: cur }));
} finally {
  await browser.close(); s1.close(); s2.close();
}
fs.writeFileSync(path.join(OUT, 'wheel.json'), JSON.stringify(res, null, 2));
console.log('wrote wheel.json');
