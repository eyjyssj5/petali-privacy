const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const mod=import('../backend/cloudflare/google-credit-store.mjs');
const account='a'.repeat(64),product='credits100';
const valid=()=>({obfuscatedExternalAccountId:account,purchaseStateContext:{purchaseState:'PURCHASED'},purchaseCompletionTime:'2026-12-07T12:00:00Z',productLineItem:[{productId:product,productOfferDetails:{purchaseOptionId:'acquisto',quantity:1,refundableQuantity:1,consumptionState:'CONSUMPTION_STATE_YET_TO_BE_CONSUMED'}}]});
test('Google verified purchase maps exact SKU and quantity',async()=>{const {validateGooglePurchase:v}=await mod;assert.deepEqual(v(valid(),product,account),{credits:100,test:false,consumed:false});const x=valid();x.productLineItem[0].productOfferDetails.quantity=3;x.productLineItem[0].productOfferDetails.refundableQuantity=3;assert.equal(v(x,product,account).credits,300)});
test('Google test context never classified as production',async()=>{const {validateGooglePurchase:v}=await mod;const x=valid();x.testPurchaseContext={fopType:'TEST'};assert.equal(v(x,product,account).test,true)});
test('Google rejects wrong account, wrong SKU, other options, mixed line items, pending and refunded purchases',async()=>{const {validateGooglePurchase:v}=await mod;for(const mutate of [x=>x.obfuscatedExternalAccountId='b'.repeat(64),x=>x.productLineItem[0].productId='credits300',x=>x.productLineItem[0].productOfferDetails.purchaseOptionId='other',x=>x.productLineItem.push(x.productLineItem[0]),x=>x.purchaseStateContext.purchaseState='PENDING',x=>x.purchaseStateContext.purchaseState='CANCELLED',x=>x.productLineItem[0].productOfferDetails.refundableQuantity=0,x=>x.productLineItem[0].productOfferDetails.quantity=0]){const x=valid();mutate(x);assert.throws(()=>v(x,product,account))}});
test('Google already consumed token cannot create a new credit grant',async()=>{const {validateGooglePurchase:v}=await mod;const x=valid();x.productLineItem[0].productOfferDetails.consumptionState='CONSUMPTION_STATE_CONSUMED';assert.throws(()=>v(x,product,account));assert.equal(v(x,product,account,true).consumed,true)});
test('Google credit ledger grants real credits once and isolates test credits',()=>{const {execFileSync}=require('node:child_process');execFileSync('python3',['-c',[
'import sqlite3,sys,pathlib',
'db=sqlite3.connect(":memory:")',
"db.executescript(\"CREATE TABLE wallets(user_id TEXT PRIMARY KEY, personal_code TEXT UNIQUE, balance INTEGER); CREATE TABLE ios_credit_store_environment(singleton INTEGER PRIMARY KEY, environment TEXT); INSERT INTO ios_credit_store_environment VALUES(1,'Production'); INSERT INTO wallets VALUES('u','code',10);\")",
'db.executescript(pathlib.Path(sys.argv[1]).read_text())',
"sql='INSERT INTO android_credit_purchases(token_hash,wallet_code,product_id,credits,environment) VALUES(?,?,?,?,?) ON CONFLICT(token_hash) DO NOTHING'",
"db.execute(sql,('a'*64,'code','credits100',100,'Production'))",
"db.execute(sql,('a'*64,'code','credits100',100,'Production'))",
"db.execute(sql,('b'*64,'code','credits300',300,'Test'))",
"assert db.execute('SELECT balance FROM wallets').fetchone()[0]==110",
"assert db.execute(\"SELECT SUM(credits) FROM android_credit_purchases WHERE environment='Test'\").fetchone()[0]==300",
"db.execute(\"UPDATE ios_credit_store_environment SET environment='Sandbox'\")",
"try: db.execute(sql,('c'*64,'code','credits100',100,'Production')); raise AssertionError('sandbox accepted')",
"except sqlite3.IntegrityError: pass",
"assert db.execute('SELECT balance FROM wallets').fetchone()[0]==110"
].join('\n'),path.join(__dirname,'../backend/cloudflare/android-credit-ledger.sql')])});

test('Google readiness verifies authenticated read permission without exposing purchase details',async()=>{const {verifyPlayAccess:v,googleCreditStatus:s}=await mod;let count=0;assert.equal(await v('mock-access',async(url,options)=>{count++;assert.match(url,/\/purchases\/voidedpurchases\?maxResults=1&fields=pageInfo$/);assert.equal(options.headers.Authorization,'Bearer mock-access');return new Response('{}',{status:200})}),true);assert.equal(await v('mock-access',async()=>new Response('{}',{status:403})),false);assert.equal(await v('mock-access',async()=>{throw Error('network')}),false);assert.equal(await s({}),false);assert.equal(count,1)});
