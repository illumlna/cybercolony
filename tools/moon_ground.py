"""python tools/moon_ground.py . src/assets/ground: turns the painted lunar ground (#97) into a repeating tile.
moon.webp:     the diamond flattened to a top-down square (x from the top corner to the right one, y to the left one), made
               seamless: crossfaded at its edges with itself shifted by half, so opposite edges meet. The ground bake samples it.
moon-iso.webp: that square repeated and seen from the game's angle, as a 2048x1024 rectangle that itself repeats side by side
               and top to bottom (the diamond lattice has (w, 0) and (0, h) in it), for the sharp tile sprite over the colony."""
import sys
from PIL import Image, ImageChops
repo, out = sys.argv[1], sys.argv[2]
im = Image.open(repo + '/tools/moon-painted.jpg').convert('RGB')
T, R, B, L = (727.5, -5.5), (1456.5, 360), (727.5, 724.5), (-1.5, 360)  # the diamond's corners (the edges extended; the frame clips them)
C = ((T[0] + B[0]) / 2, (L[1] + R[1]) / 2)
IN = .015  # pull the corners in a little, past the frame and the jpeg's soft edge
k = lambda p: (p[0] + (C[0] - p[0]) * IN, p[1] + (C[1] - p[1]) * IN)
N = 1024
# QUAD takes the source corners for the square's upper left, lower left, lower right, upper right
sq = im.transform((N, N), Image.QUAD, (*k(T), *k(L), *k(B), *k(R)), Image.BICUBIC)
# seamless, one direction at a time: near the left and right edges the square shifted sideways by half takes over (its own
# seam runs down the middle, where it is not used), then the same top and bottom. The black notch in the picture's upper
# right edge sits on an edge, so it drops out too.
BAND = N // 8
ramp = [round(255 * min(1, min(a, N - 1 - a) / BAND) ** 2) for a in range(N)]  # 0 at the edges, 255 a band in
for vertical in (False, True):
    mask = Image.new('L', (N, N)); mask.putdata([ramp[y if vertical else x] for y in range(N) for x in range(N)])
    sq = Image.composite(sq, ImageChops.offset(sq, 0 if vertical else N // 2, N // 2 if vertical else 0), mask)
sq.save(out + '/moon.webp', quality=88)
# the iso rectangle: pixel (x, y) is grid u = x/2 + y, v = y - x/2 in square pixels (a 2:1 view), wrapped by a 3x3 copy
big = Image.new('RGB', (3 * N, 3 * N))
for i in range(3):
    for j in range(3): big.paste(sq, (i * N, j * N))
iso = big.transform((2 * N, N), Image.AFFINE, (.5, 1, 0, -.5, 1, N), Image.BICUBIC)
iso.save(out + '/moon-iso.webp', quality=88)
