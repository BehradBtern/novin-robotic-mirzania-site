// lag-ab.mjs - A/B the live production page at heavy display settings
// (devicePixelRatio 1.25 / 1.5) with real wheel input, to find what costs frames.
import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';

const URL = process.env.LIVE_URL || 'https://novin-robotic-mirzania-site.vercel.app/';
const HIDE_COPIES = `.builtby__copies { display: none !important; }`;
const NOWILL = `.builtby__copy { will-change: auto !important; }`;
const NO_BG = `#page-bg { display: none !important; }`;

const b = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', protocolTimeout: 300000,
  args: ['--no-first-run', '--disable-gpu-sandbox', '--enable-gpu', '--use-angle=d3d11']
});

async function variant(label, { dpr = 1.5, css = [], wheel = true } = {}) {
  const p = await b.newPage();
  await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: dpr });
  await p.goto(URL, { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 30000 }).catch(() => {});
  for (const c of css) await p.addStyleTag({ content: c });
  await new Promise(r => setTimeout(r, 900));

  // start in the hero, then push wheel events for ~3s while sampling frames
  await p.evaluate(() => window.scrollTo(0, 40));
  await new Promise(r => setTimeout(r, 300));

  const sampler = p.evaluate(() => new Promise((done) => {
    const gaps = []; let last = performance.now();
    const t0 = last;
    (function raf(now) {
      gaps.push(now - last); last = now;
      if (now - t0 < 3000) requestAnimationFrame(raf);
      else {
        const ds = gaps.slice(2).sort((a, b) => a - b);
        const q = (v) => ds[Math.min(ds.length - 1, Math.floor(ds.length * v))] || 0;
        done({
          frames: gaps.length,
          fps: +(gaps.length / 3).toFixed(1),
          median: +q(0.5).toFixed(2),
          p95: +q(0.95).toFixed(2),
          max: +ds[ds.length - 1].toFixed(1),
          over25: gaps.filter(x => x > 25).length,
          over50: gaps.filter(x => x > 50).length,
          bg: window.__bgFrames || 0
        });
      }
    })(t0);
  }));

  if (wheel) {
    for (let i = 0; i < 45; i++) {
      await p.mouse.wheel({ deltaY: 60 });
      await new Promise(r => setTimeout(r, 60));
    }
  }
  const out = await sampler;
  const layers = await p.evaluate(() => ({
    copies: document.querySelectorAll('.builtby__copy').length,
    willChange: [...document.querySelectorAll('*')].filter((e) => getComputedStyle(e).willChange !== 'auto').length,
    canvas: [...document.querySelectorAll('canvas')].map((c) => c.width + 'x' + c.height)
  }));
  await p.close();
  console.log(label, JSON.stringify(out), JSON.stringify(layers));
  return out;
}

await variant('dpr1.5 live', { dpr: 1.5 });
await variant('dpr1.5 copies hidden', { dpr: 1.5, css: [HIDE_COPIES] });
await variant('dpr1.5 will-change off', { dpr: 1.5, css: [NOWILL] });
await variant('dpr1.5 bg off', { dpr: 1.5, css: [NO_BG] });
await variant('dpr1.25 live', { dpr: 1.25 });
await variant('dpr1.25 copies hidden', { dpr: 1.25, css: [HIDE_COPIES] });

await b.close();
