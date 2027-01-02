// @ts-nocheck -- moved out of the old one-file game; to be typed module by module (#2)
/** Building art: every building's designs, its picture, shadow and building site */
import { fits, fitKey } from './fit';
import { DEF, TAU } from '../sim/defs';
import { app } from '../game/state';
import { HH, HW, P } from '../game/env';
import { tech } from '../game/colony';
import gunTurretUrl from '../assets/guns/turret.webp';
import gunMissileUrl from '../assets/guns/missile.webp';
import gunRailUrl from '../assets/guns/railgun.webp';
import hq3Url from '../assets/buildings/hq3.webp';
import hacker3Url from '../assets/buildings/hacker3.webp';
import habitat2Url from '../assets/buildings/habitat2.webp';
import extractor2Url from '../assets/buildings/extractor2.webp';
import bankUrl from '../assets/buildings/bank.webp';
import ring4Url from '../assets/buildings/ring4.webp';
import spaceport3Url from '../assets/buildings/spaceport3.webp';
import terraform2Url from '../assets/buildings/terraform2.webp';
import reactor2Url from '../assets/buildings/reactor2.webp';
import shieldgen3Url from '../assets/buildings/shieldgen3.webp';
import greenhouse2Url from '../assets/buildings/greenhouse2.webp';
import drill3Url from '../assets/buildings/drill3.webp';
import drill4Url from '../assets/buildings/drill4.webp';
import turret2Url from '../assets/buildings/turret2.webp';
import missile2Url from '../assets/buildings/missile2.webp';
import drill5Url from '../assets/buildings/drill5.webp';
import hangar2Url from '../assets/buildings/hangar2.webp';
import railgun2Url from '../assets/buildings/railgun2.webp';
import lab2Url from '../assets/buildings/lab2.webp';
import solar2Url from '../assets/buildings/solar2.webp';
import fashionUrl from '../assets/buildings/fashion.webp';
import storageUrl from '../assets/buildings/storage.webp';
import mirror2Url from '../assets/buildings/mirror2.webp';
import gate2Url from '../assets/buildings/gate2.webp';
import elevator3Url from '../assets/buildings/elevator3.webp';
import mine2Url from '../assets/buildings/mine2.webp';
import { BLUEN, SH_H, WARM, faces, lg, line, litQ, neon, poly } from './kit';

export function bHeight(b){return b.type==='hq'?HQK*height(b):height(b)}
function height(b){const p=picOf(b);return p.k*p.ay*p.sy}
/* cast=true: the shadow the sun casts, which fades at night; cast=false: the contact shadow, which stays */
export function drawShadow(b,cast){hqScaled(b,()=>shadow(b,cast))}
function shadow(b,cast){
  const d=DEF[b.type],s=b.type==='hq'?2:d.size;if(b.state==='building')return;
  // without its plate a building has a soft shadow on the ground instead of the plate's square one
  if(!cast&&bareSig(b)){const[x,y]=P(b.gx+s/2,b.gy+s/2),c=app.ctx;c.save();c.translate(x,y);c.scale(1,HH/HW);const r=s*HW*.98,g=c.createRadialGradient(0,0,r*.45,0,0,r);
    g.addColorStop(0,'rgba(30,16,14,.5)');g.addColorStop(1,'rgba(30,16,14,0)');c.fillStyle=g;c.beginPath();c.arc(0,0,r,0,TAU);c.fill();c.restore();return}
  const k=(SH_H[b.type]||.4)*(1+.18*(b.lvl-1));const x0=b.gx+.1,y0=b.gy+.1,x1=b.gx+s-.1,y1=b.gy+s-.1;
  if(!cast){for(const[e,a]of[[.16,.08],[.09,.12],[.03,.16]])poly([P(x0-e,y0-e),P(x1+e,y0-e),P(x1+e,y1+e),P(x0-e,y1+e)],`rgba(45,16,6,${a})`,false);return}
  if(bareSig(b))return; // the cast shadow starts at the plate's edge
  const g=lg(P(x1,y0),P(x1+k,y0),[[0,'rgba(60,22,10,.42)'],[.7,'rgba(60,22,10,.16)'],[1,'rgba(60,22,10,0)']]);
  poly([P(x0,y0),P(x1+k,y0+k*.15),P(x1+k,y1+k*.15),P(x0,y1)],g,false);
}

/* warm-lit glass on every visible face, split by slim dark mullions */
export function warmFaces(pts,z0,z1,step,seed){
  for(const f of faces(pts)){const len=Math.hypot(f.b[0]-f.a[0],f.b[1]-f.a[1]);const n=Math.max(1,Math.round(len/(step||.2)));
    const at=u=>[f.a[0]+(f.b[0]-f.a[0])*u,f.a[1]+(f.b[1]-f.a[1])*u];
    for(let k=0;k<n;k++){const pa=at(k/n),pb=at((k+1)/n);const q=[P(pa[0],pa[1],z1),P(pb[0],pb[1],z1),P(pb[0],pb[1],z0),P(pa[0],pa[1],z0)];
      const dim=((f.i*5+k*3+seed)%6)===0;poly(q,WARM(q,dim),false);if(!app.thumbMode&&!dim)litQ(q);
      app.ctx.fillStyle=`rgba(255,255,255,${.1+f.f*.12})`;app.ctx.beginPath();app.ctx.moveTo(q[0][0],q[0][1]);app.ctx.lineTo(q[0][0]+(q[1][0]-q[0][0])*.45,q[0][1]+(q[1][1]-q[0][1])*.45);app.ctx.lineTo(q[3][0]+(q[2][0]-q[3][0])*.15,q[3][1]+(q[2][1]-q[3][1])*.15);app.ctx.lineTo(q[3][0],q[3][1]);app.ctx.closePath();app.ctx.fill();
      line(q[0],q[3],'#2a2420',.7)}
    line(P(f.a[0],f.a[1],z1),P(f.b[0],f.b[1],z1),'#2a2420',.8)}
}
/* painted buildings (#55): pictures, not canvas drawing. k = world px per picture px (the platform fills the footprint),
   (ax,ay) = the platform centre on the ground in the picture. One picture for every level for now; level pictures come later */
const pic=(src,k,ax,ay,sy=1)=>{const img=new Image();img.src=src;return{img,k,ax,ay,sy}};
/* the designs of each building; the first is the one it has until its owner picks another. Each is a picture (p) that fills its
   tiles exactly. The ids stay as they were when there were more designs: saves, fits and
   plate masks use them. A building whose saved design is gone gets the first one */
export const DESIGNS={
  hq:[{id:'alt2',n:'Helix Tower 3',p:pic(hq3Url,128/831,423.4,929.9,.5/.5663)}],
  habitat:[{id:'alt1',n:'Painted',p:pic(habitat2Url,.1002,319.5,448.6,.929)}],
  drill:[{id:'alt4',n:'New',p:pic(drill5Url,64/640,319.4,380.0,.5/.5983)},{id:'alt2',n:'New 2',p:pic(drill3Url,64/640,319.4,298.1,.5/.5953)},{id:'alt3',n:'New 3',p:pic(drill4Url,64/640,319.5,331.2,.5/.5962)}],
  shieldgen:[{id:'alt1',n:'New',p:pic(shieldgen3Url,64/640,319.5,400.0,.5/.5694)}],
  hacker:[{id:'alt2',n:'New',p:pic(hacker3Url,64/640,319.4,454.8,.5/.5671)}],
  bank:[{id:'painted',n:'New',p:pic(bankUrl,64/640,319.8,363.3,.5/.5301)}],
  storage:[{id:'painted',n:'New',p:pic(storageUrl,.1002,319.5,337.7,.84)}],
  fashion:[{id:'painted',n:'New',p:pic(fashionUrl,64/640,319.3,299.1,.5/.5171)}],
  solar:[{id:'alt1',n:'New',p:pic(solar2Url,64/640,319.2,341.6,.5/.5955)}],
  extractor:[{id:'alt1',n:'New',p:pic(extractor2Url,64/639.5,319.5,399.6,.5/.538)}],
  greenhouse:[{id:'alt1',n:'New',p:pic(greenhouse2Url,64/640,319.2,264.5,.5/.5955)}],
  mine:[{id:'alt1',n:'New',p:pic(mine2Url,64/640,319.3,273.5,.5/.5958)}],
  turret:[{id:'alt1',n:'New',p:pic(turret2Url,64/640,319.2,273.9,.5/.5952)}],
  missile:[{id:'alt1',n:'New',p:pic(missile2Url,64/640,319.2,375.8,.5/.5953)}],
  railgun:[{id:'alt1',n:'New',p:pic(railgun2Url,64/640,319.5,286.4,.5/.5770)}],
  lab:[{id:'alt1',n:'New',p:pic(lab2Url,64/640,319.3,422.9,.5/.5578)}],
  hangar:[{id:'alt1',n:'New',p:pic(hangar2Url,128/1150,576,476.9,.5/.5826)}],
  reactor:[{id:'alt1',n:'New',p:pic(reactor2Url,128/960,479.3,621.7,.5/.5700)}],
  terraform:[{id:'alt1',n:'New',p:pic(terraform2Url,128/960,479.8,382.9,.5/.5622)}],
  spaceport:[{id:'alt1',n:'New',p:pic(spaceport3Url,128/960,479.2,592.8,.5/.5699)}],
  ring:[{id:'alt1',n:'New',p:pic(ring4Url,128/960,478.9,443.9,.5/.5699)}],
  elevator:[{id:'alt1',n:'New',p:pic(elevator3Url,128/960,479.1,630,.5/.5694)}],
  gate:[{id:'alt1',n:'New',p:pic(gate2Url,128/960,479,601.4,.5/.5696)}],
  mirror:[{id:'alt1',n:'New',p:pic(mirror2Url,128/960,480,389,.5/.5696)}]};
export const PICTURES=Object.values(DESIGNS).flat().map(d=>d.p);
const design=b=>{const l=DESIGNS[b.type];return l.find(d=>d.id===b.style)||l[0]};
export const designId=b=>design(b).id;
export const basePic=b=>design(b).p;
// picOf also applies the owner's fit for that design (see fit.ts)
export const fitSig=b=>{const f=fits[fitKey(b.type,designId(b))];return f?f.k+','+f.ax+','+f.ay+','+f.sy:''}; // so only buildings of the fitted design redraw
export const picOf=b=>{const p=basePic(b),f=fits[fitKey(b.type,designId(b))];return f?{...p,...f}:p};
/* hidden base plates (b.bare): each of these designs has a mask, made by hand, that keeps the building and drops the plate painted
   under it. Masks load when a building first needs one; until then it shows with its plate */
const MASKS=import.meta.glob('../assets/bare/*.webp',{eager:true,query:'?url',import:'default'});
const BARE={habitat:'alt1 habitat2',hq:'alt2 hq3',drill:'alt4 drill5',hacker:'alt2 hacker3',bank:'painted bank',fashion:'painted fashion',storage:'painted storage',
  extractor:'alt1 extractor2',solar:'alt1 solar2',greenhouse:'alt1 greenhouse2',mine:'alt1 mine2',turret:'alt1 turret2',missile:'alt1 missile2',railgun:'alt1 railgun2',lab:'alt1 lab2',
  shieldgen:'alt1 shieldgen3',reactor:'alt1 reactor2',terraform:'alt1 terraform2',hangar:'alt1 hangar2',spaceport:'alt1 spaceport3',ring:'alt1 ring4',elevator:'alt1 elevator3',gate:'alt1 gate2',mirror:'alt1 mirror2'};
const bareName=b=>{const[id,n]=(BARE[b.type]||'').split(' ');return n&&designId(b)===id?n:''},bareMask={},barePic={};
export const canBare=b=>!!bareName(b);
/* the picture without its plate, or null while the plate shows */
export function bareImg(b){
  const n=b.bare?bareName(b):'';if(!n)return null;if(barePic[n])return barePic[n];
  const m=bareMask[n]||=Object.assign(new Image(),{src:MASKS[`../assets/bare/${n}.webp`]}),im=basePic(b).img;
  if(!m.complete||!m.naturalWidth||!im.complete||!im.naturalWidth)return null;
  const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const x=c.getContext('2d');
  x.drawImage(im,0,0);x.globalCompositeOperation='destination-in';x.drawImage(m,0,0,c.width,c.height);return barePic[n]=c}
export const bareSig=b=>b.bare&&canBare(b)?bareImg(b)?'bare':'bare?':'';
/* a picture in one flat colour, its light and dark kept a little: the hologram of a building to come */
const TINTS=new WeakMap();
function tinted(im,col){let m=TINTS.get(im);if(!m)TINTS.set(im,m={});if(m[col])return m[col];
  const c=document.createElement('canvas');c.width=(im.naturalWidth||im.width)/2;c.height=(im.naturalHeight||im.height)/2;const x=c.getContext('2d');
  x.drawImage(im,0,0,c.width,c.height);x.globalCompositeOperation='source-atop';x.globalAlpha=.72;x.fillStyle=col;x.fillRect(0,0,c.width,c.height);return m[col]=c}
/* draws the building's picture, all in one colour with tint */
/* the weapons that turn, drawn on top of their building's picture: 48 directions each, on a sheet of 8 by 6. In the picture's px:
   at = the middle of the turntable, box = a frame around it, rest = the direction in the Build menu, and for shots the barrel's tip:
   how far out, how far to the side and how high; kick = how far the barrel jumps back */
const gun=(url,at,box,rest,tip,kick)=>({img:Object.assign(new Image(),{src:url}),at,box,rest,tip,kick});
export const GUN_N=48,GUNS={
  turret:gun(gunTurretUrl,[320,150],[-280,-250,560,360],1.7,[272,25,85],15),
  railgun:gun(gunRailUrl,[312,212],[-240,-240,480,320],1.57,[228,29,97],24),
  missile:gun(gunMissileUrl,[315,232],[-120,-250,240,310],-1.3,[105,32,227],0)};
export const gunOf=b=>{const g=GUNS[b.type];return g&&g.img.complete&&g.img.naturalWidth?g:null};
/* a weapon is turned live, apart from its building, while that works (aimGun in scene.ts); otherwise it is part of the drawing */
export const gunLive=b=>b.state==='active'&&!(b.upg>0)&&!!gunOf(b);
export const gunFrame=ang=>((Math.round((ang+Math.PI/4)/TAU*GUN_N)%GUN_N)+GUN_N)%GUN_N;
/** draws one frame with the turntable's middle at the origin, in the picture's px */
export function drawGun(c,g,f,im=g.img){const w=(im.naturalWidth||im.width)/8,h=(im.naturalHeight||im.height)/6;c.drawImage(im,f%8*w,Math.floor(f/8)*h,w,h,...g.box)}
/** a building's picture with its weapon, for use outside the map: the canvas and how many px it reaches above the picture */
export function armedPic(type,ang){const g=gunOf({type}),im=DESIGNS[type][0].p.img;if(!g||!im.naturalWidth)return null;
  const c=document.createElement('canvas'),top=Math.max(0,-(g.at[1]+g.box[1]));c.width=im.naturalWidth;c.height=im.naturalHeight+top;const x=c.getContext('2d');
  x.drawImage(im,0,top);x.translate(g.at[0],g.at[1]+top);drawGun(x,g,gunFrame(ang));return{c,top}}
function drawPic(b,cx,cy,tint){const p=picOf(b);if(p.img.complete){const[px,py]=P(cx,cy);const im=bareImg(b)||p.img;app.ctx.drawImage(tint?tinted(im,tint):im,px-p.ax*p.k,py-p.ay*p.k*p.sy,p.img.naturalWidth*p.k,p.img.naturalHeight*p.k*p.sy);
  const g=gunOf(b);if(g&&!app.noGun){const c=app.ctx;c.save();c.translate(px+(g.at[0]-p.ax)*p.k,py+(g.at[1]-p.ay)*p.k*p.sy);c.scale(p.k,p.k*p.sy);drawGun(c,g,gunFrame(app.thumbMode||!b.id?g.rest:b.ang||0),tint?tinted(g.img,tint):g.img);c.restore()}}}
app.thumbMode=false;app.noGun=false;
/* corridors: habitats side by side join up, each drawing its half of the tube */
const joinsUp=b=>b.type==='habitat',
  DIRS=[[1,0],[0,1],[-1,0],[0,-1]];
/** which sides (east, south, west, north) have a joined neighbour, as '0101'; part of the bake key */
export function links(b){if(!joinsUp(b)||!app.S||b.state==='building')return'';
  return DIRS.map(([dx,dy])=>app.S.b.some(o=>o!==b&&joinsUp(o)&&o.state!=='building'&&o.gx===b.gx+dx&&o.gy===b.gy+dy)?1:0).join('')}
function hull(pts){pts=pts.slice().sort((p,q)=>p[0]-q[0]||p[1]-q[1]);const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const half=list=>{const h=[];for(const p of list){while(h.length>=2&&cr(h[h.length-2],h[h.length-1],p)<=0)h.pop();h.push(p)}h.pop();return h};
  return half(pts).concat(half(pts.slice().reverse()))}
/** a barrel vault lying on the ground from grid point a to b (along x or y) */
function vault(a,b,r,z0){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),ux=(b[0]-a[0])/len,uy=(b[1]-a[1])/len,px=Math.abs(uy),py=Math.abs(ux),zr=r*HW*1.15,N=12;
  const at=(g,th)=>P(g[0]+px*r*Math.cos(th),g[1]+py*r*Math.cos(th),z0+zr*Math.sin(th));
  const arc=(g,t0=0,t1=Math.PI)=>{const o=[];for(let i=0;i<=N;i++)o.push(at(g,t0+(t1-t0)*i/N));return o};
  const sh=hull(arc(a).concat(arc(b))),top=Math.min(...sh.map(p=>p[1])),bot=Math.max(...sh.map(p=>p[1]));
  poly(sh,lg([0,top],[0,bot],[[0,'#ffffff'],[.55,'#eef1f3'],[1,'#bcc6cc']]),false);
  // ribs: only the half that faces the viewer on a solid tube
  const ribs=Math.max(2,Math.round(len*9));app.ctx.lineWidth=.6;app.ctx.strokeStyle='rgba(140,152,160,.7)';
  for(let i=0;i<=ribs;i++){const f=i/ribs,g=[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f],pt=arc(g,0,Math.PI*.62);app.ctx.beginPath();pt.forEach((p,k)=>k?app.ctx.lineTo(p[0],p[1]):app.ctx.moveTo(p[0],p[1]));app.ctx.stroke()}
  line(at(a,Math.PI*.42),at(b,Math.PI*.42),'rgba(255,255,255,.85)',1.1);
  neon(at(a,Math.PI*.2),at(b,Math.PI*.2),BLUEN,.8);
  // the end facing the viewer
  {const e=ux+uy>0?b:a,c=arc(e);poly(c,'#dfe4e7',false);app.ctx.strokeStyle='#aab4ba';app.ctx.lineWidth=.9;app.ctx.beginPath();c.forEach((p,k)=>k?app.ctx.lineTo(p[0],p[1]):app.ctx.moveTo(p[0],p[1]));app.ctx.stroke()}
}
/** corridor stubs from the middle of a 1x1 building to each joined side; back ones go under the building, front ones over it */
function corridors(b,front,from){const lk=links(b);if(!lk)return;const cx=b.gx+.5,cy=b.gy+.5;
  DIRS.forEach(([dx,dy],i)=>{if(lk[i]!=='1'||(i<2)!==front)return;vault([cx+dx*from,cy+dy*from],[cx+dx*.5,cy+dy*.5],.13,1.6)})}
/* the Command Center stands on 3x3 tiles (#100): its 2x2 drawings and picture scaled by HQK about its back corner, height included */
export const HQK=1.5;
function hqScaled(b,f){if(b.type!=='hq')return f();const[ox,oy]=P(b.gx,b.gy);app.ctx.save();app.ctx.translate(ox,oy);app.ctx.scale(HQK,HQK);app.ctx.translate(-ox,-oy);try{return f()}finally{app.ctx.restore()}}
export function drawBuilding(b,t){app.TEX=!app.thumbMode;try{hqScaled(b,()=>drawBuildingInner(b,t))}finally{app.TEX=false}}
function drawBuildingInner(b,t){
  const d=DEF[b.type],s=b.type==='hq'?2:d.size,x0=b.gx,y0=b.gy,x1=x0+s,y1=y0+s,cx=x0+s/2,cy=y0+s/2;
  if(b.state==='building'||b.state==='repair'&&!b.done){drawSite(b,t);return}
  const joins=b.type==='habitat';
  if(joins)corridors(b,false,.3);
  drawPic(b,cx,cy);
  if(joins)corridors(b,true,.3);
  if(b.state==='damaged'){
    const[x,y]=P(cx,cy,10);app.ctx.fillStyle='rgba(30,12,10,.38)';app.ctx.beginPath();app.ctx.ellipse(x,y,s*30,s*16,0,0,TAU);app.ctx.fill();
    for(let i=0;i<4;i++){const ph=(t*.5+i/4+b.id*.13)%1;app.ctx.fillStyle=`rgba(60,55,55,${.55*(1-ph)})`;app.ctx.beginPath();app.ctx.arc(x+Math.sin(i*2+t)*6+ph*8,y-10-ph*40,5+ph*11,0,TAU);app.ctx.fill()}
    const fl=.6+.4*Math.sin(t*14+b.id);app.ctx.fillStyle=`rgba(255,140,50,${fl})`;app.ctx.beginPath();app.ctx.arc(x-4,y-4,3.5,0,TAU);app.ctx.fill();app.ctx.fillStyle=`rgba(255,220,120,${fl})`;app.ctx.beginPath();app.ctx.arc(x-4,y-5,1.6,0,TAU);app.ctx.fill();
  }
}

/* how far a building site has come: u = how much of the base plate is laid, z = how high the building is printed */
export function siteAt(b){const H=bHeight(b)+4;if(b.state==='repair')return{H,u:1,z:H*b.prog};
  const p=b.prog,k=Math.max(0,(p-.14)/.86);return{H,u:Math.min(1,p/.14),z:H*k}}
/* a building site: the finished building, cut off at the height that is printed so far, and its hologram above that.
   A building under repair shows burnt above the line. The drones and the glowing layer are drawn live (workSite in scene.ts) */
function drawSite(b,t){
  const s=DEF[b.type].size,x0=b.gx,y0=b.gy,x1=x0+s,y1=y0+s,cx=x0+s/2,cy=y0+s/2,{H,u,z}=siteAt(b),c=app.ctx,rep=b.state==='repair',done=Object.assign({},b,{state:'active',done:1});
  // the same extent from first to last, so the texture always has room
  c.fillStyle='rgba(0,0,0,.02)';{const a=P(x0,y1),r=P(x1,y0),q=P(x1,y1);c.fillRect(a[0]-3,P(x0,y0)[1]-H-4,r[0]-a[0]+6,2);c.fillRect(q[0],q[1]+5,2,2)}
  if(!rep){poly([P(x0+.04,y0+.04),P(x1-.04,y0+.04),P(x1-.04,y1-.04),P(x0+.04,y1-.04)],'rgba(34,40,62,.34)');
    c.setLineDash([5,3.5]);poly([P(x0+.06,y0+.06),P(x1-.06,y0+.06),P(x1-.06,y1-.06),P(x0+.06,y1-.06)],null,'rgba(120,235,250,.75)');c.setLineDash([])}
  // above the line: hologram, or the burnt building
  c.save();c.globalAlpha=rep?1:.3+.05*Math.sin(t*5+b.id);
  drawPic(done,cx,cy,rep?'#2b2430':'#3fd6f2');c.restore();
  // below it: the real thing. The cut follows the outline of a block as high as the line
  const m=.5*(1-u),a=x0-.02+m*s,e=y0-.02+m*s,g=x1+.02-m*s,h=y1+.02-m*s,pad=u<1?0:16;
  c.save();c.beginPath();[P(a,h,z),P(a,e,z),P(g,e,z),P(g,h,0),P(a,h,0)].forEach((p,i)=>i===2?(c.lineTo(p[0],p[1]),c.lineTo(...P(g,e,0)),c.lineTo(P(g,e,0)[0]+pad,P(g,e,0)[1]+pad)):i===3?c.lineTo(p[0],p[1]+pad):i===4?(c.lineTo(p[0]-pad,p[1]+pad),c.lineTo(p[0],p[1])):c.lineTo(p[0],p[1]));c.closePath();c.clip();
  drawBuildingInner(done,t);c.restore();
}
export const upTime=b=>(DEF[b.type].time*(b.lvl+1)||12*(b.lvl+1))*(tech('nano')?.75:1);
