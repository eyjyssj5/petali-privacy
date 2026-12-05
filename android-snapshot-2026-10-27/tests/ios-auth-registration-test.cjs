const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
function harness(results){
 const calls=[],storage=new Map();
 const document={documentElement:{lang:'it'},getElementById:()=>null,addEventListener(){}};
 const window={document,PetaliWalletConfig:{url:'https://petali-credits.eyjyssj.workers.dev',key:'AIza'+'a'.repeat(35)},PetaliNative:{platform:'ios',CreditStore:{walletEnvironment:async()=>({environment:'Sandbox'})}},PetaliWalletLabels:{it:{verifyEmail:'Conferma email',authRequired:'Accedi',invalid:'Dati non validi.',insufficient:'Crediti insufficienti.',deletionPending:'Eliminazione in attesa.',recentLogin:'Conferma la password',unavailable:'Non disponibile'}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},dispatchEvent(){}};
 const code=fs.readFileSync(path.join(root,'gioco/wallet.js'),'utf8').replace('w.PetaliWallet=Object.freeze(', 'w.__authTest={login,errorText,verificationMessage,recentlyAuthenticated,mode:()=>authMode};w.PetaliWallet=Object.freeze(');
 vm.runInNewContext(code,{window,atob,Event:class{},AbortController,setTimeout,clearTimeout,fetch:async(url)=>{const op=url.includes('accounts:')?url.split('accounts:')[1].split('?')[0]:url.split('/').pop();calls.push(op);const x=results.shift();assert.ok(x,'Unexpected '+op);return {ok:x.status===undefined||x.status===200,status:x.status||200,json:async()=>x.body}}});
 return {calls,window,auth:window.__authTest};
}
const auth={body:{idToken:'fixture-token',refreshToken:'fixture-refresh',localId:'fixture-user',expiresIn:3600,email:'test@example.invalid'}};
test('Firebase signup remains created when verification email fails; no unverified session is enabled',async()=>{
 const h=harness([auth,{body:{users:[{emailVerified:false}]}},{status:400,body:{error:{message:'TOO_MANY_ATTEMPTS_TRY_LATER'}}}]);
 assert.equal(await h.auth.login('test@example.invalid','password','',true),false);
 assert.deepEqual(h.calls,['signUp','lookup','sendOobCode']);
 assert.equal(h.auth.mode(),'signin');assert.equal(h.window.PetaliWallet.isAuthenticated(),false);
 assert.match(h.auth.verificationMessage(),/TOO_MANY_ATTEMPTS_TRY_LATER/);
});
test('existing account errors do not display insufficient credits',async()=>{
 const h=harness([{status:400,body:{error:{message:'EMAIL_EXISTS'}}}]);
 await assert.rejects(h.auth.login('test@example.invalid','password','',true),e=>{assert.match(h.auth.errorText(e),/EMAIL_EXISTS/);assert.doesNotMatch(h.auth.errorText(e),/crediti insufficienti/);return true});
 assert.equal(h.window.PetaliWallet.isAuthenticated(),false);
});
test('verified Firebase login opens the separate Sandbox wallet',async()=>{
 const h=harness([auth,{body:{users:[{emailVerified:true}]}},{body:{balance:110,code:'PET-1234567890ABCDEF',streak:1,unlocks:[],wallet_environment:'Sandbox'}}]);
 assert.equal(await h.auth.login('test@example.invalid','password','',false),true);
 assert.deepEqual(h.calls,['signInWithPassword','lookup','petali_checkin']);
 assert.equal(h.window.PetaliWallet.snapshot().balance,110);
});

const wallet={body:{balance:110,code:'PET-1234567890ABCDEF',streak:1,unlocks:[],wallet_environment:'Sandbox'}};
function authAt(age){return {body:{...auth.body,idToken:'test.'+Buffer.from(JSON.stringify({auth_time:Math.floor(Date.now()/1000)-age})).toString('base64url')+'.test'}}}
const verifiedLookup={body:{users:[{localId:'fixture-user',email:'test@example.invalid',emailVerified:true}]}};
test('fresh authenticated account can request deletion without redundant credential entry; server still authorizes',async()=>{
 const h=harness([authAt(30),verifiedLookup,wallet,{body:{ok:true}}]);
 await h.auth.login('test@example.invalid','password','',false);
 assert.equal(h.auth.recentlyAuthenticated(),true);
 await h.window.PetaliWallet.deleteAccount('');
 assert.deepEqual(h.calls,['signInWithPassword','lookup','petali_checkin','petali_delete_account']);
 assert.equal(h.window.PetaliWallet.isAuthenticated(),false);
});
test('stale session cannot delete without password; reauthentication checks authoritative identity',async()=>{
 const h=harness([authAt(600),verifiedLookup,wallet,verifiedLookup,authAt(0),{body:{ok:true}}]);
 await h.auth.login('test@example.invalid','password','',false);
 assert.equal(h.auth.recentlyAuthenticated(),false);
 await assert.rejects(h.window.PetaliWallet.deleteAccount(''),e=>e.code==='RECENT_LOGIN_REQUIRED');
 await h.window.PetaliWallet.deleteAccount('password');
 assert.deepEqual(h.calls,['signInWithPassword','lookup','petali_checkin','lookup','signInWithPassword','petali_delete_account']);
 assert.equal(h.window.PetaliWallet.isAuthenticated(),false);
});
test('failed or mismatched reauthentication does not request deletion',async()=>{
 const h=harness([authAt(600),verifiedLookup,wallet,verifiedLookup,{body:{...authAt(0).body,localId:'different-user'}}]);
 await h.auth.login('test@example.invalid','password','',false);
 await assert.rejects(h.window.PetaliWallet.deleteAccount('password'),e=>e.code==='AUTH_REQUIRED');
 assert.equal(h.calls.includes('petali_delete_account'),false);
 assert.equal(h.window.PetaliWallet.isAuthenticated(),true);
});
test('recent session deletion preserves server rejection and wallet session',async()=>{
 const h=harness([authAt(30),verifiedLookup,wallet,{status:401,body:{code:'RECENT_LOGIN_REQUIRED'}}]);
 await h.auth.login('test@example.invalid','password','',false);
 await assert.rejects(h.window.PetaliWallet.deleteAccount(''),e=>e.code==='RECENT_LOGIN_REQUIRED'&&e.deleteReauth===true);
 assert.equal(h.window.PetaliWallet.isAuthenticated(),true);
});
test('all wallet languages distinguish invalid data and insufficient credits',()=>{
 const w={};vm.runInNewContext(fs.readFileSync(path.join(root,'gioco/wallet-i18n.js'),'utf8'),{window:w});
 assert.equal(Object.keys(w.PetaliWalletLabels).length,16);
 for(const l of Object.values(w.PetaliWalletLabels)){assert.notEqual(l.invalid,l.insufficient);assert.ok(l.insufficient&&l.deleteWarning&&l.deletionPending)}
 assert.equal(w.PetaliWalletLabels.it.invalid,'Dati non validi.');
});
