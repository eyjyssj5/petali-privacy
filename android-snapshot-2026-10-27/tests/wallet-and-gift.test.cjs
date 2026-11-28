const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=p=>fs.readFileSync(path.join(__dirname,'../gioco',p),'utf8');
test('16 complete wallet translations, all placeholders and configuration disabled by default',()=>{
 const window={PetaliNative:{platform:'ios'},document:null};const ctx=vm.createContext({window});
 for(const p of ['wallet-config.js','wallet-i18n.js','wallet.js'])vm.runInContext(src(p),ctx,{filename:p});
 assert.equal(window.PetaliWallet.enabled,false);assert.equal(window.PetaliWallet.isAuthenticated(),false);
 const labels=window.PetaliWalletLabels;assert.equal(Object.keys(labels).length,16);
 for(const l of Object.keys(labels)){assert.deepEqual(Object.keys(labels[l]),Object.keys(labels.it));assert.match(labels[l].confirmSend,/\{amount\}/);assert.match(labels[l].confirmSend,/\{code\}/);assert.match(labels[l].inviteProgress,/\{n\}/);assert.match(labels[l].inviteProgress,/\{reward\}/)}
});
test('3D gift export uses packaged model renderer and a GIF MIME, not a PNG or text substitute',()=>{new vm.Script(src('gift-renderer.js'));new vm.Script(src('regali.js'));assert.match(src('regali.js'),/PetaliGiftRenderer\.open\(chosenFlower\)/);assert.match(src('regali.js'),/renderer\.frame\(progress\)/);assert.match(src('regali.js'),/frameCount=24,delay=19,openFrames=20/);assert.match(src('gift-renderer.js'),/model\.bloomParts\.get\(d\.node\.id\)/);assert.match(src('regali.js'),/type:"image\/gif"/);});
test('GIF export timing is 4560ms and all 24 frame delays are encoded',()=>{
 const gif=require('../gioco/gif-encoder.js');
 const frames=Array.from({length:24},(_,i)=>new Uint8Array([i*10,100,150,255,255,255,255,255]));
 const bytes=gif.encode(2,1,frames,19);
 assert.equal(Buffer.from(bytes.slice(0,6)).toString(),'GIF89a');
 let pos=13+768,delays=[];
 const skip=()=>{while(bytes[pos])pos+=bytes[pos]+1;pos++};
 while(pos<bytes.length){const marker=bytes[pos++];if(marker===0x3b)break;if(marker===0x21){const label=bytes[pos++];if(label===0xf9){assert.equal(bytes[pos++],4);pos++;delays.push(bytes[pos]+256*bytes[pos+1]);pos+=4}else skip()}else if(marker===0x2c){const flags=bytes[pos+8];pos+=9;if(flags&128)pos+=3*(1<<((flags&7)+1));pos++;skip()}else assert.fail('Unexpected GIF marker '+marker)}
 assert.equal(delays.length,24);assert.equal(delays.reduce((a,b)=>a+b,0)*10,4560);
});
