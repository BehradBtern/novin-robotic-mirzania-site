// verify-fix.mjs - independent check of the v1.6.84 credit-trail canvas on the
// live production page: scroll cost with the credit visible, the trail itself,
// phone and reduced-motion render, and live files vs the commit.
import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';

const URL = 'https://novin-robotic-mirzania-site.vercel.app/';

const b = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', protocolTimeout: 300000,
  args: ['--no-first-run', '--disable-gpu-sandbox', '--enable-gpu', '--use-angle=d3d11']
});

async function measure(label, { dpr = 1.5 } = {}) {
  const p = await b.newPage();
  await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: dpr });
  await p.goto(URL, { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 30000 }).catch(() => {});
  await new Promise(r => setTimeout(r, 1800));

  // park with the credit inside the logo stage
  const info = await p.evaluate(() => {
    const st = window.__heroState();
    window.scrollTo(0, st.heroTop + st.travel * 0.945);
    const c = document.querySelector('.builtby__trail, .hero__builtby canvas');
    const credit = document.querySelector('.hero__builtby');
    const r = credit ? credit.getBoundingClientRect() : null;
    return {
      hasCanvas: !!c,
      canvasSize: c ? c.width + 'x' + c.height : null,
      creditRect: r ? [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] : null,
      copies: document.querySelectorAll('.builtby__copy').length,
      willChange: [...document.querySelectorAll('*')].filter(e => getComputedStyle(e).willChange !== 'auto').length
    };
  });
  await new Promise(r => setTimeout(r, 500));

  const res = p.evaluate(() => new Promise((done) => {
    const gaps = []; let last = performance.now(); const t0 = last;
    (function raf(now) {
      gaps.push(now - last); last = now;
      if (now - t0 < 2800) requestAnimationFrame(raf);
      else {
        const ds = gaps.slice(2).sort((a, b) => a - b);
        const q = (v) => ds[Math.min(ds.length - 1, Math.floor(ds.length * v))] || 0;
        done({
          frames: gaps.length,
          fps: +(gaps.length / 2.8).toFixed(1),
          median: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2),
          max: +ds[ds.length - 1].toFixed(1),
          over25: gaps.filter(x => x > 25).length,
          over50: gaps.filter(x => x > 50).length
        });
      }
    })(t0);
  }));
  for (let i = 0; i < 34; i++) { await p.mouse.wheel({ deltaY: 45 }); await new Promise(r => setTimeout(r, 70)); }
  const frames = await res;

  // trail ink: hover the credit, then count lit pixels on the canvas
  const trail = await p.evaluate(async () => {
    const credit = document.querySelector('.hero__builtby');
    const canvas = document.querySelector('.builtby__trail, .hero__builtby canvas');
    if (!credit || !canvas) return { ok: false, reason: 'no credit or canvas' };
    const r = credit.getBoundingClientRect();
    credit.dispatchEvent(new PointerEvent('pointerenter', { clientX: r.x + r.width * 0.25, clientY: r.y + r.height / 2, bubbles: true }));
    credit.dispatchEvent(new PointerEvent('pointermove', { clientX: r.x + r.width * 0.25, clientY: r.y + r.height / 2, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: r.x + r.width * 0.25, clientY: r.y + r.height / 2, bubbles: true }));
    await new Promise(res => setTimeout(res, 400));
    const ctx = canvas.getContext('2d');
    let lit = 0, alphaSpread = 0;
    if (ctx) {
      const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) lit++;
    }
    return { ok: true, size: canvas.width + 'x' + canvas.height, litPixels: lit };
  });

  console.log(label, JSON.stringify({ info, frames, trail }));
  await p.close();
  return { info, frames, trail };
}

const runs = [];
for (let i = 0; i < 3; i++) runs.push(await measure('run' + (i + 1)));

// phone + reduced motion smoke
const phone = await b.newPage();
await phone.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await phone.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
await phone.goto(URL, { waitUntil: 'networkidle0', timeout: 90000 });
await new Promise(r => setTimeout(r, 800));
const phoneOut = await phone.evaluate(() => ({
  mobile: document.documentElement.classList.contains('is-mobile'),
  hero: getComputedStyle(document.querySelector('#story')).display,
  footerCredit: !!document.querySelector('#footer-builtby'),
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
}));
console.log('phone', JSON.stringify(phoneOut));
await phone.close();

const rm = await b.newPage();
await rm.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await rm.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await rm.goto(URL, { waitUntil: 'networkidle0', timeout: 90000 });
await new Promise(r => setTimeout(r, 800));
const rmOut = await rm.evaluate(() => {
  const credit = document.querySelector('.hero__builtby');
  const trail = document.querySelector('.builtby__trail, .hero__builtby canvas');
  return {
    reduced: document.documentElement.classList.contains('reduced-motion'),
    creditVisible: !!credit && getComputedStyle(credit).opacity !== '0',
    trailHidden: trail ? getComputedStyle(trail).display === 'none' : null,
    text: credit ? credit.textContent.trim().slice(0, 40) : null
  };
});
console.log('reduced', JSON.stringify(rmOut));
await rm.close();

await b.close();
