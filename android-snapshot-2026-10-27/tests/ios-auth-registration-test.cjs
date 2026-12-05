const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
function harness(results){
 const calls=[],storage=new Map();
 const document={documentElement:{lang:'it'},getElementById:()=>null,addEventListener(){}};
 const window={document,PetaliWalletConfig:{url:'https://petali-credits.eyjyssj.workers.dev',key:'AIza'+'a'.repeat(35)},PetaliNative:{platform:'ios',CreditStore:{walletEnvironment:async()=>({environment:'Sandbox'})}},PetaliWalletLabels:{it:{verifyEmail:'Conferma email',authRequired:'Accedi',invalid:'Dati non validi o crediti insufficienti.',unavailable:'Non disponibile'}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},dispatchEvent(){}};
 const code=fs.readFileSync(path.join(root,'gioco/wallet.js'),'utf8').replace('w.PetaliWallet=Object.freeze(', 'w.__authTest={login,errorText,verificationMessage,mode:()=>authMode};w.PetaliWallet=Object.freeze(');
 vm.runInNewContext(code,{window,Event:class{},AbortController,setTimeout,clearTimeout,fetch:async(url)=>{const op=url.includes('accounts:')?url.split('accounts:')[1].split('?')[0]:url.split('/').pop();calls.push(op);const x=results.shift();assert.ok(x,'Unexpected '+op);return {ok:x.status===undefined||x.status===200,status:x.status||200,json:async()=>x.body}}});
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
