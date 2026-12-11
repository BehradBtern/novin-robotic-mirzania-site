// phone-set.mjs - encode 512px phone variants of the gallery and award photos.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, ROOT } from './lib.mjs';

const W = 512;
const Q = 0.78;
const dirs = ['assets/gallery', 'assets/photos'];
const files = [];
for (const dir of dirs) {
  for (const f of fs.readdirSync(path.join(ROOT, dir))) {
    if (/\.webp$/i.test(f)) files.push({ dir, f });
  }
}
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run'] });
const p = await b.newPage();
await p.setContent('<canvas id="c"></canvas>');
let before = 0, after = 0;
for (const { dir, f } of files) {
  const abs = path.join(ROOT, dir, f);
  const src = 'data:image/webp;base64,' + fs.readFileSync(abs).toString('base64');
  const out = await p.evaluate(async (src, W, Q) => {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = src; });
    const w = Math.min(W, img.naturalWidth);
    const h = Math.round(img.naturalHeight * w / img.naturalWidth);
    const c = document.getElementById('c');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    return { url: c.toDataURL('image/webp', Q), w, h };
  }, src, W, Q);
  const buf = Buffer.from(out.url.split(',')[1], 'base64');
  const destDir = path.join(ROOT, dir, String(W));
  fs.mkdirSync(destDir, { recursive: true });
  fs.writeFileSync(path.join(destDir, f), buf);
  const a = fs.statSync(abs).size;
  before += a; after += buf.length;
  console.log(`${dir}/${f} ${(a / 1024).toFixed(0)}K -> ${(buf.length / 1024).toFixed(0)}K  ${out.w}x${out.h}`);
}
await b.close();
console.log(`TOTAL ${(before / 1024).toFixed(0)}KB -> ${(after / 1024).toFixed(0)}KB (${Math.round(100 - after / before * 100)}% smaller)`);
