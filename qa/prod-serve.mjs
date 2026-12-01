import puppeteer from "puppeteer-core";
import { CHROME } from "./lib.mjs";
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 });
await p.goto("https://novin-robotic-mirzania-site.vercel.app/?qa=0.47", { waitUntil: "networkidle0", timeout: 60000 });
await p.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 25000 });
await new Promise(r => setTimeout(r, 1800));
const m = await p.evaluate(() => {
  const r = document.getElementById("hero-side-right"); const b = r.getBoundingClientRect();
  return { kicker: r.querySelector(".hero__side-kicker").textContent.trim(),
           title: r.querySelector(".hero__side-title").textContent.trim(),
           words: r.querySelector(".hero__side-body").textContent.trim().split(/\s+/).length,
           box: [Math.round(b.x), Math.round(b.width), Math.round(b.height)], docW: document.documentElement.scrollWidth, vw: innerWidth };
});
console.log("PROD", JSON.stringify(m));
await p.screenshot({ path: "C:/Users/USER/.openclaw-autoclaw/agents/auto-coder/workspace/.openclaw/tmp/shots/prod-serve-1440.png" });
await b.close();
