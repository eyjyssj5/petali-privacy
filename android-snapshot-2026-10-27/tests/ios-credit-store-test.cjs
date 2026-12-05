const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const root=path.join(__dirname,'..');
const PRODUCT='com.aivevia.petali.test_credits_fixture';
const products=[{id:PRODUCT,credits:100}]; // test fixture, never a production product/price
const token='deadbeef-0000-4000-8000-0123456789ab';
const cfg={products,environment:'Production'};
const tx={transactionId:'1234',bundleId:'com.aivevia.petali',environment:'Production',type:'Consumable',appAccountToken:token,productId:PRODUCT,quantity:1};
const server=()=>import('../backend/cloudflare/ios-credit-store.mjs');
test('credit catalog excludes existing lifetime products and rejects invalid definitions',async()=>{
 const {configuredProducts}=await server();
 const read=items=>configuredProducts({APPLE_CREDIT_PRODUCTS_JSON:JSON.stringify(items)});
 assert.deepEqual(read(products),products);
 for(const items of [[],[{id:'com.aivevia.petali.fiori2d',credits:100}],[{id:'com.aivevia.petali.fiori3d',credits:100}],[{id:PRODUCT,credits:0}],[{id:PRODUCT,credits:1.2}],[{id:'other.app.credits',credits:100}],products.concat(products)])assert.deepEqual(read(items),[]);
});
test('Apple transactions bind to the account, bundle, environment, quantity and consumable product',async()=>{
 const {validateTransaction}=await server();
 assert.deepEqual(validateTransaction(tx,'1234',token,cfg),{productId:PRODUCT,credits:100});
 for(const change of [{appAccountToken:'12345678-0000-4000-8000-0123456789ab'},{environment:'Sandbox'},{bundleId:'other.app'},{type:'Non-Consumable'},{productId:'com.aivevia.petali.fiori2d'},{revocationDate:1},{quantity:0},{quantity:999},{transactionId:'999'}])assert.throws(()=>validateTransaction({...tx,...change},'1234',token,cfg));
 assert.equal(validateTransaction({...tx,quantity:2},'1234',token,cfg).credits,200);
});
test('server account token is stable, secret-bound and different for each wallet',async()=>{
 const {accountToken}=await server(),env={APPLE_CREDIT_ACCOUNT_SECRET:'a'.repeat(48)};
 const a=await accountToken(env,'firebase-uid-a'),b=await accountToken(env,'firebase-uid-b');
 assert.match(a,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 assert.equal(a,await accountToken(env,'firebase-uid-a'));assert.notEqual(a,b);assert.notEqual(a,await accountToken({APPLE_CREDIT_ACCOUNT_SECRET:'b'.repeat(48)},'firebase-uid-a'));
});
test('SQLite credit ledger applies each transaction once and rejects cross-environment and missing wallets',()=>{
 cp.execFileSync('python3',['-c',`import sqlite3,sys
db=sqlite3.connect(':memory:')
db.executescript("CREATE TABLE wallets(user_id TEXT PRIMARY KEY, personal_code TEXT UNIQUE, balance INTEGER); INSERT INTO wallets VALUES('u1','code1',10),('u2','code2',5);")
db.executescript(open(sys.argv[1]).read())
sql="INSERT INTO ios_credit_purchases(environment,transaction_id,wallet_code,product_id,credits) VALUES(?,?,?,?,?) ON CONFLICT(environment,transaction_id) DO NOTHING"
def rejected(values):
 try: db.execute(sql,values)
 except sqlite3.IntegrityError: return
 raise AssertionError('unexpected credit')
rejected(('Production','before','code1','fixture',100))
db.execute("INSERT INTO ios_credit_store_environment VALUES(1,'Production')")
db.execute(sql,('Production','t1','code1','fixture',100))
db.execute(sql,('Production','t1','code1','fixture',100))
db.execute(sql,('Production','t1','code2','fixture',100))
rejected(('Sandbox','t1','code1','fixture',100))
rejected(('Production','t2','missing','fixture',100))
assert db.execute('SELECT balance FROM wallets ORDER BY user_id').fetchall()==[(110,),(5,)]
assert db.execute('SELECT COUNT(*) FROM ios_credit_purchases').fetchone()==(1,)
`,path.join(root,'backend/cloudflare/ios-credit-store.sql')]);
});
test('iOS installer is idempotent and preserves the generated app delegate',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'petali-ios-plugin-'));
 try{
  fs.mkdirSync(path.join(tmp,'native/ios'),{recursive:true});fs.mkdirSync(path.join(tmp,'ios/App/App/Base.lproj'),{recursive:true});
  for(const f of ['native/ios/PetaliCreditStore.swift','native/install-ios-credit-store.py'])fs.copyFileSync(path.join(root,f),path.join(tmp,f));
  const delegate=path.join(tmp,'ios/App/App/AppDelegate.swift'),story=path.join(tmp,'ios/App/App/Base.lproj/Main.storyboard');
  fs.writeFileSync(delegate,'import UIKit\n// existing delegate\n');fs.writeFileSync(story,'<document><viewController customClass="CAPBridgeViewController" customModule="Capacitor" id="x"/></document>'.replace('/>','> </viewController>'));
  const config=path.join(tmp,'ios/App/App/capacitor.config.json');
  fs.writeFileSync(config,JSON.stringify({appId:'com.aivevia.petali',packageClassList:['HapticsPlugin']}));
  for(let i=0;i<2;i++)cp.execFileSync('python3',[path.join(tmp,'native/install-ios-credit-store.py')]);
  assert.deepEqual(JSON.parse(fs.readFileSync(config,'utf8')).packageClassList,['HapticsPlugin','PetaliCreditStorePlugin']);
  const s=fs.readFileSync(delegate,'utf8'),x=fs.readFileSync(story,'utf8');
  assert.equal(s.split('class PetaliCreditStorePlugin:').length-1,1);assert.ok(s.includes('// existing delegate'));
  assert.ok(x.includes('customClass="PetaliCreditViewController"'));assert.ok(x.includes('customModule="App"'));
  cp.execFileSync('python3',['-c','import sys,xml.etree.ElementTree as ET; v=ET.parse(sys.argv[1]).find(".//viewController"); assert v.get("customClass")=="PetaliCreditViewController"; assert v.get("customModule")=="App"; assert v.get("customModuleProvider")=="target"',story]);
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});
test('credit shop JavaScript and backend syntax',()=>{
 for(const f of ['gioco/wallet.js','native/bridge.js','backend/cloudflare/ios-credit-store.mjs','backend/cloudflare/worker-legendary.mjs'])cp.execFileSync(process.execPath,['--check',path.join(root,f)]);
 const wallet=fs.readFileSync(path.join(root,'gioco/wallet.js'),'utf8');
 assert.ok(wallet.includes('Compra crediti'));assert.ok(wallet.includes("native==='ios'"));assert.ok(wallet.indexOf("accept(result.wallet)")<wallet.indexOf("creditNative().finish"));
});

test('Sandbox routing never uses the production wallet or accepts the wrong database marker',async()=>{
 const {selectWalletEnvironment,accountToken,validateTransaction}=await server();
 const db=marker=>({prepare(){return {first:async()=>({environment:marker})}}});
 const production=db('Production'),sandbox=db('Sandbox'),env={DB:production,DB_SANDBOX:sandbox,APPLE_IAP_ENVIRONMENT:'Production',APPLE_CREDIT_ACCOUNT_SECRET:'a'.repeat(48)};
 assert.equal(await selectWalletEnvironment(env,{}),env);
 assert.equal(await selectWalletEnvironment(env,{p_wallet_environment:'Production'}),env);
 const selected=await selectWalletEnvironment(env,{p_wallet_environment:'Sandbox'});
 assert.equal(selected.DB,sandbox);assert.equal(selected.APPLE_IAP_ENVIRONMENT,'Sandbox');assert.equal(env.DB,production);assert.equal(env.APPLE_IAP_ENVIRONMENT,'Production');
 assert.equal(await accountToken(selected,'same-user'),await accountToken(env,'same-user'));
 await assert.rejects(selectWalletEnvironment({...env,DB_SANDBOX:production},{p_wallet_environment:'Sandbox'}));
 await assert.rejects(selectWalletEnvironment({...env,DB_SANDBOX:db('Production')},{p_wallet_environment:'Sandbox'}));
 await assert.rejects(selectWalletEnvironment({...env,DB_SANDBOX:null},{p_wallet_environment:'Sandbox'}));
 await assert.rejects(selectWalletEnvironment(env,{p_wallet_environment:'invalid'}));
 assert.deepEqual(validateTransaction({...tx,environment:'Sandbox'},'1234',token,{...cfg,environment:'Sandbox'}),{productId:PRODUCT,credits:100});
 assert.throws(()=>validateTransaction(tx,'1234',token,{...cfg,environment:'Sandbox'}));
});

test('StoreKit read fallback stays on fixed same-environment Apple hosts and rejects authentication errors',async()=>{
 const {fetchAppleTransaction}=await server();
 for(const environment of ['Sandbox','Production']){
  const urls=[],prefix=environment==='Sandbox'?'api.storekit-sandbox':'api.storekit';
  const response=await fetchAppleTransaction(environment,'1234','fixture',async(url,options)=>{
   urls.push(url);assert.equal(options.redirect,'manual');assert.equal(options.headers.Authorization,'Bearer fixture');
   if(urls.length===1)throw new TypeError('network fixture');
   return new Response('{}',{status:200});
  });
  assert.equal(response.status,200);assert.deepEqual(urls,['https://'+prefix+'.apple.com/inApps/v1/transactions/1234','https://'+prefix+'.itunes.apple.com/inApps/v1/transactions/1234']);
 }
 let count=0;await assert.rejects(fetchAppleTransaction('Sandbox','1234','fixture',async()=>{count++;return new Response('{}',{status:401})}));assert.equal(count,1);
 let n=0;await fetchAppleTransaction('Sandbox','1234','fixture',async()=>++n===1?new Response(null,{status:307,headers:{Location:'https://untrusted.invalid/'}}):new Response('{}',{status:200}));assert.equal(n,2);
});
