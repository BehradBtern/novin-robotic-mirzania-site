import puppeteer from "puppeteer-core";
import { CHROME } from "./lib.mjs";
const outDir = "C:/Users/USER/.openclaw-autoclaw/agents/auto-coder/workspace/.openclaw/tmp/shots/";
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
const pg = await b.newPage(); await pg.setViewport({ width: 1440, height: 900 });
await pg.goto("http://localhost:8080/", { waitUntil:"networkidle0", timeout: 60000 });
await pg.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 25000 });
await new Promise(r => setTimeout(r, 1200));
await pg.screenshot({ path: outDir + "sf-intro-1440.png" });
await pg.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await new Promise(r => setTimeout(r, 2600));
const foot = await pg.evaluate(() => {
  const svg = document.querySelector(".sig");
  const t = document.querySelector(".sig__draw");
  const r = svg ? svg.getBoundingClientRect() : null;
  return { sig: r ? { x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height) } : null,
           text: t ? t.textContent : null, family: t ? getComputedStyle(t).fontFamily : null,
           docW: document.documentElement.scrollWidth };
});
console.log("FOOTER", JSON.stringify(foot));
await pg.screenshot({ path: outDir + "sf-footer-1440.png" });
await pg.close();
const pg2 = await b.newPage(); await pg2.setViewport({ width: 1440, height: 900 });
await pg2.goto("http://localhost:8080/?qa=0.68", { waitUntil:"networkidle0", timeout: 60000 });
await pg2.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 25000 });
await new Promise(r => setTimeout(r, 1800));
await pg2.screenshot({ path: outDir + "sf-places-1440.png" });
await pg2.close();
await b.close();
