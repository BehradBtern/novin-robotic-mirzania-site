import puppeteer from 'puppeteer-core';
import { serve, ROOT, PORT, CHROME, delay } from './lib.mjs';

const server = await serve(ROOT, PORT);
const b = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', protocolTimeout: 180000,
  args: ['--no-first-run', '--disable-gpu-sandbox', '--enable-gpu', '--use-angle=d3d11']
});
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await p.goto('http://localhost:' + PORT + '/', { waitUntil: 'networkidle0', timeout: 60000 });
await p.evaluate(() => document.fonts.ready);
await delay(800);
await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await delay(800);
await p.screenshot({ path: 'qa/evidence/credit-footer-390b.png' });
console.log(await p.evaluate(() => {
  const el = document.getElementById('footer-builtby');
  const r = el.getBoundingClientRect();
  return JSON.stringify({ y: r.y, h: r.height, fs: getComputedStyle(el).fontSize, w: r.width, vw: innerWidth });
}));
await b.close();
server.close();
