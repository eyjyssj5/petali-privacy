import { CreditStoreError, creditCatalog, redeemAppleCredits, selectWalletEnvironment } from './ios-credit-store.mjs';
import { GoogleCreditError, googleCreditStatus, googleReadinessCode, googleCreditCatalog, redeemGoogleCredits } from './google-credit-store.mjs';
const PROJECT = 'petali-fiori';
const CODE = /^PET-[0-9A-F]{16}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FLOWERS = new Set('rosa-rossa rosa-gialla girasole tulipano-rosso orchidea lavanda papavero iris garofano-rosso viola ortensia peonia dalia ciliegio ibisco'.split(' '));
const PREVIEW_HASHES=new Set(['ddc1c728b6cbb10b5bbaa96c2674ae7974b04c79850a6745e4fe20c738fd93c4','a58c6cb965bcd2c667ea8ed4f8635d8e0b3d1ca7edadf93111d1592167299895']);
const RELEASES=Object.freeze({'magnolia':'2027-01-28','fiore-di-loto':'2027-02-28','narciso':'2027-05-01'});
async function canPreview(user){if(user.emailVerified!==true||typeof user.email!=='string')return false;const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(user.email.trim().toLowerCase()))),v=>v.toString(16).padStart(2,'0')).join('');return PREVIEW_HASHES.has(hash)}
const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type','Cache-Control':'no-store'};
const json = (body,status=200) => Response.json(body,{status,headers});
class Failure extends Error {constructor(status,code){super(code);this.status=status;}}
const fail=(s,c)=>{throw new Failure(s,c)};
const q=(db,sql,...params)=>db.prepare(sql).bind(...params);
const first=r=>r.results?.[0];
const normalize=v=>typeof v==='string'?v.trim().toUpperCase():'';
const makeCode=()=> 'PET-'+Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
async function schema(db){return db.prepare("SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('wallets','referrals','transfers','unlocks')) AS tables,(SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('petali_transfer_apply_v1','petali_unlock_insert_v1','petali_unlock_update_v1')) AS triggers,(SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='account_deletions') AS deletionTable").first();}
async function actor(request,env){
  const token=request.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if(!token||token.length>8192)fail(401,'AUTH_REQUIRED');
  // Read only the audience/issuer hints; authentication itself is performed by Google.
  let claim;try{const p=token.split('.')[1];claim=JSON.parse(atob(p.replace(/-/g,'+').replace(/_/g,'/')))}catch{fail(401,'AUTH_REQUIRED')}
  if(claim.aud!==PROJECT||claim.iss!=='https://securetoken.google.com/'+PROJECT||typeof claim.sub!=='string'||!Number.isFinite(claim.exp)||claim.exp<=Date.now()/1000)fail(401,'AUTH_REQUIRED');
  const r=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(env.FIREBASE_API_KEY),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})});
  if(r.status===429||r.status>=500)fail(503,'AUTH_UNAVAILABLE');
  if(!r.ok)fail(401,'AUTH_REQUIRED');
  const d=await r.json(),u=d.users?.[0];
  if(!u||u.localId!==claim.sub||u.disabled||!u.email||u.emailVerified!==true)fail(401,'EMAIL_NOT_VERIFIED');
  if(u.validSince && Number(claim.auth_time)<Number(u.validSince))fail(401,'AUTH_REQUIRED');
  return {...u,authTime:claim.auth_time,token};
}
async function summary(db,u){
  const [a,b]=await db.batch([q(db,'SELECT personal_code AS code,balance,streak,last_day,referral_count AS referrals,referral_credits,legendary_streak,legendary_unlocked,legendary_last_day FROM wallets WHERE user_id=?',u),q(db,'SELECT mode,flower_id,expires_at FROM unlocks WHERE user_id=? AND expires_at>?',u,new Date().toISOString())]);
  const w=first(a);if(!w)fail(401,'AUTH_REQUIRED');return {...w,unlocks:b.results||[]};
}
async function deletionKey(uid){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(PROJECT+':'+uid))),x=>x.toString(16).padStart(2,'0')).join('');}
async function checkin(db,user,body){
  const u=user.localId,invite=normalize(body.p_invite)||null,code=makeCode(),key=await deletionKey(u);
  if(invite&&!CODE.test(invite))fail(400,'INVALID_CODE');
  const now=new Date(),today=now.toISOString().slice(0,10),yesterday=new Date(now.getTime()-86400000).toISOString().slice(0,10);
  const created=Number(user.createdAt),recent=Number.isFinite(created)&&created>=now.getTime()-86400000&&created<=now.getTime()+60000?1:0;
  const result=await db.batch([
    q(db,`INSERT INTO wallets(user_id,personal_code,balance,last_day,streak) SELECT ?,?,110,?,1 WHERE NOT EXISTS(SELECT 1 FROM account_deletions WHERE uid_hash=? AND (expires_at IS NULL OR expires_at>unixepoch())) AND (? IS NULL OR (?=1 AND EXISTS(SELECT 1 FROM wallets WHERE personal_code=? AND user_id<>?))) ON CONFLICT(user_id) DO NOTHING`,u,code,today,key,invite,recent,invite,u),
    q(db,`INSERT INTO referrals(invited,inviter,award) SELECT n.user_id,i.user_id,CASE WHEN i.referral_count IN(0,1) THEN 50 WHEN i.referral_count=2 THEN 100 ELSE 0 END FROM wallets n JOIN wallets i ON i.personal_code=? WHERE n.user_id=? AND n.personal_code=? AND i.user_id<>n.user_id`,invite,u,code),
    q(db,`UPDATE wallets SET balance=balance+(SELECT award FROM referrals WHERE invited=?),referral_count=referral_count+1,referral_credits=referral_credits+(SELECT award FROM referrals WHERE invited=?) WHERE user_id=(SELECT inviter FROM referrals WHERE invited=?) AND EXISTS(SELECT 1 FROM wallets WHERE user_id=? AND personal_code=?)`,u,u,u,u,code),
    q(db,`UPDATE wallets SET balance=balance+10+CASE WHEN last_day=? AND streak=9 THEN 100 ELSE 0 END,streak=CASE WHEN last_day=? THEN (streak%10)+1 ELSE 1 END,last_day=? WHERE user_id=? AND last_day<? AND (? IS NULL OR EXISTS(SELECT 1 FROM referrals r JOIN wallets i ON i.user_id=r.inviter WHERE r.invited=? AND i.personal_code=?))`,yesterday,yesterday,today,u,today,invite,u,invite),
    q(db,`UPDATE wallets SET legendary_streak=CASE WHEN legendary_unlocked=1 THEN 100 WHEN legendary_last_day=? THEN MIN(100,legendary_streak+1) ELSE 1 END,legendary_unlocked=CASE WHEN legendary_unlocked=1 OR (legendary_last_day=? AND legendary_streak=99) THEN 1 ELSE 0 END,legendary_last_day=? WHERE user_id=? AND (legendary_last_day IS NULL OR legendary_last_day<?) AND (? IS NULL OR EXISTS(SELECT 1 FROM referrals r JOIN wallets i ON i.user_id=r.inviter WHERE r.invited=? AND i.personal_code=?))`,yesterday,yesterday,today,u,today,invite,u,invite),
    q(db,`SELECT w.user_id,CASE WHEN ? IS NULL OR EXISTS(SELECT 1 FROM referrals r JOIN wallets i ON i.user_id=r.inviter WHERE r.invited=w.user_id AND i.personal_code=?) THEN 1 ELSE 0 END AS valid FROM wallets w WHERE w.user_id=?`,invite,invite,u),
    q(db,'DELETE FROM account_deletions WHERE expires_at IS NOT NULL AND expires_at<=unixepoch()')
  ]);
  const state=first(result[5]);if(!state){const pending=await q(db,"SELECT 1 FROM account_deletions WHERE uid_hash=? AND (expires_at IS NULL OR expires_at>unixepoch())",key).first();if(pending)fail(409,'DELETION_PENDING');}if(!state)fail(400,recent?'INVALID_CODE':'INVITE_TOO_LATE');if(!state.valid)fail(400,'INVITE_TOO_LATE');
  return summary(db,u);
}
async function send(db,u,b){
  const code=normalize(b.p_code),amount=b.p_amount,id=b.p_request_id;
  if(!CODE.test(code)||!Number.isInteger(amount)||amount<1||amount>100000||typeof id!=='string'||!UUID.test(id))fail(400,'INVALID_TRANSFER');
  const [,prior,target,source]=await db.batch([
    q(db,`INSERT INTO transfers(sender,recipient,request_id,amount) SELECT ?,w.user_id,?,? FROM wallets w WHERE w.personal_code=? AND w.user_id<>? AND EXISTS(SELECT 1 FROM wallets WHERE user_id=?) ON CONFLICT(sender,request_id) DO NOTHING`,u,id,amount,code,u,u),
    q(db,'SELECT recipient,amount FROM transfers WHERE sender=? AND request_id=?',u,id),
    q(db,'SELECT user_id FROM wallets WHERE personal_code=?',code),
    q(db,'SELECT user_id FROM wallets WHERE user_id=?',u)
  ]);
  if(!first(source))fail(401,'AUTH_REQUIRED');
  const p=first(prior),t=first(target);if(!t||t.user_id===u)fail(400,'INVALID_RECIPIENT');
  if(!p)fail(400,'INVALID_RECIPIENT');if(p.recipient!==t.user_id||p.amount!==amount)fail(409,'REQUEST_CONFLICT');
  return summary(db,u);
}
async function unlock(db,u,b,preview){
  const mode=b.p_mode,flower=b.p_flower_id==='tulipano'?'tulipano-rosso':b.p_flower_id==='garofano'?'garofano-rosso':b.p_flower_id;
  if(!['2d','3d'].includes(mode)||!(FLOWERS.has(flower)||(Object.hasOwn(RELEASES,flower)&&(preview||new Date().toISOString().slice(0,10)>=RELEASES[flower]))))fail(400,'INVALID_FLOWER');
  const now=new Date(),end=new Date(now.getTime()+86400000).toISOString();
  await q(db,`INSERT INTO unlocks(user_id,mode,flower_id,expires_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM wallets WHERE user_id=?) ON CONFLICT(user_id,mode,flower_id) DO UPDATE SET expires_at=excluded.expires_at WHERE unlocks.expires_at<=?`,u,mode,flower,end,u,now.toISOString()).run();
  return summary(db,u);
}
async function deleteAccount(db,user,env){
  // Require a fresh login before initiating an irreversible action.
  const now=Math.floor(Date.now()/1000);
  if(!Number.isFinite(user.authTime)||user.authTime>now+60||now-user.authTime>300)fail(401,'RECENT_LOGIN_REQUIRED');
  const key=await deletionKey(user.localId);
  // One transaction: prevent recreation and remove only this user's wallet and its dependent records.
  const databases=[db,...(env.DB_SANDBOX&&env.DB_SANDBOX!==db?[env.DB_SANDBOX]:[])];
  for(const db of databases)await db.batch([
    q(db,'DELETE FROM account_deletions WHERE expires_at IS NOT NULL AND expires_at<=unixepoch()'),
    q(db,'INSERT INTO account_deletions(uid_hash,expires_at) VALUES (?,NULL) ON CONFLICT(uid_hash) DO UPDATE SET expires_at=NULL',key),
    q(db,'DELETE FROM wallets WHERE user_id=?',user.localId)
  ]);
  // Firebase and D1 cannot share a transaction. If Firebase fails, the guard stays active and a fresh login permits retry.
  const r=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:delete?key='+encodeURIComponent(env.FIREBASE_API_KEY),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:user.token})});
  if(!r.ok){const d=await r.json().catch(()=>({}));if(d.error?.message!=='USER_NOT_FOUND')fail(r.status===429||r.status>=500?503:409,'DELETION_PENDING');}
  // Keep only a short-lived hashed guard against in-flight requests using a formerly valid token.
  for(const db of databases)await q(db,'UPDATE account_deletions SET expires_at=unixepoch()+7200 WHERE uid_hash=?',key).run();
  return {ok:true};
}
export default {async fetch(request,env){
  try{
    const path=new URL(request.url).pathname;
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
    if(request.method==='GET'&&(path==='/'||path==='/health')){const s=await schema(env.DB),ready=s.tables===4&&s.triggers===3&&s.deletionTable===1&&!!env.FIREBASE_API_KEY;return json({app:'Petali',database:'connected',tables:s.tables,triggers:s.triggers,deletionTable:s.deletionTable,firebaseConfigured:!!env.FIREBASE_API_KEY,ready},ready?200:503)}
    if(request.method==='GET'&&path==='/android-credit-status'){const ready=await googleCreditStatus(env);return json({ready,code:googleReadinessCode()});}
    if(request.method!=='POST'||!['/rest/v1/rpc/petali_android_credit_catalog','/rest/v1/rpc/petali_android_credit_redeem','/rest/v1/rpc/petali_checkin','/rest/v1/rpc/petali_send_credits','/rest/v1/rpc/petali_unlock_flower','/rest/v1/rpc/petali_delete_account','/rest/v1/rpc/petali_ios_credit_catalog','/rest/v1/rpc/petali_ios_credit_redeem'].includes(path))fail(404,'NOT_FOUND');
    const s=await schema(env.DB);if(s.tables!==4||s.triggers!==3||s.deletionTable!==1||!env.FIREBASE_API_KEY)fail(503,'UNAVAILABLE');
    const user=await actor(request,env);let b;try{const raw=await request.text();if(raw.length>4096)fail(413,'INVALID');b=JSON.parse(raw||'{}')}catch(e){if(e instanceof Failure)throw e;fail(400,'INVALID')}
    if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'INVALID');
    if(path.endsWith('/petali_delete_account'))return json(await deleteAccount(env.DB,user,env));
    if(path.endsWith('/petali_android_credit_catalog')||path.endsWith('/petali_android_credit_redeem')){
      if(b.p_wallet_environment!==undefined&&b.p_wallet_environment!=='Production')fail(400,'INVALID_WALLET_ENVIRONMENT');
      const wallet=await summary(env.DB,user.localId);
      if(path.endsWith('/petali_android_credit_catalog'))return json(await googleCreditCatalog(env,user,wallet));
      const result=await redeemGoogleCredits(env,user,wallet,b.product_id,b.purchase_token);
      return json({...result,wallet:{...await summary(env.DB,user.localId),flower_preview:await canPreview(user),wallet_environment:'Production'}});
    }
    env=await selectWalletEnvironment(env,b);
    const selectedSchema=await schema(env.DB);
    if(selectedSchema.tables!==4||selectedSchema.triggers!==3||selectedSchema.deletionTable!==1)fail(503,'UNAVAILABLE');
    const preview=await canPreview(user);
    if(path.endsWith('/petali_ios_credit_catalog'))return json(await creditCatalog(env,user,await summary(env.DB,user.localId)));
    if(path.endsWith('/petali_ios_credit_redeem')){
      let result;
      try{result=await redeemAppleCredits(env,user,await summary(env.DB,user.localId),b.transaction_id)}catch(e){console.warn('PETALI_IAP_REDEEM',JSON.stringify({environment:env.APPLE_IAP_ENVIRONMENT,code:e instanceof CreditStoreError||e instanceof Failure?e.message:'UNEXPECTED_ERROR',status:e instanceof CreditStoreError||e instanceof Failure?e.status:503}));throw e}
      return json({...result,wallet:{...await summary(env.DB,user.localId),flower_preview:preview,wallet_environment:env.APPLE_IAP_ENVIRONMENT||'Production'}});
    }
    const state=path.endsWith('/petali_checkin')?await checkin(env.DB,user,b):path.endsWith('/petali_send_credits')?await send(env.DB,user.localId,b):await unlock(env.DB,user.localId,b,preview);
    return json({...state,flower_preview:preview,wallet_environment:env.APPLE_IAP_ENVIRONMENT||'Production'});
  }catch(e){if(e instanceof Failure||e instanceof CreditStoreError||e instanceof GoogleCreditError)return json({code:e.message,message:e.message},e.status);if(String(e?.message).includes('INSUFFICIENT_CREDITS'))return json({code:'INSUFFICIENT_CREDITS',message:'INSUFFICIENT_CREDITS'},400);return json({code:'UNAVAILABLE',message:'UNAVAILABLE'},503)}
}};
