import puppeteer from "puppeteer-core";
import { CHROME } from "./lib.mjs";
const b = await puppeteer.launch({ executablePath: CHROME, headless: true });
const pg = await b.newPage();
const m = await pg.evaluate(() => {
  const probe = (f) => { const c = document.createElement("canvas").getContext("2d"); c.font = '40px ' + f; return Math.round(c.measureText("Novin Robotic Mirzania 2019").width * 100) / 100; };
  return { nonsense: probe('"ZZNoSuchFontZZ"'), sf: probe('"SF Pro Display"'), inter: probe("Inter"), segoe: probe('"Segoe UI"'), arial: probe("Arial"), helv: probe("Helvetica") };
});
console.log("MEASURE", JSON.stringify(m));
await b.close();
