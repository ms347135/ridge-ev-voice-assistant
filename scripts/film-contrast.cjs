process.chdir(require("node:path").join(__dirname, "..")); // paths below are relative to the repository root
const {chromium}=require("playwright");
(async()=>{
const b=await chromium.launch({channel:'chrome'})
try{
for(const [width,height] of [[1360,800],[390,844],[768,1024]]){
 const p=await b.newPage({viewport:{width,height}});await p.goto('http://127.0.0.1:8002/')
 await p.waitForFunction(()=>document.querySelector('video')?.currentTime>.8)
 await p.locator('.playback').click()
 const rects=await p.evaluate(()=>{
 const rects={};for(const sel of ['nav a','header h1','header p','footer a','footer small']){
 const els=[...document.querySelectorAll(sel)]
 rects[sel]=els.map(el=>{const range=document.createRange();range.selectNodeContents(el);return [...range.getClientRects()].map(({x,y,width,height})=>[Math.floor(x),Math.floor(y),Math.ceil(width),Math.ceil(height)])}).flat().filter(x=>x[2]>0)}
 for(const el of document.querySelectorAll('nav,header,footer,.launch'))el.style.visibility='hidden';return rects})
 let min={}
 for(let t of [0.5,3,5.6,6.5,8,10,11.6,12.5,15,17.5]){
 await p.evaluate(time=>new Promise(done=>{const v=document.querySelector('video');v.onseeked=()=>requestAnimationFrame(()=>requestAnimationFrame(done));v.currentTime=time}),t)
 const nums=await p.evaluate(async([src,rects])=>{const im=new Image();im.src=src;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0)
 const l=x=>x<11?x/3294.6:((x/255+.055)/1.055)**2.4
 const out={};for(const [key,rs] of Object.entries(rects)){if(!rs.length)continue;let max=0;for(const r of rs){const a=ctx.getImageData(...r).data;for(let j=0;j<a.length;j+=4)max=Math.max(max,.2126*l(a[j])+.7152*l(a[j+1])+.0722*l(a[j+2]))}out[key]=+(1.035/(max+.05)).toFixed(2)}
 return out},['data:image/png;base64,'+(await p.screenshot()).toString('base64'),rects])
 for(const [k,v] of Object.entries(nums))min[k]=Math.min(min[k]??21,v)
 }
 console.log(width,min);await p.close()
}}finally{await b.close()}
})()
