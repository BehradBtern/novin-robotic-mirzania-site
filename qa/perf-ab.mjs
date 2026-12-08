// perf-ab.mjs — pre-morph (v1.6.73) vs current, same GPU, same scroll drive.
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer-core';
import { serve, ROOT, PORT, CHROME, openPage } from './lib.mjs';

const OLD = path.resolve(ROOT, '..', 'premorph');
const OLDPORT = PORT + 1;
const OUT = path.join(ROOT, 'qa', 'evidence', 'perf');
fs.mkdirSync(OUT, { recursive: true });

const NO_FILTER = `.hero__side, .hp-row, .hp-photo, #gallery-title .morph-line,
  #hero-side-left, #hero-side-right { filter: none !important; }`;
const NO_BG = `#page-bg { display: none !important; }`;

async function measure(browser, { name, url, css = [], throttle = 1, dpr = 1, wheel = true }) {
  const page = await openPage(browser, { w: 1440, h: 900, dpr, url });
  for (const c of css) await page.addStyleTag({ content: c });
  const cdp = await page.createCDPSession();
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  const st = await page.evaluate(() => window.__heroState());
  const travel = st.travel;
  const startY = Math.max(0, st.heroTop - 20);
  const endY = st.heroTop + travel + 40;
  const res = await page.evaluate(async ({ startY, endY, travel, wheel }) => {
    const frames = [];
    const t0 = performance.now();
    let last = t0;
    await new Promise((done) => {
      if (wheel) {
        let y = startY;
        window.scrollTo(0, y);
        const step = Math.max(28, travel / 110);
        const timer = setInterval(() => {
          y = Math.min(endY, y + step);
          window.scrollTo(0, y);
          if (y >= endY) { clearInterval(timer); setTimeout(done, 350); }
        }, 16);
        (function raf(now) {
          frames.push({ dt: now - last, p: (window.scrollY - (endY - travel)) / travel });
          last = now;
          if (frames.length < 20000) requestAnimationFrame(raf);
        })(t0);
      } else {
        const D = 6000;
        (function raf(now) {
          const k = Math.min(1, (now - t0) / D);
          window.scrollTo(0, startY + (endY - startY) * k);
          frames.push({ dt: now - last, p: (window.scrollY - (endY - travel)) / travel });
          last = now;
          if (k < 1) requestAnimationFrame(raf); else setTimeout(done, 300);
        })(t0);
      }
    });
    const s = frames.slice(2);
    const ds = s.map((f) => f.dt).sort((a, b) => a - b);
    const q = (p) => ds[Math.min(ds.length - 1, Math.floor(ds.length * p))] || 0;
    const jank = s.filter((f) => f.dt > 34);
    const buckets = {};
    for (const f of s) {
      const b = (Math.floor(f.p * 20) / 20).toFixed(2);
      buckets[b] = Math.max(buckets[b] || 0, +f.dt.toFixed(1));
    }
    return {
      n: s.length,
      median: +q(0.5).toFixed(2),
      p95: +q(0.95).toFixed(2),
      p99: +q(0.99).toFixed(2),
      max: +ds[ds.length - 1].toFixed(1),
      over34: jank.length,
      jankP: jank.slice(0, 20).map((f) => +f.p.toFixed(3)),
      worst: Object.entries(buckets).filter(([, v]) => v > 34)
    };
  }, { startY, endY, travel, wheel });
  await page.close();
  console.log(name, JSON.stringify(res));
  return { name, ...res };
}

const s1 = await serve(ROOT, PORT, { csp: false });
const s2 = await serve(OLD, OLDPORT, { csp: false });
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true, protocolTimeout: 240000,
  args: ['--no-first-run', '--disable-gpu-sandbox']
});
const out = [];
try {
  const cur = `http://localhost:${PORT}/`;
  const old = `http://localhost:${OLDPORT}/`;
  out.push(await measure(browser, { name: 'v1.6.78 current', url: cur }));
  out.push(await measure(browser, { name: 'v1.6.73 premorph', url: old }));
  out.push(await measure(browser, { name: 'v1.6.78 current, no filter', url: cur, css: [NO_FILTER] }));
  out.push(await measure(browser, { name: 'v1.6.78 current, no bg', url: cur, css: [NO_BG] }));
  out.push(await measure(browser, { name: 'v1.6.78 current, no filter + no bg', url: cur, css: [NO_FILTER, NO_BG] }));
} finally {
  await browser.close();
  s1.close(); s2.close();
}
fs.writeFileSync(path.join(OUT, 'ab.json'), JSON.stringify(out, null, 2));
console.log('wrote ab.json');
