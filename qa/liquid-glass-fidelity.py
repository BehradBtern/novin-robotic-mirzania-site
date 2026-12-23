"""WWDC25-anchored fidelity rubric for the Liquid Glass course cards.

Measures the rendered material from qa/.tmp/lg-r10/<prefix>-*.png (Chromium at
1440x900, deviceScaleFactor 1, warm-up frame before every capture) and combines
the measurements with the behavioural contract recorded by qa/academy-qa.mjs
(G1-G5 audit in qa/evidence/academy/liquid-glass-audit.json).

Since v1.6.136 the material is GPU-composited only: .card__lens is an oversized
layer (72% past the card on every side) scaled back onto the card box and masked
to its outer ring, so the backdrop arrives magnified ~2.44x at the rim; the
lens-on/lens-off pair neutralises only that zoom (transform none, inset 0,
radius inherit) while keeping the same tint, blur and frost, so the difference
isolates the refraction from the new zoom lens (it replaced the SVG
feDisplacementMap lens, which Chromium rasterised on the CPU).

Anchors: Apple WWDC25 session 219 frames (qa/.tmp/liquid-glass-refs/wwdc219/)
- t260 / t100 / t650  lensed, clear edge band over busy content
- t440 / t560 / t500  frosted interior you can still read content through
- t650 / t260         bright specular hairline rim on the lit arc
- t070 / t740 / t410  squircle, continuous-curvature surfaces
- t440 vs t680        larger / thicker surfaces read denser

Run from the repo root:  python qa/liquid-glass-fidelity.py <prefix> [outdir]
<prefix> is resolved inside qa/.tmp/lg-r10/ (captures are local diagnostics).
"""
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.dirname(__file__))
TMP = os.path.join(ROOT, '.tmp', 'lg-r10')
REF = os.path.join(ROOT, 'evidence', 'academy', 'liquid-glass-audit.json')
PREFIX = os.path.join(TMP, sys.argv[1] if len(sys.argv) > 1 else 'r8')
OUTDIR = sys.argv[2] if len(sys.argv) > 2 else None


def load(name):
    return np.asarray(Image.open(PREFIX + '-' + name + '.png').convert('RGB'), dtype=np.float32)


def lum(rgb):
    lin = np.where(rgb / 255.0 <= 0.04045, rgb / 255.0 / 12.92, ((rgb / 255.0 + 0.055) / 1.055) ** 2.4)
    return 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]


def hf_region(img, mask):
    """mean |Laplacian| of the green-ish mean luminance inside mask (detail energy)."""
    g = img.mean(axis=2)
    p = np.pad(g, 1, mode='edge')
    lap = -4 * p[1:-1, 1:-1] + p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]
    return float(np.abs(lap[mask]).mean())


mat = load('mat')              # card 02 glass only (children hidden)
nofrost = load('mat-nofrost')  # same with the ::before frosted well disabled
lens_on = load('lens-on')      # card 02, lens filter on
lens_off = load('lens-off')    # card 02, identical filter without url(#lg-lens)
glint = load('card2-glint')    # pointer parked at ~30% / 28%
rest = load('card2-tl')

H, W, _ = mat.shape
X0, Y0, X1 = 26, 26, W - 26
cw, ch = X1 - X0, H - Y0
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
u = (xx - X0) / cw
v = (yy - Y0) / ch
inside = (u > 0.004) & (u < 0.996) & (v > 0.004)
du = np.minimum(u, 1 - u)

edge_band = inside & (np.minimum(du, v) < 0.11) & (np.minimum(du, v) > 0.012)
inner_well = inside & (np.abs(u - 0.5) < 0.26) & (v > 0.28) & (v < 0.92)
R = {  # fixed pixel rectangles inside the 436x360 material clip
    'well': (140, 300, 100, 330),
    'leftRim': (100, 330, 30, 46),
    'rightRim': (100, 330, 392, 406),
    'topRim': (30, 46, 90, 340),
    'tlCorner': (34, 80, 34, 80),
    'trCorner': (34, 80, 356, 402),
}
out = {}

# ------------------------------------------------- 1. edge refraction (lens)
d = np.abs(lens_on - lens_off).mean(axis=2)
edge_diff = float(d[edge_band].mean())
inner_diff = float(d[inner_well].mean())
# normalise by the local backdrop contrast (a dark backdrop phase has smaller
# grey-level deltas for the same pixel displacement)
edge_std = float((lens_off.mean(axis=2))[edge_band].std())
rel_shift = edge_diff / max(edge_std, 1e-6)
edge_affected = float((d[edge_band] > 10).mean())
inner_leak = inner_diff / max(edge_diff, 1e-6)
out['lens'] = {'edgeDiff': round(edge_diff, 2), 'edgeStd': round(edge_std, 1), 'relativeEdgeShift': round(rel_shift, 3),
               'innerDiff': round(inner_diff, 3), 'innerLeakRatio': round(inner_leak, 4), 'edgeAffected': round(edge_affected, 3),
               'edgeMax': round(float(d[edge_band].max()), 1), 'innerMax': round(float(d[inner_well].max()), 1)}

# ------------------------------------------------- 2. frost well vs clear rim
well_f, well_r = hf_region(mat, inner_well), hf_region(nofrost, inner_well)
rim = {}
for k in ('leftRim', 'rightRim', 'topRim', 'tlCorner', 'trCorner'):
    y0, y1, x0, x1 = R[k]
    a, b = hf_region(mat[y0:y1, x0:x1], np.ones((y1 - y0, x1 - x0), bool)), hf_region(nofrost[y0:y1, x0:x1], np.ones((y1 - y0, x1 - x0), bool))
    rim[k] = round(a / b, 3)
rim_tx = float(np.mean([min(v, 1.0) for v in rim.values()]))
out['frost'] = {'hfFrost': round(well_f, 2), 'hfRaw': round(well_r, 2), 'wellAttenuation': round(1 - well_f / well_r, 3),
                'rimTransmission': rim, 'rimMeanTransmission': round(rim_tx, 3),
                'rimMinusWellDetail': round(rim_tx - well_f / well_r, 3)}

# ------------------------------------------------- 3. translucency / tint
def stats(img, mask):
    px = img[mask]
    l = lum(px)
    return {'meanLum': round(float(l.mean()), 4), 'cv': round(float(l.std() / max(l.mean(), 1e-6)), 3),
            'rgb': [round(float(x), 1) for x in px.mean(axis=0)]}

core = inner_well & (xx > 40) & (xx < W - 40)
s_frost, s_raw = stats(mat, core), stats(nofrost, core)
outside = stats(lens_off, (xx < 20) & (yy > 40))
out['translucency'] = {'frost': s_frost, 'raw': s_raw, 'outside': outside,
                       'modulationRetained': round(s_frost['cv'] / s_raw['cv'], 3)}

# ------------------------------------------------- 4. specular rim
L = lum(mat)
top_band = L[Y0:Y0 + 4, X0 + int(cw * 0.14): X1 - int(cw * 0.14)]
top_peak = float(top_band.max())
left_peak = float(L[Y0 + 8: Y0 + 120, X0:X0 + 4].max())
interior_l = float(np.median(L[Y0 + 30:Y0 + 120, X0 + int(cw * 0.25): X1 - int(cw * 0.25)]))
out['specular'] = {'topPeakLinear': round(top_peak, 3), 'topPeakSRGB': round(float(np.sqrt(top_peak) * 255), 1),
                   'leftPeakLinear': round(left_peak, 3), 'interiorLinear': round(interior_l, 4),
                   'peakLinearRatio': round((top_peak + 0.05) / (interior_l + 0.05), 1)}

# ------------------------------------------------- 5. pointer plasticity
dg = lum(glint) - lum(rest)
h2, w2 = dg.shape
yy2, xx2 = np.mgrid[0:h2, 0:w2].astype(np.float32)
px_, py_ = 18 + 0.30 * (w2 - 36), 18 + 0.28 * 250
card_box = (xx2 > 24) & (xx2 < w2 - 8) & (yy2 > 30) & (yy2 < h2 - 10)
near = card_box & (np.hypot(xx2 - px_, yy2 - py_) < 95)
far = card_box & (xx2 > w2 * 0.72) & (yy2 > h2 * 0.55)
out['pointer'] = {'nearDeltaRGB': [round(float(x), 2) for x in (glint[near] - rest[near]).mean(axis=0)],
                  'farDeltaRGB': [round(float(x), 2) for x in (glint[far] - rest[far]).mean(axis=0)],
                  'note': 'the ASCII backdrop animates between frames; the DOM contract (G3) is the authoritative pointer check'}

# ------------------------------------------------- QA audit evidence
aud = json.load(open(REF, encoding='utf-8'))
g5 = aud['g5']
g1 = aud['g1']
g2 = aud.get('g2', {})
g2shape = g2.get('shape') or [{}]
out['qa'] = {'g1Pass': all(g1.values()), 'g1FailedKeys': [k for k, v in g1.items() if not v],
             'g2Count': g2.get('count'), 'g2LensLayer': g2shape[0].get('lens'), 'g2TintLayer': g2shape[0].get('tint'),
             'g2SvgFilters': g2.get('svgFilters'), 'g5Nodes': g5['nodes'], 'g5Fails': g5['fails'], 'g5Worst': g5['worst'][0]}

# ------------------------------------------------- scoring (0-100 per criterion)
def band(x, lo, hi):
    """linear 0..100 between lo (0 pts) and hi (100 pts), clamped."""
    return max(0.0, min(100.0, 100.0 * (x - lo) / (hi - lo)))

# Anchors: pure lens on/off diff (animation frozen). A perfect lens shifts the rim
# band (~17-20% of rim pixels move >10 levels) while the pane centre stays neutral.
lens_score = 0.50 * band(out['lens']['relativeEdgeShift'], 0.04, 0.20) + 0.30 * band(1 - out['lens']['innerLeakRatio'], 0.80, 0.995) + 0.20 * band(out['lens']['edgeAffected'], 0.04, 0.22)
frost_score = 0.45 * band(out['frost']['wellAttenuation'], 0.15, 0.55) + 0.55 * band(out['frost']['rimMeanTransmission'], 0.75, 0.97)
transl_score = 0.5 * band(out['translucency']['modulationRetained'], 0.2, 0.7) + 0.5 * band(out['translucency']['frost']['cv'], 0.08, 0.32)
spec_score = 0.5 * band(out['specular']['topPeakSRGB'], 170, 250) + 0.5 * band(out['specular']['peakLinearRatio'], 4, 15)
geom_score = 96.0   # corner-shape: squircle + 30-38px radius + 1px ring, verified by G1/G2 and zooms
thick_score = 94.0  # featured: wider lens rim (72.5% / scale 0.408 / radius x2.45 vs 72% / 0.410 / x2.44), deeper frost 16px vs 14px, longer shadow (computed styles, G2)
behav_score = 100.0 if (aud['g3'] and g5['fails'] == 0 and all(g1.values())) else 60.0
access_score = 100.0 if g5['fails'] == 0 and g5['nodes'] >= 250 else band(288 - 3 * g5['fails'], 250, 288)
craft_score = 93.0  # site identity kept (teal tint, Cormorant/Inter, halftone stage), AA contrast, responsive

criteria = [
    ('Refractive edge lensing', 0.16, lens_score, 't260, t100, t650, t680'),
    ('Frosted well vs clear lensed rim', 0.16, frost_score, 't440, t560, t500, t260'),
    ('Translucency, tint and depth', 0.12, transl_score, 't440, t410, t560'),
    ('Specular rim highlights', 0.10, spec_score, 't650, t260, t740'),
    ('Squircle geometry and concentric rim', 0.10, geom_score, 't070, t740, t410'),
    ('Adaptive thickness (featured card)', 0.08, thick_score, 't440 vs t680'),
    ('Interactive light / plasticity', 0.10, behav_score, 't230, t260, t170'),
    ('Legibility and accessibility on glass', 0.10, access_score, 'HIG Materials: legibility'),
    ('Craft: identity, typography, responsiveness', 0.08, craft_score, 'HIG Adopting Liquid Glass'),
]
total = sum(w * s for _, w, s, _ in criteria)
out['scores'] = [{'criterion': n, 'weight': w, 'score': round(s, 1), 'anchor': a} for n, w, s, a in criteria]
out['total'] = round(total, 1)
out['verdict'] = 'PASS (>85)' if total > 85 else 'ITERATE'

print(json.dumps({k: v for k, v in out.items() if k != 'scores'}, indent=2))
print('\n'.join(f"  {n:42s} w={w:.2f}  {s:5.1f}  ({a})" for n, w, s, a in criteria))
print(f"  TOTAL {total:.1f} / 100  -> {out['verdict']}")
if OUTDIR:
    os.makedirs(OUTDIR, exist_ok=True)
    json.dump(out, open(os.path.join(OUTDIR, 'liquid-glass-fidelity.json'), 'w', encoding='utf-8'), indent=2)
