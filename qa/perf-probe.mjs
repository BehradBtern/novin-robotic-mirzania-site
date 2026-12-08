// perf-probe.mjs — isolates the cost of the scroll morph filters vs the
// animated background and the binary-rain canvas. Local, headless Chrome.
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer-core';
import { serve, ROOT, PORT, CHROME, openPage, delay } from './lib.mjs';

const OUT = path.join(ROOT, 'qa', 'evidence', 'perf');
fs.mkdirSync(OUT, { recursive: true });

const NO_FILTER = `
  .hero__side, .hp-row, .hp-photo, #gallery-title .morph-line,
  #hero-side-left, #hero-side-right { filter: none !important; }
`;
const NO_BG = `#page-bg { display: none !important; }`;
const NO_MATRIX = `#matrix-canvas { display: none !important; }`;

async function run(browser, { name, url = `http://localhost:${PORT}/`, css = [] }) {
  const page = await openPage(browser, { w: 1440, h: 900, url });
  for (const c of css) await page.addStyleTag({ content: c });
  const st = await page.evaluate(() => window.__heroState());
  const res = await page.evaluate(async (st) => {
    const long = [];
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) long.push(e.duration); })
        .observe({ type: 'longtask', buffered: false });
    } catch (e) {}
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
        frames.push(now - last);
        last = now;
        if (k < 1) requestAnimationFrame(step); else done();
      }
      requestAnimationFrame(step);
    });
    const s = frames.slice(2).sort((a, b) => a - b);
    const q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))] || 0;
    return {
      n: s.length,
      median: +q(0.5).toFixed(2),
      p95: +q(0.95).toFixed(2),
      max: +(s[s.length - 1] || 0).toFixed(2),
      over25: s.filter((x) => x > 25).length,
      over50: s.filter((x) => x > 50).length,
      longTasks: long.length,
      longMs: +long.reduce((a, b) => a + b, 0).toFixed(1)
    };
  }, st);
  await page.close();
  console.log(name, JSON.stringify(res));
  return { name, ...res };
}

const server = await serve(ROOT, PORT, { csp: false });
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true, protocolTimeout: 120000,
  args: ['--no-first-run', '--disable-gpu-sandbox']
});
const results = [];
try {
  results.push(await run(browser, { name: 'baseline' }));
  results.push(await run(browser, { name: 'no-morph-filter', css: [NO_FILTER] }));
  results.push(await run(browser, { name: 'no-bg', css: [NO_BG] }));
  results.push(await run(browser, { name: 'no-bg-no-matrix', css: [NO_BG, NO_MATRIX] }));
  results.push(await run(browser, { name: 'no-morph-no-bg', css: [NO_FILTER, NO_BG] }));
  results.push(await run(browser, { name: 'everything-off', css: [NO_FILTER, NO_BG, NO_MATRIX] }));
} finally {
  await browser.close();
  server.close();
}
fs.writeFileSync(path.join(OUT, 'scroll-probe.json'), JSON.stringify(results, null, 2));
console.log('wrote', path.join(OUT, 'scroll-probe.json'));
