// opt-webpcheck.mjs - verify every used photo loads as WebP in the real page.
import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-first-run', '--disable-gpu-sandbox', '--enable-gpu', '--use-angle=d3d11'] });
const p = await b.newPage();
await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
const bad = [];
p.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
await p.goto('http://localhost:8080/?qa=0.86', { waitUntil: 'networkidle0', timeout: 60000 });
const out = await p.evaluate(() => {
  const imgs = [...document.images].map((i) => ({ src: i.currentSrc.split('/').pop(), w: i.naturalWidth, h: i.naturalHeight, ok: i.complete && i.naturalWidth > 0 }));
  return { total: imgs.length, broken: imgs.filter((i) => !i.ok), webp: imgs.filter((i) => /\.webp/.test(i.src)) };
});
console.log(JSON.stringify({ bad, total: out.total, broken: out.broken, webp: out.webp }, null, 1));
await p.screenshot({ path: 'qa/.tmp/webp-gallery.png' });
await b.close();
