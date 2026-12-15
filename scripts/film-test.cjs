process.chdir(require("node:path").join(__dirname, "..")); // paths below are relative to the repository root
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'chrome'}),url='http://127.0.0.1:8002/', errors=[]
try{
for(const [width,height] of [[1360,800],[390,844],[320,640],[768,1024]]){
 const p=await browser.newPage({viewport:{width,height}})
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(8000)
 await p.goto(url)
 await p.waitForFunction(()=>document.querySelector('video')?.currentTime>.55)
 await p.locator('.playback').click()
 const v=p.locator('video'),stopped=await v.evaluate(e=>e.currentTime)
 await p.waitForTimeout(370)
 assert.equal(await v.evaluate(e=>e.currentTime),stopped)
 console.log(width,await v.evaluate(e=>[e.currentSrc,e.duration,e.paused]))
 assert.equal(await p.evaluate(()=>document.body.scrollWidth),width)
 for(let i=0;i<3;i++){
 if(i){await p.locator('.chapter').nth(i).click();await v.evaluate((e,i)=>e.currentTime=i*6+2,i);await p.waitForTimeout(500)}
 await p.screenshot({path:'docs/drive-'+width+'-'+i+'.jpg',quality:88})
 }
 await v.evaluate(e=>e.currentTime=17.45);await p.locator('.playback').click();
 await p.waitForFunction(()=>document.querySelector('video').currentTime<1.6)
 await p.locator('.primary').click();await p.waitForSelector('form');await p.waitForTimeout(550)
 assert.equal(await v.count(),0)
 await p.getByText('Activity',{exact:true}).click();await p.waitForSelector('.activity')
 await p.goBack();await p.waitForSelector('form');await p.close()
}
for(const reduce of [true,false]){
 const p=await browser.newPage({reducedMotion:reduce?'reduce':'no-preference'})
 p.setDefaultTimeout(6000)
 if(!reduce)await p.route('**/*.mp4',route=>route.abort())
 await p.goto(url);await p.waitForSelector('.primary')
 if(reduce){assert.equal(await p.locator('video').count(),0);await p.locator('.playback').click();await p.waitForFunction(()=>document.querySelector('video')?.currentTime>.1)}
 else {await p.waitForTimeout(500);assert.equal(await p.locator('video').count(),0)}
 await p.locator('.primary').click();await p.waitForSelector('form');await p.close()
}
assert.deepEqual(errors,[]);console.log('PASS')
}finally{await browser.close()}
})()
