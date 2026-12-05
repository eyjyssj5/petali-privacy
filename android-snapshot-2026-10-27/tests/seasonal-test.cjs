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
