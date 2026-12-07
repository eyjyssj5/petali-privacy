/* Native-only, separately configured PETALI wallet. No service credentials in the client. */
(function(w){
'use strict';
const cfg=w.PetaliWalletConfig||{},native=w.PetaliNative?.platform;
const enabled=['android','ios'].includes(native)&&cfg.url==='https://petali-credits.eyjyssj.workers.dev'&&/^AIza[A-Za-z0-9_-]{35}$/.test(cfg.key||'');
const doc=w.document, KEY='petali.wallet.firebase.session.v1', PENDING='petali.wallet.pending.v1', INVITE='petali.wallet.firebase.invite.v1';
let session=null,snap=null,refreshing=null,dialog=null,dialogKind='account',pendingLogin=null,busy=false,onDeleted=null,authMode='signin',authEmail='';
 let creditShop=null,creditShopAttempted=false;
let walletMode='Production',walletModePromise=null,androidStoreReady=false,androidStatusPending=null,googleRecoveryPending=null;
const storage={get(k){try{return JSON.parse(w.localStorage.getItem(k)||'null')}catch{return null}},set(k,v){if(v===null)w.localStorage.removeItem(k);else w.localStorage.setItem(k,JSON.stringify(v))}};
if(enabled){const stored=storage.get(KEY);if(stored?.access_token&&stored?.refresh_token)session=stored}
function lang(){return doc.documentElement.lang||'it'}
function t(k,params={}){const d=w.PetaliWalletLabels[lang()]||w.PetaliWalletLabels.en;return d[k].replace(/\{(\w+)\}/g,(_,x)=>String(params[x]??''))}
function notify(){w.dispatchEvent(new Event('petali-wallet-change'));renderMenu()}
function setSession(s){session=s;snap=null;creditShop=null;creditShopAttempted=false;storage.set(KEY,s);if(!s){storage.set(INVITE,null)}notify()}
function normalSession(d){const access=d.idToken||d.id_token,refresh=d.refreshToken||d.refresh_token,uid=d.localId||d.user_id;if(!access||!refresh||!uid)throw new WalletError(401,'AUTH_REQUIRED');return {access_token:access,refresh_token:refresh,expires_at:Math.floor(Date.now()/1000)+Number(d.expiresIn||d.expires_in||3600),user_id:uid,email:d.email||session?.email||''}}
class WalletError extends Error{constructor(status,code){super(code);this.status=status;this.code=code}}
async function jsonFetch(url,body,headers){if(!enabled)throw new WalletError(503,'UNAVAILABLE');const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),native==='android'&&url.includes('petali_android_credit_')?30000:15000);try{const r=await fetch(url,{method:'POST',headers,body,signal:controller.signal});const d=await r.json().catch(()=>({}));if(!r.ok)throw new WalletError(r.status,String(d.error?.message||d.message||d.code||'UNAVAILABLE').slice(0,200));return d}finally{clearTimeout(timer)}}
async function request(path,body,token){const h={'Content-Type':'application/json'};if(token)h.Authorization='Bearer '+token;return jsonFetch(cfg.url+path,JSON.stringify(body||{}),h)}
const firebase=(op,body)=>jsonFetch('https://identitytoolkit.googleapis.com/v1/accounts:'+op+'?key='+encodeURIComponent(cfg.key),JSON.stringify(body),{'Content-Type':'application/json'});
async function refresh(force=false){if(!session)throw new WalletError(401,'AUTH_REQUIRED');if(!force&&session.expires_at>Date.now()/1000+60)return session.access_token;if(!refreshing)refreshing=(async()=>{const old=session;try{const d=await jsonFetch('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(cfg.key),new URLSearchParams({grant_type:'refresh_token',refresh_token:old.refresh_token}).toString(),{'Content-Type':'application/x-www-form-urlencoded'});const ns=normalSession(d);if(session!==old||ns.user_id!==old.user_id)throw new WalletError(401,'AUTH_REQUIRED');session=ns;storage.set(KEY,ns);return ns.access_token}catch(e){if(session===old&&(e.status===400||e.status===401))setSession(null);throw e}finally{refreshing=null}})();return refreshing}
async function resolveWalletMode(){
 if(native!=='ios')return 'Production';
 if(!walletModePromise){walletModePromise=(async()=>{
  const plugin=w.PetaliNative?.CreditStore;
  if(!plugin||typeof plugin.walletEnvironment!=='function')throw new WalletError(503,'CREDIT_ENVIRONMENT_UNKNOWN');
  let timer;
  try{
   const result=await Promise.race([plugin.walletEnvironment(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new WalletError(503,'CREDIT_ENVIRONMENT_UNKNOWN')),15000)})]);
   if(!['Production','Sandbox'].includes(result?.environment))throw new WalletError(503,'CREDIT_ENVIRONMENT_UNKNOWN');
   walletMode=result.environment;return walletMode;
  }finally{clearTimeout(timer)}
 })().catch(e=>{walletModePromise=null;throw e})}
 return walletModePromise;
}
async function rpc(name,body={}){
 const mode=await resolveWalletMode(),payload=mode==='Sandbox'?{...body,p_wallet_environment:mode}:body;
 let token=await refresh();try{return await request('/rest/v1/rpc/'+name,payload,token)}catch(e){if(e.status===401){token=await refresh(true);return request('/rest/v1/rpc/'+name,payload,token)}throw e}
}
function accept(d){if((walletMode==='Sandbox'&&d?.wallet_environment!=='Sandbox')||(d?.wallet_environment&&d.wallet_environment!==walletMode))throw new WalletError(503,'CREDIT_ENVIRONMENT_MISMATCH');if(!d||!Number.isSafeInteger(d.balance)||d.balance<0||!/^PET-[0-9A-F]{16}$/.test(d.code)||!Number.isInteger(d.streak)||!Array.isArray(d.unlocks))throw new WalletError(503,'UNAVAILABLE');snap=d;notify();return d}
async function checkin(invite){const p=invite??storage.get(INVITE);const d=accept(await rpc('petali_checkin',{p_invite:p||null}));storage.set(INVITE,null);if(session)storage.set(inviteKey(session.user_id),null);return d}
const inviteKey=uid=>INVITE+':'+uid;
// Auth errors must never be confused with insufficient wallet credits.
function firebaseErrorCode(e){return String(e?.code||'UNAVAILABLE').match(/^[A-Z][A-Z0-9_]{2,79}/)?.[0]||'UNAVAILABLE'}
async function authCall(stage,op,body){
 try{return await firebase(op,body)}catch(e){const error=new WalletError(e?.status||503,firebaseErrorCode(e));error.authStage=stage;throw error}
}
async function login(email,password,invite,register){
 if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254)throw new WalletError(400,'INVALID_EMAIL');
 if(password.length<6||password.length>4096)throw new WalletError(400,'INVALID_PASSWORD_LENGTH');
 if(invite&&!/^PET-[0-9A-F]{16}$/.test(invite))throw new WalletError(400,'INVALID_CODE');
 const d=await authCall(register?'registration':'signIn',register?'signUp':'signInWithPassword',{email,password,returnSecureToken:true}),ns=normalSession(d);
 if(register&&invite)storage.set(inviteKey(ns.user_id),invite);
 // A successful signUp has already created the account, even if lookup or mail fails.
 if(register){authMode='signin';pendingLogin={email}}
 const data=await authCall('lookup','lookup',{idToken:ns.access_token});
 if(data.users?.[0]?.emailVerified!==true){
  pendingLogin={email};
  try{await authCall('verification','sendOobCode',{requestType:'VERIFY_EMAIL',idToken:ns.access_token})}
  catch(e){pendingLogin.verificationError=firebaseErrorCode(e)}
  return false
 }
 const saved=invite||storage.get(inviteKey(ns.user_id))||null;
 setSession(ns);storage.set(INVITE,saved);pendingLogin=null;await checkin(saved);return true
}
function verificationMessage(){
 if(!pendingLogin?.verificationError)return t('verifyEmail');
 const code=pendingLogin.verificationError;
 const msg=lang()==='it'?'Account creato, ma l’email di verifica non è stata inviata. Non registrarti di nuovo. Accedi per riprovare.':'Account created, but the verification email could not be sent. Sign in to retry.';
 return msg+' ('+code+')';
}
async function resetPassword(email){if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254)throw new WalletError(400,'INVALID');try{await firebase('sendOobCode',{requestType:'PASSWORD_RESET',email})}catch(e){if(e.code!=='EMAIL_NOT_FOUND')throw e}}
const pendingKey=()=>PENDING+':'+(session?.user_id||'none')+(walletMode==='Sandbox'?':sandbox':'');
async function sendCredits(code,amount){
 if(!/^PET-[0-9A-F]{16}$/.test(code)||!Number.isInteger(amount)||amount<1||amount>100000||!snap||snap.code===code)throw new WalletError(400,'INVALID');
 let pending=storage.get(pendingKey());
 if(pending&&pending.user!==session?.user_id)throw new WalletError(409,'PENDING');
 if(pending&&(pending.code!==code||pending.amount!==amount))throw new WalletError(409,'PENDING');
 if(!pending){if(snap.balance<amount)throw new WalletError(400,'INSUFFICIENT_CREDITS');pending={user:session?.user_id,code,amount,id:crypto.randomUUID()};storage.set(pendingKey(),pending)}
 try{const d=accept(await rpc('petali_send_credits',{p_code:code,p_amount:amount,p_request_id:pending.id}));storage.set(pendingKey(),null);return d}catch(e){if(e.status>=400&&e.status<500&&e.status!==401&&e.status!==429)storage.set(pendingKey(),null);throw e}
}
const canon=id=>id==='tulipano'?'tulipano-rosso':id==='garofano'?'garofano-rosso':id;
function isUnlocked(mode,id,now=Date.now()){return !!snap?.unlocks?.some(x=>x.mode===mode&&x.flower_id===canon(id)&&Date.parse(x.expires_at)>now)}
async function unlock(mode,id){try{accept(await rpc('petali_unlock_flower',{p_mode:mode,p_flower_id:canon(id)}));return true}catch(e){if(e.code.includes('INSUFFICIENT_CREDITS'))return false;throw e}}

const creditLabels={
 it:['Compra crediti','Carica pacchetti','Pacchetti non disponibili. Nessun addebito avviato.','Acquisto in attesa di approvazione Apple.','Acquisto in attesa di verifica. Riapri il negozio per recuperare i crediti.','Crediti accreditati.','Riprova'],
 en:['Buy credits','Load packs','Credit packs unavailable. No charge initiated.','Purchase pending Apple approval.','Purchase awaiting verification. Reopen the store to recover credits.','Credits added.','Retry'],
 es:['Comprar créditos','Cargar paquetes','Paquetes no disponibles. No se ha iniciado ningún cargo.','Compra pendiente de aprobación de Apple.','Compra pendiente de verificación. Reabre la tienda para recuperar créditos.','Créditos añadidos.','Reintentar'],
 pt:['Comprar créditos','Carregar pacotes','Pacotes indisponíveis. Nenhuma cobrança iniciada.','Compra a aguardar aprovação da Apple.','Compra a aguardar verificação. Reabre a loja para recuperar os créditos.','Créditos adicionados.','Tentar novamente'],
 fr:['Acheter des crédits','Charger les packs','Packs indisponibles. Aucun débit lancé.','Achat en attente d’approbation Apple.','Achat en attente de vérification. Rouvrez la boutique pour récupérer les crédits.','Crédits ajoutés.','Réessayer'],
 de:['Credits kaufen','Pakete laden','Pakete nicht verfügbar. Keine Abbuchung gestartet.','Kauf wartet auf Apple-Genehmigung.','Kauf wartet auf Prüfung. Shop erneut öffnen, um Credits abzurufen.','Credits gutgeschrieben.','Erneut versuchen'],
 nl:['Credits kopen','Pakketten laden','Pakketten niet beschikbaar. Geen betaling gestart.','Aankoop wacht op Apple-goedkeuring.','Aankoop wacht op verificatie. Open de winkel opnieuw.','Credits toegevoegd.','Opnieuw proberen'],
 pl:['Kup kredyty','Wczytaj pakiety','Pakiety niedostępne. Nie rozpoczęto płatności.','Zakup oczekuje na zatwierdzenie Apple.','Zakup oczekuje na weryfikację. Otwórz ponownie sklep.','Dodano kredyty.','Spróbuj ponownie'],
 ru:['Купить кредиты','Загрузить пакеты','Пакеты недоступны. Оплата не начата.','Покупка ожидает одобрения Apple.','Покупка ожидает проверки. Откройте магазин снова.','Кредиты начислены.','Повторить'],
 tr:['Kredi satın al','Paketleri yükle','Paketler kullanılamıyor. Ödeme başlatılmadı.','Apple onayı bekleniyor.','Satın alma doğrulama bekliyor. Mağazayı yeniden açın.','Krediler eklendi.','Tekrar dene'],
 ar:['شراء أرصدة','تحميل الباقات','الباقات غير متاحة. لم تبدأ أي عملية دفع.','بانتظار موافقة Apple.','الشراء بانتظار التحقق. أعد فتح المتجر.','تمت إضافة الأرصدة.','إعادة المحاولة'],
 zh:['购买积分','加载套餐','套餐不可用，未发起扣款。','等待 Apple 批准。','购买等待验证，请重新打开商店。','积分已到账。','重试'],
 hi:['क्रेडिट खरीदें','पैक लोड करें','पैक उपलब्ध नहीं हैं। कोई भुगतान शुरू नहीं हुआ।','Apple की स्वीकृति लंबित है।','खरीद का सत्यापन लंबित है। स्टोर फिर खोलें।','क्रेडिट जोड़ दिए गए।','फिर कोशिश करें'],
 ja:['クレジットを購入','パックを読み込む','パックは利用できません。請求は開始されていません。','Apple の承認待ちです。','購入の確認待ちです。ストアを開き直してください。','クレジットを追加しました。','再試行'],
 ko:['크레딧 구매','팩 불러오기','팩을 사용할 수 없습니다. 결제가 시작되지 않았습니다.','Apple 승인 대기 중입니다.','구매 확인 대기 중입니다. 스토어를 다시 열어 주세요.','크레딧이 추가되었습니다.','다시 시도'],
 uk:['Купити кредити','Завантажити пакети','Пакети недоступні. Оплату не розпочато.','Очікується схвалення Apple.','Покупка очікує перевірки. Відкрийте магазин знову.','Кредити зараховано.','Повторити']
};
const creditText=i=>{const value=(creditLabels[lang()]||creditLabels.en)[i];return native==='android'?value.replace(/Apple/g,'Google Play'):value};
const creditMenuEnabled=()=>enabled&&(native==='ios'||(native==='android'&&androidStoreReady));
const creditNative=()=>creditMenuEnabled()?(native==='android'?w.PetaliNative?.GoogleCreditStore:w.PetaliNative?.CreditStore):null;
const googleProducts=Object.freeze({credits100:100,credits300:300,credits1000:1000});
async function checkAndroidStore(){
 if(native!=='android'||!enabled)return;
 if(!androidStatusPending)androidStatusPending=(async()=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{const r=await fetch(cfg.url+'/android-credit-status',{cache:'no-store',signal:controller.signal});const d=await r.json();androidStoreReady=r.ok&&d.ready===true}
  catch{androidStoreReady=false}finally{clearTimeout(timer)}
  renderMenu();
 })().finally(()=>{androidStatusPending=null});
 return androidStatusPending;
}
async function redeemGoogleTransaction(shop,tx){
 if(!session||session.user_id!==shop.uid||!Object.hasOwn(googleProducts,tx.id)||typeof tx.transactionId!=='string'||tx.transactionId.length<1||tx.transactionId.length>2048)throw new WalletError(400,'INVALID_GOOGLE_TRANSACTION');
 try{
  const result=await rpc('petali_android_credit_redeem',{product_id:tx.id,purchase_token:tx.transactionId});
  if(session?.user_id!==shop.uid||result?.ok!==true||result.consumed!==true||result.productId!==tx.id||!Number.isSafeInteger(result.credits)||result.credits<1||typeof result.test!=='boolean')throw Error('Invalid credit response');
  accept(result.wallet);
  if(result.test){if(!Number.isSafeInteger(result.testBalance)||result.testBalance<result.credits)throw Error('Invalid test balance');shop.testBalance=result.testBalance}
  return result;
 }catch(e){throw new WalletError(503,'CREDIT_REDEEM_PENDING')}
}
async function googleCatalog(){
 const plugin=creditNative(),uid=session?.user_id;
 if(!plugin||!uid)throw new WalletError(503,'CREDIT_STORE_UNAVAILABLE');
 const data=await rpc('petali_android_credit_catalog');
 if(session?.user_id!==uid||data?.wallet_environment!=='Production'||!/^[a-f0-9]{64}$/.test(data.accountToken||'')||!Array.isArray(data.products)||data.products.length!==3||!Object.entries(googleProducts).every(([id,credits])=>data.products.some(p=>p.id===id&&p.credits===credits)))throw new WalletError(503,'CREDIT_STORE_UNAVAILABLE');
 return {data,shop:{uid,accountToken:data.accountToken,items:[],testBalance:Number.isSafeInteger(data.testBalance)?data.testBalance:0}};
}
async function recoverGoogle(shop){
 const plugin=creditNative();
 try{const pending=await plugin.unfinished({ids:Object.keys(googleProducts),accountToken:shop.accountToken});for(const tx of pending.transactions||[]){try{await redeemGoogleTransaction(shop,tx)}catch{shop.recoveryPending=true}}}catch{shop.recoveryPending=true}
}
async function recoverGoogleOnResume(){
 if(native!=='android'||!androidStoreReady||!session||!snap||busy||googleRecoveryPending)return;
 googleRecoveryPending=(async()=>{try{const {shop}=await googleCatalog();await recoverGoogle(shop);if(creditShop?.uid===shop.uid){creditShop.recoveryPending=shop.recoveryPending===true;creditShop.testBalance=shop.testBalance}}catch{}})().finally(()=>{googleRecoveryPending=null});
 return googleRecoveryPending;
}
async function loadGoogleShop(){
 const plugin=creditNative(),{data,shop}=await googleCatalog();
 // Recover completed purchases even if product discovery fails or an item is no longer listed.
 if(googleRecoveryPending)await googleRecoveryPending;
 await recoverGoogle(shop);
 let local;try{local=await plugin.products({ids:Object.keys(googleProducts)})}catch{throw new WalletError(503,'CREDIT_STORE_UNAVAILABLE')}
 if(session?.user_id!==shop.uid)throw new WalletError(401,'AUTH_REQUIRED');
 shop.items=data.products.flatMap(p=>{const x=local.products?.find(q=>q.id===p.id);return x&&typeof x.price==='string'&&x.price.trim()?[{...p,price:x.price}]:[]});
 if(!shop.items.length)throw new WalletError(503,'CREDIT_PRODUCTS_NOT_FOUND');
 return shop;
}
async function buyGooglePack(shop,p){
 if(googleRecoveryPending)await googleRecoveryPending;
 if(shop.recoveryPending)throw new WalletError(503,'CREDIT_REDEEM_PENDING');
 if(!session||session.user_id!==shop.uid||!shop.items.some(x=>x.id===p.id))throw new WalletError(401,'AUTH_REQUIRED');
 const result=await creditNative().purchase({id:p.id,accountToken:shop.accountToken});
 if(result?.status==='cancelled')return null;
 if(result?.status==='pending')return creditText(3);
 if(result?.status!=='verified'){shop.recoveryPending=true;throw new WalletError(503,'CREDIT_REDEEM_PENDING')}
 try{const verified=await redeemGoogleTransaction(shop,{id:p.id,transactionId:result.transactionId});return verified.test?(lang()==='it'?'Acquisto di prova verificato. Saldo reale invariato.':'Test purchase verified. Real balance unchanged.'):creditText(5)}catch(e){shop.recoveryPending=true;throw e}
}
async function redeemCreditTransaction(shop,transactionId){
 if(!session||session.user_id!==shop.uid||!/^\d{1,32}$/.test(transactionId||''))throw new WalletError(400,'INVALID_APPLE_TRANSACTION');
 let result;
 try{result=await rpc('petali_ios_credit_redeem',{transaction_id:transactionId});
  if(session?.user_id!==shop.uid||result?.ok!==true||result.transactionId!==transactionId||!Number.isSafeInteger(result.credits)||result.credits<1)throw Error('Invalid credit response');
  accept(result.wallet);
 }catch(e){throw new WalletError(503,'CREDIT_REDEEM_PENDING')}
 try{await creditNative().finish({transactionId,accountToken:shop.accountToken})}catch(_){}
 return result.credits;
}
async function loadCreditShop(){
 if(native==='android')return loadGoogleShop();
 const plugin=creditNative(),uid=session?.user_id;
 if(!plugin||!uid)throw new WalletError(503,'CREDIT_STORE_UNAVAILABLE');
 let data;
 try{data=await rpc('petali_ios_credit_catalog')}catch(_){throw new WalletError(503,'CREDIT_STORE_UNAVAILABLE')}
 if((walletMode==='Sandbox'&&data?.wallet_environment!=='Sandbox')||(data?.wallet_environment&&data.wallet_environment!==walletMode))throw new WalletError(503,'CREDIT_ENVIRONMENT_MISMATCH');
 if(session?.user_id!==uid||!/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/i.test(data?.accountToken||'')||!Array.isArray(data.products)||!data.products.length||data.products.length>12||data.products.some(p=>!/^com\.aivevia\.petali\.[A-Za-z0-9_.-]+$/.test(p.id)||!Number.isSafeInteger(p.credits)||p.credits<1))throw new WalletError(503,'CREDIT_STORE_UNAVAILABLE');
 const ids=data.products.map(p=>p.id),shop={uid,accountToken:data.accountToken,items:[]};
 // Query Apple's prices before pending transaction recovery; a pending lookup must not hide the store.
 let local;
 try{local=await plugin.products({ids})}catch(e){const code=String(e?.code||e?.message||'').toUpperCase();throw new WalletError(503,/UNIMPLEMENTED|NOT_IMPLEMENTED|NOT AVAILABLE|NOT_AVAILABLE|PLUGIN/.test(code)?'CREDIT_PLUGIN_UNAVAILABLE':'CREDIT_STOREKIT_ERROR')}

 if(session?.user_id!==uid)throw new WalletError(401,'AUTH_REQUIRED');
 shop.items=data.products.flatMap(p=>{const x=local.products?.find(q=>q.id===p.id);return x&&typeof x.price==='string'&&x.price.trim()?[{...p,price:x.price}]:[]});
 if(!shop.items.length)throw new WalletError(503,'CREDIT_PRODUCTS_NOT_FOUND');
 try{const pending=await plugin.unfinished({ids,accountToken:shop.accountToken});for(const tx of pending.transactions||[]){if(!ids.includes(tx.id))continue;try{await redeemCreditTransaction(shop,tx.transactionId)}catch(e){shop.recoveryPending=true;console.warn('[PETALI credit recovery]',String(e?.code||e?.name||'PENDING').slice(0,80))}}}catch(e){shop.recoveryPending=true;console.warn('[PETALI credit recovery]',String(e?.code||e?.name||'PENDING').slice(0,80))}
 return shop;
}
async function buyCreditPack(shop,p){
 if(native==='android')return buyGooglePack(shop,p);
 if(shop.recoveryPending)throw new WalletError(503,'CREDIT_REDEEM_PENDING');
 if(!session||session.user_id!==shop.uid||!shop.items.some(x=>x.id===p.id))throw new WalletError(401,'AUTH_REQUIRED');
 const result=await creditNative().purchase({id:p.id,accountToken:shop.accountToken});
 if(result?.status==='cancelled')return null;
 if(result?.status==='pending')return creditText(3);
 if(result?.status!=='verified')throw new WalletError(503,'CREDIT_REDEEM_PENDING');
 try{await redeemCreditTransaction(shop,result.transactionId)}catch(e){shop.recoveryPending=true;throw e}
 return creditText(5);
}

 async function logout(){setSession(null)}
// Recent authentication is only a UI hint: the server independently validates the token and five-minute limit.
function recentlyAuthenticated(s=session){
 try{const p=s.access_token.split('.')[1];const c=JSON.parse(atob(p.replace(/-/g,'+').replace(/_/g,'/')));const age=Date.now()/1000-c.auth_time;return Number.isFinite(c.auth_time)&&age>=-30&&age<240}catch{return false}
}
async function deleteAccount(password){
 const old=session;
 if(!old?.user_id)throw new WalletError(401,'AUTH_REQUIRED');
 let ns=old;
 if(!password){
  if(!recentlyAuthenticated(old))throw new WalletError(401,'RECENT_LOGIN_REQUIRED');
 }else{
  const lookup=await authCall('deleteLookup','lookup',{idToken:await refresh()});
  const u=lookup.users?.[0];
  if(session?.user_id!==old.user_id||u?.localId!==old.user_id||!u.email)throw new WalletError(401,'AUTH_REQUIRED');
  ns=normalSession(await authCall('deleteReauth','signInWithPassword',{email:u.email,password,returnSecureToken:true}));
  if(session?.user_id!==old.user_id||ns.user_id!==old.user_id)throw new WalletError(401,'AUTH_REQUIRED');
  session=ns;storage.set(KEY,ns);
 }
 try{await request('/rest/v1/rpc/petali_delete_account',{},ns.access_token)}
 catch(e){if(e.code==='RECENT_LOGIN_REQUIRED')e.deleteReauth=true;throw e}
 if(session?.user_id===old.user_id){storage.set(pendingKey(),null);storage.set(inviteKey(old.user_id),null);setSession(null)}
}
let forceDeleteReauth=false;
function errorText(e){const code=firebaseErrorCode(e);if(code==='INSUFFICIENT_CREDITS')return t('insufficient');if(code==='DELETION_PENDING')return t('deletionPending');const authIT={EMAIL_EXISTS:'Indirizzo già registrato. Premi Accedi.',INVALID_LOGIN_CREDENTIALS:'Email o password non corretti.',INVALID_PASSWORD:'Email o password non corretti.',EMAIL_NOT_FOUND:'Email o password non corretti.',INVALID_EMAIL:'Indirizzo email non valido.',INVALID_PASSWORD_LENGTH:'La password deve contenere almeno 6 caratteri.',WEAK_PASSWORD:'La password non rispetta i requisiti di sicurezza.',PASSWORD_DOES_NOT_MEET_REQUIREMENTS:'La password non rispetta i requisiti di sicurezza.',TOO_MANY_ATTEMPTS_TRY_LATER:'Troppi tentativi. Riprova più tardi.',QUOTA_EXCEEDED:'Limite temporaneo del servizio di autenticazione.',USER_DISABLED:'Account disabilitato.',OPERATION_NOT_ALLOWED:'Metodo di autenticazione non disponibile.',INVALID_CODE:'Codice invito non valido.',INVITE_TOO_LATE:'Codice invito non utilizzabile.'};if(authIT[code])return (lang()==='it'?authIT[code]:t('authRequired'))+' ('+code+')';if(e?.authStage)return (lang()==='it'?'Errore di autenticazione Firebase.':t('authRequired'))+' ('+e.authStage+': '+code+')';if(['CREDIT_ENVIRONMENT_UNKNOWN','CREDIT_ENVIRONMENT_MISMATCH','CREDIT_SANDBOX_UNAVAILABLE'].includes(e?.code))return (lang()==='it'?'Ambiente acquisti Apple non disponibile. Riprova.':creditText(2))+' ('+e.code+')';if(e?.code==='CREDIT_REDEEM_PENDING')return creditText(4);if(['CREDIT_PLUGIN_UNAVAILABLE','CREDIT_STOREKIT_ERROR','CREDIT_PRODUCTS_NOT_FOUND'].includes(e?.code)){if(native==='android')return (lang()==='it'?'Pacchetti Google Play non disponibili. Verifica le opzioni di acquisto.':creditText(2))+' ('+e.code+')';const it={CREDIT_PLUGIN_UNAVAILABLE:'Il collegamento nativo iOS agli acquisti non è disponibile.',CREDIT_STOREKIT_ERROR:'Apple StoreKit non riesce a caricare i prodotti.',CREDIT_PRODUCTS_NOT_FOUND:'Apple non restituisce i tre prodotti. Verifica gli identificativi e la disponibilità in App Store Connect.'};return (lang()==='it'?it[e.code]:creditText(2))+' ('+e.code+')'}if(e?.code==='CREDIT_STORE_UNAVAILABLE')return creditText(2);if(e?.code==='PENDING')return t('pendingRetry');if(e?.code==='RECENT_LOGIN_REQUIRED')return t('recentLogin');if(e?.code==='EMAIL_NOT_VERIFIED')return t('verifyEmail');if(e?.status===400||e?.status===409||e?.status===422)return t('invalid');if(e?.status===401)return t('authRequired');return t('unavailable')}
function el(tag,txt){const x=doc.createElement(tag);if(txt!==undefined)x.textContent=txt;return x}
function btn(txt,fn){const b=el('button',txt);b.type='button';b.onclick=fn;return b}
function field(label,kind='text',value=''){const wrap=el('label'),input=el('input');wrap.className='petali-wallet-field';wrap.append(el('span',label));input.type=kind;input.value=value;input.autocomplete='off';input.required=true;wrap.append(input);return {wrap,input}}
function walletLayout(d){
 const css=el('style');css.textContent=`
 #petali-wallet-dialog {box-sizing:border-box;width:min(420px,calc(100vw - 24px));max-width:calc(100vw - 24px);max-height:var(--petali-wallet-height,85dvh);margin:auto;padding:20px;overflow:auto;overscroll-behavior:contain;border:1px solid #e5bcd4;border-radius:20px;background:#fff5fa;color:#713858;font-size:16px;line-height:1.4;text-align:start;overflow-wrap:anywhere;scroll-padding:16px}
 #petali-wallet-dialog::backdrop {background:rgba(60,25,48,.35)}
 #petali-wallet-dialog h2 {margin:0 0 12px;text-align:center;font-size:24px;line-height:1.2}
 #petali-wallet-dialog p,#petali-wallet-dialog small {display:block;margin:0 0 12px;font-size:16px;line-height:1.4}
 #petali-wallet-dialog [role=status]:empty {display:none}
 #petali-wallet-dialog .petali-wallet-field {display:flex;flex-direction:column;align-items:stretch;gap:6px;margin:0 0 14px;font-size:16px;line-height:1.35;text-align:start}
 #petali-wallet-dialog .petali-wallet-field input {box-sizing:border-box;display:block;width:100%;max-width:100%;min-width:0;min-height:46px;margin:0;padding:10px 12px;background:#fff;color:#402035;border:1px solid #c9a1ba;border-radius:10px;font:inherit;font-size:16px;line-height:1.3}
 #petali-wallet-dialog .petali-wallet-consent {display:flex;align-items:flex-start;gap:10px;margin:0 0 14px;font-size:15px;line-height:1.4}
 #petali-wallet-dialog .petali-wallet-consent input {flex:0 0 20px;width:20px;height:20px;margin:2px 0 0;accent-color:#7d2c61}
 #petali-wallet-dialog button {box-sizing:border-box;display:block;width:100%;max-width:100%;min-height:44px;margin:8px 0 0;padding:10px 12px;border:1px solid #7d2c61;border-radius:12px;background:#7d2c61;color:#fff;font:inherit;font-size:16px;line-height:1.3;white-space:normal;text-align:center;overflow-wrap:anywhere}
 #petali-wallet-dialog button.petali-wallet-secondary {background:transparent;color:#713858}
 #petali-wallet-dialog button:disabled {opacity:.55}
 `;d.append(css);
}
function walletViewport(d){const v=w.visualViewport;const update=()=>{if(v){d.style.setProperty('--petali-wallet-height',Math.max(120,Math.floor(v.height-24))+'px');d.style.top=v.offsetTop+'px';d.style.bottom='auto';d.style.marginTop=Math.max(12,(v.height-d.offsetHeight)/2)+'px'}else d.style.setProperty('--petali-wallet-height','85vh')};update();if(v){v.addEventListener('resize',update);v.addEventListener('scroll',update);d.addEventListener('close',()=>{v.removeEventListener('resize',update);v.removeEventListener('scroll',update)},{once:true})}d.addEventListener('focusin',e=>{if(e.target.tagName==='INPUT')w.setTimeout(()=>{if(doc.activeElement===e.target)e.target.scrollIntoView({block:'nearest'})},250)});return update}
function open(kind='account',callback=null){
 if(!enabled)return;if(kind==='buy'){if(!creditMenuEnabled())return;creditShop=null;creditShopAttempted=false}if(kind==='delete'){onDeleted=callback;forceDeleteReauth=false}else onDeleted=null;if(dialog){dialogKind=kind;paint();return}dialogKind=kind;dialog=el('dialog');dialog.id='petali-wallet-dialog';authMode='signin';authEmail='';doc.body.append(dialog);dialog.addEventListener('close',()=>{dialog.remove();dialog=null;pendingLogin=null;onDeleted=null},{once:true});paint();dialog.showModal();walletViewport(dialog)
}
function paint(){
 if(!dialog)return;const d=dialog;d.replaceChildren();walletLayout(d);d.dir=lang()==='ar'?'rtl':'ltr';const h=el('h2',!session?t(authMode==='register'?'register':authMode==='reset'?'resetPassword':'signIn'):t(dialogKind==='invite'?'inviteTitle':dialogKind==='send'?'sendTitle':dialogKind==='delete'?'delete':'account'));if(session&&dialogKind==='buy')h.textContent=creditText(0);const status=el('p');status.setAttribute('role','status');
 d.append(h,status);const close=btn(t('close'),()=>d.close());close.className='petali-wallet-secondary';
 async function run(fn,ok){if(busy)return;busy=true;const buttons=Array.from(d.querySelectorAll('button'));buttons.forEach(x=>{if(x!==close)x.disabled=true});status.textContent=t('loading');try{const result=await fn();if(dialog===d){paint();const message=typeof ok==='function'?ok(result):ok;if(message){const node=d.querySelector('[role=status]');if(node)node.textContent=message}}}catch(e){if(dialog===d){if(e?.deleteReauth||(e?.authStage==='lookup'&&pendingLogin?.email&&authMode==='signin')){paint();const node=d.querySelector('[role=status]');if(node)node.textContent=errorText(e)}else status.textContent=errorText(e)}}finally{busy=false;buttons.forEach(x=>x.disabled=false)}}
 if(!session){
  const email=field(t('email'),'email',pendingLogin?.email||authEmail),password=field(t('password'),'password');email.input.autocomplete='email';email.input.dir='ltr';email.input.maxLength=254;password.input.autocomplete=authMode==='register'?'new-password':'current-password';password.input.minLength=6;
  const switchMode=mode=>{if(busy)return;authEmail=email.input.value;authMode=mode;paint()};
  const secondary=(key,mode)=>{const b=btn(t(key),()=>switchMode(mode));b.className='petali-wallet-secondary';return b};
  d.append(email.wrap);
  if(authMode==='reset'){
   d.append(btn(t('resetPassword'),()=>{if(email.input.reportValidity()){authEmail=email.input.value;void run(()=>resetPassword(email.input.value.trim().toLowerCase()),t('resetSent'))}}),secondary('signIn','signin'));
  }else if(authMode==='register'){
   const invite=field(t('inviteOptional'));invite.input.required=false;invite.input.maxLength=20;invite.input.dir='ltr';
   const consent=el('label');consent.className='petali-wallet-consent';const check=el('input');check.type='checkbox';consent.append(check,el('span',t('consent')));
   d.append(password.wrap,invite.wrap,consent,btn(t('register'),()=>{if(!check.checked){status.textContent=t('consent');return}if(!email.input.reportValidity()||!password.input.reportValidity())return;authEmail=email.input.value;void run(async()=>{const ok=await login(email.input.value.trim().toLowerCase(),password.input.value,invite.input.value.trim().toUpperCase(),true);authMode='signin';return ok},ok=>ok?null:verificationMessage())}),secondary('signIn','signin'));
  }else{
   d.append(password.wrap,btn(t('signIn'),()=>{if(!email.input.reportValidity()||!password.input.reportValidity())return;authEmail=email.input.value;void run(()=>login(email.input.value.trim().toLowerCase(),password.input.value,'',false),ok=>ok?null:verificationMessage())}),secondary('register','register'),secondary('resetPassword','reset'));
  }
 }else if(dialogKind==='delete'){
  const needsPassword=forceDeleteReauth||!recentlyAuthenticated();
   const pw=field(t('recentLogin'),'password');pw.input.autocomplete='current-password';
   d.append(el('p',session.email||''),el('p',t('deleteWarning')));
   if(needsPassword)d.append(pw.wrap);
   d.append(btn(t('delete'),()=>{if((needsPassword&&!pw.input.reportValidity())||!w.confirm(t('deleteWarning')))return;void run(async()=>{try{await deleteAccount(needsPassword?pw.input.value:'')}catch(e){if(e.code==='RECENT_LOGIN_REQUIRED'){forceDeleteReauth=true;e.deleteReauth=true}throw e}const cb=onDeleted;onDeleted=null;dialogKind='account';if(cb)cb()})}));
  }else if(!snap){
  const inv=field(t('inviteOptional'),'text',storage.get(INVITE)||'');inv.input.required=false;d.append(inv.wrap,btn(t('signIn'),()=>{storage.set(INVITE,inv.input.value.trim().toUpperCase()||null);void run(()=>checkin())}),btn(t('logout'),()=>void run(logout)),btn(t('delete'),()=>open('delete')));
 }else{
  const balance=el('p',((w.PetaliRewards?.label?.(0))||t('amount'))+': '+snap.balance);
  const own=el('p',t('code')+': '+snap.code);own.dir='ltr';
  if(dialogKind==='buy'&&creditMenuEnabled()){
    d.append(balance);
    if(walletMode==='Sandbox')d.append(el('small',lang()==='it'?'Ambiente di prova (Sandbox). Nessun addebito reale.':'Sandbox • Test purchases only'));
    const load=()=>void run(async()=>{creditShop=await loadCreditShop()},()=>creditShop?.recoveryPending?creditText(4):null);
    if(!creditShop||creditShop.uid!==session.user_id){
      d.append(btn(creditShopAttempted?creditText(6):creditText(1),load));
      if(!creditShopAttempted){creditShopAttempted=true;queueMicrotask(()=>{if(dialog===d&&dialogKind==='buy'&&!busy)load()})}
    }else{
      if(native==='android'&&creditShop.testBalance>0)d.append(el('small',(lang()==='it'?'Crediti di prova (non spendibili): ':'Test credits (not spendable): ')+creditShop.testBalance));
      for(const p of creditShop.items)d.append(btn(p.credits+' '+(w.PetaliRewards?.label?.(0)||t('amount'))+' · '+p.price,()=>void run(()=>buyCreditPack(creditShop,p),x=>x)));
      d.append(btn(creditText(6),load));
    }
    const back=btn(t('account'),()=>open('account'));back.className='petali-wallet-secondary';d.append(back,close);return;
   }
   d.append(balance,own,btn(t('copyCode'),()=>void run(async()=>{if(navigator.share&&dialogKind==='invite')await navigator.share({text:t('inviteTitle')+': '+snap.code});else if(navigator.clipboard)await navigator.clipboard.writeText(snap.code);else throw new WalletError(503,'UNAVAILABLE')},t('copied'))));
  if(dialogKind==='account'&&creditMenuEnabled())d.append(btn(creditText(0),()=>open('buy')));
   if(dialogKind==='invite')d.append(el('p',t('inviteProgress',{n:snap.referrals,reward:snap.referral_credits})),el('p',t('rewardDesc')));
  if(dialogKind==='send'){const p=storage.get(pendingKey());const rec=field(t('recipient'),'text',p?.code||''),amt=field(t('amount'),'number',p?String(p.amount):'');rec.input.maxLength=20;rec.input.dir='ltr';amt.input.min='1';amt.input.max='100000';amt.input.step='1';d.append(rec.wrap,amt.wrap,btn(t('send'),()=>{const code=rec.input.value.trim().toUpperCase(),amount=Number(amt.input.value);if(!rec.input.reportValidity()||!amt.input.reportValidity())return;if(!w.confirm(t('confirmSend',{amount,code})))return;void run(()=>sendCredits(code,amount),t('sent'))}));}
  d.append(el('small',t('legacy')),btn(t('logout'),()=>void run(logout)),btn(t('delete'),()=>open('delete')));
 }d.append(close)
}
function renderMenu(){if(!doc)return;for(const [id,k,kind] of [['petali-wallet-account','account','account'],['petali-wallet-send','sendTitle','send'],['petali-wallet-invite','inviteTitle','invite']]){const e=doc.getElementById(id);if(e){e.hidden=!enabled;if(enabled){e.textContent=t(k);e.onclick=()=>open(kind)}}}const account=doc.getElementById('petali-wallet-account');let b=doc.getElementById('petali-wallet-buy');if(account&&creditMenuEnabled()){if(!b){b=btn(creditText(0),()=>open('buy'));b.id='petali-wallet-buy';b.className=account.className;b.style.cssText=account.style.cssText;account.insertAdjacentElement('afterend',b)}b.textContent=creditText(0);b.onclick=()=>open('buy');b.hidden=false}else if(b)b.hidden=true}
async function bootstrap(){if(!enabled)return;renderMenu();const status=native==='android'?checkAndroidStore():null;if(session){try{await checkin();if(native==='android'){await status;void recoverGoogleOnResume()}}catch(e){console.warn('[PETALI wallet]',e.code||e.name);notify()}}}
w.PetaliWallet=Object.freeze({enabled,isAuthenticated:()=>!!session,snapshot:()=>snap,isUnlocked,unlock,bootstrap,open,renderMenu,deleteAccount});
if(doc){doc.addEventListener('DOMContentLoaded',()=>{renderMenu();void bootstrap();new MutationObserver(renderMenu).observe(doc.documentElement,{attributes:true,attributeFilter:['lang']});doc.addEventListener('visibilitychange',()=>{if(!doc.hidden&&session)void bootstrap()})})}
})(window);
