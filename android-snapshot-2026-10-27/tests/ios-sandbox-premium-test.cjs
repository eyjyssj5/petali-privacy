const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../gioco/paywall.js'),'utf8');
function harness(environment){
 let code='PET-1111111111111111',authenticated=true,calls=0;
 const data=new Map(),events={};
 const info={entitlements:{active:{fiori_2d:{isActive:true},fiori_3d:{isActive:true}}}};
 const w={PetaliPayments:{ios:'appl_fixture_key_123456'},PetaliNative:{platform:'ios',CreditStore:{walletEnvironment:async()=>({environment})},Purchases:{configure:async()=>{},getCustomerInfo:async()=>{calls++;return {customerInfo:info}},restorePurchases:async()=>({customerInfo:info})}},PetaliWallet:{isAuthenticated:()=>authenticated,snapshot:()=>code?{code}:null},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},addEventListener:(k,fn)=>events[k]=fn};
 vm.runInNewContext(source,{window:w});
 return {commerce:w.PetaliCommerce,calls:()=>calls,change(next,auth=true){code=next;authenticated=auth;events['petali-wallet-change']()}};
}
test('TestFlight new account and logout do not inherit historical Apple Premium; explicit restore remains available',async()=>{
 const h=harness('Sandbox'),c=h.commerce;
 await c.refresh();assert.equal(c.has('2d'),false);assert.equal(c.has('3d'),false);assert.equal(h.calls(),0);
 await c.restore();assert.equal(c.has('2d'),true);assert.equal(c.has('3d'),true);
 h.change(null);assert.equal(c.has('2d'),false);
 h.change('PET-2222222222222222');await c.refresh();assert.equal(c.has('2d'),false);assert.equal(c.has('3d'),false);
 h.change(null,false);await c.refresh();assert.equal(c.has('2d'),false);assert.equal(c.has('3d'),false);
 h.change('PET-1111111111111111');await c.refresh();assert.equal(c.has('2d'),true);assert.equal(c.has('3d'),true);
});
test('Production continues to restore verified permanent rights automatically',async()=>{
 const h=harness('Production'),c=h.commerce;await c.refresh();
 assert.equal(c.has('2d'),true);assert.equal(c.has('3d'),true);h.change('PET-2222222222222222');await c.refresh();assert.equal(c.has('2d'),true);assert.equal(c.has('3d'),true);
});
