const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('the 2D and 3D views use exactly identical menu markup and shared CSS and JS',()=>{
 const pages=['gioco/index.html','gioco/15-fiori-3d/index.html'].map(read);
 const menu=html=>html.match(/<div id="petali-privacy-menu"[\s\S]*?<\/div><\/details>\s*<button id="petali-wallet-account"[\s\S]*?<\/div><\/div>/)?.[0];
 assert.ok(menu(pages[0]));assert.equal(menu(pages[0]),menu(pages[1]));
 for(const html of pages){assert.ok(html.includes('shared-menu.css'));assert.ok(html.includes('shared-menu.js'));}
 const css=read('gioco/shared-menu.css');
 assert.ok(css.includes('top:calc(100% + 4px)'));assert.ok(css.includes('.petali-shared-menu>.petali-menu-panel[hidden]{display:none!important}'));assert.ok(css.includes('.petali-language-options:not([open])>.petali-language-list{display:none!important}'));assert.ok(css.includes('.petali-language-list{position:static'));
});
test('menu opens and closes on repeated trigger taps, outside taps, Escape and action selection',()=>{
 function node(){return {open:false,hidden:false,attributes:{},handlers:{},setAttribute(k,v){this.attributes[k]=v},addEventListener(k,f){this.handlers[k]=f},focus(){this.focused=true},fire(k,target=this){const e={target,key:'Escape',preventDefault(){},stopPropagation(){}};this.handlers[k]?.(e)}}}
 const menu=node(),panel=node(),toggle=node(),langs=node(),langToggle=node(),document=node(),window=node(),outside=node(),action={closest:s=>s==='button'?action:null};
 langs.querySelector=()=>langToggle;menu.contains=x=>[menu,toggle,langs,langToggle,action].includes(x);document.getElementById=id=>({'petali-privacy-menu':menu,'petali-privacy-menu-toggle':toggle,'petali-menu-panel':panel,'petali-language-options':langs})[id];window.document=document;
 vm.runInNewContext(read('gioco/shared-menu.js'),{window});
 assert.equal(toggle.attributes['aria-expanded'],'false');toggle.fire('click');assert.equal(panel.hidden,false);
 langToggle.fire('click');assert.equal(langs.open,true);assert.equal(panel.hidden,false);
 toggle.fire('click');assert.equal(panel.hidden,true);assert.equal(langs.open,false);
 toggle.fire('click');langToggle.fire('click');document.fire('click',outside);assert.equal(panel.hidden,true);assert.equal(langs.open,false);
 toggle.fire('click');langToggle.fire('click');langToggle.fire('click');assert.equal(langs.open,false);assert.equal(panel.hidden,false);
 panel.fire('click',action);assert.equal(panel.hidden,true);
 toggle.fire('click');document.fire('keydown');assert.equal(panel.hidden,true);assert.equal(toggle.focused,true);
 toggle.fire('click');window.fire('pagehide');assert.equal(panel.hidden,true);
 toggle.fire('click');window.PetaliMenu.close();assert.equal(panel.hidden,true);
});
