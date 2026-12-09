import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const URL='https://novin-robotic-mirzania-site.vercel.app/';
const b=await puppeteer.launch({executablePath:CHROME,headless:'new',protocolTimeout:300000,args:['--no-first-run','--disable-gpu-sandbox','--enable-gpu','--use-angle=d3d11']});
async function v(label,css){
 const p=await b.newPage();
 await p.setViewport({width:1440,height:900,deviceScaleFactor:1.5});
 await p.goto(URL,{waitUntil:'networkidle0',timeout:90000});
 await p.waitForFunction('document.documentElement.dataset.ready === "true"',{timeout:30000}).catch(()=>{});
 if(css) await p.addStyleTag({content:css});
 await new Promise(r=>setTimeout(r,900));
 await p.evaluate(()=>window.scrollTo(0,40)); await new Promise(r=>setTimeout(r,300));
 const s=p.evaluate(()=>new Promise(done=>{const g=[];let last=performance.now();const t0=last;(function f(now){g.push(now-last);last=now;if(now-t0<2600)requestAnimationFrame(f);else{const ds=g.slice(2).sort((a,b)=>a-b);const q=x=>ds[Math.min(ds.length-1,Math.floor(ds.length*x))]||0;done({fps:+(g.length/2.6).toFixed(1),p95:+q(.95).toFixed(2),max:+ds[ds.length-1].toFixed(1),o25:g.filter(x=>x>25).length,o50:g.filter(x=>x>50).length});}})(t0);}));
 for(let i=0;i<40;i++){await p.mouse.wheel({deltaY:60});await new Promise(r=>setTimeout(r,60));}
 console.log(label,JSON.stringify(await s)); await p.close();
}
await v('no parent blur', '.builtby__copies{filter:none!important}');
await v('copies opacity 0', '.builtby__copy{opacity:0!important}');
await v('only 5 copies shown', '.builtby__copy:nth-child(n+6){display:none!important}');
await b.close();
