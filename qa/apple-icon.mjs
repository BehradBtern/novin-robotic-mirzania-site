// apple-icon.mjs - render a 180x180 home-screen icon from the site's own mark.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, ROOT } from './lib.mjs';

const b64 = (p) => 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(ROOT, p)).toString('base64');
const mark = b64('assets/logo/logo-mark.svg');

const html = `<!doctype html><meta charset="utf-8">
<style>
  *{margin:0}
  html,body{width:180px;height:180px;overflow:hidden;background:#17191B}
  .icon{position:relative;width:180px;height:180px;display:grid;place-items:center;
    background:
      radial-gradient(70% 70% at 50% 108%, rgba(86,193,201,.14), rgba(86,193,201,0) 68%),
      #17191B}
  img{width:116px;display:block}
</style>
<div class="icon"><img src="${mark}" alt=""></div>`;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run'] });
const page = await browser.newPage();
await page.setViewport({ width: 180, height: 180, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 150));
const dest = path.join(ROOT, 'assets/social/apple-touch-icon.png');
await page.screenshot({ path: dest, type: 'png' });
console.log('wrote', dest, Math.round(fs.statSync(dest).size / 1024) + 'KB');
await browser.close();
