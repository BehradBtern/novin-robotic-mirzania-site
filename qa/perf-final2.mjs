// perf-final.mjs â€” warm-up + repeats, fixed-velocity scroll, fps per variant.
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer-core';
import { serve, ROOT, PORT, CHROME, openPage } from './lib.mjs';

const OLD = path.resolve(ROOT, '..', 'premorph');
const OLDPORT = PORT + 1;
const OUT = path.join(ROOT, 'qa', 'evidence', 'perf');
const VW = Number(process.env.PW || 1440), VH = Number(process.env.PH || 900), DPR = Number(process.env.PDPR || 1);
fs.mkdirSync(OUT, { recursive: true });

const ALL_FILTER_OFF = `.hero__side, .hp-row, #gallery-title .morph-line,
  #hero-side-left, #hero-side-right { filter: none !important; }`;
const NO_BG = `#page-bg { display: none !important; }`;

async function pass(page, { ms = 5000, warm = false } = {}) {
  const st = await page.evaluate(() => window.__heroState());
  const startY = Math.max(0, st.heroTop - 20);
  const endY = st.heroTop + st.travel + 40;
  return page.evaluate(async ({ startY, endY, ms, warm }) => {
    const frames = [];
    const t0 = performance.now();
    let last = t0;
    await new Promise((done) => {
      (function raf(now) {
        const k = Math.min(1, (now - t0) / ms);
        window.scrollTo(0, startY + (endY - startY) * k);
        if (!warm) frames.push(now - last);
        last = now;
        if (k < 1) requestAnimationFrame(raf); else done();
      })(t0);
    });
    if (warm) return null;
    const ds = frames.slice(2).sort((a, b) => a - b);
    const q = (p) => ds[Math.min(ds.length - 1, Math.floor(ds.length * p))] || 0;
    return {
      fps: +(frames.length / (ms / 1000)).toFixed(1),
      median: +q(0.5).toFixed(2),
      p95: +q(0.95).toFixed(2),
      p99: +q(0.99).toFixed(2),
      max: +ds[ds.length - 1].toFixed(1),
      over25: frames.filter((x) => x > 25).length,
      over34: frames.filter((x) => x > 34).length
    };
  }, { startY, endY, ms, warm });
}

async function variant(browser, { name, url, css = [], reps = 2 }) {
  const page = await openPage(browser, { w: VW, h: VH, dpr: DPR, url });
  for (const c of css) await page.addStyleTag({ content: c });
  await pass(page, { warm: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await new Promise((r) => setTimeout(r, 400));
  const out = [];
  for (let i = 0; i < reps; i++) {
    out.push(await pass(page, { ms: 5000 }));
    await page.evaluate(() => window.scrollTo(0, 0));
    await new Promise((r) => setTimeout(r, 350));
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
const out = [];
try {
  const cur = `http://localhost:${PORT}/`;
  /* one throwaway page to warm the shader/font caches before any variant */
  const warm = await openPage(browser, { w: VW, h: VH, dpr: DPR, url: cur });
  await pass(warm, { warm: true });
  await warm.close();

  out.push(await variant(browser, { name: 'v1.6.78 patched', url: cur }));
  out.push(await variant(browser, { name: 'v1.6.73 premorph', url: OLD && `http://localhost:${OLDPORT}/` }));
  out.push(await variant(browser, { name: 'patched, all filters off', url: cur, css: [ALL_FILTER_OFF] }));
  out.push(await variant(browser, { name: 'patched, bg off', url: cur, css: [NO_BG] }));
  out.push(await variant(browser, { name: 'v1.6.78 patched again', url: cur }));
} finally {
  await browser.close(); s1.close(); s2.close();
}
fs.writeFileSync(path.join(OUT, 'final.json'), JSON.stringify(out, null, 2));
console.log('wrote final.json');

