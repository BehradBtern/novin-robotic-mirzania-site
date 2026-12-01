import puppeteer from "puppeteer-core";
import { CHROME } from "./lib.mjs";
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
const outDir = "C:/Users/USER/.openclaw-autoclaw/agents/auto-coder/workspace/.openclaw/tmp/shots/";
for (const [w,h] of [[1440,900],[1280,800]]) {
  for (const p of ["0.47","0.86","1"]) {
    const pg = await b.newPage(); await pg.setViewport({ width: w, height: h });
    await pg.goto("http://localhost:8080/?qa="+p, { waitUntil:"networkidle0", timeout: 60000 });
    await pg.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 25000 });
    await new Promise(r => setTimeout(r, 1500));
    const m = await pg.evaluate(() => {
      const pick = (sel) => { const el = document.querySelector(sel); if (!el) return null;
        const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
        return { font: cs.fontFamily.split(",")[0].replace(/"/g,""), size: cs.fontSize, weight: cs.fontWeight,
                 x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
                 bottom: Math.round(r.bottom), over: el.scrollHeight - el.clientHeight }; };
      return { h1: pick(".hero__title") || pick("h1"), sideL: pick("#hero-side-left"), sideR: pick("#hero-side-right"),
               galTitle: pick(".gallery__title"), footerBlurb: pick(".footer__blurb"),
               docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth, vw: innerWidth };
    });
    console.log(w+"x"+h+" @"+p, JSON.stringify(m));
    await pg.screenshot({ path: outDir+"font-"+w+"-"+p.replace(".","_")+".png" });
    await pg.close();
  }
}
await b.close();
