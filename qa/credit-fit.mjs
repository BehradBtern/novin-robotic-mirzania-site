import puppeteer from 'puppeteer-core';
import { serve, ROOT, PORT, CHROME, delay } from './lib.mjs';

const server = await serve(ROOT, PORT);
const b = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', protocolTimeout: 300000,
  args: ['--no-first-run', '--disable-gpu-sandbox', '--enable-gpu', '--use-angle=d3d11']
});
for (const [w, h] of [[1024, 768], [1280, 800], [1440, 900], [1600, 900], [1920, 1080], [2560, 1440]]) {
  const p = await b.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await p.goto('http://localhost:' + PORT + '/?qa=0.995', { waitUntil: 'networkidle0', timeout: 60000 });
  await p.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 30000 }).catch(() => {});
  await p.evaluate(() => document.fonts.ready);
  await delay(600);
  const info = await p.evaluate(() => {
    const el = document.getElementById('hero-builtby');
    const word = el.querySelector('.builtby__word');
    const cs = getComputedStyle(el);
    return {
      fs: parseFloat(cs.fontSize),
      spanNatural: Math.round(word.scrollWidth),
      elW: Math.round(el.getBoundingClientRect().width),
      spanW: Math.round(word.getBoundingClientRect().width),
      vw: document.documentElement.clientWidth,
      clipped: word.scrollWidth > el.getBoundingClientRect().width + 1,
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      heroOverflow: getComputedStyle(el.parentElement).overflow
    };
  });
  console.log(w, JSON.stringify(info));
  await p.close();
}
await b.close();
server.close();
