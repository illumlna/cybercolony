"""python tools/roads.py . src/assets/roads: flattens the painted straight street to a top-down square, makes its cross profile
symmetric and builds straight / curve / T / cross from that one profile, so every edge meets every other (#88)."""
import sys, math
from PIL import Image
repo, out = sys.argv[1], sys.argv[2]
im = Image.open(repo + '/tools/road-painted.webp').convert('RGBA')
N = 512
T, R, L = (333, 5), (640, 159), (0, 174)  # the top face's top, right and left corner in the picture
sq = im.transform((N, N), Image.AFFINE, ((R[0]-T[0])/N, (L[0]-T[0])/N, T[0], (R[1]-T[1])/N, (L[1]-T[1])/N, T[1]), Image.BICUBIC)
# symmetric: the left half up to the centre line (x=262), mirrored; rows 10..502 stretched to the full length (no seam caps)
half = sq.crop((8, 10, 262, 502)).resize((N // 2, N), Image.LANCZOS)
tex = Image.new('RGBA', (N, N)); tex.paste(half, (0, 0)); tex.paste(half.transpose(Image.FLIP_LEFT_RIGHT), (N // 2, 0))
tp = tex.load()
def at(c, s):  # c across (0..1), s along (0..1, wraps)
    x = min(N - 1, max(0, int(c * N))); y = int(s * N) % N
    return tp[x, y]
PAVE = .315  # the paving starts at PAVE (inside the curb and the purple stripe)
dist = lambda c: max(0, PAVE - c, c - (1 - PAVE))

def paving(cs):  # both roads' paving at this spot, without their centre lines, mixed
    ps = [at(.5 + math.copysign(min(.16, max(.06, abs(c - .5))), c - .5), a) for c, a in cs]  # clear of the stripes
    return tuple(round(sum(q[k] for q in ps) / len(ps)) for k in range(4))

def build(bands):
    """bands: functions (u,v) -> (cross, along) or None. Each pixel takes the band whose road is nearest;
    where two roads' paving overlaps it is plain paving, so the curbs turn the corners (#93)."""
    img = Image.new('RGBA', (N, N)); p = img.load()
    for j in range(N):
        for i in range(N):
            u, v = (i + .5) / N, (j + .5) / N
            cs = [b(u, v) for b in bands]; cs = [c for c in cs if c]
            ds = [dist(c[0]) for c in cs]
            if sum(d == 0 for d in ds) > 1: p[i, j] = paving(cs); continue
            c, s = cs[ds.index(min(ds))]
            p[i, j] = at(c, s)
    return img

ns = lambda u, v: (u, v)
ew = lambda u, v: (v, u)
east = lambda u, v: (v, u) if u >= PAVE else None  # from the N-S paving edge, so the centre line stops whole
def curve(u, v):  # E-S: round the corner (1,1)
    r = math.hypot(1 - u, 1 - v); th = math.atan2(1 - u, 1 - v) / (math.pi / 2)
    return (max(.06, 1 - r), th)
for name, bands in (('road1', [ns]), ('road2', [curve]), ('road3', [ns, east]), ('road4', [ns, ew])):
    build(bands).save(f'{out}/{name}.webp', 'WEBP', quality=90, method=6)
    print(name)
