import {writeFileSync} from 'node:fs';
const key=(process.env.PETALI_FIREBASE_API_KEY||'').trim();
const url=key?'https://petali-credits.eyjyssj.workers.dev':'';
if(key&&!/^AIza[A-Za-z0-9_-]{35}$/.test(key))throw Error('Invalid public Petali Firebase API key');
writeFileSync(new URL('../gioco/wallet-config.js',import.meta.url),'window.PetaliWalletConfig='+JSON.stringify({url,key})+';\n');
