/* Verify the deployed site, not the local tree: computed spacing + type. */
import puppeteer from 'puppeteer-core';
import { CHROME, evPath, writeJson } from './lib.mjs';

const URL = 'https://novin-robotic-mirzania-site.vercel.app/';
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  protocolTimeout: 120000,
  args: ['--no-first-run', '--disable-gpu-sandbox']
});

async function open(w, h, qa) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(URL + (qa != null ? '?qa=' + qa : ''), { waitUntil: 'networkidle0', timeout: 60000 });
  await page.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 30000 });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await new Promise((r) => setTimeout(r, 900));
  return page;
}

const out = { url: URL, checkedAt: new Date().toISOString() };

let page = await open(1440, 900, 0.86);
out.desktop = await page.evaluate(() => {
  const cs = (sel, props) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const s = getComputedStyle(el);
    const o = {};
    for (const p of props) o[p] = s[p];
    return o;
  };
  return {
    body: cs('body', ['fontFamily', 'fontSize', 'fontSizeAdjust', 'lineHeight', 'letterSpacing']),
    tokens: {
      space3: getComputedStyle(document.documentElement).getPropertyValue('--space-3').trim(),
      space6: getComputedStyle(document.documentElement).getPropertyValue('--space-6').trim()
    },
    gallery: {
      kicker: cs('.gallery__kicker', ['marginBottom']),
      hint: cs('.gallery__hint', ['marginTop']),
      stage: cs('.gallery__stage', ['marginTop']),
      caption: cs('.gallery__face figcaption', ['fontSize', 'letterSpacing'])
    },
    footer: {
      signature: cs('.footer__signature', ['marginTop']),
      photocredit: cs('.footer__photocredit', ['marginTop']),
      legal: cs('.footer__legal', ['marginTop']),
      grid: cs('.footer__grid', ['columnGap'])
    },
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
await page.screenshot({ path: evPath('spacing', 'live-1440-gallery.png') });
await page.close();

page = await open(1440, 900, 1);
await page.evaluate(() => document.getElementById('footer').scrollIntoView({ block: 'end' }));
await new Promise((r) => setTimeout(r, 700));
await page.screenshot({ path: evPath('spacing', 'live-1440-footer.png') });
await page.close();

page = await open(390, 844, null);
out.phone = await page.evaluate(() => {
  const cs = (sel, props) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const s = getComputedStyle(el);
    const o = {};
    for (const p of props) o[p] = s[p];
    return o;
  };
  return {
    mobile: document.documentElement.classList.contains('is-mobile'),
    section: cs('.m-section', ['paddingTop', 'paddingBottom']),
    title: cs('.m-hero__title', ['marginTop']),
    contactRow: cs('.m-contact__row', ['alignItems']),
    footer: cs('.footer', ['paddingTop', 'paddingBottom']),
    signature: cs('.footer__signature', ['marginTop']),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});
await page.screenshot({ path: evPath('spacing', 'live-390-top.png') });
await page.close();

writeJson(evPath('spacing', 'live-verify.json'), out);
console.log(JSON.stringify(out, null, 2));
await browser.close();
process.exit(0);
