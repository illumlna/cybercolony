// @ts-nocheck -- moved out of the old one-file game; to be typed module by module (#2)
/** The frame: baking art into Phaser textures and drawing the scene */
import { DEF, N, TAU } from '../sim/defs';
import { droneZ } from '../sim/raids';
import { app } from '../game/state';
import { HH, HW, P, cam, clamp } from '../game/env';
import { WORLD, area, dayInfo, maxHp, occAt, stormLeft } from '../game/colony';
import { TEAL, TH, blackout, hex, poly } from '../art/kit';
import wheelUrl from '../assets/buildings/mine-wheel.webp';
import glassUrl from '../assets/buildings/mirror-glass.webp';
import portalUrl from '../assets/buildings/gate-portal.webp';
import cabinUrl from '../assets/buildings/elevator-cabin.webp';
import portShipUrl from '../assets/buildings/spaceport-ship.webp';
import { DESIGNS, picOf, fitSig, bareSig, designId, GUN_N, gunOf, gunLive, gunFrame, drawGun, drawBuilding, drawShadow, links, upTime, bHeight, siteAt } from '../art/buildings';
import { PEOPLE, PH, buildPaths, crystalDeposit, drawPerson, drawRoad, roadTiles, roadsReady, depthB, drawAstronaut, drawBoulder, drawLamp, drawPaths, MOONISO, MT } from '../art/ground';
import { carBack, carFace, carPic, collectLights, drawCar, drawDrone, droneLeft, dronePic, drawRover, missionPos, roverFrame } from '../art/units';

/* ---------- render: the Phaser stage (src/render/stage.ts), fed by the procedural art above ----------
   Buildings, rocks, lamps, colonists, rovers, drones and the ship are drawn once into textures with the
   same canvas code as before; the ground (paths, shadows, crystals, the colony boundary) is one texture
   rebaked when it changes. A building is rebaked when its look changes (level, state, progress, aim)
   and, round-robin, a couple per frame so its animations keep moving. Effects are WebGL graphics. */
const BS=2,GS=1.5; // texture pixels per world pixel: base for buildings, ground
const TEX_MAX=4096,TEX_BUDGET=96e6; // ponytail: 96 MB of on-screen building canvases suits an iPhone; lower it if Safari drops the context
app.terrCanvas=null;app.groundSig='';app.ghostSig='';app.bakeAt=0;
const BC=new Map(),SHAPES=new Map(),BOX=new Map(),DRAW=new Map(),COL=6;
/* texture pixels per world pixel for the current zoom. Steps of 2, so a texture is never minified more than 2:1 (no mipmaps) */
const zoomScale=()=>{const v=cam.z*app.dpr;return v<=2?2:v<=4?4:8};
const onScreen=b=>{const m=40,w=app.VW/cam.z,h=app.VH/cam.z,l=app.stage.left,t=app.stage.top;return b.x<l+w+m&&b.x+b.w>l-m&&b.y<t+h+m&&b.y+b.h>t-m};
function bakeInto(key,box,scale,draw,mask){
  const c=app.stage.canvas(key,Math.max(1,Math.ceil(box.w*scale)),Math.max(1,Math.ceil(box.h*scale)));
  c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';c.clearRect(0,0,c.canvas.width,c.canvas.height);
  c.setTransform(scale,0,0,scale,-box.x*scale,-box.y*scale);
  const main=app.ctx;app.ctx=mask?blackout(c):c;app.MASK=!!mask;
  try{draw()}finally{app.ctx=main;app.MASK=false}
  app.stage.refresh(key);
}
/* a sprite baked once around the world origin; box is relative to where it is drawn */
function bakeOnce(key,box,draw,cap){if(BOX.has(key))return;BOX.set(key,box);DRAW.set(key,[draw,cap||8])}
/* the texture of a sprite at the current zoom, baked the first time that zoom step needs it */
function tx(key){const[draw,cap]=DRAW.get(key),s=Math.min(zoomScale(),cap),k=key+'@'+s;if(!app.stage.has(k))bakeInto(k,BOX.get(key),s,draw);return k}
function spr(key,x,y,depth,o){const b=BOX.get(key),s=(o&&o.s)||1,k=tx(key),X=x+b.x*s,Y=y+b.y*s,w=b.w*s,h=b.h*s;app.stage.img(k,X,Y,depth,Object.assign({w,h},o));return[k,X,Y,w,h]}

const stateClass=b=>b.state==='building'||b.state==='repair'?'b':b.upg>0?'u':b.state==='damaged'?'d':'a';
/* the drawn extent of a building look, measured once from its pixels */
function shapeOf(b,t){
  const k=b.type+'|'+b.lvl+'|'+(b.style||'')+(picOf(b)?.img.complete?'+':'')+(gunOf(b)?'g':'')+'|'+stateClass(b)+'|'+links(b)+'|'+fitSig(b)+bareSig(b);let m=SHAPES.get(k);if(m)return m;
  const s=DEF[b.type].size,o=P(b.gx,b.gy),x0=Math.floor(P(b.gx,b.gy+s)[0]-140),x1=Math.ceil(P(b.gx+s,b.gy)[0]+140),y0=Math.floor(o[1]-560),y1=Math.ceil(P(b.gx+s,b.gy+s)[1]+80);
  const c=document.createElement('canvas');c.width=x1-x0;c.height=y1-y0;const cx=c.getContext('2d',{willReadFrequently:true});cx.setTransform(1,0,0,1,-x0,-y0);
  const main=app.ctx;app.ctx=cx;
  try{drawBuilding(b,t)}finally{app.ctx=main}
  const W=c.width,d=cx.getImageData(0,0,W,c.height).data;let a=W,top=c.height,r=-1,q=-1;
  for(let y=0;y<c.height;y++)for(let x=0;x<W;x++)if(d[(y*W+x)*4+3]>2){if(x<a)a=x;if(x>r)r=x;if(y<top)top=y;if(y>q)q=y}
  const pad=14;m=r<0?{dx:-40,dy:-60,w:80,h:80}:{dx:x0+a-pad-o[0],dy:y0+top-pad-o[1],w:r-a+1+pad*2,h:q-top+1+pad*2};
  // the top drawn pixel of every COL-wide column, from the box's top-left: the sky planet fades only where a building really reaches (#43)
  if(r>=0){m.cols=[];for(let x=a;x<=r;x++){const i=Math.floor((x-a+pad)/COL);for(let y=top;y<=q;y++)if(d[(y*W+x)*4+3]>2){const v=y-top+pad;if(!(m.cols[i]<=v))m.cols[i]=v;break}}}
  SHAPES.set(k,m);return m;
}
function bSig(b){
  return[fitSig(b),bareSig(b),b.type,b.gx,b.gy,b.lvl,b.style||'',!!picOf(b)?.img.complete,links(b),b.state,b.state==='building'||b.state==='repair'?Math.round(b.prog*48):0,b.upg>0,
    gunLive(b)?'live':gunOf(b)?gunFrame(b.ang||0):'',!!app.mission,b.type==='lab'&&!!app.S.rs,b.type==='solar'&&stormLeft()>0].join('|')}
function bakeBuilding(b,t,s){
  const m=shapeOf(b,t),o=P(b.gx,b.gy),box={x:o[0]+m.dx,y:o[1]+m.dy,w:m.w,h:m.h},e=BC.get(b.id);
  s=Math.min(s,TEX_MAX/Math.max(box.w,box.h));
  bakeInto('b'+b.id,box,s,()=>{app.noGun=gunLive(b);try{drawBuilding(b,t)}finally{app.noGun=false}});
  BC.set(b.id,Object.assign(e||{},{sig:bSig(b),box,t,s,cols:m.cols}));
}
function bakeMask(b,t,e){bakeInto('m'+b.id,e.box,Math.min(e.s,4),()=>drawBuilding(b,t),true);e.msig=e.sig;e.mt=t}
function syncBuildings(t,night){
  const ids=new Set(app.S.b.map(b=>b.id));
  for(const id of [...BC.keys()])if(!ids.has(id)){BC.delete(id);app.stage.drop('b'+id);app.stage.drop('m'+id)}
  // sharp on screen, as far as the memory budget allows; base scale off screen
  let want=zoomScale(),area=0;
  for(const e of BC.values())if(onScreen(e.box))area+=e.box.w*e.box.h;
  while(want>BS&&area*want*want*4>TEX_BUDGET)want/=2;
  const sOf=b=>{const e=BC.get(b.id);return !e||onScreen(e.box)?want:BS};
  for(const b of app.S.b){const e=BC.get(b.id);if(!e||e.sig!==bSig(b))bakeBuilding(b,t,sOf(b))}
  // masks exist only at night
  if(!night)for(const[id,e]of BC)if(e.msig){e.msig=null;app.stage.drop('m'+id)}
  const now=performance.now();if(now<app.bakeAt)return;
  // the rest shares a slice of frame time: resolution changes first, then the night masks, then animation, oldest first
  // ponytail: bakes wait 7x their own cost, so about an eighth of the frame at most; moving neon and screens into GPU tints would free the rest
  const rank=b=>{const e=BC.get(b.id),w=Math.min(sOf(b),TEX_MAX/Math.max(e.box.w,e.box.h));return w!==e.s?0:night&&e.msig!==e.sig?1:night&&onScreen(e.box)&&t-e.mt>1?2:onScreen(e.box)&&t-e.t>1/15?3:9};
  const todo=app.S.b.map(b=>[rank(b),b]).filter(r=>r[0]<9).sort((x,y)=>x[0]-y[0]||BC.get(x[1].id).t-BC.get(y[1].id).t);
  for(const[r,b]of todo){if(r===1||r===2)bakeMask(b,t,BC.get(b.id));else bakeBuilding(b,t,sOf(b));if(performance.now()-now>3)break}
  app.bakeAt=performance.now()+(performance.now()-now)*7;
}

/* the ground: everything flat under the buildings */
const GB=(()=>{const l=P(0,N)[0],r=P(N,0)[0],tp=P(0,0)[1],bt=P(N,N)[1];return{x:l-60,y:tp-60,w:r-l+120,h:bt-tp+120}})();
function groundKey(){
  return app.S.b.map(b=>b===app.movingB?'-':b.type+b.gx+','+b.gy+':'+b.lvl+b.state[0]+(b.style||'')+bareSig(b)).join('|')+'#'+area().a+','+area().b+'#'+!!(app.gridOn||app.placing||app.editMode||app.fitting)+'#'+app.S.cleared.length+'#'+roadsReady();
}
function bakeGround(){
  bakeInto('ground',GB,GS,()=>{
    const A=area();
    if(A.a>0){app.ctx.beginPath();const o=[P(0,0),P(N,0),P(N,N),P(0,N)],i=[P(A.a,A.a),P(A.a,A.b),P(A.b,A.b),P(A.b,A.a)];
      app.ctx.moveTo(o[0][0],o[0][1]);for(const p of o.slice(1))app.ctx.lineTo(p[0],p[1]);app.ctx.closePath();app.ctx.moveTo(i[0][0],i[0][1]);for(const p of i.slice(1))app.ctx.lineTo(p[0],p[1]);app.ctx.closePath();
      app.ctx.fillStyle=WORLD==='moon'?'rgba(10,12,20,.16)':'rgba(60,22,10,.16)';app.ctx.fill('evenodd')}
    app.ctx.setLineDash([6,6]);poly([P(A.a,A.a),P(A.b,A.a),P(A.b,A.b),P(A.a,A.b)],null,'rgba(255,236,214,.38)');app.ctx.setLineDash([]);
    if(app.gridOn||app.placing||app.editMode||app.fitting){app.ctx.strokeStyle='rgba(255,240,222,.18)';app.ctx.lineWidth=.8;app.ctx.beginPath();
      for(let i=A.a;i<=A.b;i++){let a=P(i,A.a),b=P(i,A.b);app.ctx.moveTo(a[0],a[1]);app.ctx.lineTo(b[0],b[1]);a=P(A.a,i);b=P(A.b,i);app.ctx.moveTo(a[0],a[1]);app.ctx.lineTo(b[0],b[1])}app.ctx.stroke()}
    drawPaths();
    for(let x=0;x<N;x++)for(let y=0;y<N;y++)if(app.tiles[x][y].t==='crystal'&&!occAt(x,y))crystalDeposit(x,y,0);
    for(const b of app.S.b)if(b!==app.movingB)drawShadow(b,false);
  });
  bakeInto('sunShadow',GB,.75,()=>{for(const b of app.S.b)if(b!==app.movingB)drawShadow(b,true)});
}

/* sprites that never change */
function bakeSprites(){
  bakeOnce('lamp',{x:-6,y:-26,w:18,h:30},()=>drawLamp(0,0,0));
  for(const col of['#ff6fb0','#a98bff'])for(let f=0;f<8;f++)bakeOnce('astro'+col+f,{x:-6,y:-14,w:12,h:17},()=>drawAstronaut({x:0,y:0,c:col},f/8*TAU/9));
  for(const[a,k]of[[0,'x1'],[Math.PI,'x-1'],[Math.PI/2,'y1'],[-Math.PI/2,'y-1']]){
    bakeOnce('rover'+k,{x:-24,y:-28,w:48,h:40},()=>drawRover({x:0,y:0,a,wait:1},0));
    for(let f=0;f<RF;f++)bakeOnce('rover'+k+'m'+f,{x:-24,y:-28,w:48,h:40},()=>drawRover({x:0,y:0,a,wait:0},f/RF*TAU/36))}
  for(const[kind,size]of[['scout',1.35],['heavy',1.8],['lancer',1.15],['siege',2.4],['boss',3]]){const z=droneZ({kind}),[F,T]=DF[kind];
    for(let f=0;f<F;f++)bakeOnce('drone'+kind+f,{x:-52,y:-z-38,w:124,h:z+50},()=>drawDrone({x:0,y:0,kind,size,bob:0,flash:0,hp:1,max:1},f/F*T),4)}
}
const rockKey=(x,y,k)=>{const key='rock'+x+','+y+','+k;if(!BOX.has(key)){const[sx,sy]=P(x+.5,y+.55);bakeOnce(key,{x:sx-26,y:sy-24,w:58,h:38},()=>drawBoulder(x,y,k),4)}return key};
/* animation frames: rover wheels (3 spokes turning at 12 rad/s repeat every TAU/36 s); drone rotors (a 2-blade line
   at 38 rad/s repeats every PI/38 s); the boss's ring of lights, looped over 3 s (a small jump at the seam) */
const RF=6,DF={scout:[4,Math.PI/38],heavy:[4,Math.PI/38],lancer:[4,Math.PI/38],siege:[4,Math.PI/38],boss:[24,3]};
const roverKey=(v,t)=>{const{ax,dir}=roverFrame(v),c=carPic(v);
  if(c){const back=carBack(v),key='car'+v.k+(back?'b':'')+(ax?'r':'l');bakeOnce(key,{x:-12,y:-18,w:24,h:26},()=>drawCar(back||c,ax));return key}
  return'rover'+(ax?'x':'y')+dir+(v.wait<=0?'m'+Math.floor(t*36/TAU*RF)%RF:'')};
/* a painted drone is one picture per side it flies to, baked once its picture is in */
const droneKey=(d,t)=>{if(dronePic(d.kind)){const l=droneLeft(d),key='dpic'+d.kind+(l?'l':'r'),z=droneZ(d);
    if(!BOX.has(key))bakeOnce(key,{x:-62,y:-z-46,w:136,h:z+64},()=>drawDrone({x:0,y:0,kind:d.kind,size:d.size,ang:l?Math.PI:0,bob:0,flash:0,hp:1,max:1},0));return key}
  const[F,T]=DF[d.kind];return'drone'+d.kind+Math.floor(t/T*F)%F};
/* a painted colonist once its picture is in, facing the way it walks; it bobs a little in step */
const pedKey=c=>{const im=PEOPLE[(c.p??0)%16];if(!im.complete||!im.naturalWidth)return null;const f=(c.tx+.5-c.x)-(c.ty+.5-c.y)>0,key='ped'+(c.p??0)%16+(f?'r':'');
  if(!BOX.has(key)){const w=im.naturalWidth*PH/im.naturalHeight;bakeOnce(key,{x:-w/2-1,y:-PH-1,w:w+2,h:PH+2},()=>drawPerson((c.p??0)%16,f))}return key};
const astroKey=(c,t)=>'astro'+c.c+(Math.floor(((((t*9+c.x*5)%TAU)+TAU)%TAU)/TAU*8)%8);

/* the digging wheel of the painted Ore Mine turns while the mine works: 30 frames, 6 a row, cover one sixth of a turn.
   A frame is a cut of the mine's picture (x, y, w, h in picture px) with the parts in front of the wheel left out */
const WHEEL={img:new Image(),x:212,y:138,w:112,h:148,n:30,fps:18};WHEEL.img.src=wheelUrl;
function mineWheel(b,t,depth){
  if(b.type!=='mine'||b.state!=='active'||b.upg>0||designId(b)!=='alt1'||!WHEEL.img.complete||!WHEEL.img.naturalWidth)return;
  const p=picOf(b),kx=p.k,ky=p.k*p.sy,f=Math.floor(t*WHEEL.fps+b.id*7)%WHEEL.n,key='wheel'+f+'|'+fitSig(b),w=WHEEL.w*kx,h=WHEEL.h*ky,[px,py]=P(b.gx+.5,b.gy+.5);
  bakeOnce(key,{x:0,y:0,w,h},()=>app.ctx.drawImage(WHEEL.img,f%6*WHEEL.w,Math.floor(f/6)*WHEEL.h,WHEEL.w,WHEEL.h,0,0,w,h));
  spr(key,px+(WHEEL.x-p.ax)*kx,py+(WHEEL.y-p.ay)*ky,depth);
}

/* the see-through force field over the Shield Generator while it runs: a faint dome, cells that light up in turn and a ring that
   climbs from the ground to the top. Brighter in a raid. Only for the pictures without a painted bubble of their own.
   The dome stands on the tile's middle: SH_A wide and SH_B deep on the ground (half axes), SH_H tall, in world px */
const SH_A=25.5,SH_B=12.5,SH_H=46,SH_G=4,shBox={x:-SH_A-2,y:-SH_H-2,w:SH_A*2+4,h:SH_H+SH_B+4};
const shPath=c=>{c.beginPath();c.ellipse(0,0,SH_A,SH_H,0,Math.PI,TAU);c.ellipse(0,0,SH_A,SH_B,0,0,Math.PI);c.closePath()};
function shDome(){const c=app.ctx;c.save();shPath(c);c.clip();
  c.translate(0,-SH_H*.37);c.scale(1,1.15);const g=c.createRadialGradient(0,0,6,0,0,SH_A*1.02);
  g.addColorStop(0,'rgba(90,205,255,.03)');g.addColorStop(.7,'rgba(90,205,255,.1)');g.addColorStop(1,'rgba(110,220,255,.4)');c.fillStyle=g;c.fillRect(-60,-60,120,120);c.restore();
  c.save();shPath(c);c.strokeStyle='rgba(95,215,255,.28)';c.lineWidth=2.4;c.stroke();c.strokeStyle='rgba(190,245,255,.85)';c.lineWidth=.7;c.stroke();
  c.strokeStyle='rgba(255,255,255,.6)';c.lineWidth=1.5;c.lineCap='round';c.beginPath();c.ellipse(0,0,SH_A*.82,SH_H*.86,0,Math.PI*1.2,Math.PI*1.36);c.stroke();c.restore()}
/* the cells of one group: a flat honeycomb bent over the dome, so cells get narrower towards its edge */
function shCells(grp){const c=app.ctx,q=.17,R=q/Math.sqrt(3)*.98;c.save();shPath(c);c.clip();c.lineWidth=.45;c.strokeStyle='rgba(185,245,255,.9)';c.fillStyle='rgba(110,220,255,.3)';
  for(let j=-11;j<=11;j++)for(let i=-10;i<=10;i++){if((((i*7+j*13+i*j*3)%SH_G)+SH_G)%SH_G!==grp)continue;
    const hx=(i+(j&1)/2)*q,hy=j*q*.866;if(Math.hypot(hx,hy)>1.35)continue;
    c.beginPath();for(let k=0;k<6;k++){const a=Math.PI/6+k*Math.PI/3,u=hx+R*Math.cos(a),v=hy+R*Math.sin(a),d=Math.hypot(u,v)||1e-6,m=Math.sin(Math.min(d,Math.PI/2))/d,Y=v*m;
      c.lineTo(u*m*SH_A,-SH_H*.37+Y*(Y<0?SH_H*.63:SH_H*.37+SH_B))}
    c.closePath();c.fill();c.stroke()}
  c.restore()}
function shRing(front){const c=app.ctx;c.save();for(const[w,s]of[[2.6,'rgba(95,215,255,.3)'],[.8,'rgba(215,250,255,.95)']]){c.lineWidth=w;c.strokeStyle=s;c.beginPath();c.ellipse(0,0,SH_A,SH_B,0,front?0:Math.PI,front?Math.PI:TAU);c.stroke()}c.restore()}
function shieldField(b,t,depth){
  if(b.type!=='shieldgen'||b.state!=='active'||b.upg>0||designId(b)!=='alt1')return;
  bakeOnce('shDome',shBox,shDome);for(let g=0;g<SH_G;g++)bakeOnce('shCells'+g,shBox,()=>shCells(g));
  for(const f of[0,1])bakeOnce('shRing'+f,{x:-SH_A-2,y:-SH_B-2,w:SH_A*2+4,h:SH_B*2+4},()=>shRing(f));
  const[x,y]=P(b.gx+.5,b.gy+.5),hot=app.drones.length>0,T=hot?1.6:4,u=(t/T)%1,h=u*.96,s=Math.sqrt(1-h*h),ra=Math.min(1,u*6,(1-u)*4)*(hot?1:.7);
  spr('shRing0',x,y-h*SH_H,depth-5e-5,{s,alpha:ra*.6}); // the half behind the generator
  spr('shDome',x,y,depth+5e-5,{alpha:(hot?.95:.72)+.1*Math.sin(t*1.6)});
  for(let g=0;g<SH_G;g++)spr('shCells'+g,x,y,depth+6e-5,{alpha:(hot?.3:.12)+(hot?.45:.3)*Math.max(0,Math.sin(t*(hot?3:1.1)+g*TAU/SH_G))**2});
  spr('shRing1',x,y-h*SH_H,depth+7e-5,{s,alpha:ra});
}

/* the Fusion Reactor at work: bolts jump about in the core's window, the energy tubes and the lens breathe and light runs along
   the pipes. Every outline is in picture px of the default design and is laid over it, so it moves along with Fit picture */
const RX={core:[[404,359],[453,370],[462,359],[497,359],[507,370],[530,365],[517,387],[509,413],[507,443],[511,469],[480,472],[445,468],[441,446],[411,431],[410,403],[404,399]],hub:[477,408],
  tubes:[[[[316,224],[355,243],[325,290],[289,270]],[[283,280],[320,299],[317,341],[281,331]]],[[[588,379],[628,398],[600,448],[564,430]],[[558,444],[596,463],[592,501],[558,489]]]],lens:[694,471,34],
  pipes:[[[308,410],[302,423],[320,447],[320,540],[397,585],[540,585],[557,577],[575,548]],[[354,466],[354,535]],[[390,486],[390,555]]],bolts:8};
const rxPath=(c,q)=>{c.beginPath();q.forEach(p=>c.lineTo(p[0],p[1]));c.closePath()};
const rxGlow=(c,x,y,r,a)=>{const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(200,250,255,${a})`);g.addColorStop(.35,`rgba(90,215,255,${a*.55})`);g.addColorStop(1,'rgba(60,150,255,0)');c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)};
function rxBolts(c,n){let sd=n*97+13;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;for(let i=0;i<5;i++)rnd();
  rxPath(c,RX.core);c.clip();c.lineJoin=c.lineCap='round';const[hx,hy]=RX.hub,all=[];
  for(let i=0,m=3+n%2;i<m;i++){const a=(i+rnd()*.8)/m*TAU,L=60+rnd()*35,pts=[[hx,hy]];
    for(let s=1;s<=7;s++){const d=L*s/7,w=(rnd()-.5)*17;pts.push([hx+Math.cos(a)*d-Math.sin(a)*w,hy+Math.sin(a)*d+Math.cos(a)*w])}
    all.push([pts,1]);const[bx,by]=pts[3],ba=a+(rnd()<.5?-.8:.8);all.push([[[bx,by],[bx+Math.cos(ba)*12+rnd()*6,by+Math.sin(ba)*12],[bx+Math.cos(ba)*30,by+Math.sin(ba)*30+rnd()*8]],.6])}
  for(const[w,s]of[[9,'rgba(70,170,255,.25)'],[4.5,'rgba(120,225,255,.5)'],[1.8,'rgba(255,255,255,1)']])for(const[q,k]of all){c.lineWidth=w*k;c.strokeStyle=s;c.beginPath();q.forEach(p=>c.lineTo(p[0],p[1]));c.stroke()}
  rxGlow(c,hx,hy,26,.9)}
const along=(q,u)=>{const L=q.slice(1).map((p,i)=>Math.hypot(p[0]-q[i][0],p[1]-q[i][1]));let d=u*L.reduce((a,b)=>a+b,0),i=0;while(i<L.length-1&&d>L[i])d-=L[i++];const k=d/L[i];return[q[i][0]+(q[i+1][0]-q[i][0])*k,q[i][1]+(q[i+1][1]-q[i][1])*k]};
/* lays moving parts over a building's picture. One part: baked from picture px [x, y, w, h], shown with its middle moved to
   (mx, my) if given, s times as big, as added light unless add is false */
function partsOf(b,depth){const p=picOf(b),kx=p.k,ky=p.k*p.sy,s2=DEF[b.type].size/2,[px,py]=P(b.gx+s2,b.gy+s2),sig='|'+fitSig(b);
  return(key,[x,y,w,h],draw,alpha,mx=x+w/2,my=y+h/2,s=1,add=true)=>{bakeOnce(key+sig,{x:0,y:0,w:w*kx,h:h*ky},()=>{const c=app.ctx;c.save();c.scale(kx,ky);c.translate(-x,-y);draw(c);c.restore()});
    spr(key+sig,px+(mx-w*s/2-p.ax)*kx,py+(my-h*s/2-p.ay)*ky,depth,{alpha,s,add})}}
/* the weapons: each turns to the nearest drone, already before that is in range, looks around slowly while all is quiet, and its
   barrel jumps back with every shot. Only the picture turns; who is hit when is up to the simulation */
const AIM=new Map(),turnTo=(a,b)=>{const d=(b-a)%TAU;return d>Math.PI?d-TAU:d<-Math.PI?d+TAU:d};
function aimGun(b,t,depth){
  if(!gunLive(b))return;const g=gunOf(b),s=DEF[b.type].size/2,cx=b.gx+s,cy=b.gy+s;let m=AIM.get(b.id);if(!m)AIM.set(b.id,m={a:b.ang||0,t,cd:b.cd,kick:0});
  const dt=clamp(t-m.t,0,.1);m.t=t;let to=null,best=DEF[b.type].gun.range*(1+.12*(b.lvl-1))*2;
  for(const d of app.drones){const q=Math.hypot(d.x-cx,d.y-cy);if(q<best){best=q;to=Math.atan2(d.y-cy,d.x-cx)}}
  const d=turnTo(m.a,to??(b.ang||0)+.7*Math.sin(t*.25+b.id*1.9)),v=(to==null?.7:9)*dt;m.a+=clamp(d,-v,v);
  if(b.cd>m.cd+.1)m.kick=1;m.cd=b.cd;m.kick=Math.max(0,m.kick-dt*5);
  const f=gunFrame(m.a),h=f/GUN_N*TAU,k=g.kick*m.kick;
  partsOf(b,depth)('gun'+b.type+f,g.box,c=>drawGun(c,g,f),1,g.at[0]+g.box[0]+g.box[2]/2-Math.cos(h)*k,g.at[1]+g.box[1]+g.box[3]/2-Math.sin(h)*k*.595,1,false)}
/* where a building's shots leave its barrels, in world px; null without a weapon that turns */
function muzzle(id,side){const b=app.S.b.find(q=>q.id===id),m=AIM.get(id);if(!b||!m||!gunLive(b))return null;
  const g=gunOf(b),p=picOf(b),s=DEF[b.type].size/2,[px,py]=P(b.gx+s,b.gy+s),[l,w,h]=g.tip,a=gunFrame(m.a)/GUN_N*TAU,c=Math.cos(a),n=Math.sin(a);
  return[px+(g.at[0]+c*l-n*w*side-p.ax)*p.k,py+(g.at[1]+(n*l+c*w*side)*.595-h*.804-p.ay)*p.k*p.sy]}
function reactorGlow(b,t,depth){
  if(b.type!=='reactor'||b.state!=='active'||b.upg>0||designId(b)!=='alt1')return;
  const part=partsOf(b,depth),T=t+b.id*1.7;
  const box=[402,355,132,120],step=Math.floor(T*9),f=T*9%1,n=(step*5+(step>>2)*3)%RX.bolts;
  part('rxCore',box,c=>{rxPath(c,RX.core);c.clip();rxGlow(c,RX.hub[0],RX.hub[1],75,.8)},.3+.22*Math.sin(T*2.1)+.12*Math.sin(T*13));
  part('rxBolt'+n,box,c=>rxBolts(c,n),step%7===5?.25:1-.55*f);
  RX.tubes.forEach((q,i)=>part('rxTube'+i,i?[550,370,86,138]:[274,216,88,132],c=>{for(const o of q){rxPath(c,o);c.fillStyle='rgba(70,200,255,.75)';c.fill()}},.3+.28*Math.sin(T*2.1-i*1.2)));
  part('rxLens',[RX.lens[0]-RX.lens[2],RX.lens[1]-RX.lens[2],RX.lens[2]*2,RX.lens[2]*2],c=>rxGlow(c,...RX.lens,.9),.5+.4*Math.sin(T*2.1-2.4));
  RX.pipes.forEach((q,i)=>{for(let j=0;j<(i?1:3);j++){const u=(T*(i?.55:.16)+j/3+i*.3)%1,[x,y]=along(q,u);part('rxPulse',[0,0,30,30],c=>rxGlow(c,15,15,14,1),Math.min(1,u*8,(1-u)*8)*.9,x,y)}});
}

/* the Terraforming Plant at work: its planet turns, the light in the tower breathes and steam rises from the top (picture px) */
const TF={globe:[686.3,356,37.6],n:60,fps:6,lamp:[497,87],tower:[[455,50],[512,50],[517,58],[521,71],[525,88],[529,105],[531,125],[455,125]],strip:[[357,309],[367,272],[379,242]],
  // land: [latitude, longitude, radius] in radians; clouds the same
  land:[[.5,.2,.5],[.15,.5,.34],[-.35,.75,.36],[.65,1.9,.42],[.2,2.3,.5],[-.1,2.75,.3],[-.65,3.5,.34],[.45,3.9,.38],[.0,4.3,.44],[-.5,4.6,.3],[.75,5.3,.4],[-.2,5.6,.24]],
  cloud:[[.8,1,.2],[.1,1.4,.16],[-.4,2,.2],[.35,3.1,.17],[-.15,3.6,.2],[.6,4.7,.18],[-.6,5.4,.22],[.2,6,.16]]};
function tfGlobe(c,turn){const[gx,gy,R]=TF.globe;c.save();c.beginPath();c.arc(gx,gy,R,0,TAU);c.clip();
  const sea=c.createRadialGradient(gx-12,gy-14,4,gx,gy,R);sea.addColorStop(0,'#8fe6ff');sea.addColorStop(.5,'#3fa9e8');sea.addColorStop(1,'#1f6fc4');c.fillStyle=sea;c.fillRect(gx-R,gy-R,2*R,2*R);
  // a patch on the ball, with an uneven coast; points behind the edge are pulled onto it
  const patch=([la,lo,r],i,w)=>{const L=lo+turn,cz=Math.cos(la)*Math.cos(L);if(cz<-Math.sin(r*(1+w)))return;
    const n=[Math.cos(la)*Math.sin(L),-Math.sin(la),cz],e=[Math.cos(L),0,-Math.sin(L)],u=[n[1]*e[2]-n[2]*e[1],n[2]*e[0]-n[0]*e[2],n[0]*e[1]-n[1]*e[0]];
    c.beginPath();for(let k=0;k<22;k++){const a=k/22*TAU,q=r*(1+w*(Math.sin(a*3+i*2)+.6*Math.sin(a*5+i*5))),C=Math.cos(q),Q=Math.sin(q),v=j=>n[j]*C+(e[j]*Math.cos(a)+u[j]*Math.sin(a))*Q;
      let X=v(0),Y=v(1);if(v(2)<0){const m=Math.hypot(X,Y)||1;X/=m;Y/=m}c.lineTo(gx+X*R,gy+Y*R)}c.closePath();c.fill()};
  c.fillStyle='#e9d9a0';TF.land.forEach((q,i)=>patch([q[0],q[1],q[2]*1.1],i,.16));c.fillStyle='#3fae4e';TF.land.forEach((q,i)=>patch(q,i,.16));c.fillStyle='#2b8a43';TF.land.forEach((q,i)=>patch([q[0]-.05,q[1]+.08,q[2]*.5],i+3,.2));
  c.fillStyle='rgba(255,255,255,.72)';TF.cloud.forEach((q,i)=>patch(q,i,.3));
  const sh=c.createRadialGradient(gx-13,gy-15,R*.3,gx,gy,R);sh.addColorStop(0,'rgba(220,255,255,.34)');sh.addColorStop(.55,'rgba(90,225,235,.1)');sh.addColorStop(1,'rgba(60,200,225,.5)');c.fillStyle=sh;c.fillRect(gx-R,gy-R,2*R,2*R);c.restore();
  c.strokeStyle='rgba(170,248,255,.95)';c.lineWidth=2.2;c.beginPath();c.arc(gx,gy,R,0,TAU);c.stroke()}
function terraformLife(b,t,depth){
  if(b.type!=='terraform'||b.state!=='active'||b.upg>0||designId(b)!=='alt1')return;
  const part=partsOf(b,depth),T=t+b.id*1.7,[gx,gy,R]=TF.globe,box=(x,y,r)=>[x-r,y-r,2*r,2*r];
  // a ring of light spreads over the plate under the planet
  {const u=(T*.4)%1;part('tfRing',[gx-40,374,80,42],c=>{c.strokeStyle='rgba(170,250,255,1)';c.lineWidth=2.4;c.beginPath();c.ellipse(gx,395,37,18,0,0,TAU);c.stroke()},Math.min(1,u*5)*(1-u),gx,395,.5+.5*u)}
  const f=Math.floor(T*TF.fps)%TF.n;part('tfGlobe'+f,box(gx,gy,R+2),c=>tfGlobe(c,f/TF.n*TAU),1,gx,gy,1,false);
  part('tfHalo',box(gx,gy,R+18),c=>{const g=c.createRadialGradient(gx,gy,R-6,gx,gy,R+18);g.addColorStop(0,'rgba(90,225,240,0)');g.addColorStop(.28,'rgba(90,225,240,.6)');g.addColorStop(1,'rgba(90,225,240,0)');c.fillStyle=g;c.fillRect(gx-60,gy-60,120,120)},.5+.25*Math.sin(T*1.8));
  part('tfLamp',[455,50,80,75],c=>{rxPath(c,TF.tower);c.clip();rxGlow(c,...TF.lamp,38,1)},.45+.4*Math.sin(T*1.8+1));
  {const u=(T*.35)%1,[x,y]=along(TF.strip,u);part('tfDot',[0,0,24,24],c=>rxGlow(c,12,12,11,1),Math.min(1,u*6,(1-u)*6)*.9,x,y)}
  for(let j=0;j<5;j++){const u=(T*.16+j/5)%1;part('tfSteam',[0,0,60,60],c=>{const g=c.createRadialGradient(30,30,0,30,30,30);g.addColorStop(0,'rgba(240,250,255,.85)');g.addColorStop(.5,'rgba(232,245,252,.42)');g.addColorStop(1,'rgba(232,245,252,0)');c.fillStyle=g;c.fillRect(0,0,60,60)},
    Math.min(1,u*5,(1-u)*1.5),470+u*u*30+Math.sin(u*7+j*2)*6,16-u*105,.75+u*1.3,false)}
}

/* the Spaceport at work: a shuttle comes in, stands on the pad and leaves again, over and over (seconds of each part below).
   Picture px: the pad's middle and lamp ring, the tower's lamps; at = the shuttle's middle when it stands, seen from the pad's */
const SP={img:new Image(),w:240,pad:[474,553],ring:[171,105],at:[23,-60],tips:[[669,15],[654,50],[593,63],[734,80]],land:6,stay:12,leave:5,away:5};SP.img.src=portShipUrl;
const ease=u=>u*u*(3-2*u),SPH=100; // SPH: how high it hovers over the pad before it sets down
/* where the shuttle is at second s of its round: [x, y from its place on the pad, lift jets, main engines, opacity], or null when away */
function shuttleAt(s){
  if(s<SP.land){const u=s/SP.land;if(u<.6){const k=1-(1-u/.6)**2.2;return[230*(1-k),-SPH-270*(1-k),.35+.65*k,.5*(1-k),Math.min(1,u*9)]}
    const k=ease((u-.6)/.4);return[0,-SPH*(1-k),1-.35*k,0,1]}
  s-=SP.land;if(s<SP.stay)return[0,0,Math.max(0,.65-s*1.6,s>SP.stay-1.2?(s-SP.stay+1.2)/1.2:0),0,1];
  s-=SP.stay;if(s<SP.leave){const u=s/SP.leave;if(u<.4)return[0,-SPH*ease(u/.4),1,u,1];
    const k=((u-.4)/.6)**2.1;return[-330*k,-SPH-300*k,1-k,1,Math.min(1,(1-u)*6)]}
  return null}
function portTraffic(b,t,depth){
  if(b.type!=='spaceport'||b.state!=='active'||b.upg>0||designId(b)!=='alt1'||!SP.img.complete||!SP.img.naturalWidth)return;
  const part=partsOf(b,depth),s=(t+b.id*1.7)%(SP.land+SP.stay+SP.leave+SP.away),[cx,cy]=SP.pad,f=shuttleAt(s),dot=c=>rxGlow(c,15,15,14,1);
  SP.tips.forEach(([x,y],i)=>part('spTip',[0,0,30,30],dot,Math.max(0,Math.sin(t*2.4-i*1.5))**3*.9,x,y));
  const ring=c=>{for(const[w,a]of[[13,.25],[6,.9]]){c.strokeStyle=`rgba(90,235,250,${a})`;c.lineWidth=w;c.beginPath();c.ellipse(cx,cy,...SP.ring,0,0,TAU);c.stroke()}};
  // the pad's lamp ring blinks while the shuttle moves and glows faintly otherwise
  const busy=s<SP.land||s>SP.land+SP.stay-1.2&&f;part('spRing',[cx-182,cy-116,364,232],ring,busy?.3+.5*(Math.sin(t*6)>0?1:0):.12+.1*Math.sin(t*1.5));
  if(!f)return;
  const[x,y,jet,main,op]=f,near=clamp(1+y/230,0,1),hov=y<0?Math.sin(t*3)*2.5:0,mx=cx+SP.at[0]+x,my=cy+SP.at[1]+y+hov,h=SP.w*SP.img.naturalHeight/SP.img.naturalWidth;
  part('spShade',[cx-130,cy-95,260,190],c=>{c.translate(cx,cy);c.rotate(-.5);c.scale(1,.46);const g=c.createRadialGradient(0,0,20,0,0,112);g.addColorStop(0,'rgba(20,26,50,.62)');g.addColorStop(.55,'rgba(20,26,50,.42)');g.addColorStop(1,'rgba(20,26,50,0)');c.fillStyle=g;c.fillRect(-115,-115,230,230)},near*op,cx+x*.5+12,cy+6,1+(1-near)*.25,false);
  if(jet>0)part('spWash',[cx-120,cy-75,240,150],c=>{c.translate(cx,cy);c.scale(1,.6);const g=c.createRadialGradient(0,0,0,0,0,118);g.addColorStop(0,'rgba(190,250,255,.95)');g.addColorStop(.4,'rgba(60,205,255,.6)');g.addColorStop(1,'rgba(40,150,255,0)');c.fillStyle=g;c.fillRect(-120,-120,240,240)},near*jet*(.62+.14*Math.sin(t*31)),cx,cy+6,1,false);
  // high up it flies over everything, near the pad it belongs to its building
  const fly=y<-70?partsOf(b,900):part,z=1-y*.0003;
  if(jet>0)for(const[jx,jy]of[[-52,40],[34,30]])fly('spJet',[0,0,44,110],c=>{c.save();c.translate(22,16);c.scale(.3,1.35);const g=c.createRadialGradient(0,0,0,0,10,58);g.addColorStop(0,'rgba(235,255,255,1)');g.addColorStop(.3,'rgba(110,235,255,.95)');g.addColorStop(.65,'rgba(30,160,255,.55)');g.addColorStop(1,'rgba(30,130,255,0)');c.fillStyle=g;c.fillRect(-74,-16,148,90);c.restore()},jet*(.8+.2*Math.sin(t*37+jx)),mx+jx*z,my+(jy+40)*z,z,false);
  fly('spShip',[0,0,SP.w,h],c=>c.drawImage(SP.img,0,0,SP.w,h),op,mx,my,z,false);
  if(main>0)for(const[ex,ey]of[[62,-44],[78,-24]])fly('spMain',[0,0,70,70],c=>rxGlow(c,35,35,34,1),main*op*(.8+.2*Math.sin(t*29+ex)),mx+ex*z,my+ey*z,z*(.7+main*.5));
}

/* the Hangar at work: a fighter rolls out of the door, takes off from the ramp, comes back, lands there and is pushed in again.
   Picture px: the door's opening and its sill, where the fighter stands on the ramp and deep inside, lamps; then seconds of each part */
const HF={img:new Image(),w:172,door:[[352,419],[533,524],[533,373],[357,278]],sill:[352,419,.58],ramp:[352,520],deep:[612,370],red:[[431,212],[783,21]],amber:[[470,186],[747,42]],
  rows:[[[352,441],[222,517]],[[492,510],[354,592]]],round:[[522,606],[424,665],[621,665],[522,724]],weld:[402,352],out:4.5,warm:1.6,leave:4.6,away:6,land:5.6,stand:2.6,back:5.5,rest:6};HF.img.src=portShipUrl;
/* the fighter at second s of its round: [x, y on the ground, height, lift jets, main engines, opacity], or null when it is out of sight */
function fighterAt(s){
  const[rx,ry]=HF.ramp,[ix,iy]=HF.deep,roll=(u,j)=>[ix+(rx-ix)*u,iy+(ry-iy)*u,0,0,j,1];
  if(s<HF.out)return roll(ease(s/HF.out),.25);
  s-=HF.out;if(s<HF.warm)return[rx,ry,0,s/HF.warm,.25+.4*s/HF.warm,1];
  s-=HF.warm;if(s<HF.leave){const u=s/HF.leave,k=Math.max(0,(u-.35)/.65)**2.2;return[rx-760*k,ry+130*k,80*ease(Math.min(1,u/.35))+270*k,1-k,.65+.35*u,Math.min(1,(1-u)*6)]}
  s-=HF.leave+HF.away;if(s<0)return null;
  if(s<HF.land){const u=s/HF.land;if(u<.6){const k=(1-u/.6)**2.2;return[rx+560*k,ry-250*k,90+230*k,1-.6*k,.6*k+.1,Math.min(1,u*9)]}return[rx,ry,90*(1-ease((u-.6)/.4)),1,.1,1]}
  s-=HF.land;if(s<HF.stand)return[rx,ry,0,Math.max(0,.7-s*1.4),0,1];
  s-=HF.stand;return s<HF.back?roll(1-ease(s/HF.back),0):null}
/* a battle takes the fighter out of its usual round: [x, y, height, lift jets, main engines, opacity, size] while the mission lasts,
   from wherever it was at launch; when the battle is over it comes in and lands. HB: what each hangar's fighter is doing */
const HB=new Map();
const battleHangar=()=>app.mission&&app.S.b.find(b=>b.type==='hangar'&&b.state==='active'&&!(b.upg>0)&&designId(b)==='alt1');
function battleFlight(b,t,usual){
  let r=HB.get(b.id);const m=app.mission,landAt=HF.out+HF.warm+HF.leave+HF.away,round=landAt+HF.land+HF.stand+HF.back+HF.rest;
  if(m&&battleHangar()===b){
    if(r?.m!==m){const f=usual(r?.off||0);HB.set(b.id,r={m,off:r?.off||0,from:f&&[f[0],f[1],f[2]]})}
    const[rx,ry]=HF.ramp,a=r.from||[...HF.deep,0],off=a[0]<rx-1&&a[2]>0,T=off?a:[rx,ry,0],roll=off?0:1.7*clamp(Math.hypot(a[0]-rx,a[1]-ry)/300,0,1),s=6-m.t;
    if(s<roll){const k=ease(s/roll);return[a[0]+(rx-a[0])*k,a[1]+(ry-a[1])*k,a[2]*(1-k),a[2]>0?1-k*.4:0,.35,1,1]}
    const u=s-roll,w=off?0:.5;if(u<w)return[...T,u/w,.35+.5*u/w,1,1];
    const v=(u-w)/3.1;if(v>1)return null;const l=off?1:ease(Math.min(1,v/.28)),k=Math.max(0,(v-(off?0:.2))/(off?1:.8))**2.3;
    return[T[0]-3000*k,T[1]+700*k,T[2]+(off?0:85*l)+1250*k,1-k,.85+.5*k,Math.min(1,(1-v)*7),1+.75*k]}
  if(r?.m){r.m=null;r.off=((landAt-(t+b.id*2.3+HF.rest))%round+round)%round} // home again: its round goes on with the landing
  return usual(r?.off||0)}
function hangarTraffic(b,t,depth){
  if(b.type!=='hangar'||b.state!=='active'||b.upg>0||designId(b)!=='alt1'||!HF.img.complete||!HF.img.naturalWidth)return;
  const round=HF.out+HF.warm+HF.leave+HF.away+HF.land+HF.stand+HF.back+HF.rest,f=battleFlight(b,t,off=>fighterAt((t+b.id*2.3+HF.rest+off)%round)),part=partsOf(b,depth),on=f&&(f[2]>0||f[3]>0||f[4]>0);
  const lamp=(key,rgb)=>(x,y,a,z=1)=>part(key,[0,0,44,44],c=>{const g=c.createRadialGradient(22,22,0,22,22,21);g.addColorStop(0,'rgba(255,255,240,1)');g.addColorStop(.25,`rgba(${rgb},.9)`);g.addColorStop(1,`rgba(${rgb},0)`);c.fillStyle=g;c.fillRect(0,0,44,44)},a,x,y,z),
    red=lamp('hgRed','255,60,70'),amber=lamp('hgAmb','255,175,50'),blue=lamp('hgBlue','70,225,255');
  HF.red.forEach(([x,y],i)=>red(x,y,Math.max(0,Math.sin(t*3+i*Math.PI))**4,1.1));
  HF.amber.forEach(([x,y],i)=>amber(x,y,on?Math.max(0,Math.sin(t*9+i*Math.PI)):.12,1.2));
  // lights run down both sides of the ramp while the fighter moves, and wait dimly otherwise
  if(!b.bare){for(const[a,e]of HF.rows)for(let i=0;i<6;i++){const u=i/5;amber(a[0]+(e[0]-a[0])*u,a[1]+(e[1]-a[1])*u,on?.15+.85*Math.max(0,Math.sin(t*7-i*1.05))**2:.16,.5)}
    HF.round.forEach(([x,y],i)=>blue(x,y,.25+.6*Math.max(0,Math.sin(t*2-i*1.57)),.8))}
  // someone is welding inside now and then
  if(Math.sin(t*.9+b.id)>.1&&Math.sin(t*23)+Math.sin(t*37)>-.3)blue(...HF.weld,.55+.4*Math.sin(t*61),1.5);
  if(!f)return;
  const[x,y,z,jet,main,op,big=1]=f,w=HF.w,h=w*HF.img.naturalHeight/HF.img.naturalWidth,mx=x+w*.06,my=y-h*.34-z+(z>0?Math.sin(t*3)*2:0),[sx,sy,sl]=HF.sill,inside=!z&&x>HF.ramp[0]+1,near=clamp(1-z/260,0,1)*op;
  const shade=c=>{c.translate(95,65);c.rotate(-.5);c.scale(1,.46);const g=c.createRadialGradient(0,0,15,0,0,82);g.addColorStop(0,'rgba(12,16,34,.7)');g.addColorStop(.55,'rgba(12,16,34,.42)');g.addColorStop(1,'rgba(12,16,34,0)');c.fillStyle=g;c.fillRect(-90,-90,180,180)};
  if(inside){ // partly behind the door frame: what has not passed the sill shows through the opening only
    const p=picOf(b),[px,py]=P(b.gx+1,b.gy+1),ky=p.k*p.sy,X=170,Y=230,W=380,Hh=400,box={x:0,y:0,w:W*p.k,h:Hh*ky},key='hgRoll'+b.id,n=Math.floor(t*30)+'|'+fitSig(b),at={x:px+(X-p.ax)*p.k,y:py+(Y-p.ay)*ky,w:box.w,h:box.h};
    if(!app.stage.has(key)||onScreen(at)&&b.hgN!==n){Object.defineProperty(b,'hgN',{value:n,writable:true,configurable:true});bakeInto(key,box,Math.min(zoomScale(),4),()=>{const c=app.ctx,lift=40;c.save();c.scale(p.k,ky);c.translate(-X,-Y);
      c.beginPath();HF.door.forEach((q,i)=>i?c.lineTo(...q):c.moveTo(...q));c.closePath();c.moveTo(sx,sy-lift);c.lineTo(X,sy-lift-(sx-X)*sl);c.lineTo(X,Y+Hh);c.lineTo(533,Y+Hh);c.lineTo(533,sy+(533-sx)*sl-lift);c.closePath();c.clip();
      c.save();c.translate(x-90,y-62);shade(c);c.restore();c.drawImage(HF.img,mx-w/2,my-h/2,w,h);
      const d=clamp((x-430)/110,0,1);if(d>0){c.globalCompositeOperation='source-atop';c.fillStyle=`rgba(24,28,46,${d*.55})`;c.fillRect(X,Y,W,Hh)}c.restore()})}
    app.stage.img(key,at.x,at.y,depth+1e-5,{w:at.w,h:at.h});return}
  const top=partsOf(b,z>60?app.mission?1104:900:depth+1e-5);
  part('hgShade',[0,0,190,130],shade,near,x+5,y+3,1+(1-near)*.3,false);
  if(jet>0)part('hgWash',[0,0,210,130],c=>{c.translate(105,65);c.scale(1,.6);const g=c.createRadialGradient(0,0,0,0,0,100);g.addColorStop(0,'rgba(190,250,255,.95)');g.addColorStop(.4,'rgba(60,205,255,.6)');g.addColorStop(1,'rgba(40,150,255,0)');c.fillStyle=g;c.fillRect(-105,-105,210,210)},near*jet*(.5+.14*Math.sin(t*31)),x,y+4,1,false);
  if(jet>0&&z>4)for(const[jx,jy]of[[-36,30],[26,24]])top('hgJet',[0,0,34,84],c=>{c.translate(17,12);c.scale(.3,1.35);const g=c.createRadialGradient(0,0,0,0,8,44);g.addColorStop(0,'rgba(235,255,255,1)');g.addColorStop(.3,'rgba(110,235,255,.95)');g.addColorStop(.65,'rgba(30,160,255,.55)');g.addColorStop(1,'rgba(30,130,255,0)');c.fillStyle=g;c.fillRect(-56,-12,112,70)},jet*op*(.8+.2*Math.sin(t*37+jx)),mx+jx*big,my+(jy+26)*big,big,false);
  top('hgShip',[0,0,w,h],c=>c.drawImage(HF.img,0,0,w,h),op,mx,my,big,false);
  if(main>0)for(const[ex,ey]of[[.25,-.25],[.33,-.13]])top('hgMain',[0,0,64,64],c=>{const g=c.createRadialGradient(32,32,0,32,32,31);g.addColorStop(0,'rgba(235,255,255,1)');g.addColorStop(.3,'rgba(90,215,255,.85)');g.addColorStop(1,'rgba(30,130,255,0)');c.fillStyle=g;c.fillRect(0,0,64,64)},main*op*(.8+.2*Math.sin(t*29+ex*50)),mx+ex*w*big,my+ey*h*big,(.6+main*.6)*big);
}

/* the Orbital Ring at work: lights run round the ring, the thrusters under it breathe and the hub's lamp pulses.
   Picture px: the light strips' ellipse, the hub's lamp, the thrusters [x,y,size] */
const OR={at:[480,232],r:[380,191],hub:[480,215],jets:[[479,138,0.7],[216,218,0.85],[740,218,0.85],[214,481,1],[748,481,1],[480,537,1]]};
const orBlue=(c,x,y,r,a)=>{const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(215,255,255,${a})`);g.addColorStop(.3,`rgba(70,225,245,${a*.85})`);g.addColorStop(1,'rgba(20,170,235,0)');c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)};
function ringLights(b,t,depth){
  if(b.type!=='ring'||b.state!=='active'||b.upg>0||designId(b)!=='alt1')return;
  const part=partsOf(b,depth),[cx,cy]=OR.at,[rx,ry]=OR.r,[hx,hy]=OR.hub;
  // three comets, each a bright head with a fading tail (one round in 9 s)
  for(let i=0;i<3;i++)for(let j=9;j>=0;j--){const a=t*TAU/9+i*TAU/3-j*.05;part('orDot',[0,0,48,48],c=>orBlue(c,24,24,23,1),(1-j/10)**1.5*.95,cx+Math.cos(a)*rx,cy+Math.sin(a)*ry,(1-j*.05)*(1+.16*Math.sin(a)),false)}
  OR.jets.forEach(([x,y,s],i)=>part('orJet',[0,0,110,90],c=>{c.translate(55,8);c.scale(.8,1.25);orBlue(c,0,14,50,.95)},.42+.38*Math.sin(t*2.6-i*1.05),x,y+22*s,s*(1+.06*Math.sin(t*17+i)),false));
  part('orHub',[0,0,170,90],c=>{for(const[w,a]of[[15,.25],[6,.95]]){c.strokeStyle=`rgba(40,220,245,${a})`;c.lineWidth=w;c.beginPath();c.ellipse(85,45,56,28,0,0,TAU);c.stroke()}},.5+.5*Math.sin(t*2),hx,hy,1,false);
}

/* the Space Elevator at work: a cable runs from the ring on its dock up into space, and the cabin rides it. Picture px:
   the ring's opening, the cabin's width and its lowest place in the shaft, and where cable and cabin fade out */
const SE={img:new Image(),hole:[480.5,153.5,52.5,24],w:92,low:335,fade:[2600,6200],shaft:2,up:15,space:3,down:13};SE.img.src=cabinUrl;
function elevatorRide(b,t,depth){
  if(b.type!=='elevator'||b.state!=='active'||b.upg>0||designId(b)!=='alt1'||!SE.img.complete||!SE.img.naturalWidth)return;
  const p=picOf(b),part=partsOf(b,depth),front=partsOf(b,depth+1e-5),inside=partsOf(b,depth-8e-5),[cx,cy,rx,ry]=SE.hole,[px,py]=P(b.gx+1,b.gy+1),ky=p.k*p.sy;
  // the cable: one short strip stretched up to the fade, and one that fades out. Seen through the gap between the pillars too
  const strip=(key,fade)=>bakeOnce(key,{x:-5,y:0,w:10,h:16},()=>{const c=app.ctx;
    for(const[w,col]of[[9,'rgba(70,215,245,.13)'],[5,'rgba(70,215,245,.28)'],[2.6,'rgba(38,46,74,.95)'],[1.5,'rgba(150,240,255,1)']]){c.fillStyle=col;c.fillRect(-w/2,0,w,16)}
    if(fade){const g=c.createLinearGradient(0,0,0,16);g.addColorStop(0,'rgba(0,0,0,1)');g.addColorStop(.12,'rgba(0,0,0,.95)');g.addColorStop(1,'rgba(0,0,0,0)');c.globalCompositeOperation='destination-out';c.fillStyle=g;c.fillRect(-6,-1,12,18);c.globalCompositeOperation='source-over'}});
  strip('seCable',false);strip('seCableEnd',true);
  const cable=(key,y0,y1,dp)=>app.stage.img(tx(key),px+(cx-p.ax)*p.k-5,py+(y0-p.ay)*ky,dp,{w:10,h:(y1-y0)*ky});
  cable('seCableEnd',cy-SE.fade[1],cy-SE.fade[0],depth);cable('seCable',cy-SE.fade[0],cy+ry+4,depth);cable('seCable',290,490,depth-9e-5);
  // the cabin: waits in the shaft, glides out of the ring, gets faster and faster, is away in space, comes down and brakes
  let s=(t+b.id*2.3)%(SE.shaft+SE.up+SE.space+SE.down),u=0; // u: seconds into the ride
  if((s-=SE.shaft)>=0){if(s<SE.up)u=s;else if((s-=SE.up)<SE.space)u=SE.up;else u=SE.up*(1-(s-SE.space)/SE.down)}
  const h=SE.w*SE.img.naturalHeight/SE.img.naturalWidth,y=SE.low-130*u-5.1*u**2.5,up=cy-y,near=Math.max(0,1-Math.abs(y-cy)/210),a=clamp((SE.fade[1]-500-up)/2200,0,1),z=1-.3*clamp(up/SE.fade[1],0,1);
  // light pulses run up the cable
  for(let i=0;i<3;i++){const v=(t/5+i/3)%1;part('seDot',[0,0,40,90],c=>{c.translate(20,45);c.scale(.45,1);orBlue(c,0,0,44,1)},Math.min(1,v*8)*(1-v)*.95,cx,cy-40-v*(SE.fade[1]-900))}
  part('seRing',[0,0,170,100],c=>{for(const[w,q]of[[16,.3],[6,.95]]){c.strokeStyle=`rgba(80,230,250,${q})`;c.lineWidth=w;c.beginPath();c.ellipse(85,50,rx+6,ry+5,0,0,TAU);c.stroke()}},.25+.12*Math.sin(t*2)+.6*near,cx,cy);
  const cab=y-h/2>cy+ry?inside:front;
  if(a>0){cab('seCabin',[0,0,SE.w,h],c=>c.drawImage(SE.img,0,0,SE.w,h),a,cx,y,z,false);
    if(u>0&&u<SE.up&&y+h/2<cy)cab('seJet',[0,0,90,70],c=>{c.translate(45,30);c.scale(1,.7);orBlue(c,0,0,42,.9)},a*(.6+.2*Math.sin(t*23)),cx,y+h*.5*z,z)}
  // the front of the ring and the dock again, over whatever is still inside the ring
  partsOf(b,depth+2e-5)('seLip',[cx-rx-4,cy,2*rx+8,220],c=>{c.beginPath();c.ellipse(cx,cy,rx,ry,0,Math.PI,0,true);c.lineTo(cx+rx+4,cy);c.lineTo(cx+rx+4,cy+220);c.lineTo(cx-rx-4,cy+220);c.lineTo(cx-rx-4,cy);c.closePath();c.clip();c.drawImage(p.img,0,0)},1,undefined,undefined,1,false);
}

/* the Star Gate at work: the portal turns, the ring's lamps lock in one after another, then the gate flashes, spins up and a
   crate comes down the ramp. Picture px: the portal's ellipse [x,y,rx,ry,tilt], the matrix that lays the round swirl into it,
   its bounding box, the ramp's rails that stand before it, the lamps, the ramp's line */
const SG={img:new Image(),at:[496.2,301.5,131.5,218.5,155*Math.PI/180],m:[146.7,33.3,33.3,202.7],box:[338,80,318,444],
  rails:[[484,518],[486,498],[493,488],[512,476],[526,475],[535,483],[538,518]],rail2:[[396,458],[402,428],[419,424],[430,432],[432,456]],
  lamps:[[492,61],[614,164],[686,342],[670,500],[567,558],[310,336],[296,170],[365,62]],ramp:[[462,452],[262,634]],cycle:16,lock:8.4};SG.img.src=portalUrl;
function gatePortal(b,t,depth){
  if(b.type!=='gate'||b.state!=='active'||b.upg>0||designId(b)!=='alt1'||!SG.img.complete||!SG.img.naturalWidth)return;
  const p=picOf(b),part=partsOf(b,depth),front=partsOf(b,depth+1e-5),[x0,y0,w,h]=SG.box,[cx,cy]=SG.at,s=(t+b.id*3.1)%SG.cycle,after=s-SG.lock;
  const flash=after>0?Math.exp(-after*1.5)*Math.min(1,after*9):0,k=clamp(after/5,0,1),spin=t*.38+TAU*k*k*(3-2*k);
  const [px,py]=P(b.gx+1,b.gy+1),ky=p.k*p.sy,box={x:0,y:0,w:w*p.k,h:h*ky},at={x:px+(x0-p.ax)*p.k,y:py+(y0-p.ay)*ky,w:box.w,h:box.h},key='sgPortal'+b.id;
  // the portal is a picture turned on its own plane, so it is drawn afresh; about 30 times a second and only on screen
  const n=Math.floor(t*30)+'|'+fitSig(b);
  if(!app.stage.has(key)||onScreen(at)&&n!==SG.n){SG.n=n;bakeInto(key,box,Math.min(zoomScale(),4),()=>{const c=app.ctx;c.save();c.scale(p.k,ky);c.translate(-x0,-y0);
    c.save();c.beginPath();c.ellipse(...SG.at,0,TAU);c.clip();c.transform(...SG.m,cx,cy);
    c.save();c.rotate(-spin);c.drawImage(SG.img,-1.01,-1.01,2.02,2.02);c.restore();
    c.globalCompositeOperation='lighter';
    for(let i=0;i<2;i++){const u=(t/4+i/2)%1;c.strokeStyle=`rgba(120,240,255,${.3*Math.sin(u*Math.PI)})`;c.lineWidth=.03;c.beginPath();c.arc(0,0,1-u*.85,0,TAU);c.stroke()} // rings drawn in
    if(after>0&&after<2){c.strokeStyle=`rgba(210,255,255,${.9*(1-after/2)})`;c.lineWidth=.09;c.beginPath();c.arc(0,0,after/2*1.1,0,TAU);c.stroke()}
    const g=c.createRadialGradient(0,0,0,0,0,1),e=.16+.07*Math.sin(t*2.3)+flash*.84;g.addColorStop(0,`rgba(225,255,255,${e})`);g.addColorStop(.45,`rgba(120,235,255,${e*.45+flash*.4})`);g.addColorStop(1,`rgba(60,190,255,${flash*.55})`);c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
    c.globalCompositeOperation='destination-out';for(const q of[SG.rails,SG.rail2]){c.beginPath();q.forEach(([x,y])=>c.lineTo(x,y));c.closePath();c.fill()}c.restore()})}
  app.stage.img(key,at.x,at.y,depth,{w:at.w,h:at.h});
  // the lamps lock in clockwise and go out after the flash
  SG.lamps.forEach(([x,y],i)=>{const on=clamp((s-.4-i)*4,0,1)*(after>0?clamp(1-(after-2.5)/1.5,0,1):1),pop=Math.max(0,1-Math.abs(s-.7-i)*2);
    if(on>0)front('sgLamp',[0,0,90,90],c=>{const g=c.createRadialGradient(45,45,0,45,45,44);g.addColorStop(0,'rgba(255,225,255,1)');g.addColorStop(.3,'rgba(255,110,245,.8)');g.addColorStop(1,'rgba(200,60,255,0)');c.fillStyle=g;c.fillRect(0,0,90,90)},on*(.6+.4*pop+.3*flash),x,y,.8+.5*pop,false)});
  front('sgHalo',[0,0,500,620],c=>{c.translate(250,310);c.rotate(SG.at[4]);c.scale(.66,1);const g=c.createRadialGradient(0,0,150,0,0,300);g.addColorStop(0,'rgba(90,225,255,.9)');g.addColorStop(1,'rgba(40,150,255,0)');c.fillStyle=g;c.fillRect(-380,-310,760,620)},.08+.03*Math.sin(t*2.3)+flash*.6,cx,cy);
  // a crate out of the portal, down the ramp: the one painted beside it
  const q=(after-.5)/4.2;if(q>0&&q<1){const[[ax,ay],[bx,by]]=SG.ramp,e=q*q*(3-2*q),pts=[[133,566],[156,555],[180,567],[180,596],[156,609],[133,596]];
    front('sgCrate',[131,553,51,58],c=>{c.beginPath();pts.forEach(([x,y])=>c.lineTo(x,y));c.closePath();c.clip();c.drawImage(p.img,0,0)},Math.min(1,q*8,(1-q)*6),ax+(bx-ax)*e,ay+(by-ay)*e,.95,false)}
}

/* the Greenhouse: every few seconds a light glides round its polished dome. Picture px: the dome's middle, its radius, and how far
   its front bulges down. The steps of the glide are baked once and shared by all greenhouses */
const DOME={x:319.5,y:166,r:163,f:89,n:22};
function domeShine(b,t,depth){
  if(b.type!=='greenhouse'||b.state!=='active'||b.upg>0||designId(b)!=='alt1')return;
  const u=((t+b.id*2.7)%7)/1.7;if(u>=1)return;const i=Math.floor(u*DOME.n),{x,y,r,f,n}=DOME;
  partsOf(b,depth)('ghShine'+i,[x-r,y-r,r*2,r+f],c=>{const lon=(i+.5)/n*3-1.5;
    for(let j=-5;j<=5;j++){const e=l=>{const s=Math.sin(Math.max(-1.57,Math.min(1.57,l)));return Array.from({length:25},(_,k)=>{const v=k/24*Math.PI;return[x+r*s*Math.sin(v),v<Math.PI/2?y-r*Math.cos(v):y-f*Math.cos(v)]})},p=e(lon+j*.035).concat(e(lon+j*.035+.037).reverse());
      c.beginPath();p.forEach((q,k)=>k?c.lineTo(q[0],q[1]):c.moveTo(q[0],q[1]));c.closePath();c.fillStyle=`rgba(225,255,255,${.62*(1-Math.abs(j)/6)**1.3})`;c.fill()}},Math.sin(u*Math.PI)**.6)}
/* the Solar Mirror at work: light glides round the mirrors, the energy ball pulses and throws small bolts at the petals.
   Picture px: the glass mask's box, the dish's hub and how flat it lies, the ball [x,y,r] */
const SM={img:new Image(),box:[235,50,495,300],hub:[481,283],flat:.72,ball:[481.3,180.6,40]};SM.img.src=glassUrl;
function mirrorShine(b,t,depth){
  if(b.type!=='mirror'||b.state!=='active'||b.upg>0||designId(b)!=='alt1'||!SM.img.complete||!SM.img.naturalWidth)return;
  const p=picOf(b),front=partsOf(b,depth+1e-5),[x0,y0,w,h]=SM.box,[bx,by,br]=SM.ball,[px,py]=P(b.gx+1,b.gy+1),ky=p.k*p.sy;
  const box={x:0,y:0,w:w*p.k,h:h*ky},at={x:px+(x0-p.ax)*p.k,y:py+(y0-p.ay)*ky,w:box.w,h:box.h},key='smShine'+b.id,n=Math.floor(t*30)+'|'+fitSig(b);
  if(!app.stage.has(key)||onScreen(at)&&n!==SM.n){SM.n=n;bakeInto(key,box,Math.min(zoomScale(),4),()=>{const c=app.ctx;c.save();c.scale(p.k,ky);c.translate(-x0,-y0);
    c.save();c.translate(...SM.hub);c.scale(1,SM.flat);
    for(let i=0;i<2;i++)for(let j=-9;j<=9;j++){const a=t*.55+i*Math.PI+j*.05;c.fillStyle=`rgba(255,250,225,${.85*(1-Math.abs(j)/10)**1.4})`;c.beginPath();c.moveTo(0,0);c.lineTo(Math.cos(a)*420,Math.sin(a)*420);c.lineTo(Math.cos(a+.052)*420,Math.sin(a+.052)*420);c.fill()}
    c.restore();c.globalCompositeOperation='destination-in';c.drawImage(SM.img,x0,y0,w,h);c.restore()})}
  app.stage.img(key,at.x,at.y,depth,{w:at.w,h:at.h,alpha:.8});
  const pulse=.5+.5*Math.sin(t*2.2);
  front('smGlow',[0,0,260,260],c=>{const g=c.createRadialGradient(130,130,20,130,130,128);g.addColorStop(0,'rgba(215,130,255,.95)');g.addColorStop(.4,'rgba(165,70,255,.45)');g.addColorStop(1,'rgba(120,40,255,0)');c.fillStyle=g;c.fillRect(0,0,260,260)},.28+.4*pulse,bx,by,.9+.14*pulse);
  front('smCore',[0,0,80,80],c=>rxGlow(c,40,40,39,1),.25+.45*pulse,bx,by,.9+.25*pulse);
  // small bolts from the ball to the mirrors, a new pair several times a second
  const f=Math.floor(t*9+b.id),rnd=i=>{const v=Math.sin(f*12.9898+i*78.233)*43758.5453;return v-Math.floor(v)},life=1-(t*9+b.id-f);
  for(let i=0;i<2;i++)if(rnd(i)<.6){const k=Math.floor(rnd(i+5)*6);front('smBolt'+k,[0,0,200,200],c=>{const a=k*TAU/6+.3;let r=br;c.beginPath();c.moveTo(100+Math.cos(a)*r,100+Math.sin(a)*r);
    for(let j=1;j<=5;j++){r=br+j*11;const s=a+((j*7+k*3)%5-2)*.07;c.lineTo(100+Math.cos(s)*r,100+Math.sin(s)*r)}for(const[q,col]of[[7,'rgba(180,90,255,.35)'],[2.6,'rgba(245,215,255,1)']]){c.lineWidth=q;c.strokeStyle=col;c.stroke()}},life*.95,bx,by)}
}

/* work on a building, live over its picture: a glowing layer at the height that is being printed, small drones that fly round it
   and weld its edge, lamps on the corners of the site. Blue for a new building, gold for an upgrade, orange for a repair */
app.weldZ=b=>b.upg>0?4+Math.random()*bHeight(b)*.7:siteAt(b).z+1; // where the simulation's sparks fly
const WS={n:['70,225,250','205,252,255'],u:['255,190,70','255,240,200'],r:['255,140,60','255,225,190']};
function siteSprites(k){const[a,w]=WS[k],r=c=>{const g=c.createRadialGradient(0,0,0,0,0,10);g.addColorStop(0,`rgba(${w},1)`);g.addColorStop(.3,`rgba(${a},.75)`);g.addColorStop(1,`rgba(${a},0)`);c.fillStyle=g;c.fillRect(-10,-10,20,20)};
  bakeOnce('wsDot'+k,{x:-10,y:-10,w:20,h:20},()=>r(app.ctx));
  bakeOnce('wsBeam'+k,{x:0,y:-2,w:8,h:4},()=>{const c=app.ctx;c.fillStyle=`rgba(${a},.4)`;c.fillRect(0,-1.5,8,3);c.fillStyle=`rgba(${w},1)`;c.fillRect(0,-.45,8,.9)});
  // one tile's layer; bigger sites stretch it
  bakeOnce('wsLayer'+k,{x:-HW-4,y:-HH-4,w:2*HW+8,h:2*HH+8},()=>{const c=app.ctx,q=(i,j)=>[(i-j)*HW,(i+j-1)*HH],path=m=>{c.beginPath();for(const p of[q(m,m),q(1-m,m),q(1-m,1-m),q(m,1-m)])c.lineTo(p[0],p[1]);c.closePath()};
    path(.04);c.fillStyle=`rgba(${a},.2)`;c.fill();c.strokeStyle=`rgba(${a},.35)`;c.lineWidth=.5;c.beginPath();for(let i=1;i<6;i++){const f=.04+i*.92/6;c.moveTo(...q(f,.04));c.lineTo(...q(f,.96));c.moveTo(...q(.04,f));c.lineTo(...q(.96,f))}c.stroke();
    for(const[l,col]of[[5,`rgba(${a},.22)`],[2.6,`rgba(${a},.6)`],[1,`rgba(${w},1)`]]){path(.04);c.lineWidth=l;c.strokeStyle=col;c.stroke()}})}
bakeOnce('wsDrone',{x:-9,y:-8,w:18,h:15},()=>{const c=app.ctx;c.lineJoin='round';c.strokeStyle='#1d2540';c.lineWidth=.8;
  for(const s of[-1,1]){c.beginPath();c.moveTo(0,-1);c.lineTo(s*6,-3.4);c.stroke();c.fillStyle='rgba(200,240,255,.5)';c.beginPath();c.ellipse(s*6,-4.6,3,1,0,0,TAU);c.fill();c.stroke();c.fillStyle='#8d97ad';c.fillRect(s*6-.8,-4.4,1.6,1.8)}
  c.fillStyle='#f4f7fb';c.beginPath();c.ellipse(0,0,4.6,3.3,0,0,TAU);c.fill();c.stroke();c.fillStyle='#c3cbda';c.beginPath();c.ellipse(0,1,4.2,2.2,0,0,Math.PI);c.fill();
  c.fillStyle='#27d3ee';c.beginPath();c.arc(0,.6,1.35,0,TAU);c.fill();c.stroke();c.fillStyle='#ffb43c';c.fillRect(-3.4,-2,1.5,.9);c.fillRect(1.9,-2,1.5,.9);c.beginPath();c.moveTo(0,3.2);c.lineTo(0,5.2);c.stroke()});
bakeOnce('wsPost',{x:-3,y:-13,w:6,h:15},()=>{const c=app.ctx;c.lineWidth=.7;c.strokeStyle='#1d2540';c.fillStyle='#aab3c6';c.beginPath();c.ellipse(0,0,2.4,1.3,0,0,TAU);c.fill();c.stroke();
  for(let i=0;i<4;i++){c.fillStyle=i%2?'#2a3046':'#ffc23d';c.fillRect(-.9,-2.6-i*2.2,1.8,2.2)}c.strokeRect(-.9,-9.2,1.8,8.8);c.fillStyle='#eafcff';c.beginPath();c.arc(0,-10.6,1.6,0,TAU);c.fill();c.stroke()});
function workSite(b,t,dp){
  const up=b.upg>0&&b.state==='active',k=b.state==='building'?'n':b.state==='repair'?'r':up?'u':'';if(!k||b===app.movingB)return;siteSprites(k);
  const s=DEF[b.type].size,cx=b.gx+s/2,cy=b.gy+s/2,H=up?bHeight(b):0,{z,u}=up?{u:1,z:H*(.5-.5*Math.cos(t*.8+b.id))}:siteAt(b),front=dp+6e-5,back=dp-2e-5;
  // corner lamps blink one after the other
  [[0,0],[1,0],[1,1],[0,1]].forEach(([i,j],n)=>{const[x,y]=P(b.gx+(i?s-.05:.05),b.gy+(j?s-.05:.05)),d=i+j?front:back;spr('wsPost',x,y,d);spr('wsDot'+k,x,y-10.6,d,{s:.55,add:true,alpha:.25+.75*Math.max(0,Math.sin(t*4-n*1.57))})});
  const[lx,ly]=P(cx,cy,z);spr('wsLayer'+k,lx,ly,front,{s:s*Math.max(.05,u),alpha:(up?.5:.8)+.15*Math.sin(t*6+b.id)});
  const n=s>1?3:2;for(let i=0;i<n;i++){
    const a=t*(i%2?-.75:.9)+i*TAU/n+b.id,r=s*(.56+.07*Math.sin(t*1.3+i*2)),dx=Math.cos(a),dy=Math.sin(a),far=dx+dy<0,d=up&&far?back:front+1e-6*(i+2);
    const[x,y]=P(cx+dx*r,cy+dy*r,z+15+4*s+2.5*Math.sin(t*2.6+i*1.9)),w=a+.55*Math.sin(t*2.1+i*2.4),e=.46*s*u/Math.max(Math.abs(Math.cos(w)),Math.abs(Math.sin(w))),[qx,qy]=P(cx+Math.cos(w)*e,cy+Math.sin(w)*e,z);
    // the laser works in bursts
    if(Math.sin(t*3.1+i*2.2+b.id)>-.55){const X=qx-x,Y=qy-(y+5),bk='wsBeam'+k,f=.7+.3*Math.sin(t*41+i);app.stage.img(tx(bk),x,y+5,d,{w:Math.hypot(X,Y),h:3.2,oy:.5,rot:Math.atan2(Y,X),alpha:f,add:true});
      spr('wsDot'+k,qx,qy,d,{s:.75+.35*Math.sin(t*37+i*3),add:true})}
    spr('wsDrone',x,y,d+1e-7,{s:s>1?.95:.72})}
}

/* the level badge sits at the building's base: on the front corner, or a side corner if a building in front hides that */
function badgeSpot(b){const s=DEF[b.type].size,d=depthB(b);
  const hidden=p=>app.S.b.some(o=>{if(o===b||depthB(o)<=d)return false;const e=BC.get(o.id);if(!e)return false;const q=e.box,m=14;return p[0]>q.x+m&&p[0]<q.x+q.w-m&&p[1]>q.y+m&&p[1]<q.y+q.h-m});
  const spots=[P(b.gx+s-.08,b.gy+s-.08,0),P(b.gx+s-.08,b.gy+.08,0),P(b.gx+.08,b.gy+s-.08,0)];
  return spots.find(p=>!hidden(p))||(b===app.selected?spots[0]:null)}
/* what casts a shadow at night: path lamps, rover headlights and lit buildings. [x, y, reach, strength, owner] */
function nightCasters(){const out=[];
  for(const[x,y]of buildPaths().lamps){const p=P(x,y);out.push([p[0]+3,p[1]-2,60,.9])}
  for(const v of app.rovers){const{pt}=carFace(v),p=P(...pt(.42,0));out.push([p[0],p[1],70,.8,v])}
  for(const b of app.S.b)if(b.state==='active'){const s=DEF[b.type].size,p=P(b.gx+s/2,b.gy+s/2);out.push([p[0],p[1],36+34*s,.5])}
  return out}
/* a soft shadow on the ground under a moving thing: from the sun by day, from the strongest nearby light at night */
function moverShadow(x,y,r,who,casters,dk){
  if(dk<.99)app.stage.img('blob',x-r*.3,y,4,{w:r*3.4,h:r*1.3,ox:.2,oy:.5,rot:.12,alpha:.6*(1-dk)});
  if(dk<=.01)return;
  app.stage.img('blob',x,y,4,{w:r*2.2,h:r*1.1,ox:.5,oy:.5,alpha:.5*dk});
  let best=null,bs=0;
  for(const c of casters){if(c[4]===who)continue;const d=Math.hypot(x-c[0],y-c[1]);if(d<c[2]&&c[3]*(1-d/c[2])>bs){bs=c[3]*(1-d/c[2]);best=c}}
  if(!best)return;
  const dx=x-best[0],dy=y-best[1],d=Math.hypot(dx,dy),L=r*clamp(1.6+d/14,2,4);
  app.stage.img('blob',x,y,4,{w:L*1.25,h:r*1.7,ox:.1,oy:.5,rot:Math.atan2(dy,dx),alpha:Math.min(.6,bs*1.4)*dk});
}

function barOf(b){
  let f=null,col=TEAL;
  if(b.state==='building'||b.state==='repair')f=b.prog;
  else if(b.upg>0){f=1-b.upg/upTime(b);col='#ffc94a'}
  else if(b.type==='lab'&&app.S.rs&&b.state==='active'&&!(app.S.raidOn&&b.hp<maxHp(b))){f=1-app.S.rs.left/app.S.rs.total;col='#a98bff'}
  else if((app.S.raidOn||b.state==='damaged')&&b.hp<maxHp(b)){f=b.hp/maxHp(b);col=f>.5?'#7be08a':f>.25?'#ffc94a':'#ff5a5f'}
  return f===null?null:{f:clamp(f,0,1),col};
}
const hx=c=>{const h=hex(c)||[255,255,255];return(h[0]<<16)|(h[1]<<8)|h[2]};
const pts=a=>a.map(([x,y])=>({x,y}));
function dashed(g,q,on,off){for(let i=0;i<q.length;i++){const[a0,b0]=q[i],[a1,b1]=q[(i+1)%q.length],L=Math.hypot(a1-a0,b1-b0);
  for(let s=0;s<L;s+=on+off){const e=Math.min(L,s+on);g.lineBetween(a0+(a1-a0)*s/L,b0+(b1-b0)*s/L,a0+(a1-a0)*e/L,b0+(b1-b0)*e/L)}}}

app.lastRT=0;
export function render(t){
  if(!app.stage||!app.stage.scene)return;
  const D=dayInfo();const dt=Math.min(.1,Math.max(0,t-app.lastRT));app.lastRT=t;let ox=0,oy=0;
  if(app.shk>0){app.shk=Math.max(0,app.shk-dt);const m=app.shk*9;ox=(Math.random()-.5)*m;oy=(Math.random()-.5)*m}
  app.stage.begin(cam.x+ox,cam.y+oy,cam.z);
  bakeSprites();
  if(app.TERR){if(app.terrCanvas!==app.TERR.c){app.terrCanvas=app.TERR.c;app.stage.addCanvas('terr',app.TERR.c)}app.stage.img('terr',app.TERR.x,app.TERR.y,0,{w:app.TERR.w,h:app.TERR.h})}
  // the Moon (#97): its ground tile drawn live over the colony, sharp at every zoom; a copy (2048 x 1024) spans 2*MT tiles across
  if(WORLD==='moon'&&MOONISO){if(!app.stage.has('moonTile'))app.stage.addImage('moonTile',MOONISO);
    app.stage.tiled('moonTile',[P(0,0),P(N,0),P(N,N),P(0,N)],2*MT*HW/MOONISO.width,.5)}
  const gk=groundKey();if(gk!==app.groundSig){app.groundSig=gk;bakeGround()}
  app.stage.img('ground',GB.x,GB.y,1,{w:GB.w,h:GB.h});
  // streets as sprites over the ground, sharp at every zoom (#85); sun shadows fall on them
  if(roadsReady())for(const[x,y,s,k]of roadTiles()){const key='road'+s+k;if(!BOX.has(key))bakeOnce(key,{x:-HW-1,y:-HH-1,w:2*HW+2,h:2*HH+2},()=>drawRoad(s,k));
    const[cx,cy]=P(x+.5,y+.5);spr(key,cx,cy,1.5)}
  app.stage.img('sunShadow',GB.x,GB.y,2,{w:GB.w,h:GB.h,alpha:1-D.dark});
  syncBuildings(t,D.dark>.01);
  const casters=D.dark>.01?nightCasters():[],occ=[];

  // flat effects on the ground
  const A=area(),gg=app.stage.g(3);
  for(const[x,y]of[[A.a,A.a],[A.b,A.a],[A.b,A.b],[A.a,A.b]]){const b=P(x,y);gg.lineStyle(1.6,0x7b868d,1).lineBetween(b[0],b[1],b[0],b[1]-12);
    gg.fillStyle((Math.floor(t*1.5+x)%2)?0xff4d4d:0x5a1a1a,1).fillCircle(b[0],b[1]-12,2)}
  for(const f of app.fx)if(f.k==='ring'){const a=1-f.t/f.max;const[x,y]=P(f.x,f.y);gg.lineStyle(2.5*(1-a)+.5,0xffd66e,(1-a)*.9).strokeEllipse(x,y,2*f.r*HW*1.5*(.4+a),2*f.r*HH*1.5*(.4+a))}
  if(app.placing&&app.ghost){const s=DEF[app.placing].size,ok=app.ghost.ok,q=pts([P(app.ghost.x,app.ghost.y),P(app.ghost.x+s,app.ghost.y),P(app.ghost.x+s,app.ghost.y+s),P(app.ghost.x,app.ghost.y+s)]);
    gg.fillStyle(ok?0x2fc0b8:0xff5a5f,.45).fillPoints(q,true).lineStyle(1,ok?0x2fc0b8:0xff5a5f,1).strokePoints(q,true)}
  if(app.selected&&app.S.b.includes(app.selected)){const b=app.selected,s=DEF[b.type].size,a=.5+.5*Math.sin(t*5),q=pts([P(b.gx,b.gy),P(b.gx+s,b.gy),P(b.gx+s,b.gy+s),P(b.gx,b.gy+s)]);
    gg.fillStyle(0xffc94a,.15+a*.15).fillPoints(q,true).lineStyle(2.5,0xffc94a,1).strokePoints(q,true)}

  // drawables, back to front
  const list=[];
  for(const b of app.S.b)if(b!==app.movingB)list.push([depthB(b),0,b]);
  for(let x=0;x<N;x++)for(let y=0;y<N;y++)if(app.tiles[x][y].plant&&!occAt(x,y))list.push([x+y+1,1,x,y,app.tiles[x][y].plant]);
  for(const c of app.colonists)list.push([c.x+c.y,2,c]);
  for(const v of app.rovers)list.push([v.x+v.y,3,v]);
  for(const l of buildPaths().lamps)list.push([l[0]+l[1],5,l]);
  for(const d of app.devils)list.push([d.x+d.y,4,d]);
  list.sort((a,b)=>a[0]-b[0]);
  list.forEach((it,i)=>{const dp=100+it[0]*10+i*1e-4;
    if(it[1]===0){const e=BC.get(it[2].id);app.stage.img('b'+it[2].id,e.box.x,e.box.y,dp,{w:e.box.w,h:e.box.h});mineWheel(it[2],t,dp+5e-5);shieldField(it[2],t,dp);reactorGlow(it[2],t,dp+5e-5);domeShine(it[2],t,dp+5e-5);aimGun(it[2],t,dp+5e-5);terraformLife(it[2],t,dp+5e-5);portTraffic(it[2],t,dp+5e-5);ringLights(it[2],t,dp+5e-5);elevatorRide(it[2],t,dp+5e-5);gatePortal(it[2],t,dp+5e-5);mirrorShine(it[2],t,dp+5e-5);hangarTraffic(it[2],t,dp+5e-5);workSite(it[2],t,dp);occ.push(['b'+it[2].id,e.box.x,e.box.y,e.box.w,e.box.h,e.msig?'m'+it[2].id:null])}
    else if(it[1]===1){const k=rockKey(it[2],it[3],it[4]),b=BOX.get(k);app.stage.img(tx(k),b.x,b.y,dp,{w:b.w,h:b.h})}
    else if(it[1]===2){const[x,y]=P(it[2].x,it[2].y);moverShadow(x,y,3,it[2],casters,D.dark);const pk=pedKey(it[2]);occ.push(pk?spr(pk,x,y-Math.abs(Math.sin(t*9+it[2].x*5))*.8,dp):spr(astroKey(it[2],t),x,y,dp))}
    else if(it[1]===3){const[x,y]=P(it[2].x,it[2].y);moverShadow(x,y,carPic(it[2])?8:13,it[2],casters,D.dark);occ.push(spr(roverKey(it[2],t),x,y,dp))}
    else if(it[1]===5){const[x,y]=P(it[2][0],it[2][1]);spr('lamp',x,y,dp)}
    else devil(it[2],t,dp);
  });
  if(app.placing&&app.ghost){
    const gb=app.movingB?Object.assign({},app.movingB,{gx:app.ghost.x,gy:app.ghost.y,state:app.movingB.state==='building'?'active':app.movingB.state}):{type:app.placing,gx:app.ghost.x,gy:app.ghost.y,lvl:1,state:'active',id:0,ang:.6,upg:0};
    const m=shapeOf(gb,t),o=P(gb.gx,gb.gy),box={x:o[0]+m.dx,y:o[1]+m.dy,w:m.w,h:m.h},sig=bSig(gb);
    if(sig!==app.ghostSig){app.ghostSig=sig;bakeInto('ghost',box,Math.min(zoomScale(),TEX_MAX/Math.max(box.w,box.h)),()=>drawBuilding(gb,t))}
    app.stage.img('ghost',box.x,box.y,1000,{w:box.w,h:box.h,alpha:app.movingB?.82:.6});
  }
  // smoke under the flying things
  const gs=app.stage.g(1001);
  for(const f of app.fx)if(f.k==='smoke'){const a=1-f.t/f.max;const[x,y]=P(f.x,f.y,f.z+(f.rise||6)*a*3);const c=f.c;
    gs.fillStyle((c[0]<<16)|(c[1]<<8)|c[2],.42*(1-a)).fillCircle(x+a*8,y,(f.r+f.g*a)*60)}
  const gd=app.stage.g(1102);
  for(const d of app.drones){const[x,y]=P(d.x,d.y),bob=-Math.sin(d.bob)*3*(d.kind==='boss'?.5:1);
    const dk=droneKey(d,t);occ.push(spr(dk,x,y+bob,1100));if(d.flash>0)spr(dk,x,y+bob,1101,{tint:0xffffff,fill:true,alpha:d.flash*.55});
    if(d.hp<d.max){const k=d.size,bx=x,by=y-droneZ(d)+bob,w=d.kind==='boss'?50:20*k,hy=by-(d.kind==='boss'?(dronePic('boss')?44:24):13*k);
      gd.fillStyle(0,.55).fillRect(bx-w/2,hy,w,3).fillStyle(0xff5a5f,1).fillRect(bx-w/2,hy,w*d.hp/d.max,3)}}
  for(const m of app.missiles){let[x,y]=P(m.x,m.y,m.z);if(m.gun&&m.t<.45){m.from||=muzzle(m.gun,m.side);if(m.from){const k=1-m.t/.45;x+=(m.from[0]-x)*k;y+=(m.from[1]-y)*k}}const ca=Math.cos(m.a||0),sa=Math.sin(m.a||0);
    let dx=(ca-sa)*HW,dy=(ca+sa)*HH-(m.t<.25?40:0);const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;
    gd.lineStyle(2.6,0xe9edef,1).lineBetween(x-dx*6,y-dy*6,x+dx*5,y+dy*5).lineStyle(2.6,0xd9454f,1).lineBetween(x+dx*3,y+dy*3,x+dx*6,y+dy*6);
    const f=3+Math.random()*2.5;app.stage.glow(x-dx*7,y-dy*7,f,[255,162,58],1,1103);app.stage.glow(x-dx*7,y-dy*7,f*.5,[255,246,208],1,1103,true)}
  // the hangar's own ship flies to battle: out of the New design's door (battleFlight), or straight up from a hangar without that animation
  if(app.mission&&!battleHangar()&&HF.img.complete&&HF.img.naturalWidth){const p=1-app.mission.t/6,s=1+p*.75,[x,y]=missionPos(),w=22,h=w*HF.img.naturalHeight/HF.img.naturalWidth;
    bakeOnce('fleetShip',{x:-w/2,y:-h/2,w,h},()=>app.ctx.drawImage(HF.img,-w/2,-h/2,w,h));spr('fleetShip',x,y,1104,{s,alpha:Math.min(1,app.mission.t*2)});
    app.stage.glow(x+w*.3*s,y-h*.2*s,7*s,[90,215,255],.9,1105)}

  // glowing effects
  const ga=app.stage.g(1200,true);
  for(const f of app.fx){
    if(f.k==='beam'){const a=f.gun&&(f.from||=muzzle(f.gun,f.side))||P(f.x1,f.y1,f.z1),b=P(f.x2,f.y2,f.z2),al=Math.min(1,f.t*8),bw=(f.w||2)*1.5,c=hx(f.c);
      ga.lineStyle(bw*3,c,al*.35).lineBetween(a[0],a[1],b[0],b[1]).lineStyle(bw,c,al).lineBetween(a[0],a[1],b[0],b[1]).lineStyle(bw*.4,0xffffff,al*.9).lineBetween(a[0],a[1],b[0],b[1])}
    else if(f.k==='flash'){const[x,y]=f.gun&&(f.from||=muzzle(f.gun,f.side))||P(f.x,f.y,f.z);const r=60*f.r*(.6+f.t*2);app.stage.glow(x,y,r,f.c||[255,210,150],Math.min(1,f.t*4)*.7,1201);app.stage.glow(x,y,r*.35,[255,255,255],Math.min(1,f.t*6),1202,true)}
    else if(f.k==='fire'){const a=1-f.t/f.max;const[x,y]=P(f.x,f.y,f.z+a*10);const r=(f.r*60)*(.6+a*1.4);app.stage.glow(x,y,r,[255,150,50],(1-a)*.85,1201);app.stage.glow(x,y,r*.45,[255,240,190],1-a,1202,true)}
    else if(f.k==='p'){const[x,y]=P(f.x,f.y,f.z);ga.fillStyle(hx(f.c),Math.min(1,f.t*3)).fillCircle(x+f.ox,y+f.oy,1.6)}
    else if(f.k==='hit'){const[x,y]=P(f.x,f.y,f.z);const a=Math.min(1,f.t*5);app.stage.glow(x,y,10,[255,90,60],a,1201);app.stage.glow(x,y,4,[255,230,180],a,1202,true)}
    else if(f.k==='star'){const[x,y]=P(f.x,f.y,f.z);const a=Math.min(1,f.t*2),r=2.5*a+1;
      ga.fillStyle(0xffe08a,a).fillPoints(pts([[x,y-r*2],[x+r*.4,y-r*.4],[x+r*2,y],[x+r*.4,y+r*.4],[x,y+r*2],[x-r*.4,y+r*.4],[x-r*2,y],[x-r*.4,y-r*.4]]),true)}
  }
  const gdb=app.stage.g(1300);
  for(const f of app.fx)if(f.k==='deb'){const[x,y]=P(f.x,f.y,f.z),cx=x+f.ox,cy=y+f.oy,c=Math.cos(f.rot),s=Math.sin(f.rot);
    gdb.fillStyle(0x3a3533,1).fillPoints([[-2,-1.2],[2,-1.2],[2,1.2],[-2,1.2]].map(([u,v])=>({x:cx+u*c-v*s,y:cy+u*s+v*c})),true)}

  // night: everything that can hide a lit window, back to front, then the lights
  if(D.dark>.01){const{L,G}=collectLights(t);
    app.stage.night(D.dark,occ,L,!app.still||app.frameN%2===0);
    for(const[x,y,r,c,a]of G){const A=a*D.dark,rr=r*2.4;app.stage.glow(x,y,rr,c,A*.8,2100);app.stage.glow(x,y,rr*.3,[255,255,255],A,2101,true)}}
  else app.stage.night(0,[],[]);

  // labels on top
  const go=app.stage.g(2200);
  if(app.placing&&app.ghost){const s=DEF[app.placing].size;go.lineStyle(2,app.ghost.ok?0x5ff3ea:0xff5a5f,1);dashed(go,[P(app.ghost.x,app.ghost.y),P(app.ghost.x+s,app.ghost.y),P(app.ghost.x+s,app.ghost.y+s),P(app.ghost.x,app.ghost.y+s)],5,4)}
  for(const b of app.S.b){if(b.state==='building'||b===app.movingB)continue;if(!(cam.z>=1.8||b===app.selected||b.upg>0||b.state==='damaged'||app.editMode))continue;
    const spot=badgeSpot(b);if(!spot)continue;const[x,y]=spot;const w=b.lvl>=10?16:13,h=11;
    go.fillStyle(b.type==='hq'?0x78500a:0x14162e,b.type==='hq'?.92:.85).fillRoundedRect(x-w/2,y-h-1,w,h,3.5)
      .lineStyle(1,0xffc94a,b.type==='hq'?1:.75).strokeRoundedRect(x-w/2,y-h-1,w,h,3.5);
    app.stage.text('lv'+b.id,String(b.lvl),x,y-h/2-1,2202,8.5,'#fff6ea')}
  for(const b of app.S.b){if(b===app.movingB)continue;const r=barOf(b);if(!r)continue;const s=DEF[b.type].size;const[x,y]=P(b.gx+s/2,b.gy+s/2,b.state==='building'||b.state==='repair'||b.upg>0?bHeight(b)+12+4*s:30+s*16);
    go.fillStyle(0x14162e,.8).fillRect(x-19,y-3,38,6).fillStyle(hx(r.col),1).fillRect(x-18,y-2,36*r.f,4)}
  app.floaters.forEach((f,i)=>{const s=DEF[f.b.type].size;const[x,y]=P(f.b.gx+s/2,f.b.gy+s/2,48+s*18+(2-f.t)*16);
    app.stage.text('fl'+i,f.txt,x,y-4,2203,12,'#ffc94a',Math.min(1,f.t),true)});

  const sl=stormLeft();app.stage.atmosphere(t,D.dark,D.tw,app.drones.length?.16+.08*Math.sin(t*4):0,sl?clamp(Math.min(sl,60-sl)/5,0,1):0,
    underPlanet());
  app.stage.end();
}
/* any building drawn under the sky planet: tests each column from its top pixel down */
function underPlanet(){
  for(const e of BC.values()){const b=e.box;if(!app.stage.underPlanet(b.x,b.y,b.w,b.h))continue;
    if(!e.cols)return true;
    for(let i=0;i<e.cols.length;i++){const v=e.cols[i];if(v!=null&&app.stage.underPlanet(b.x+i*COL,b.y+v,COL,b.h-v))return true}}
  return false;
}
function devil(d,t,dp){
  const a=Math.min(1,d.life/4,(d.max-d.life)/4)*.6;if(a<=0)return;
  const[x,y]=P(d.x,d.y);
  // sun shadow on the ground (soft blob, like the rovers'), then the dust haze: glowSoft is opaque with a black rim, so only ADD hides its square
  app.stage.img('blob',x-10,y,4,{w:96,h:30,ox:.2,oy:.5,rot:.12,alpha:a*.55});
  app.stage.img('glowSoft',x,y,dp,{w:68,h:34,ox:.5,oy:.5,tint:0xcd8c64,alpha:a*.45,add:true});
  const g=app.stage.g(dp+.0001);
  for(let i=0;i<14;i++){const f=i/13,yy=y-f*92,rx=4+f*f*26+f*6,off=Math.sin(t*2.2+f*5+d.x)*8*f,a0=(t*6+i)%TAU,q=[];
    for(let j=0;j<=12;j++){const an=a0+j/12*Math.PI*1.3;q.push({x:x+off+Math.cos(an)*rx,y:yy+Math.sin(an)*rx*.32})}
    g.lineStyle(2+f*3,0xd6a078,a*(1-f*.6)*.55).strokePoints(q,false)}
}

export function updFx(dt){
  for(let i=app.fx.length-1;i>=0;i--){const f=app.fx[i];f.t-=dt;
    if(f.k==='p'){f.ox+=f.vx*dt;f.oy+=f.vy*dt;f.vy+=90*dt}
    else if(f.k==='deb'){f.ox+=f.vx*dt;f.oy+=f.vy*dt;f.vy+=200*dt;f.rot+=dt*10;if(f.oy>f.z){f.vy*=-.3;f.vx*=.5;f.oy=f.z}}
    else if(f.k==='star')f.z+=f.vz*dt;
    if(f.t<=0||(app.saver&&(f.k==='smoke'||f.k==='p')))app.fx.splice(i,1)}
  if(app.fx.length>600)app.fx.splice(0,app.fx.length-600);
  for(let i=app.floaters.length-1;i>=0;i--){app.floaters[i].t-=dt;if(app.floaters[i].t<=0)app.floaters.splice(i,1)}
}

/* ---------- thumbnails ---------- */
export const THUMB={};
export function makeThumbs(){
  const main=app.ctx;app.thumbMode=true;
  const one=b=>{const s=DEF[b.type].size,oc=document.createElement('canvas');oc.width=220;oc.height=180;
    app.ctx=oc.getContext('2d');const sc=s===1?2.15:2.4/s;
    app.ctx.setTransform(sc,0,0,sc,110,176-s*2*HH*sc);
    try{poly([P(0,0),P(s,0),P(s,s),P(0,s)],TH.tile?TH.tile[0]:`rgb(${TH.sand})`,TH.tile?TH.tile[1]:TH.out);drawBuilding(b,1.2);return oc.toDataURL()}catch(e){return''}};
  for(const type of Object.keys(DEF)){const b={type,gx:0,gy:0,lvl:1,state:'active',id:1,ang:.6,upg:0};
    THUMB[type]=one(b);for(const H of DESIGNS[type])THUMB[type+':'+H.id]=one({...b,style:H.id})}
  app.ctx=main;app.thumbMode=false;
}
