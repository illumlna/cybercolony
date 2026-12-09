# Cuts the Orbital Ring (#117) out of its white background: floods the outside, then each hole from a seed inside a fence ellipse,
# keeps glows as soft colour and shadows as soft dark. Used as:
# python tools/ringcut.py ring-original.jpg src/assets/buildings/ring.webp 4 "700,205,7,246,700,196,160,28;373,300,4,232;1053,287,4,232;747,440,4,232" "706,303,400,158" 4 11
import sys
from collections import deque
from PIL import Image, ImageFilter
src,dst,step,seeds=sys.argv[1],sys.argv[2],float(sys.argv[3]),sys.argv[4]
ex,ey,erx,ery=map(float,sys.argv[5].split(','))
step2=float(sys.argv[6]);OPEN=int(sys.argv[7])
inside=lambda x,y:((x-ex)/erx)**2+((y-ey)/ery)**2<=1
im=Image.open(src).convert('RGB');W,H=im.size;px=im.load()
L=[[0]*W for _ in range(H)]
for y in range(H):
  for x in range(W):
    r,g,b=px[x,y];L[y][x]=.299*r+.587*g+.114*b
bg=bytearray(W*H);q=deque()
def seed(x,y):
  if not bg[y*W+x]:bg[y*W+x]=1;q.append((x,y))
for x in range(W):seed(x,0);seed(x,H-1)
for y in range(H):seed(0,y);seed(W-1,y)
def grow(fence,st=None,lmin=185):
  while q:
    x,y=q.popleft();l=L[y][x]
    for nx,ny in((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
      if 0<=nx<W and 0<=ny<H and not bg[ny*W+nx] and abs(L[ny][nx]-l)<=(st if fence else step) and L[ny][nx]>=lmin and (not fence or fence(nx,ny)):
        bg[ny*W+nx]=1;q.append((nx,ny))
grow(False)
for s in seeds.split(';'):
  if not s:continue
  v=list(map(float,s.split(',')));f=inside
  if len(v)>4:f=(lambda a,b,c,d:lambda x,y:((x-a)/c)**2+((y-b)/d)**2<=1)(*v[4:8])
  seed(int(v[0]),int(v[1]));grow(f,v[2] if len(v)>2 else step2)
  # second pass: from everything cut so far inside this fence, take in bright near-white pixels
  lm=v[3] if len(v)>3 else 232
  for yy in range(H):
    for xx in range(W):
      if bg[yy*W+xx] and f(xx,yy):q.append((xx,yy))
  grow(f,255,lm)
# solid mask: not background; smooth it (close small gaps, drop specks), then feather 1px
m=Image.new('L',(W,H));mp=m.load()
for y in range(H):
  for x in range(W):mp[x,y]=0 if bg[y*W+x] else 255
m=m.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))  # close
m=m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))  # open
op9=m.filter(ImageFilter.MinFilter(OPEN)).filter(ImageFilter.MaxFilter(OPEN));mp_=m.load();o9=op9.load()
for y in range(H):
  for x in range(W):
    if inside(x,y):mp_[x,y]=o9[x,y]
# small cut-out patches are mistakes (specks in the hub): fill them back in
mp_=m.load();seen=bytearray(W*H)
for y0 in range(H):
  for x0 in range(W):
    if seen[y0*W+x0] or mp_[x0,y0]>=128:continue
    comp=[(x0,y0)];seen[y0*W+x0]=1;i=0
    while i<len(comp):
      x,y=comp[i];i+=1
      for nx,ny in((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
        if 0<=nx<W and 0<=ny<H and not seen[ny*W+nx] and mp_[nx,ny]<128:seen[ny*W+nx]=1;comp.append((nx,ny))
    if len(comp)<3000:
      for x,y in comp:mp_[x,y]=255
m=m.filter(ImageFilter.GaussianBlur(.8))
out=Image.new('RGBA',(W,H));op=out.load();mp=m.load()
for y in range(H):
  for x in range(W):
    r,g,b=px[x,y];a=mp[x,y]
    if a>=250:op[x,y]=(r,g,b,255);continue
    s=max(r,g,b)-min(r,g,b);l=L[y][x]
    glow=min(1,max(0,(s-14)/50))*.9          # coloured light under the ring stays as soft colour
    shade=min(1,max(0,(246-l)/70))*.45        # grey shadow becomes a soft dark shadow
    if glow>=shade: c=(r,g,b);ea=glow
    else: c=(0,0,0);ea=shade
    fa=a/255;A=fa+ea*(1-fa)
    if A<=0.01:op[x,y]=(0,0,0,0);continue
    col=tuple(round((px[x,y][i]*fa+c[i]*ea*(1-fa))/A) for i in range(3))
    op[x,y]=col+(round(255*A),)
solid=m.point(lambda v:255 if v>128 else 0).getbbox()
out=out.crop(solid);w=960;out=out.resize((w,round(out.size[1]*w/out.size[0])),Image.LANCZOS)
out.save(dst,quality=90,method=6);print(dst,out.size)
for name,bgc in(('_v1',(255,0,255,255)),('_v2',(110,110,115,255))):
  v=Image.new('RGBA',out.size,bgc);v.alpha_composite(out);v.convert('RGB').save(dst+name+'.png')
