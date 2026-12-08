// perf-attrib.mjs — which of the three morph groups costs the frames.
import fs from 'fs';
import path from 'path';
import puppeteer from 'puppeteer-core';
import { serve, ROOT, PORT, CHROME, openPage } from './lib.mjs';

const OUT = path.join(ROOT, 'qa', 'evidence', 'perf');
fs.mkdirSync(OUT, { recursive: true });

const OFF_ROWS = `.hp-row { filter: none !important; }`;
const OFF_SIDE = `#hero-side-left, #hero-side-right { filter: none !important; }`;
const OFF_TITLE = `#gallery-title .morph-line { filter: none !important; }`;

async function measure(browser, { name, css = [] }) {
  const page = await openPage(browser, { w: 1440, h: 900, url: `http://localhost:${PORT}/` });
  for (const c of css) await page.addStyleTag({ content: c });
  const st = await page.evaluate(() => window.__heroState());
  const startY = Math.max(0, st.heroTop - 20);
  const endY = st.heroTop + st.travel + 40;
  const res = await page.evaluate(async ({ startY, endY, travel }) => {
    const frames = [];
    const t0 = performance.now();
    let last = t0;
    await new Promise((done) => {
      let y = startY;
      window.scrollTo(0, y);
      const step = Math.max(28, travel / 110);
      const timer = setInterval(() => {
        y = Math.min(endY, y + step);
        window.scrollTo(0, y);
        if (y >= endY) { clearInterval(timer); setTimeout(done, 400); }
      }, 16);
      (function raf(now) {
        frames.push({ dt: now - last, p: (window.scrollY - (endY - travel)) / travel });
        last = now;
        if (frames.length < 5000) requestAnimationFrame(raf);
      })(t0);
    });
    const s = frames.slice(2);
    const ds = s.map((f) => f.dt).sort((a, b) => a - b);
    const q = (p) => ds[Math.min(ds.length - 1, Math.floor(ds.length * p))] || 0;
    const jank = s.filter((f) => f.dt > 25);
    return {
      n: s.length,
      median: +q(0.5).toFixed(2),
      p95: +q(0.95).toFixed(2),
      p99: +q(0.99).toFixed(2),
      max: +ds[ds.length - 1].toFixed(1),
      over25: jank.length,
      jankP: jank.slice(0, 25).map((f) => +f.p.toFixed(3))
    };
  }, { startY, endY, travel: st.travel });
  await page.close();
  console.log(name, JSON.stringify(res));
  return { name, ...res };
}

const server = await serve(ROOT, PORT, { csp: false });
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true, protocolTimeout: 240000,
  args: ['--no-first-run', '--disable-gpu-sandbox']
});
const out = [];
try {
  out.push(await measure(browser, { name: 'all on' }));
  out.push(await measure(browser, { name: 'rows off', css: [OFF_ROWS] }));
  out.push(await measure(browser, { name: 'side off', css: [OFF_SIDE] }));
  out.push(await measure(browser, { name: 'title off', css: [OFF_TITLE] }));
  out.push(await measure(browser, { name: 'rows+side off', css: [OFF_ROWS, OFF_SIDE] }));
} finally {
  await browser.close(); server.close();
}
fs.writeFileSync(path.join(OUT, 'attrib.json'), JSON.stringify(out, null, 2));
console.log('wrote attrib.json');
