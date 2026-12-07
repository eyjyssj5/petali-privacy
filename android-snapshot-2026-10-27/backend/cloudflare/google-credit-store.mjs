// Android consumables. Verification and consumption are server-only.
const PACKAGE='com.aivevia.petali';
const API='https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'+PACKAGE+'/purchases/';
const OAUTH='https://oauth2.googleapis.com/token';
const PRODUCTS=Object.freeze({credits100:100,credits300:300,credits1000:1000});
const enc=new TextEncoder();
const hex=a=>Array.from(new Uint8Array(a),v=>v.toString(16).padStart(2,'0')).join('');
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export class GoogleCreditError extends Error{constructor(status,code){super(code);this.status=status}}
const fail=(s,c)=>{throw new GoogleCreditError(s,c)};
const unavailable=()=>fail(503,'CREDIT_STORE_UNAVAILABLE');
function credentials(env){
 if(env.GOOGLE_PLAY_CREDIT_ENABLED!=='true'||typeof env.GOOGLE_PLAY_ACCOUNT_SECRET!=='string'||env.GOOGLE_PLAY_ACCOUNT_SECRET.length<32)return null;
 try{const c=JSON.parse(env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON||'{}');
 if(c.type!=='service_account'||typeof c.client_email!=='string'||!c.client_email.endsWith('.iam.gserviceaccount.com')||typeof c.private_key!=='string'||!c.private_key.includes('-----BEGIN PRIVATE KEY-----')||c.token_uri!==OAUTH)return null;
 return c}catch{return null}
}
export async function googleCreditReady(env){
 if(!credentials(env)||!env.DB)return false;
 try{const s=await env.DB.prepare("SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='android_credit_purchases') AS t,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name='android_credit_purchase_apply') AS tr,(SELECT environment FROM ios_credit_store_environment WHERE singleton=1) AS environment").first();
 return s?.t===1&&s?.tr===1&&s?.environment==='Production'}catch{return false}
}
async function requireReady(env){if(!await googleCreditReady(env))unavailable()}
async function accountToken(env,user,wallet){
 if(!user?.localId||!wallet?.code)fail(401,'AUTH_REQUIRED');
 const key=await crypto.subtle.importKey('raw',enc.encode(env.GOOGLE_PLAY_ACCOUNT_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',key,enc.encode('petali-google-credit:'+user.localId+':'+wallet.code)));
}
let cached=null;
async function oauth(env){
 const c=credentials(env);if(!c)fail(503,'OAUTH_CONFIG');
 if(cached?.email===c.client_email&&cached?.keyId===c.private_key_id&&cached.expires>Date.now()+60000)return cached.token;
 let key;
 try{
  const pem=c.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'');
  key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(pem),ch=>ch.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 }catch{fail(503,'OAUTH_KEY_IMPORT')}
 let jwt;
 try{
  const now=Math.floor(Date.now()/1000);
  const head=b64(enc.encode(JSON.stringify({alg:'RS256',typ:'JWT',kid:c.private_key_id})));
  const payload=b64(enc.encode(JSON.stringify({iss:c.client_email,scope:'https://www.googleapis.com/auth/androidpublisher',aud:OAUTH,iat:now,exp:now+3600})));
  const unsigned=head+'.'+payload;
  jwt=unsigned+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(unsigned)));
 }catch{fail(503,'OAUTH_SIGN')}
 let response;
 try{response=await fetch(OAUTH,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt}).toString(),redirect:'manual',signal:AbortSignal.timeout(10000)})}catch{fail(503,'OAUTH_NETWORK')}
 if(!response.ok)fail(503,'OAUTH_HTTP_'+response.status);
 let d;
 try{d=await response.json()}catch{fail(503,'OAUTH_RESPONSE')}
 const lifetime=Number(d?.expires_in);
 if(typeof d?.access_token!=='string'||!d.access_token||!Number.isFinite(lifetime)||lifetime<=0)fail(503,'OAUTH_TOKEN_RESPONSE');
 cached={email:c.client_email,keyId:c.private_key_id,token:d.access_token,expires:Date.now()+lifetime*1000};return cached.token;
}
// A read-only Play API call validates both OAuth and app-scoped purchase permissions.
export async function verifyPlayAccess(access,request=fetch,report=()=>{}){
 try{
  const r=await request(API+'voidedpurchases?maxResults=1&fields=pageInfo',{headers:{Authorization:'Bearer '+access},redirect:'manual',signal:AbortSignal.timeout(5000)});
  // Do not return or log purchase data.
  if(r.body)await r.body.cancel().catch(()=>{});
  report('PLAY_HTTP_'+r.status);return r.ok===true;
 }catch{report('PLAY_NETWORK');return false}
}
let accessCheck=null;
let readinessCode='NOT_CHECKED';
export const googleReadinessCode=()=>readinessCode;
export async function googleCreditStatus(env){
 if(!credentials(env)){readinessCode='CONFIGURATION_INVALID';return false}
 if(!await googleCreditReady(env)){readinessCode='DATABASE_NOT_READY';return false}
 const c=credentials(env),id=c.client_email+':'+c.private_key_id;
 if(accessCheck?.id===id&&accessCheck.expires>Date.now()){readinessCode=accessCheck.code;return accessCheck.ok}
 let ok=false,code='OAUTH_UNAVAILABLE';
 try{ok=await verifyPlayAccess(await oauth(env),fetch,value=>{code=value})}catch(e){if(/^OAUTH_(?:HTTP_[45][0-9]{2}|CONFIG|KEY_IMPORT|SIGN|NETWORK|RESPONSE|TOKEN_RESPONSE)$/.test(e?.message||''))code=e.message}
 readinessCode=code;
 accessCheck={id,ok,code,expires:Date.now()+(ok?300000:15000)};
 return ok;
}
async function googleGet(access,token){
 let r;try{r=await fetch(API+'productsv2/tokens/'+encodeURIComponent(token),{headers:{Authorization:'Bearer '+access,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(10000)})}catch{fail(503,'GOOGLE_VERIFICATION_UNAVAILABLE')}
 if(!r.ok)fail(r.status===400||r.status===404?400:503,r.status===400||r.status===404?'INVALID_GOOGLE_TRANSACTION':'GOOGLE_VERIFICATION_UNAVAILABLE');
 return r.json();
}
export function validateGooglePurchase(tx,product,account,allowConsumed=false){
 if(!Object.hasOwn(PRODUCTS,product)||tx?.obfuscatedExternalAccountId!==account)fail(400,'INVALID_GOOGLE_TRANSACTION');
 if(tx.purchaseStateContext?.purchaseState==='PENDING')fail(409,'GOOGLE_PAYMENT_PENDING');
 if(tx.purchaseStateContext?.purchaseState!=='PURCHASED'||!tx.purchaseCompletionTime||!Array.isArray(tx.productLineItem)||tx.productLineItem.length!==1)fail(400,'INVALID_GOOGLE_TRANSACTION');
 const item=tx.productLineItem[0],offer=item?.productOfferDetails;
 if(item?.productId!==product||offer?.purchaseOptionId!=='acquisto'||offer.offerId||offer.rentOfferDetails||offer.preorderOfferDetails)fail(400,'INVALID_GOOGLE_PRODUCT');
 const consumed=offer.consumptionState==='CONSUMPTION_STATE_CONSUMED';
 if((!consumed&&offer.consumptionState!=='CONSUMPTION_STATE_YET_TO_BE_CONSUMED')||(consumed&&!allowConsumed))fail(400,'INVALID_GOOGLE_TRANSACTION');
 const qty=offer.quantity;
 if(!Number.isSafeInteger(qty)||qty<1||qty>10||(!allowConsumed&&offer.refundableQuantity!==qty))fail(400,'INVALID_GOOGLE_QUANTITY');
 return {credits:PRODUCTS[product]*qty,test:Object.hasOwn(tx,'testPurchaseContext'),consumed};
}
const findPurchase=(db,hash)=>db.prepare('SELECT wallet_code,product_id,credits,environment,consumed_at FROM android_credit_purchases WHERE token_hash=?').bind(hash).first();
async function testBalance(db,wallet){const r=await db.prepare("SELECT COALESCE(SUM(credits),0) AS balance FROM android_credit_purchases WHERE environment='Test' AND wallet_code=?").bind(wallet.code).first();return r.balance}
export async function googleCreditCatalog(env,user,wallet){
 if(!await googleCreditStatus(env))unavailable();
 return {products:Object.entries(PRODUCTS).map(([id,credits])=>({id,credits})),accountToken:await accountToken(env,user,wallet),wallet_environment:'Production',testBalance:await testBalance(env.DB,wallet)};
}
export async function redeemGoogleCredits(env,user,wallet,product,token){
 await requireReady(env);
 if(!Object.hasOwn(PRODUCTS,product)||typeof token!=='string'||!/^[\x21-\x7e]{1,2048}$/.test(token)||!wallet?.code)fail(400,'INVALID_GOOGLE_TRANSACTION');
 const db=env.DB,hash=hex(await crypto.subtle.digest('SHA-256',enc.encode(token)));
 let saved=await findPurchase(db,hash);
 const same=row=>row&&row.wallet_code===wallet.code&&row.product_id===product;
 if(saved&&!same(saved))fail(409,'GOOGLE_TRANSACTION_CONFLICT');
 if(!saved||!saved.consumed_at){
  const access=await oauth(env),account=await accountToken(env,user,wallet);
  const purchase=validateGooglePurchase(await googleGet(access,token),product,account,!!saved);
  const environment=purchase.test?'Test':'Production';
  if(!saved){
   const [,prior]=await db.batch([
    db.prepare('INSERT INTO android_credit_purchases(token_hash,wallet_code,product_id,credits,environment) SELECT ?,?,?,?,? FROM wallets WHERE user_id=? AND personal_code=? ON CONFLICT(token_hash) DO NOTHING').bind(hash,wallet.code,product,purchase.credits,environment,user.localId,wallet.code),
    db.prepare('SELECT wallet_code,product_id,credits,environment,consumed_at FROM android_credit_purchases WHERE token_hash=?').bind(hash)
   ]);
   saved=prior.results?.[0];
  }
  if(!same(saved)||saved.credits!==purchase.credits||saved.environment!==environment)fail(409,'GOOGLE_TRANSACTION_CONFLICT');
  if(!purchase.consumed&&!saved.consumed_at){
   let r;try{r=await fetch(API+'products/'+encodeURIComponent(product)+'/tokens/'+encodeURIComponent(token)+':consume',{method:'POST',headers:{Authorization:'Bearer '+access},redirect:'manual',signal:AbortSignal.timeout(10000)})}catch{}
   if(!r?.ok){
    const recheck=validateGooglePurchase(await googleGet(access,token),product,account,true);
    if(!recheck.consumed||recheck.test!==purchase.test||recheck.credits!==purchase.credits)fail(503,'GOOGLE_CONSUME_PENDING');
   }
  }
  await db.prepare('UPDATE android_credit_purchases SET consumed_at=COALESCE(consumed_at,unixepoch()) WHERE token_hash=? AND wallet_code=?').bind(hash,wallet.code).run();
 }
 return {ok:true,consumed:true,productId:product,credits:saved.credits,test:saved.environment==='Test',testBalance:await testBalance(db,wallet)};
}
