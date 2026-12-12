// app-icons.mjs - render the installable-app icons (Android/Chrome) from the
// site's own mark: 192 and 512 "any", plus a 512 maskable within the safe zone.
// The 180 iOS icon lives in apple-icon.mjs and is unchanged by this script.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, ROOT } from './lib.mjs';

const b64 = (p) => 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(ROOT, p)).toString('base64');
const mark = b64('assets/logo/logo-mark.svg');

function html(size, markPct) {
  return `<!doctype html><meta charset="utf-8">
<style>
  *{margin:0}
  html,body{width:${size}px;height:${size}px;overflow:hidden}
  .icon{position:relative;width:${size}px;height:${size}px;display:grid;place-items:center;
    background:
      radial-gradient(70% 70% at 50% 108%, rgba(86,193,201,.14), rgba(86,193,201,0) 68%),
      #17191B}
  img{width:${Math.round(size * markPct)}px;display:block}
</style>
<div class="icon"><img src="${mark}" alt=""></div>`;
}

const jobs = [
  { file: 'assets/social/icon-192.png', size: 192, pct: 0.64 },
  { file: 'assets/social/icon-512.png', size: 512, pct: 0.64 },
  /* maskable: the mark's corners must stay inside the 40%-radius safe circle,
     so the square is held to 55% of the canvas (corner radius ~38.9%) */
  { file: 'assets/social/icon-512-maskable.png', size: 512, pct: 0.55 }
];

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run'] });
const page = await browser.newPage();
for (const job of jobs) {
  await page.setViewport({ width: job.size, height: job.size, deviceScaleFactor: 1 });
  await page.setContent(html(job.size, job.pct), { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 150));
  const dest = path.join(ROOT, job.file);
  await page.screenshot({ path: dest, type: 'png' });
  console.log('wrote', job.file, Math.round(fs.statSync(dest).size / 1024) + 'KB', job.size + 'px');
}
await browser.close();
