// Compilato da esbuild solo per Android/iOS; su GitHub Pages resta il fallback innocuo.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { Haptics } from "@capacitor/haptics";
import { Purchases } from "@revenuecat/purchases-capacitor";
import { AdMob, AdmobConsentStatus } from "@capacitor-community/admob";
const AndroidShareGift = registerPlugin('PetaliShare');
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
const Billing = registerPlugin('PetaliBilling');
const platform=Capacitor.getPlatform();
// Register the JS proxy even when native plugin metadata is injected later in bridge startup.
const creditProxy=platform==='ios'?registerPlugin('PetaliCreditStore'):null;
let directCreditBridge=false;
async function creditCall(method,options){
 const direct=()=>Capacitor.nativePromise('PetaliCreditStore',method,options);
 if(directCreditBridge&&typeof Capacitor.nativePromise==='function')return direct();
 try{return await creditProxy[method](options)}catch(error){
  // Read-only discovery can safely retry if the custom plugin header was not injected.
  // Never retry a purchase automatically: a charge may already be in progress.
  const unimplemented=/UNIMPLEMENTED|NOT_IMPLEMENTED|NOT IMPLEMENTED|NOT AVAILABLE|NOT_AVAILABLE/i.test(String(error?.code||'')+' '+String(error?.message||''));
  if(!['products','walletEnvironment'].includes(method)||!unimplemented||typeof Capacitor.nativePromise!=='function')throw error;
  const result=await direct();directCreditBridge=true;return result;
 }
}
const CreditStore=creditProxy?{name:'PetaliCreditStore',walletEnvironment:()=>creditCall('walletEnvironment',{}),products:options=>creditCall('products',options),unfinished:options=>creditCall('unfinished',options),purchase:options=>creditCall('purchase',options),finish:options=>creditCall('finish',options)}:null;
const GoogleCreditStore=platform==='android'?{products:options=>Billing.creditProducts(options),unfinished:options=>Billing.unfinishedCredits(options),purchase:options=>Billing.purchaseCredit(options)}:null;
const ShareGift=platform==='ios'?{async shareImage({gifBase64,pngBase64,text=''}){const gif=typeof gifBase64==='string',data=gif?gifBase64:pngBase64;if(!data||data.length>16000000)throw Error('Invalid image');const path='petali-regalo-'+Date.now()+(gif?'.gif':'.png');const {uri}=await Filesystem.writeFile({path,data,directory:Directory.Cache});if(!uri)throw Error('Missing local file');return Share.share({title:'PETALI',files:[uri],text,dialogTitle:'PETALI'})}}:AndroidShareGift;
const ads=window.PetaliAdConfig||{};
const adId=ads[platform];
let initialized=false, initializing=null, busy=false, consentCache=null, consentPending=null;
async function consentInfo(force=false){
 if(!force&&consentCache)return consentCache;
 if(!consentPending)consentPending=AdMob.requestConsentInfo().then(info=>{consentCache=info;return info}).finally(()=>{consentPending=null});
 return consentPending;
}
async function initAds(){if(initialized)return;if(!initializing)initializing=AdMob.initialize().then(()=>{initialized=true}).finally(()=>{initializing=null});await initializing}
function adError(stage,e){
 const raw=String(e?.code||'').trim();
 const code=/^[A-Za-z0-9_.-]{1,60}$/.test(raw)?raw:'SDK_ERROR';
 console.warn('[PETALI ads]',stage,code,String(e?.message||'').slice(0,200));
 const error=new Error(stage+': '+code);error.code=code;error.stage=stage;return error;
}
const consentRequired=info=>info?.status===AdmobConsentStatus.REQUIRED||String(info?.status).toUpperCase()==='REQUIRED';
const privacyRequired=info=>String(info?.privacyOptionsRequirementStatus).toUpperCase()==='REQUIRED';
async function getConsent(force=false){
 let info;
 try{info=await consentInfo(force)}catch(e){if(!force&&consentCache?.canRequestAds===true)return consentCache;throw adError('CONSENT_INFO',e)}
 if(consentRequired(info)&&info.isConsentFormAvailable===true){
  try{info=consentCache=await AdMob.showConsentForm()}catch(e){throw adError('CONSENT_FORM',e)}
 }
 return info;
}
const RewardAds={
 available:()=>['ios','android'].includes(platform)&&typeof adId==='string'&&/^ca-app-pub-\d{16}\/\d{10}$/.test(adId),
 async privacy(){
   if(!this.available())return {status:'unavailable'};
   if(busy)return {status:'busy'};
   busy=true;
   try{
    let info;
    try{info=await consentInfo(true)}catch(e){throw adError('CONSENT_INFO',e)}
    if(consentRequired(info)&&info.isConsentFormAvailable===true){
      try{consentCache=await AdMob.showConsentForm();return {status:'updated'}}catch(e){throw adError('CONSENT_FORM',e)}
    }
    if(privacyRequired(info)){
      try{await AdMob.showPrivacyOptionsForm();consentCache=null;return {status:'updated'}}catch(e){throw adError('PRIVACY_FORM',e)}
    }
    if(consentRequired(info)&&info.isConsentFormAvailable!==true)return {status:'form_unavailable'};
    if(String(info?.privacyOptionsRequirementStatus).toUpperCase()==='UNKNOWN')return {status:'form_unavailable'};
    return {status:'not_required'};
   }finally{busy=false}
 },
 async watch(){
   if(busy||!this.available())return false;
   busy=true;
   try{
     const consent=await getConsent(true);
     if(consent?.canRequestAds!==true){const error=new Error('Ad consent has not been granted or is unavailable');error.code='CONSENT_REQUIRED';error.stage='CONSENT';throw error}
     try{await initAds()}catch(e){throw adError('SDK_INIT',e)}
     try{await AdMob.prepareRewardVideoAd({adId,isTesting:ads.test===true,npa:true})}catch(e){throw adError('AD_LOAD',e)}
     let reward;
     try{reward=await AdMob.showRewardVideoAd({adId})}catch(e){throw adError('AD_SHOW',e)}
     return Number(reward?.amount)>0;
   }finally{busy=false}
 }
};
window.PetaliNative = { Haptics, Purchases, ShareGift, Billing, CreditStore, GoogleCreditStore, RewardAds, platform };
