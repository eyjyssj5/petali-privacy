(function(root){
"use strict";
const d=root.document,menu=d.getElementById('petali-privacy-menu'),toggle=d.getElementById('petali-privacy-menu-toggle'),panel=d.getElementById('petali-menu-panel'),langs=d.getElementById('petali-language-options');
if(!menu||!toggle||!panel||!langs)return;
const langToggle=langs.querySelector('summary');
function sync(){toggle.setAttribute('aria-expanded',String(!panel.hidden));langToggle.setAttribute('aria-expanded',String(langs.open))}
function close(){panel.hidden=true;langs.open=false;sync()}
function open(){langs.open=false;panel.hidden=false;sync()}
toggle.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(panel.hidden)open();else close()});
langToggle.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();langs.open=!langs.open;sync()});
langs.addEventListener('toggle',sync);
panel.addEventListener('click',e=>{if(e.target.closest('button'))close()});
// Capture the original touch/pointer event before the 3D canvas can consume it.
const outside=e=>{if(!panel.hidden&&!menu.contains(e.target))close()};
d.addEventListener('pointerdown',outside,true);
d.addEventListener('touchstart',outside,{capture:true,passive:true});
d.addEventListener('click',outside,true);
d.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();close();toggle.focus()}});
root.addEventListener('pagehide',close);
root.PetaliMenu=Object.freeze({close});close();
})(window);
