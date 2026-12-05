const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const cp=require('node:child_process');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
test('Seasonal release boundaries, verified demo flag, permanent legendary award remain distinct',()=>{
 let account=false,snapshot=null;
 const window={PetaliWallet:{isAuthenticated:()=>account,snapshot:()=>snapshot},addEventListener(){}};
 vm.runInNewContext(read('gioco/special-flowers.js'),{window});
 const s=window.PetaliSpecialFlowers;
 for(const [id,date] of [['magnolia','2027-01-28'],['fiore-di-loto','2027-02-28'],['narciso','2027-05-01']]){
  const edge=Date.parse(date+'T00:00:00Z');
  assert.equal(s.available(id,edge-1),false);
  assert.equal(s.available(id,edge),true);
  snapshot={flower_preview:true,legendary_streak:1,legendary_unlocked:0};
  assert.equal(s.available(id,edge-1),false);
  account=true;assert.equal(s.available(id,edge-1),true);
  assert.equal(s.isUnlocked(),true);assert.equal(s.progress().count,1);
  snapshot={flower_preview:false,legendary_streak:99,legendary_unlocked:0};
  assert.equal(s.available(id,edge-1),false);assert.equal(s.isUnlocked(),false);
  snapshot={legendary_streak:100,legendary_unlocked:1};assert.equal(s.isUnlocked(),true);
  snapshot=null;account=false;assert.equal(s.isUnlocked(),false);
 }
});
test('all scheduled 3D game models have independent removable petals',()=>{
 cp.execFileSync('python3',[path.join(root,'tools/generate_botanical_glb.py'),'--scheduled-only']);
 for(const id of ['gifts/magnolia.glb','assets/lotus-play.glb','assets/narcissus-play.glb']){
  const b=fs.readFileSync(path.join(root,'gioco/15-fiori-3d',id));
  const n=b.readUInt32LE(12);const gltf=JSON.parse(b.subarray(20,20+n));
  const petals=gltf.nodes.filter(x=>/^PETALO_\d+$/i.test(x.name||''));
  assert.ok(petals.length>=6,id+' has '+petals.length+' independent petals');
 }
});
test('syntax of modified files',()=>{
 for(const f of ['gioco/special-flowers.js','gioco/15-fiori-3d/player.js','gioco/regali.js','backend/cloudflare/worker-legendary.mjs'])cp.execFileSync(process.execPath,['--check',path.join(root,f)]);
});

test('all fifteen new 3D assets are the revised models with removable flower parts',()=>{cp.execFileSync('python3',[path.join(root,'tools/prepare_play_models.py')],{stdio:'inherit'});const report=JSON.parse(read('gioco/15-fiori-3d/gifts/play/report.json'));assert.equal(report.length,15);for(const r of report){assert.ok(r.groups>=5,r.id);assert.ok(fs.statSync(path.join(root,'gioco/15-fiori-3d/gifts/play',r.id+'.glb')).size>1000)}});
test('three new 2D flowers have artwork, meaning and gift advice',()=>{const window={addEventListener(){}};vm.runInNewContext(read('gioco/special-flowers.js'),{window});const items=window.PetaliSpecialFlowers.twoD();assert.equal(items.length,3);for(const f of items){assert.ok(f.significato.it);assert.ok(window.PetaliSpecialFlowers.occasion(f.id,'it'));assert.ok(fs.existsSync(path.join(root,'gioco',f.immagine)))}});

test('seasonal cards link to both 2D and 3D without bypassing release dates',()=>{
 const nodes=[];
 function el(tag){const n={tag,children:[],textContent:'',append(...c){this.children.push(...c)},replaceChildren(){this.children=[]},setAttribute(){}};nodes.push(n);return n}
 const host=el('section');
 const document={documentElement:{lang:'it'},createElement:el,getElementById:id=>id==='petali-special-flowers'?host:null,addEventListener(){}};
 const wallet={isAuthenticated:()=>true,snapshot:()=>({flower_preview:true,legendary_streak:0,legendary_unlocked:0})};
 for(const [pathname,prefix] of [['/gioco/index.html',''],['/gioco/15-fiori-3d/index.html','../']]){
  nodes.length=0;const window={document,PetaliWallet:wallet,addEventListener(){}};
  vm.runInNewContext(read('gioco/special-flowers.js'),{window,location:{pathname},Intl,Date,encodeURIComponent});
  window.PetaliSpecialFlowers.render();
  for(const id of ['magnolia','fiore-di-loto','narciso']){
   assert.ok(nodes.some(n=>n.tag==='a'&&n.textContent==='Apri in 2D'&&n.href===prefix+'index.html?fiore='+id),id+' missing 2D link');
   assert.ok(nodes.some(n=>n.tag==='a'&&n.textContent==='Apri in 3D'&&n.href.endsWith('index.html?fiore='+id)),id+' missing 3D link');
  }
 }
 cp.execFileSync(process.execPath,['--check',path.join(root,'gioco/app.js')]);
});
