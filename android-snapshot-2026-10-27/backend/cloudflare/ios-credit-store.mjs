// iOS consumables: independent from existing RevenueCat lifetime products.
const BUNDLE='com.aivevia.petali';
const RESERVED=new Set([BUNDLE+'.fiori2d',BUNDLE+'.fiori3d']);
const idPattern=/^[0-9]{1,32}$/;
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enc=new TextEncoder();
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
export class CreditStoreError extends Error{constructor(status,code){super(code);this.status=status;}}
const fail=(status,code)=>{throw new CreditStoreError(status,code)};
export function configuredProducts(env){
  let items;try{items=JSON.parse(env.APPLE_CREDIT_PRODUCTS_JSON||'[]')}catch{return []}
  if(!Array.isArray(items)||items.length<1||items.length>12)return [];
  const seen=new Set();
  for(const p of items){if(!p||typeof p.id!=='string'||!/^com\.aivevia\.petali\.[A-Za-z0-9_.-]+$/.test(p.id)||RESERVED.has(p.id)||seen.has(p.id)||!Number.isSafeInteger(p.credits)||p.credits<1||p.credits>100000)return [];seen.add(p.id)}
  return items.map(({id,credits})=>({id,credits}));
}
function config(env){
  const products=configuredProducts(env),environment=env.APPLE_IAP_ENVIRONMENT;
  // Sandbox must be a separate staging wallet database. Never credit sandbox purchases to production.
  if(!products.length||!['Production','Sandbox'].includes(environment)||!env.APPLE_IAP_KEY_ID||!env.APPLE_IAP_ISSUER_ID||!env.APPLE_IAP_PRIVATE_KEY||typeof env.APPLE_CREDIT_ACCOUNT_SECRET!=='string'||env.APPLE_CREDIT_ACCOUNT_SECRET.length<32||(environment==='Sandbox'&&env.APPLE_IAP_ISOLATED_SANDBOX!=='true'))fail(503,'CREDIT_STORE_UNAVAILABLE');
  return {products,environment};
}
export async function accountToken(env,uid){
  const k=await crypto.subtle.importKey('raw',enc.encode(env.APPLE_CREDIT_ACCOUNT_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const a=new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode('petali-ios-credit:'+uid))).slice(0,16);
  a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;
  const h=Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');
  return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}
async function appleJWT(env){
  const pem=env.APPLE_IAP_PRIVATE_KEY.replace(/\\n/g,'\n').replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'');
  const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const now=Math.floor(Date.now()/1000),head=b64(enc.encode(JSON.stringify({alg:'ES256',kid:env.APPLE_IAP_KEY_ID,typ:'JWT'}))),payload=b64(enc.encode(JSON.stringify({iss:env.APPLE_IAP_ISSUER_ID,iat:now,exp:now+300,aud:'appstoreconnect-v1',bid:BUNDLE})));
  const input=head+'.'+payload,sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,enc.encode(input));
  return input+'.'+b64(sig);
}
export function validateTransaction(tx,id,token,cfg){
  if(!tx||String(tx.transactionId)!==id||tx.bundleId!==BUNDLE||tx.environment!==cfg.environment||tx.type!=='Consumable'||tx.revocationDate!=null||typeof tx.appAccountToken!=='string'||!uuidPattern.test(tx.appAccountToken)||tx.appAccountToken.toLowerCase()!==token.toLowerCase())fail(400,'INVALID_APPLE_TRANSACTION');
  const p=cfg.products.find(x=>x.id===tx.productId),qty=tx.quantity??1;
  if(!p||!Number.isSafeInteger(qty)||qty<1||qty>10||!Number.isSafeInteger(p.credits*qty))fail(400,'INVALID_APPLE_PRODUCT');
  return {productId:p.id,credits:p.credits*qty};
}
// Apple supports both the current and previous StoreKit API hostnames.
// Retry only an authenticated read on a fixed, same-environment Apple host.
export async function fetchAppleTransaction(environment,id,jwt,request=fetch){
  const prefix=environment==='Production'?'api.storekit':environment==='Sandbox'?'api.storekit-sandbox':null;
  if(!prefix)fail(503,'CREDIT_STORE_UNAVAILABLE');
  const hosts=[prefix+'.apple.com',prefix+'.itunes.apple.com'];
  for(let i=0;i<hosts.length;i++){
    const host=hosts[i];
    let response;
    try{
      response=await request('https://'+host+'/inApps/v1/transactions/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+jwt,Accept:'application/json'},redirect:'manual'});
    }catch(e){
      console.warn('PETALI_IAP_VERIFY',JSON.stringify({environment,host,stage:'apple_network',kind:e?.name==='TypeError'?'TypeError':'Other'}));
      if(i+1<hosts.length)continue;
      fail(503,'APPLE_VERIFICATION_UNAVAILABLE');
    }
    const status=response.status;
    if((status>=300&&status<400||status>=500)&&i+1<hosts.length){
      console.warn('PETALI_IAP_VERIFY',JSON.stringify({environment,host,stage:'apple_fallback',status}));
      continue;
    }
    if(!response.ok){
      const detail=await response.json().catch(()=>({}));
      console.warn('PETALI_IAP_VERIFY',JSON.stringify({environment,host,stage:'apple_response',status,errorCode:Number.isSafeInteger(detail.errorCode)?detail.errorCode:null}));
      fail(status===404?400:503,status===404?'INVALID_APPLE_TRANSACTION':'APPLE_VERIFICATION_UNAVAILABLE');
    }
    console.info('PETALI_IAP_VERIFY',JSON.stringify({environment,host,stage:'apple_response',status}));
    return response;
  }
  fail(503,'APPLE_VERIFICATION_UNAVAILABLE');
}
async function readApple(env,cfg,id){
  const jwt=await appleJWT(env);
  const r=await fetchAppleTransaction(cfg.environment,id,jwt);
  const data=await r.json();const parts=String(data.signedTransactionInfo||'').split('.');
  // The payload is obtained exclusively from Apple's authenticated HTTPS API, never from the client.
  if(parts.length!==3)fail(503,'APPLE_VERIFICATION_UNAVAILABLE');
  try{return JSON.parse(new TextDecoder().decode(decode(parts[1])))}catch{fail(503,'APPLE_VERIFICATION_UNAVAILABLE')}
}
async function requireLedger(db,environment){
  const v=await db.prepare("SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='ios_credit_purchases') AS t,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name='ios_credit_purchase_apply') AS tr").first();
  if(v?.t!==1||v?.tr!==1)fail(503,'CREDIT_STORE_UNAVAILABLE');
  const marker=await db.prepare('SELECT environment FROM ios_credit_store_environment WHERE singleton=1').first();
  if(marker?.environment!==environment)fail(503,'CREDIT_STORE_UNAVAILABLE');
}
export async function creditCatalog(env,user,wallet){
  const cfg=config(env);await requireLedger(env.DB,cfg.environment);
  if(!wallet?.code)fail(401,'AUTH_REQUIRED');
  // Check signing credentials before presenting a purchasable catalog.
  try{await appleJWT(env)}catch{fail(503,'CREDIT_STORE_UNAVAILABLE')}
  return {products:cfg.products,accountToken:await accountToken(env,user.localId),wallet_environment:cfg.environment};
}
export async function redeemAppleCredits(env,user,wallet,transactionId){
  const cfg=config(env);await requireLedger(env.DB,cfg.environment);
  if(typeof transactionId!=='string'||!idPattern.test(transactionId)||!wallet?.code)fail(400,'INVALID_APPLE_TRANSACTION');
  const db=env.DB;
  const previous=await db.prepare("SELECT wallet_code,product_id,credits FROM ios_credit_purchases WHERE environment=? AND transaction_id=?").bind(cfg.environment,transactionId).first();
  if(previous){
    if(previous.wallet_code!==wallet.code)fail(409,'APPLE_TRANSACTION_CONFLICT');
    return {ok:true,transactionId,credits:previous.credits};
  }
  const token=await accountToken(env,user.localId);
  const purchase=validateTransaction(await readApple(env,cfg,transactionId),transactionId,token,cfg);
  const [, prior]=await db.batch([
    db.prepare("INSERT INTO ios_credit_purchases(environment,transaction_id,wallet_code,product_id,credits) SELECT ?,?,?,?,? FROM wallets WHERE user_id=? AND personal_code=? ON CONFLICT(environment,transaction_id) DO NOTHING").bind(cfg.environment,transactionId,wallet.code,purchase.productId,purchase.credits,user.localId,wallet.code),
    db.prepare("SELECT wallet_code,product_id,credits FROM ios_credit_purchases WHERE environment=? AND transaction_id=?").bind(cfg.environment,transactionId)
  ]);
  const saved=prior.results?.[0];
  if(!saved||saved.wallet_code!==wallet.code||saved.product_id!==purchase.productId)fail(409,'APPLE_TRANSACTION_CONFLICT');
  return {ok:true,transactionId,credits:saved.credits};
}

// TestFlight wallets are isolated from real balances. A client-selected test
// environment is only a routing hint; Apple's transaction is independently verified.
export async function selectWalletEnvironment(env,body){
  const requested=body.p_wallet_environment??'Production';
  if(requested==='Production')return env;
  if(requested!=='Sandbox')fail(400,'INVALID_WALLET_ENVIRONMENT');
  if(!env.DB_SANDBOX||env.DB_SANDBOX===env.DB)fail(503,'CREDIT_SANDBOX_UNAVAILABLE');
  const marker=await env.DB_SANDBOX.prepare('SELECT environment FROM ios_credit_store_environment WHERE singleton=1').first();
  if(marker?.environment!=='Sandbox')fail(503,'CREDIT_SANDBOX_UNAVAILABLE');
  return {...env,DB:env.DB_SANDBOX,APPLE_IAP_ENVIRONMENT:'Sandbox',APPLE_IAP_ISOLATED_SANDBOX:'true'};
}
