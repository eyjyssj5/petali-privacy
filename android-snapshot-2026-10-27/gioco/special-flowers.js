/* PETALI: future collection and account-bound legendary progress. */
(function(w){
'use strict';
const translations={
it:['Prossimamente','Magnolia','Fiore di loto','Narciso','Fiore Leggendario','La rarità non si compra. Si conquista.','giorni consecutivi','Non acquistabile','Accedi per iniziare la sfida','Conquistato','Contatore non disponibile'],
en:['Coming soon','Magnolia','Lotus flower','Daffodil','Legendary Flower','Rarity cannot be bought. Earn it.','consecutive days','Not purchasable','Sign in to begin the challenge','Earned','Progress unavailable'],
es:['Próximamente','Magnolia','Flor de loto','Narciso','Flor legendaria','La rareza no se compra. Se conquista.','días consecutivos','No se puede comprar','Inicia sesión para comenzar','Conquistada','Progreso no disponible'],
pt:['Em breve','Magnólia','Flor de lótus','Narciso','Flor lendária','A raridade não se compra. Conquista-se.','dias consecutivos','Não está à venda','Inicia sessão para começar','Conquistada','Progresso indisponível'],
fr:['Prochainement','Magnolia','Fleur de lotus','Narcisse','Fleur légendaire','La rareté ne s’achète pas. Elle se mérite.','jours consécutifs','Non achetable','Connectez-vous pour commencer','Conquise','Progression indisponible'],
de:['Demnächst','Magnolie','Lotusblüte','Narzisse','Legendäre Blume','Seltenheit kann man nicht kaufen. Man muss sie verdienen.','Tage in Folge','Nicht käuflich','Anmelden, um zu beginnen','Verdient','Fortschritt nicht verfügbar'],
nl:['Binnenkort','Magnolia','Lotusbloem','Narcis','Legendarische bloem','Zeldzaamheid moet je verdienen.','opeenvolgende dagen','Niet te koop','Log in om te beginnen','Verdiend','Voortgang niet beschikbaar'],
pl:['Wkrótce','Magnolia','Kwiat lotosu','Narcyz','Legendarny kwiat','Rzadkości nie można kupić. Trzeba ją zdobyć.','kolejnych dni','Nie na sprzedaż','Zaloguj się, aby rozpocząć','Zdobyty','Postęp niedostępny'],
ru:['Скоро','Магнолия','Лотос','Нарцисс','Легендарный цветок','Редкость нельзя купить. Её нужно заслужить.','дней подряд','Не продаётся','Войдите, чтобы начать','Получен','Прогресс недоступен'],
tr:['Yakında','Manolya','Lotus çiçeği','Nergis','Efsanevi çiçek','Nadirlik satın alınmaz, kazanılır.','ardışık gün','Satın alınamaz','Başlamak için giriş yap','Kazanıldı','İlerleme kullanılamıyor'],
ar:['قريبًا','ماغنوليا','زهرة اللوتس','نرجس','الزهرة الأسطورية','الندرة لا تُشترى، بل تُكتسب.','أيام متتالية','غير قابلة للشراء','سجّل الدخول للبدء','تم الحصول عليها','التقدم غير متاح'],
zh:['即将推出','木兰','莲花','水仙','传奇之花','稀有之物无法购买，只能赢得。','连续天数','不可购买','登录以开始挑战','已获得','进度不可用'],
hi:['जल्द आ रहा है','मैग्नोलिया','कमल','नरगिस','पौराणिक फूल','दुर्लभता खरीदी नहीं, अर्जित की जाती है।','लगातार दिन','खरीदने के लिए उपलब्ध नहीं','शुरू करने के लिए लॉग इन करें','अर्जित','प्रगति उपलब्ध नहीं'],
ja:['近日公開','マグノリア','ハス','スイセン','伝説の花','希少な花は買えない。獲得するもの。','連続日数','購入不可','ログインして開始','獲得済み','進捗を取得できません'],
ko:['출시 예정','목련','연꽃','수선화','전설의 꽃','희귀함은 사는 것이 아니라 얻는 것이다.','연속 일수','구매 불가','로그인하여 시작','획득 완료','진행 상황을 확인할 수 없음'],
uk:['Незабаром','Магнолія','Лотос','Нарцис','Легендарна квітка','Рідкість не купують, а здобувають.','днів поспіль','Не продається','Увійдіть, щоб почати','Здобуто','Прогрес недоступний']
};
const doc=w.document;
const info={"magnolia":{"meaning":{"it":"Dignità e perseveranza","en":"Dignity and perseverance","es":"Dignidad y perseverancia"},"description":{"it":"Petali ampi e delicati, simbolo di eleganza.","en":"Broad delicate petals, a symbol of elegance.","es":"Pétalos amplios y delicados, símbolo de elegancia."},"occasion":{"it":"Per esprimere rispetto e ammirazione, per una laurea o un traguardo.","en":"To express respect and admiration, for a graduation or achievement.","es":"Para expresar respeto y admiración, en una graduación o un logro."}},"fiore-di-loto":{"meaning":{"it":"Rinascita e purezza","en":"Rebirth and purity","es":"Renacimiento y pureza"},"description":{"it":"Il loto emerge dall'acqua e rappresenta la rinascita.","en":"The lotus emerges from water and represents rebirth.","es":"El loto emerge del agua y representa el renacimiento."},"occasion":{"it":"Per incoraggiare un nuovo inizio o augurare serenità.","en":"To encourage a fresh start or wish someone peace.","es":"Para animar un nuevo comienzo o desear serenidad."}},"narciso":{"meaning":{"it":"Speranza e nuovi inizi","en":"Hope and new beginnings","es":"Esperanza y nuevos comienzos"},"description":{"it":"Fiore primaverile con una corona centrale caratteristica.","en":"A spring flower with a distinctive central trumpet.","es":"Flor primaveral con una corona central característica."},"occasion":{"it":"Per festeggiare un nuovo progetto, una rinascita o un compleanno.","en":"To celebrate a new project, a fresh start or a birthday.","es":"Para celebrar un nuevo proyecto, un nuevo comienzo o un cumpleaños."}},"middlemist-red":{"meaning":{"it":"Unicità e dedizione","en":"Uniqueness and dedication","es":"Singularidad y dedicación"},"description":{"it":"Camellia japonica rara, con corolla rosa a petali sovrapposti.","en":"A rare Camellia japonica with layered pink petals.","es":"Una Camellia japonica rara de pétalos rosados superpuestos."},"occasion":{"it":"Per una persona speciale o per celebrare un legame unico e duraturo.","en":"For someone special or to celebrate a unique, lasting bond.","es":"Para alguien especial o para celebrar un vínculo único y duradero."}}};
const loc=(obj,l)=>obj?.[l]||obj?.en||'';
const meaning=(id,l)=>loc(info[id]?.meaning,l);
const occasion=(id,l)=>loc(info[id]?.occasion,l);
const description=(id,l)=>loc(info[id]?.description,l);
const localized=obj=>Object.fromEntries(Object.keys(translations).map(l=>[l,loc(obj,l)]));
function twoD(){return releases.map(r=>({id:r.id,nome:r.names,significato:localized(info[r.id].meaning),descrizione:localized(info[r.id].description),storia:localized(info[r.id].occasion),immagine:'img/'+r.id+'-petalo.svg',messaggi:{mama:localized({it:'Un sentimento che cresce e trova risposta.',en:'A feeling that grows and finds an answer.',es:'Un sentimiento que crece y encuentra respuesta.'}),nonMama:localized({it:'Un sentimento che ha ancora bisogno di tempo.',en:'A feeling that still needs time.',es:'Un sentimiento que aún necesita tiempo.'})}}))}
const releases=Object.freeze([['magnolia','2027-01-28'],['fiore-di-loto','2027-02-28'],['narciso','2027-05-01']].map(([id,date],i)=>Object.freeze({id,date,names:Object.freeze(Object.fromEntries(Object.entries(translations).map(([l,row])=>[l,row[i+1]])))})));
const early=()=>w.PetaliWallet?.isAuthenticated?.()===true&&w.PetaliWallet?.snapshot?.()?.flower_preview===true;
const release=id=>releases.find(x=>x.id===id);
const available=(id,now=Date.now())=>{const r=release(id);return !!r&&(early()||now>=Date.parse(r.date+'T00:00:00Z'))};
const legendary=()=>early()||progress()?.unlocked===true;
const playable=id=>id==='middlemist-red'?legendary():!release(id)||available(id);
const labelDate=(date,lang)=>new Intl.DateTimeFormat(lang||'en',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
function state(s){const n=s?.legendary_streak,u=s?.legendary_unlocked;return Number.isInteger(n)&&n>=0&&n<=100&&(u===0||u===1)&&((n===100)===(u===1))?{count:n,unlocked:u===1}:null}
function progress(){return state(w.PetaliWallet?.snapshot?.())}
function render(){
 const t=translations[doc.documentElement.lang]||translations.en;
 const host=doc.getElementById('petali-special-flowers');if(!host)return;
 const s=progress(),logged=w.PetaliWallet?.isAuthenticated?.()===true;const in3d=location.pathname.includes('/15-fiori-3d/');const assetBase=in3d?'gifts/previews/':'15-fiori-3d/gifts/previews/';
 host.replaceChildren();
 const el=(tag,txt,cls)=>{const a=doc.createElement(tag);if(txt)a.textContent=txt;if(cls)a.className=cls;return a};
 const h=el('h2',t[0]);host.append(h);
 const grid=el('div','','petali-special-grid');
 for(const r of releases){const open=available(r.id),c=el('article','','petali-special-card'),img=el('img','',open?'petali-special-unlocked':'petali-special-silhouette');img.src=assetBase+r.id+'.png';img.alt='';c.append(img,el('strong',r.names[doc.documentElement.lang]||r.names.en),el('small',(open?'✓ ':'🔒 ')+labelDate(r.date,doc.documentElement.lang)));if(open){const a=el('a',doc.documentElement.lang==='it'?'Apri in 3D':'Open in 3D');a.href=(in3d?'index.html':'15-fiori-3d/index.html')+'?fiore='+r.id;if(in3d)a.onclick=e=>{e.preventDefault();w.dispatchEvent(new CustomEvent('petali-select-special',{detail:r.id}))};const two=el('a',({it:'Apri in 2D',es:'Abrir en 2D',pt:'Abrir em 2D',fr:'Ouvrir en 2D',de:'In 2D öffnen',nl:'Open in 2D',pl:'Otwórz w 2D',ru:'Открыть в 2D',tr:'2D olarak aç',ar:'فتح ثنائي الأبعاد',zh:'以 2D 打开',hi:'2D में खोलें',ja:'2Dで開く',ko:'2D로 열기',uk:'Відкрити у 2D'})[doc.documentElement.lang]||'Open in 2D');two.href=(in3d?'../':'')+'index.html?fiore='+encodeURIComponent(r.id);if(!in3d)two.onclick=e=>{e.preventDefault();w.dispatchEvent(new CustomEvent('petali-select-special-2d',{detail:r.id}))};const gift=el('a',doc.documentElement.lang==='it'?'Regala':'Send');gift.href=(in3d?'../':'')+'regali.html?fiore='+r.id;c.append(el('small',meaning(r.id,doc.documentElement.lang)),el('small',occasion(r.id,doc.documentElement.lang)),two,a,gift)}grid.append(c)}
 host.append(grid);
 const rare=el('article','','petali-legendary-card');
 const photo=el('img','','petali-legendary-preview');photo.src=assetBase+'middlemist-red.png';photo.alt='Middlemist’s Red';rare.append(el('small',t[4]),el('h3',"Middlemist’s Red"),photo,el('p',t[5]),el('p',meaning('middlemist-red',doc.documentElement.lang)),el('p',occasion('middlemist-red',doc.documentElement.lang)));
 const bar=el('progress');bar.max=100;bar.value=s?.count||0;bar.setAttribute('aria-label',t[6]);rare.append(bar,el('strong',s?s.count+'/100 '+t[6]:logged?t[10]:'0/100 '+t[6]),el('small',t[7]));
 if(!logged&&w.PetaliWallet?.enabled){const b=el('button',t[8]);b.type='button';b.onclick=()=>w.PetaliWallet.open('account');rare.append(b)}
 if(legendary()){rare.append(el('strong',early()&&!s?.unlocked?(doc.documentElement.lang==='it'?'Anteprima demo':'Demo preview'):'✓ '+t[9]));const play=el('a',({it:'Apri in 3D',es:'Abrir en 3D',fr:'Ouvrir en 3D',de:'In 3D öffnen',pt:'Abrir em 3D'})[doc.documentElement.lang]||'Open in 3D');play.href=(in3d?'index.html':'15-fiori-3d/index.html')+'?fiore=middlemist-red';if(in3d)play.onclick=e=>{e.preventDefault();w.dispatchEvent(new Event('petali-select-legendary'))};rare.append(play);const gift=el('a',({it:'Regala il Fiore Leggendario',es:'Regala la flor legendaria',fr:'Offrir la fleur légendaire',de:'Legendäre Blume verschenken',pt:'Oferecer a flor lendária'})[doc.documentElement.lang]||'Send the Legendary Flower');gift.href=(in3d?'../':'')+'regali.html?fiore=middlemist-red';rare.append(gift)}
 host.append(rare);
}
w.PetaliSpecialFlowers=Object.freeze({progress,isUnlocked:legendary,releases,early,available,playable,twoD,meaning,occasion,description,render});
if(doc){doc.addEventListener('DOMContentLoaded',()=>{render();new MutationObserver(render).observe(doc.documentElement,{attributes:true,attributeFilter:['lang']})});w.addEventListener('petali-wallet-change',render)}
})(window);
