// perf-probe2.mjs — throttled CPU + DPR, pinpoints which scroll phase janks.
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer-core';
import { serve, ROOT, PORT, CHROME, openPage } from './lib.mjs';

const OUT = path.join(ROOT, 'qa', 'evidence', 'perf');
fs.mkdirSync(OUT, { recursive: true });

const NO_FILTER = `.hero__side, .hp-row, .hp-photo, #gallery-title .morph-line,
  #hero-side-left, #hero-side-right { filter: none !important; }`;
const NO_BG = `#page-bg { display: none !important; }`;

async function run(browser, { name, dpr = 1, throttle = 4, css = [] }) {
  const page = await openPage(browser, { w: 1440, h: 900, dpr });
  for (const c of css) await page.addStyleTag({ content: c });
  const cdp = await page.createCDPSession();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  const st = await page.evaluate(() => window.__heroState());
  const res = await page.evaluate(async (st) => {
    const frames = [];
    const startY = Math.max(0, st.heroTop - 50);
    const endY = st.heroTop + st.travel + 50;
    const durMs = 6000;
    const t0 = performance.now();
    let last = t0;
    await new Promise((done) => {
      function step(now) {
        const k = Math.min(1, (now - t0) / durMs);
        window.scrollTo(0, startY + (endY - startY) * k);
        frames.push({ dt: now - last, p: (window.scrollY - st.heroTop) / st.travel });
        last = now;
        if (k < 1) requestAnimationFrame(step); else done();
      }
      requestAnimationFrame(step);
    });
    const s = frames.slice(2);
    const ds = s.map((f) => f.dt).sort((a, b) => a - b);
    const q = (p) => ds[Math.min(ds.length - 1, Math.floor(ds.length * p))] || 0;
    const jank = s.filter((f) => f.dt > 34).map((f) => +f.p.toFixed(3));
    const buckets = {};
    for (const f of s) {
      const b = (Math.floor(f.p * 20) / 20).toFixed(2);
      buckets[b] = Math.max(buckets[b] || 0, +f.dt.toFixed(1));
    }
    return {
      n: s.length,
      median: +q(0.5).toFixed(2),
      p95: +q(0.95).toFixed(2),
      max: +ds[ds.length - 1].toFixed(1),
      over34: jank.length,
      jankP: jank.slice(0, 30),
      worstBuckets: Object.entries(buckets).filter(([, v]) => v > 25)
    };
  }, st);
  await page.close();
  console.log(name, JSON.stringify(res));
  return { name, ...res };
}

const server = await serve(ROOT, PORT, { csp: false });
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true, protocolTimeout: 180000,
  args: ['--no-first-run', '--disable-gpu-sandbox']
});
const results = [];
try {
  results.push(await run(browser, { name: 'dpr1-throttle4-baseline' }));
  results.push(await run(browser, { name: 'dpr1-throttle4-nofilter', css: [NO_FILTER] }));
  results.push(await run(browser, { name: 'dpr1-throttle4-nobg', css: [NO_BG] }));
  results.push(await run(browser, { name: 'dpr2-throttle2-baseline', dpr: 2, throttle: 2 }));
  results.push(await run(browser, { name: 'dpr2-throttle2-nofilter', dpr: 2, throttle: 2, css: [NO_FILTER] }));
} finally {
  await browser.close();
  server.close();
}
fs.writeFileSync(path.join(OUT, 'scroll-probe2.json'), JSON.stringify(results, null, 2));
console.log('wrote scroll-probe2.json');
