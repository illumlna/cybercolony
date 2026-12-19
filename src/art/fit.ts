/* picture fits: the owner's own adjustments to where a building picture sits on its tiles, kept on this device only (never in saves) */
import { app } from '../game/state';

export type Fit={k:number,ax:number,ay:number,sy:number};
export type Op='left'|'right'|'up'|'down'|'bigger'|'smaller'|'flatter'|'steeper';
const FIT_KEY='cybercolony-fits';
export const fits:Record<string,Fit>=(()=>{try{return JSON.parse(localStorage.getItem(FIT_KEY)||'{}')||{}}catch(e){return{}}})();
export const fitKey=(type:string,style:string)=>type+' '+style;

/* moves are in world pixels (the ground point stays put on the tiles), sizes and squashes in percent */
export function step(f:Fit,op:Op,fine:boolean):Fit{
  const d=fine?.5:4,s=fine?.005:.03,{k,ax,ay,sy}=f;
  switch(op){
    case'left':return{...f,ax:ax+d/k};case'right':return{...f,ax:ax-d/k};
    case'up':return{...f,ay:ay+d/(k*sy)};case'down':return{...f,ay:ay-d/(k*sy)};
    case'bigger':return{...f,k:k*(1+s)};case'smaller':return{...f,k:k/(1+s)};
    case'flatter':return{...f,sy:sy*(1-s)};case'steeper':return{...f,sy:sy/(1-s)};
  }
}
export function setFit(key:string,f:Fit|null){
  if(f)fits[key]=f;else delete fits[key];
  try{localStorage.setItem(FIT_KEY,JSON.stringify(fits))}catch(e){}
  app.fitRev=(app.fitRev||0)+1;
}
export const fitLine=(key:string,f:Fit)=>`${key}: k=${f.k.toFixed(4)} ax=${f.ax.toFixed(1)} ay=${f.ay.toFixed(1)} sy=${f.sy.toFixed(3)}`;
export const allLines=()=>Object.entries(fits).map(([key,f])=>fitLine(key,f)).join('\n');
