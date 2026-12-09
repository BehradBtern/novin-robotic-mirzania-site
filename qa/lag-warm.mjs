// lag-warm.mjs - is the residual slow-frame cost only first paint? Scroll the
// live page once to paint everything, then measure the same pass again.
import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const URL = 'https://novin-robotic-mirzania-site.vercel.app/';

const b = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', protocolTimeout: 300000,
  args: ['--no-first-run', '--disable-gpu-sandbox', '--enable-gpu', '--use-angle=d3d11']
});

const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1.5 });
await p.goto(URL, { waitUntil: 'networkidle0', timeout: 90000 });
await p.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 30000 }).catch(() => {});
await new Promise(r => setTimeout(r, 1800));

const sections = await p.evaluate(() => {
  const ids = ['story', 'founder', 'gallery', 'contact'];
  return ids.map((id) => {
    const el = document.getElementById(id) || document.querySelector('.' + id);
    return el ? { id, top: Math.round(el.getBoundingClientRect().top + window.scrollY), h: Math.round(el.getBoundingClientRect().height) } : { id, missing: true };
  });
});
console.log('sections', JSON.stringify(sections));

async function pass(label, dir) {
  const res = p.evaluate((dir) => new Promise((done) => {
    const gap = []; const slow = []; let last = performance.now(); const t0 = last;
    (function raf(now) {
      const y = Math.round(window.scrollY);
      gap.push(now - last);
      if (now - last > 25) slow.push({ gap: +(now - last).toFixed(1), y });
      last = now;
      if (now - t0 < 3200) requestAnimationFrame(raf);
      else {
        const ds = gap.slice(2).sort((a, b) => a - b);
        const q = (v) => ds[Math.min(ds.length - 1, Math.floor(ds.length * v))] || 0;
        done({ p95: +q(0.95).toFixed(2), max: +ds[ds.length - 1].toFixed(1), over25: gap.filter(x => x > 25).length, slow });
      }
    })(t0);
  }), dir);
  const steps = dir === 'down' ? 70 : -70;
  for (let i = 0; i < Math.abs(steps); i++) { await p.mouse.wheel({ deltaY: Math.sign(steps) * 45 }); await new Promise(r => setTimeout(r, 55)); }
  const out = await res;
  console.log(label, JSON.stringify(out));
}

await p.evaluate(() => window.scrollTo(0, 40));
await new Promise(r => setTimeout(r, 300));
await pass('pass1 down (cold)', 'down');
await p.evaluate(() => window.scrollTo(0, 40));
await new Promise(r => setTimeout(r, 500));
await pass('pass2 down (warm)', 'down');
await p.evaluate(() => window.scrollTo(0, 40));
await new Promise(r => setTimeout(r, 500));
await pass('pass3 down (warm)', 'down');

await b.close();
