import puppeteer from 'puppeteer-core';
import { serve, openPage, CHROME, ROOT, PORT } from './lib.mjs';

const OUT = 'C:\\Users\\USER\\.openmausbot\\task-workspaces\\50a87409-f827-498c-8907-e1878fc47e74\\ee12db5a-75f1-4199-8267-ff033caddbfe\\preview';
await serve(ROOT, PORT);
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 120000, args: ['--no-first-run', '--disable-gpu-sandbox'] });

async function shot(name, opts, after) {
  const page = await openPage(browser, opts);
  await page.evaluate(() => document.fonts.ready);
  if (after) { await after(page); await new Promise((r) => setTimeout(r, 700)); }
  await page.screenshot({ path: OUT + '\\' + name + '.png' });
  const m = await page.evaluate(() => {
    const b = document.body;
    return {
      font: getComputedStyle(b).fontFamily.split(',')[0],
      size: getComputedStyle(b).fontSize,
      adjust: getComputedStyle(b).fontSizeAdjust,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      h1: (document.querySelector('h1') ? getComputedStyle(document.querySelector('h1')).fontFamily.split(',')[0] : null)
    };
  });
  await page.close();
  return m;
}

const hero = await shot('hero-1440', { w: 1440, h: 900, qa: 0.5 });
const gallery = await shot('gallery-1440', { w: 1440, h: 900, qa: 0.86 });
const footer = await shot('footer-1440', { w: 1440, h: 900, qa: 1 }, async (p) => {
  await p.evaluate(() => document.getElementById('footer').scrollIntoView({ block: 'end' }));
});
const phone = await shot('phone-390', { w: 390, h: 844, qa: 0 });

console.log(JSON.stringify({ hero, gallery, footer, phone }, null, 2));
await browser.close();
process.exit(0);
