import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const b=await puppeteer.launch({executablePath:CHROME,headless:'new',protocolTimeout:300000,args:['--no-first-run','--disable-gpu-sandbox','--enable-gpu','--use-angle=d3d11']});
const errors=[];
async function run(label){
 const p=await b.newPage();
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 p.on('pageerror',e=>errors.push('pageerror '+e.message));
 await p.setViewport({width:1440,height:900,deviceScaleFactor:1.5});
 await p.goto('http://localhost:8123/',{waitUntil:'networkidle0',timeout:60000});
 await p.waitForFunction('document.documentElement.dataset.ready === "true"',{timeout:20000}).catch(()=>{});
 await new Promise(r=>setTimeout(r,1200));
 await p.evaluate(()=>window.scrollTo(0,40)); await new Promise(r=>setTimeout(r,300));
 for(let i=0;i<70;i++){await p.mouse.wheel({deltaY:45});await new Promise(r=>setTimeout(r,55));}
 await p.evaluate(()=>window.scrollTo(0,40)); await new Promise(r=>setTimeout(r,700));
 const res=p.evaluate(()=>new Promise(done=>{const g=[];let last=performance.now();const t0=last;(function f(now){g.push(now-last);last=now;if(now-t0<3000)requestAnimationFrame(f);else{const ds=g.slice(2).sort((a,b)=>a-b);const q=x=>ds[Math.min(ds.length-1,Math.floor(ds.length*x))]||0;done({fps:+(g.length/3).toFixed(1),p95:+q(.95).toFixed(2),max:+ds[ds.length-1].toFixed(1),o25:g.filter(x=>x>25).length});}})(t0);}));
 for(let i=0;i<54;i++){await p.mouse.wheel({deltaY:45});await new Promise(r=>setTimeout(r,55));}
 console.log(label,JSON.stringify(await res));
 await p.close();
}
await run('warm 1');
await run('warm 2');
console.log('errors',JSON.stringify(errors.slice(0,4)));
await b.close();
