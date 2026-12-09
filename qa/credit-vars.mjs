import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const b=await puppeteer.launch({executablePath:CHROME,headless:'new',protocolTimeout:300000,args:['--no-first-run','--disable-gpu-sandbox','--enable-gpu','--use-angle=d3d11']});
const V={
 'copies-off':'.builtby__copies{display:none!important}',
 'shadow-off':'.hero__builtby .builtby__word{text-shadow:none!important}',
 'both-off':'.builtby__copies{display:none!important}.hero__builtby .builtby__word{text-shadow:none!important}',
 'quiet-glow':'.hero__builtby .builtby__word{text-shadow:0 0 24px rgba(255,255,255,.35),0 0 60px rgba(255,255,255,.16)!important}'
};
for(const [k,css] of Object.entries(V)){
 const p=await b.newPage();
 await p.setViewport({width:1440,height:900,deviceScaleFactor:1});
 await p.goto('http://localhost:8123/?qa=0.985',{waitUntil:'networkidle0',timeout:60000});
 await p.waitForFunction('document.documentElement.dataset.ready === "true"',{timeout:20000}).catch(()=>{});
 await p.addStyleTag({content:css});
 await new Promise(r=>setTimeout(r,900));
 await p.screenshot({path:'qa/evidence/credit-'+k+'-1440.png'});
 console.log(k,'ok');
 await p.close();
}
await b.close();
