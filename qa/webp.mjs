// webp.mjs - re-encode the gallery and award photos to WebP with Chrome's encoder.
// Same pixels, same dimensions, no extra tooling. Usage: node qa/webp.mjs [quality]
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, ROOT } from './lib.mjs';

const Q = Number(process.argv[2] || 0.82);
const files = [];
for (const dir of ['assets/gallery', 'assets/photos']) {
  for (const f of fs.readdirSync(path.join(ROOT, dir))) {
    if (/\.jpe?g$/i.test(f)) files.push({ dir, name: f, abs: path.join(ROOT, dir, f) });
  }
}

const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run'] });
const p = await b.newPage();
await p.setContent('<canvas id="c"></canvas>');

let before = 0, after = 0;
for (const f of files) {
  const src = 'data:image/jpeg;base64,' + fs.readFileSync(f.abs).toString('base64');
  const out = await p.evaluate(async (src, q) => {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = src; });
    const c = document.getElementById('c');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const orig = ctx.getImageData(0, 0, c.width, c.height).data;
    const url = c.toDataURL('image/webp', q);
    /* PSNR of the re-encode against the source, on the same canvas */
    const img2 = new Image();
    await new Promise((res, rej) => { img2.onload = res; img2.onerror = rej; img2.src = url; });
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(img2, 0, 0);
    const back = ctx.getImageData(0, 0, c.width, c.height).data;
    let se = 0, n = 0;
    for (let i = 0; i < orig.length; i += 4) {
      for (let k = 0; k < 3; k++) { const d = orig[i + k] - back[i + k]; se += d * d; n++; }
    }
    const mse = se / n;
    const psnr = mse === 0 ? 99 : 10 * Math.log10(255 * 255 / mse);
    return { url, w: c.width, h: c.height, psnr: +psnr.toFixed(1) };
  }, src, Q);
  const buf = Buffer.from(out.url.split(',')[1], 'base64');
  const dest = path.join(ROOT, f.dir, f.name.replace(/\.jpe?g$/i, '.webp'));
  fs.writeFileSync(dest, buf);
  const a = fs.statSync(f.abs).size, z = buf.length;
  before += a; after += z;
  console.log(`${f.dir}/${f.name} -> ${out.w}x${out.h} ${(a / 1024).toFixed(0)}KB -> ${(z / 1024).toFixed(0)}KB (${Math.round(100 - z / a * 100)}% smaller) psnr=${out.psnr}dB`);
}
await b.close();
console.log(`TOTAL ${(before / 1024).toFixed(0)}KB -> ${(after / 1024).toFixed(0)}KB (${Math.round(100 - after / before * 100)}% smaller), q=${Q}`);
