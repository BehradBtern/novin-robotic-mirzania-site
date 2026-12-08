// bg-scroll.mjs - does the background wash keep animating while the page scrolls,
// and what does that cost the scroll itself? Run against the local server.
import puppeteer from 'puppeteer-core';
import { CHROME, PORT } from './lib.mjs';

const b = await puppeteer.launch({
  executablePath: CHROME, headless: true, protocolTimeout: 300000,
  args: ['--no-first-run', '--disable-gpu-sandbox', '--enable-unsafe-swiftshader']
});

async function run(label) {
  const p = await b.newPage();
  await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await p.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle0', timeout: 60000 });
  await p.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 20000 }).catch(() => {});
  await p.evaluate(() => { window.scrollTo(0, 0); window.__bgFrames = 0; });
  await new Promise(r => setTimeout(r, 600));

  const out = await p.evaluate(async () => {
    const st = window.__heroState();
    const startY = Math.max(0, st.heroTop - 20);
    const endY = st.heroTop + st.travel + 40;
    const t0 = performance.now();
    const ms = 4000;
    const gaps = [];
    let last = t0;
    const f0 = window.__bgFrames || 0;
    // sample shader canvas pixels too: identical hashes over many scroll frames
    // would mean a held image even if the counter lied.
    const canvas = document.querySelector('#page-bg canvas');
    let gl = null, px = null;
    if (canvas) {
      gl = canvas.getContext('webgl2');
      px = new Uint8Array(4 * 16);
    }
    const hashes = new Set();
    await new Promise((done) => {
      (function raf(now) {
        const k = Math.min(1, (now - t0) / ms);
        window.scrollTo(0, startY + (endY - startY) * k);
        gaps.push(now - last); last = now;
        if (gl && hashes.size < 40 && Math.random() < 0.25) {
          try { gl.readPixels(0, 0, 4, 4, gl.RGBA, gl.UNSIGNED_BYTE, px); hashes.add(Array.from(px).join(',')); } catch (e) {}
        }
        if (k < 1) requestAnimationFrame(raf); else done();
      })(t0);
    });
    const bg = (window.__bgFrames || 0) - f0;
    const ds = gaps.slice(2).sort((a, b) => a - b);
    const q = (p) => ds[Math.min(ds.length - 1, Math.floor(ds.length * p))] || 0;
    return {
      scrollMs: ms,
      bgFramesDuringScroll: bg,
      bgFpsDuringScroll: +(bg / (ms / 1000)).toFixed(1),
      distinctCanvasSamples: hashes.size,
      rafFps: +(gaps.length / (ms / 1000)).toFixed(1),
      rafMedian: +q(0.5).toFixed(2),
      rafP95: +q(0.95).toFixed(2),
      rafMax: +ds[ds.length - 1].toFixed(1),
      over25: gaps.filter(x => x > 25).length
    };
  });
  await p.close();
  console.log(label, JSON.stringify(out));
  return out;
}

for (let i = 0; i < 2; i++) await run('patched');
await b.close();
