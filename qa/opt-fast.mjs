// opt-fast.mjs - fast human-flick scroll at the machine's real viewport.
import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const URL = process.env.OPT_URL || 'http://localhost:8080/';
const DPR = Number(process.env.OPT_DPR || 1.25);
const W = Number(process.env.OPT_W || 1536), H = Number(process.env.OPT_H || 864);
const STEP = Number(process.env.OPT_STEP || 160);
const GAP = Number(process.env.OPT_GAP || 16);

const b = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', protocolTimeout: 300000,
  args: ['--no-first-run', '--disable-gpu-sandbox', '--enable-gpu', '--use-angle=d3d11']
});

async function run(label) {
  const p = await b.newPage();
  await p.setViewport({ width: W, height: H, deviceScaleFactor: DPR });
  await p.goto(URL, { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 30000 }).catch(() => {});
  await new Promise(r => setTimeout(r, 900));
  const res = p.evaluate(() => new Promise((done) => {
    const gaps = []; let last = performance.now(); const t0 = last; const slow = [];
    (function raf(now) {
      const y = Math.round(window.scrollY); const g = now - last;
      gaps.push(g);
      if (g > 14.5) slow.push({ g: +g.toFixed(1), y });
      last = now;
      if (now - t0 < 4000) requestAnimationFrame(raf);
      else {
        const ds = gaps.slice(3).sort((a, b) => a - b);
        const q = (v) => ds[Math.min(ds.length - 1, Math.floor(ds.length * v))] || 0;
        done({ frames: gaps.length, p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), p99: +q(0.99).toFixed(2), max: +ds[ds.length - 1].toFixed(1), over16: gaps.filter(x => x > 16.7).length, over25: gaps.filter(x => x > 25).length, slow: slow.slice(0, 14) });
      }
    })(t0);
  }));
  for (let i = 0; i < 80; i++) { await p.mouse.wheel({ deltaY: STEP }); await new Promise(r => setTimeout(r, GAP)); }
  const out = await res;
  console.log(label, JSON.stringify(out));
  await p.close();
}
for (let i = 0; i < Number(process.env.OPT_RUNS || 3); i++) await run('fast ' + (i + 1));
await b.close();
