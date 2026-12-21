"""Generate the Liquid Glass lens displacement map for the academy course cards.

The cards read this PNG through an SVG <feDisplacementMap> inside
backdrop-filter: url("#lg-lens"). Each pixel is a vector for feDisplacementMap:
  R = 128 + 127 * dx   (positive dx samples the backdrop further right)
  G = 128 + 127 * dy   (positive dy samples the backdrop further down)
  B = 128              (unused)

Apple's Liquid Glass bends light around its rim, so the map is neutral across
the pane and only ramps inside a band along the edge. The field follows the
same superellipse the CSS `corner-shape: squircle` draws, so the refraction
normal meets the visible silhouette at every point (straight edges and corners).

Run from the repo root:
  python tools/make-liquid-glass-lens.py
Writes academy/assets/liquid-glass-lens.png (640x400, RGB).
"""
from PIL import Image
import math
import os

W, H = 640, 400
N = 5.0        # superellipse exponent: squircle corners like corner-shape
BAND = 0.17    # rim band depth, in normalised half-size units
GAMMA = 1.85   # 0 at the inner edge of the band -> 1 at the rim
SS = 3         # supersampling factor per axis

OUT = os.path.join("academy", "assets", "liquid-glass-lens.png")


def base(x, y):
    """Inward depth (>= 0) and outward unit normal of the superellipse."""
    ax, ay = abs(x), abs(y)
    f = (ax ** N + ay ** N) ** (1.0 / N)
    if f < 1e-6:
        return BAND, 0.0, 0.0
    gx = math.copysign(ax ** (N - 1.0), x) * f ** (1.0 - N)
    gy = math.copysign(ay ** (N - 1.0), y) * f ** (1.0 - N)
    g = math.hypot(gx, gy) or 1.0
    d = (f - 1.0) / g            # negative inside
    depth = max(0.0, -d)
    return depth, gx / g, gy / g


def sample(x, y):
    depth, nx, ny = base(x, y)
    if depth >= BAND:
        return 128.0, 128.0
    t = 1.0 - depth / BAND       # 1 at the rim, 0 at the inner edge
    k = (t ** GAMMA) * 127.0
    return 128.0 + nx * k, 128.0 + ny * k


img = Image.new("RGB", (W, H))
px = img.load()
inv = 2.0 / (W - 1)
for j in range(H):
    y = -1.0 + j * inv
    for i in range(W):
        x = -1.0 + i * inv
        r = g = 0.0
        for sj in range(SS):
            yy = y + ((sj + 0.5) / SS - 0.5) * inv
            for si in range(SS):
                xx = x + ((si + 0.5) / SS - 0.5) * inv
                rr, gg = sample(xx, yy)
                r += rr
                g += gg
        n = SS * SS
        px[i, j] = (int(round(r / n)), int(round(g / n)), 128)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
img.save(OUT, optimize=True)
print("wrote", OUT, img.size, os.path.getsize(OUT), "bytes")
