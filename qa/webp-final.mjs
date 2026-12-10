// webp-final.mjs - encode only the images the page uses, from content.js, at q=0.78.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, ROOT } from './lib.mjs';

const Q = Number(process.argv[2] || 0.78);
const content = fs.readFileSync(path.join(ROOT, 'content.js'), 'utf8');
const refs = [...content.matchAll(/"((?:assets\/gallery|assets\/photos)\/[^"]+\.jpe?g)"/g)].map((m) => m[1]);
const uniq = [...new Set(refs)];
console.log('used images:', uniq.length);

const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run'] });
const p = await b.newPage();
await p.setContent('<canvas id="c"></canvas>');

let before = 0, after = 0, minPsnr = 99;
for (const rel of uniq) {
  const abs = path.join(ROOT, rel);
  const src = 'data:image/jpeg;base64,' + fs.readFileSync(abs).toString('base64');
  const out = await p.evaluate(async (src, q) => {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = src; });
    const c = document.getElementById('c');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const orig = ctx.getImageData(0, 0, c.width, c.height).data;
    const url = c.toDataURL('image/webp', q);
    const img2 = new Image();
    await new Promise((res, rej) => { img2.onload = res; img2.onerror = rej; img2.src = url; });
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(img2, 0, 0);
    const back = ctx.getImageData(0, 0, c.width, c.height).data;
    let se = 0, n = 0;
    for (let i = 0; i < orig.length; i += 4) for (let k = 0; k < 3; k++) { const d = orig[i + k] - back[i + k]; se += d * d; n++; }
    const mse = se / n;
    return { url, w: c.width, h: c.height, psnr: mse === 0 ? 99 : +(10 * Math.log10(255 * 255 / mse)).toFixed(1) };
  }, src, Q);
  const buf = Buffer.from(out.url.split(',')[1], 'base64');
  const dest = abs.replace(/\.jpe?g$/i, '.webp');
  fs.writeFileSync(dest, buf);
  const a = fs.statSync(abs).size;
  before += a; after += buf.length;
  minPsnr = Math.min(minPsnr, out.psnr);
  console.log(`${rel} ${(a / 1024).toFixed(0)}K -> ${(buf.length / 1024).toFixed(0)}K  psnr=${out.psnr}`);
}
await b.close();
console.log(`TOTAL ${(before / 1024).toFixed(0)}KB -> ${(after / 1024).toFixed(0)}KB (${Math.round(100 - after / before * 100)}% smaller) minPSNR=${minPsnr}dB q=${Q}`);
