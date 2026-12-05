import {webkit,chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1','--directory','gioco'],{stdio:'ignore'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:8765/')).ok)break}catch{}await wait(200)}
 for(const engine of [webkit,chromium]){
  const browser=await engine.launch({headless:true});
  try{
   const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true});
   const page=await context.newPage();
   for(const route of ['/index.html','/15-fiori-3d/index.html']){
    await page.goto('http://127.0.0.1:8765'+route,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>!!window.PetaliMenu);
    const trigger=page.locator('#petali-privacy-menu-toggle'),panel=page.locator('#petali-menu-panel'),lang=page.locator('#petali-language-options>summary');
    assert.equal(await panel.isVisible(),false);
    await trigger.tap();assert.equal(await panel.isVisible(),true);
    await lang.tap();assert.equal(await page.locator('.petali-language-list').isVisible(),true);
    const bounds=await trigger.boundingBox(),box=await panel.boundingBox();
    assert.ok(box.y>=bounds.y+bounds.height,'panel must not overlap hamburger');
    await trigger.tap();assert.equal(await panel.isVisible(),false,'second tap must close menu');
    await trigger.tap();assert.equal(await panel.isVisible(),true);
    const reopened=await panel.boundingBox();
    const outside={x:12,y:Math.min(800,reopened.y+reopened.height+12)};
    await page.evaluate(()=>{window.__menuTouchEvents=[];for(const name of ['pointerdown','touchstart','click'])document.addEventListener(name,e=>window.__menuTouchEvents.push({name,target:e.target.id||e.target.tagName}),{capture:true,once:true})});
    await page.touchscreen.tap(outside.x,outside.y);
    try{await panel.waitFor({state:'hidden',timeout:1500})}catch(e){console.error(engine.name(),route,'outside touch failed',JSON.stringify(await page.evaluate(p=>({target:document.elementFromPoint(p.x,p.y)?.outerHTML?.slice(0,250),events:window.__menuTouchEvents,panelHidden:document.getElementById('petali-menu-panel').hidden}),outside)));throw e}
    assert.equal(await panel.isVisible(),false,'outside tap must close menu');
    await trigger.tap();await lang.tap();await page.locator('[data-lingua="es"]').tap();await page.waitForFunction(()=>document.documentElement.lang==='es');assert.equal(await panel.isVisible(),false);
    console.log(engine.name(),route,'PASS: real touch menu open, language, repeat, outside, selection');
   }
  }finally{await browser.close()}
 }
}finally{server.kill()}
