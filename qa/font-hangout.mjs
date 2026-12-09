// font-hangout.mjs — does the credit actually render in Hangout, and how does
// the line sit in the band? Serves the repo, ends the sequence, shoots it.
import puppeteer from 'puppeteer-core';
import { serve, ROOT, PORT, CHROME, delay } from './lib.mjs';

const server = await serve(ROOT, PORT);
const b = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', protocolTimeout: 300000,
  args: ['--no-first-run', '--disable-gpu-sandbox', '--enable-gpu', '--use-angle=d3d11']
});

for (const [w, h, dpr, tag] of [[1440, 900, 1.5, '1440'], [1920, 1080, 1, '1920'], [1024, 768, 1, '1024']]) {
  const p = await b.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: dpr });
  await p.goto('http://localhost:' + PORT + '/?qa=0.995', { waitUntil: 'networkidle0', timeout: 60000 });
  await p.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 30000 }).catch(() => {});
  await p.evaluate(() => document.fonts.ready);
  await delay(1200);
  const info = await p.evaluate(() => {
    const el = document.getElementById('hero-builtby');
    const word = el.querySelector('.builtby__word');
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const wr = word.getBoundingClientRect();
    const band = el.parentElement.getBoundingClientRect();
    return {
      text: word.textContent,
      fontFamily: cs.fontFamily,
      fontSize: cs.fontSize,
      weight: cs.fontWeight,
      color: cs.color,
      letterSpacing: cs.letterSpacing,
      opacity: cs.opacity,
      box: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      wordBox: { x: Math.round(wr.x), y: Math.round(wr.y), w: Math.round(wr.width), h: Math.round(wr.height) },
      heroW: Math.round(band.width),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      hangoutLoaded: document.fonts.check('400 1em "Hangout"'),
      ascent: (() => { const c = document.createElement('canvas').getContext('2d'); c.font = '100px "Hangout"'; const m = c.measureText('H'); return { w: +m.width.toFixed(1), asc: +(m.actualBoundingBoxAscent || 0).toFixed(1), desc: +(m.actualBoundingBoxDescent || 0).toFixed(1) }; })()
    };
  });
  await p.screenshot({ path: `qa/evidence/hangout-${tag}.png` });
  console.log(tag, JSON.stringify(info));
  await p.close();
}

await b.close();
server.close();
