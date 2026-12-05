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
const ShareGift=platform==='ios'?{async shareImage({gifBase64,pngBase64,text=''}){const gif=typeof gifBase64==='string',data=gif?gifBase64:pngBase64;if(!data||data.length>16000000)throw Error('Invalid image');const path='petali-regalo-'+Date.now()+(gif?'.gif':'.png');const {uri}=await Filesystem.writeFile({path,data,directory:Directory.Cache});if(!uri)throw Error('Missing local file');return Share.share({title:'PETALI',files:[uri],text,dialogTitle:'PETALI'})}}:AndroidShareGift;
const ads=window.PetaliAdConfig||{};
const adId=ads[platform];
let initialized=false, initializing=null, busy=false;
async function initAds(){if(initialized)return;if(!initializing)initializing=AdMob.initialize().then(()=>{initialized=true}).finally(()=>{initializing=null});await initializing}
const RewardAds={
 available:()=>['ios','android'].includes(platform)&&typeof adId==='string'&&/^ca-app-pub-\d{16}\/\d{10}$/.test(adId),
 async privacy(){
   if(!this.available())return;
   await initAds();
   const info=await AdMob.requestConsentInfo();
   if(info.status===AdmobConsentStatus.REQUIRED&&info.isConsentFormAvailable)await AdMob.showConsentForm();
   else if(String(info.privacyOptionsRequirementStatus).toUpperCase()==='REQUIRED'||String(info.privacyOptionsRequirementStatus)==='1'){if(typeof AdMob.showPrivacyOptionsForm!=='function')throw Error('Privacy form unavailable');await AdMob.showPrivacyOptionsForm();}
   else {const l=document.documentElement.lang;const basic={it:'Nessuna preferenza pubblicitaria richiesta.',en:'No ad privacy choices required.',es:'No se requieren preferencias de privacidad publicitaria.',pt:'Não são necessárias preferências de privacidade de anúncios.',fr:'Aucun réglage de confidentialité publicitaire requis.',de:'Keine Werbedatenschutzeinstellungen erforderlich.'};window.alert(window.PetaliExtendedLocales?.[l]?.adPrivacy||basic[l]||basic.en);}
 },
 async watch(){
   if(busy||!this.available())return false;
   busy=true;
   try{
     await initAds();
     let consent=await AdMob.requestConsentInfo();
     if(consent.status===AdmobConsentStatus.REQUIRED&&consent.isConsentFormAvailable)consent=await AdMob.showConsentForm();
     if(consent.canRequestAds!==true)return false;
     await AdMob.prepareRewardVideoAd({adId,isTesting:ads.test===true,npa:true});
     const reward=await AdMob.showRewardVideoAd({adId});
     return Number(reward?.amount)>0;
   }finally{busy=false}
 }
};
window.PetaliNative = { Haptics, Purchases, ShareGift, Billing, RewardAds, platform };
