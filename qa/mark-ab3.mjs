import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const URL='https://novin-robotic-mirzania-site.vercel.app/';
async function cold(label,css){
 const b=await puppeteer.launch({executablePath:CHROME,headless:'new',protocolTimeout:300000,args:['--no-first-run','--disable-gpu-sandbox','--enable-gpu','--use-angle=d3d11']});
 const p=await b.newPage();
 await p.setCacheEnabled(false);
 await p.setViewport({width:1440,height:900,deviceScaleFactor:1.5});
 await p.goto(URL,{waitUntil:'networkidle0',timeout:90000});
 if(css) await p.addStyleTag({content:css});
 await p.waitForFunction('document.documentElement.dataset.ready === "true"',{timeout:30000}).catch(()=>{});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>window.scrollTo(0,40)); await new Promise(r=>setTimeout(r,300));
 const res=p.evaluate(()=>new Promise(done=>{const g=[];const slow=[];let last=performance.now();const t0=last;(function f(now){const y=Math.round(window.scrollY);g.push(now-last);if(now-last>25)slow.push(Math.round(now-last)+'@'+y);last=now;if(now-t0<3200)requestAnimationFrame(f);else{const ds=g.slice(2).sort((a,b)=>a-b);const q=x=>ds[Math.min(ds.length-1,Math.floor(ds.length*x))]||0;done({p95:+q(.95).toFixed(2),max:+ds[ds.length-1].toFixed(1),o25:g.filter(x=>x>25).length,slow});}})(t0);}));
 for(let i=0;i<70;i++){await p.mouse.wheel({deltaY:45});await new Promise(r=>setTimeout(r,55));}
 console.log(label,JSON.stringify(await res)); await b.close();
}
for(let i=0;i<2;i++) await cold('mark gone '+(i+1),'#hero-mark{display:none!important}');
for(let i=0;i<2;i++) await cold('mark willchange '+(i+1),'#hero-mark{will-change:transform!important;image-rendering:auto}');
for(let i=0;i<2;i++) await cold('mark backface '+(i+1),'#hero-mark{transform:translateZ(0)!important}');
