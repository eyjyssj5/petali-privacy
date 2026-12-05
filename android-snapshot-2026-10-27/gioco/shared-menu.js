(function(root){
"use strict";
const d=root.document,menu=d.getElementById('petali-privacy-menu'),toggle=d.getElementById('petali-privacy-menu-toggle'),langs=d.getElementById('petali-language-options');
if(!menu||!toggle||!langs)return;
const langToggle=langs.querySelector('summary');
function sync(){toggle.setAttribute('aria-expanded',String(menu.open));langToggle.setAttribute('aria-expanded',String(langs.open))}
function close(){langs.open=false;menu.open=false;sync()}
toggle.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(menu.open)close();else{langs.open=false;menu.open=true;sync()}});
langToggle.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();langs.open=!langs.open;sync()});
menu.addEventListener('toggle',()=>{if(!menu.open)langs.open=false;sync()});
langs.addEventListener('toggle',sync);
menu.addEventListener('click',e=>{if(e.target.closest('button'))close()});
d.addEventListener('click',e=>{if(menu.open&&!menu.contains(e.target))close()},true);
d.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.open){e.preventDefault();close();toggle.focus()}});
root.addEventListener('pagehide',close);
root.PetaliMenu=Object.freeze({close});sync();
})(window);
