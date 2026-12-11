// og-card.mjs - render the 1200x630 share card from the site's own logo,
// fonts and stage colour, so the card matches the page it points at.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHROME, ROOT } from './lib.mjs';

const b64 = (p, mime) => `data:${mime};base64,` + fs.readFileSync(path.join(ROOT, p)).toString('base64');
const wordmark = b64('assets/logo/logo-wordmark.svg', 'image/svg+xml');
const inter = b64('assets/fonts/inter-var.woff2', 'font/woff2');

const html = `<!doctype html><meta charset="utf-8">
<style>
  @font-face{font-family:Inter;src:url(${inter}) format('woff2');font-weight:100 900;font-display:block}
  *{margin:0;box-sizing:border-box}
  html,body{width:1200px;height:630px;overflow:hidden;background:#17191B}
  .card{position:relative;width:1200px;height:630px;display:flex;flex-direction:column;
    align-items:center;justify-content:center;
    background:
      radial-gradient(85% 65% at 88% 116%, rgba(86,193,201,.16), rgba(86,193,201,0) 62%),
      radial-gradient(65% 55% at 2% -18%, rgba(86,193,201,.09), rgba(86,193,201,0) 58%),
      #17191B;
    color:#F2F5F5;font-family:Inter,sans-serif}
  .kicker{position:absolute;top:74px;left:0;right:0;text-align:center;
    font-size:15px;font-weight:600;letter-spacing:.30em;color:#8A979A;text-transform:uppercase}
  .logo{width:468px;display:block;margin-top:8px}
  .tag{margin-top:26px;font-size:15px;letter-spacing:.05em;color:#8A979A}
  .url{position:absolute;bottom:48px;left:0;right:0;text-align:center;
    font-size:14px;letter-spacing:.08em;color:#5E6B6E}
</style>
<div class="card">
  <div class="kicker">Institute for Applied Robotics</div>
  <img class="logo" src="${wordmark}" alt="">
  <div class="tag">Research, training, and outreach</div>
  <div class="url">novin-robotic-mirzania-site.vercel.app</div>
</div>`;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run'] });
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await new Promise((r) => setTimeout(r, 250));
const dest = path.join(ROOT, 'assets/social/og-card.jpg');
await page.screenshot({ path: dest, type: 'jpeg', quality: 90 });
console.log('wrote', dest, Math.round(fs.statSync(dest).size / 1024) + 'KB');
await browser.close();
