import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const b=await puppeteer.launch({executablePath:CHROME,headless:'new',protocolTimeout:300000,args:['--no-first-run','--disable-gpu-sandbox','--enable-gpu','--use-angle=d3d11']});
async function shot(w,h,fn){
 const p=await b.newPage();
 await p.setViewport({width:w,height:h,deviceScaleFactor:1});
 await p.goto('http://localhost:8123/?qa=0.985',{waitUntil:'networkidle0',timeout:60000});
 await p.waitForFunction('document.documentElement.dataset.ready === "true"',{timeout:20000}).catch(()=>{});
 await new Promise(r=>setTimeout(r,1000));
 const info=await p.evaluate(()=>{const el=document.getElementById('hero-builtby');const wd=el.querySelector('.builtby__word');const r=el.getBoundingClientRect();const c=getComputedStyle(wd);return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),op:getComputedStyle(el).opacity,font:c.fontFamily.split(',')[0],weight:c.fontWeight,size:c.fontSize,track:c.letterSpacing,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};});
 console.log(w+'x'+h,JSON.stringify(info));
 await p.screenshot({path:'qa/evidence/credit-new-'+w+'x'+h+'.png'});
 await fn && await fn(p,info);
 await p.close();
}
await shot(1440,900, async (p,info)=>{
 // hover: lean the pointer to the right edge of the credit
 await p.mouse.move(info.x+info.w*0.82, info.y+info.h/2);
 await new Promise(r=>setTimeout(r,700));
 const st=await p.evaluate(()=>{const c=document.querySelector('.builtby__trail');const ctx=c.getContext('2d');const d=ctx.getImageData(0,0,c.width,c.height).data;let lit=0;for(let i=3;i<d.length;i+=4)if(d[i]>0)lit++;return {lit,bx:c.dataset.bx,by:c.dataset.by};});
 console.log('hover',JSON.stringify(st));
 await p.screenshot({path:'qa/evidence/credit-new-hover-1440x900.png'});
});
await shot(1024,768);
await shot(1920,1080);
await b.close();
