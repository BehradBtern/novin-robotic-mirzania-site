import puppeteer from "puppeteer-core";
import { CHROME } from "./lib.mjs";
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
const pg = await b.newPage(); await pg.setViewport({ width: 1440, height: 900 });
const reqs = [];
pg.on("response", r => { if (r.url().includes(".woff2")) reqs.push([r.status(), r.url().split("/").pop(), r.headers()["content-length"] || ""]); });
await pg.goto("http://localhost:8080/?qa=0.47", { waitUntil:"networkidle0", timeout: 60000 });
await pg.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 25000 });
await new Promise(r => setTimeout(r, 1200));
const m = await pg.evaluate(async () => {
  await document.fonts.ready;
  const loaded = [...document.fonts].map(f => f.family + ":" + f.status);
  const probe = (family) => { const c = document.createElement("canvas").getContext("2d"); c.font = "40px " + family; return Math.round(c.measureText("Novin Robotic Mirzania 2019").width * 100) / 100; };
  return { loaded, inter: probe("Inter"), sf: probe('"SF Pro Display"'), segoe: probe('"Segoe UI"'), check: document.fonts.check("16px Inter") };
});
console.log("WOFF", JSON.stringify(reqs));
console.log("FONTS", JSON.stringify(m));
await b.close();
