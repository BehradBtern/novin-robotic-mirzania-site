// lag-where.mjs - where do the remaining slow frames land, and do they survive
// deleting the credit? Live production, dpr1.5, real wheel.
import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const URL = 'https://novin-robotic-mirzania-site.vercel.app/';

const b = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', protocolTimeout: 300000,
  args: ['--no-first-run', '--disable-gpu-sandbox', '--enable-gpu', '--use-angle=d3d11']
});

async function run(label, { hideCredit = false } = {}) {
  const p = await b.newPage();
  await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1.5 });
  await p.goto(URL, { waitUntil: 'networkidle0', timeout: 90000 });
  if (hideCredit) await p.addStyleTag({ content: '.hero__builtby{display:none!important}' });
  await p.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 30000 }).catch(() => {});
  await new Promise(r => setTimeout(r, 1800));
  await p.evaluate(() => window.scrollTo(0, 40));
  await new Promise(r => setTimeout(r, 400));

  const res = p.evaluate(() => new Promise((done) => {
    const gaps = []; let last = performance.now(); const t0 = last;
    const slow = [];
    (function raf(now) {
      const y = Math.round(window.scrollY);
      gaps.push(now - last);
      if (now - last > 25) slow.push({ gap: +(now - last).toFixed(1), y });
      last = now;
      if (now - t0 < 3200) requestAnimationFrame(raf);
      else {
        const ds = gaps.slice(2).sort((a, b) => a - b);
        const q = (v) => ds[Math.min(ds.length - 1, Math.floor(ds.length * v))] || 0;
        done({ p95: +q(0.95).toFixed(2), max: +ds[ds.length - 1].toFixed(1), over25: gaps.filter(x => x > 25).length, slow });
      }
    })(t0);
  }));
  for (let i = 0; i < 70; i++) { await p.mouse.wheel({ deltaY: 45 }); await new Promise(r => setTimeout(r, 55)); }
  const out = await res;
  console.log(label, JSON.stringify(out));
  await p.close();
}

for (let i = 0; i < 3; i++) await run('credit on  ' + (i + 1));
for (let i = 0; i < 3; i++) await run('credit off ' + (i + 1), { hideCredit: true });
await b.close();
