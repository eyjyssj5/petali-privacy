const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const cp=require('node:child_process');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('16 languages stay inside a collapsed submenu and credit button is a separate action in both menus',()=>{
 for(const page of ['gioco/index.html','gioco/15-fiori-3d/index.html']){
  const html=read(page),submenu=html.match(/<details id="petali-language-options"[^>]*>([\s\S]*?)<\/details>/);
  assert.ok(submenu,page);assert.ok(!/\bopen\b/.test(submenu[0].split('>')[0]));assert.equal((submenu[1].match(/data-lingua=/g)||[]).length,16);
  assert.ok(submenu[1].includes('data-ui="language"'));assert.ok(!submenu[1].includes('petali-wallet-account'));assert.ok(!submenu[1].includes('petali-wallet-buy'));
  assert.ok(html.indexOf('id="petali-wallet-account"')>html.indexOf(submenu[0])+submenu[0].length);
  assert.equal((html.match(/id="petali-wallet-buy"/g)||[]).length,1);
 }
});
test('iOS credit action is visible even if native plugin is not registered at JS startup',()=>{
 const nodes=new Map();
 for(const id of ['petali-wallet-account','petali-wallet-buy','petali-wallet-send','petali-wallet-invite'])nodes.set(id,{hidden:true,textContent:'',style:{cssText:''},className:'lingua'});
 const handlers={};const document={documentElement:{lang:'it'},getElementById:id=>nodes.get(id),addEventListener:(name,fn)=>{handlers[name]=fn}};
 const labels={it:{account:'Account',sendTitle:'Invia crediti',inviteTitle:'Presenta un amico'}};
 const window={document,PetaliWalletConfig:{url:'https://petali-credits.eyjyssj.workers.dev',key:'AIza'+'a'.repeat(35)},PetaliNative:{platform:'ios'},PetaliWalletLabels:labels,localStorage:{getItem:()=>null},addEventListener(){}};
 vm.runInNewContext(read('gioco/wallet.js'),{window,MutationObserver:class{observe(){}},Event:class{}});
 window.PetaliWallet.renderMenu();
 assert.equal(nodes.get('petali-wallet-buy').hidden,false);assert.equal(nodes.get('petali-wallet-buy').textContent,'Compra crediti');assert.equal(typeof nodes.get('petali-wallet-buy').onclick,'function');
});
function makeAds({info,form,prepare,reward,privacyError}={}){
 let calls=[];
 const AdMob={requestConsentInfo:async()=>{calls.push('consent');return info??{status:'NOT_REQUIRED',canRequestAds:true,privacyOptionsRequirementStatus:'NOT_REQUIRED'}},showConsentForm:async()=>{calls.push('form');return form},showPrivacyOptionsForm:async()=>{calls.push('privacy');if(privacyError)throw privacyError},initialize:async()=>{calls.push('init')},prepareRewardVideoAd:async()=>{calls.push('load');if(prepare)throw prepare},showRewardVideoAd:async()=>{calls.push('show');return reward??{amount:1}}};
 const code=read('native/bridge.js').replace(/^import .*;\s*$/gm,'');
 const window={PetaliAdConfig:{ios:'ca-app-pub-1234567890123456/1234567890',test:false}};
 vm.runInNewContext(code,{window,AdMob,AdmobConsentStatus:{REQUIRED:'REQUIRED'},Capacitor:{getPlatform:()=> 'ios',isPluginAvailable:()=>false},registerPlugin:n=>({name:n}),Haptics:{},Purchases:{},Filesystem:{},Directory:{},Share:{},console:{warn(){}}});
 return {calls,ads:window.PetaliNative.RewardAds,credit:window.PetaliNative.CreditStore};
}
test('credit proxy registers independently of late native plugin metadata',()=>{assert.equal(makeAds().credit.name,'PetaliCreditStore')});
test('rewarded video runs only with consent and rewards only completed video',async()=>{
 let x=makeAds();assert.equal(await x.ads.watch(),true);assert.deepEqual(x.calls,['consent','init','load','show']);
 x=makeAds({reward:{amount:0}});assert.equal(await x.ads.watch(),false);
 x=makeAds({info:{status:'REQUIRED',isConsentFormAvailable:false,canRequestAds:false}});await assert.rejects(x.ads.watch(),e=>e.code==='CONSENT_REQUIRED');assert.deepEqual(x.calls,['consent']);
 x=makeAds({info:{status:'REQUIRED',isConsentFormAvailable:true,canRequestAds:false},form:{status:'OBTAINED',canRequestAds:true}});assert.equal(await x.ads.watch(),true);assert.deepEqual(x.calls,['consent','form','init','load','show']);
});
test('privacy distinguishes no required form, required options and genuine load failure',async()=>{
 let x=makeAds();assert.equal((await x.ads.privacy()).status,'not_required');assert.deepEqual(x.calls,['consent']);
 x=makeAds({info:{status:'OBTAINED',canRequestAds:true,privacyOptionsRequirementStatus:'REQUIRED'}});assert.equal((await x.ads.privacy()).status,'updated');assert.deepEqual(x.calls,['consent','privacy']);
 x=makeAds({prepare:{code:'3',message:'No ad to show'}});await assert.rejects(x.ads.watch(),e=>e.stage==='AD_LOAD'&&e.code==='3');
 x=makeAds({info:{status:'OBTAINED',canRequestAds:true,privacyOptionsRequirementStatus:'REQUIRED'},privacyError:{code:'FORM_ERROR'}});await assert.rejects(x.ads.privacy(),e=>e.stage==='PRIVACY_FORM'&&e.code==='FORM_ERROR');
});
test('all modified JS sources parse',()=>{for(const p of ['gioco/app.js','gioco/15-fiori-3d/player.js','gioco/wallet.js','gioco/rewards.js','gioco/regali.js','native/bridge.js'])cp.execFileSync(process.execPath,['--check',path.join(root,p)])});
