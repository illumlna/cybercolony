// @ts-nocheck
/* the Fit picture panel: nudge, scale and squash one design's picture until its platform sits on its tiles; kept on this device (see art/fit.ts) */
import { app } from '../game/state';
import { cam, centerOn, closeSheet, toast } from '../game/env';
import { DEF } from '../sim/defs';
import { basePic, designId } from '../art/buildings';
import { allLines, fitKey, fits, setFit, step } from '../art/fit';
import { makeThumbs } from '../render/scene';

let panel=null;
const B=(op,t,l=t)=>`<button class="b2 ghost" data-op="${op}" aria-label="${l}">${t}</button>`;
export function openFit(b){
  const key=fitKey(b.type,designId(b)),base=()=>{const p=basePic(b);return{k:p.k,ax:p.ax,ay:p.ay,sy:p.sy}};
  let fine=false;
  closeSheet();app.fitting=b;const s=DEF[b.type].size;centerOn(b.gx+s/2,b.gy+s/2);cam.z=2.4;
  panel?.remove();panel=document.createElement('div');panel.id='fitP';
  panel.innerHTML=`<div class="muted">Fit ${DEF[b.type].name} · ${designId(b)}: put the platform on the grid square. Hold an arrow to keep moving</div>
  <div class="btns">${B('left','◀','Move left')}${B('up','▲','Move up')}${B('down','▼','Move down')}${B('right','▶','Move right')}</div>
  <div class="btns">${B('smaller','Smaller')}${B('bigger','Bigger')}${B('flatter','Flatter')}${B('steeper','Steeper')}<button class="b2 ghost" id="fitFine" aria-pressed="false">Coarse</button></div>
  <div class="btns"><button class="b2 ghost" id="fitReset">Reset</button><button class="b2 gold" id="fitCopy">Copy numbers</button><button class="b2" id="fitDone">Done</button></div>
  <textarea id="fitT" rows="3" hidden spellcheck="false" aria-label="Fit numbers"></textarea>`;
  document.body.append(panel);
  // a tap is one small step; holding an arrow keeps moving
  panel.querySelectorAll('[data-op]').forEach(e=>{
    const go=()=>setFit(key,step(fits[key]||base(),e.dataset.op,fine));let timer=0,held=false;
    const stop=()=>{clearTimeout(timer);timer=0},again=()=>{if(!e.isConnected)return;held=true;go();timer=setTimeout(again,70)};
    e.onclick=()=>{if(held)held=false;else go()};
    if(!['left','right','up','down'].includes(e.dataset.op))return;
    e.onpointerdown=()=>{stop();held=false;timer=setTimeout(again,400)};
    e.onpointerup=e.onpointerleave=e.onpointercancel=stop;e.oncontextmenu=v=>v.preventDefault();
  });
  const fb=panel.querySelector('#fitFine');fb.onclick=()=>{fine=!fine;fb.textContent=fine?'Fine':'Coarse';fb.setAttribute('aria-pressed',fine)};
  panel.querySelector('#fitReset').onclick=()=>{setFit(key,null);toast('Picture back to its original fit')};
  panel.querySelector('#fitCopy').onclick=()=>{const txt=allLines()||'No fits yet',t=panel.querySelector('#fitT');
    const show=()=>{t.hidden=false;t.value=txt;t.focus();t.setSelectionRange(0,txt.length);toast('Copy the selected numbers')};
    if(navigator.clipboard)navigator.clipboard.writeText(txt).then(()=>toast('Numbers copied'),show);else show()};
  panel.querySelector('#fitDone').onclick=()=>{panel.remove();panel=null;app.fitting=null;makeThumbs()};
}
