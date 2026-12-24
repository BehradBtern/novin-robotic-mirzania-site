"""Main-page glass fidelity rubric for the academy course cards.

The brief for v1.6.138: "make the liquid glass on the courses cards similar to
the ones used in the main page." The main page's glass is the phone edition's
grouped panels (assets/css/mobile.css .m-page: .m-stats, .m-medal,
.m-contact__list, .m-flag) plus the masthead Contact pill as its teal accent:

    --m-radius: 22px
    --m-edge: rgba(255, 255, 255, 0.085)
    --m-highlight: inset 0 1px 0 rgba(255, 255, 255, 0.085)
    --m-shadow: 0 18px 42px rgba(0, 0, 0, 0.24)
    --m-glass: linear-gradient(180deg, rgba(255,255,255,0.055) 0%, rgba(255,255,255,0.018) 100%)

i.e. a nearly clear, neutral white wash over the ASCII field, a 1px hairline
edge with a 1px top highlight, one soft shadow, round 22px corners, nothing
magnified or tinted across the face, and teal only as a restrained accent.
(The desktop main page has no glass surfaces; its only backdrop-filter is the
lightbox blur.)

This rubric measures the rendered card material against that reference:

  * source/computed token conformance (G1/G2 audit, mobile.css tokens),
  * the pane's lift and neutrality over the untouched field behind it
    (paired captures: <prefix>-raw<i>.png stage only vs <prefix>-mat<i>.png
    glass only, taken back to back across the ASCII animation cycle),
  * how much of the field's detail the pane transmits (clarity),
  * the 1px top highlight / hairline edge measured in pixels,
  * round 22px geometry and the absence of any refraction zoom,
  * the restrained teal corner light borrowed from the Contact pill,
  * the quiet top-edge scatter and the pointer light pool,
  * the behavioural contract (G3 pointer/focus/reduced motion),
  * WCAG AA contrast on the real pixels (G5, 288 text nodes),
  * the featured card staying in the same family, a breath heavier,
  * compositor-only craft: one backdrop-filter, no SVG filter, no external asset.

Captures come from qa/.tmp/lg-r10/<prefix>-*.png (Chromium 1440x900 @1x,
card 02, 436x360 clip, 26 px pad; warm-up frame before every capture):
  <prefix>-mat.png / <prefix>-mat-nofrost.png   glass only / without ::before scatter
  <prefix>-lens-on.png / <prefix>-lens-off.png  full card, stage frozen, lens override pair
  <prefix>-card2-glint.png / <prefix>-card2-tl.png  pointer parked on card 02 / at rest
  <prefix>-raw<i>.png / <prefix>-mat<i>.png     paired stage-only / glass-only frames
  <prefix>-cards-top.png, -cards-bottom.png, -phone-card.png  visual review

Run from the repo root:  python qa/liquid-glass-fidelity.py <prefix> [outdir]
"""
import json
import os
import re
import sys

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.dirname(__file__))
REPO = os.path.dirname(ROOT)
TMP = os.path.join(ROOT, '.tmp', 'lg-r10')
REF = os.path.join(ROOT, 'evidence', 'academy', 'liquid-glass-audit.json')
PERF = os.path.join(ROOT, 'evidence', 'academy', 'liquid-glass-perf.json')
MAIN_CSS = os.path.join(REPO, 'assets', 'css', 'mobile.css')
PREFIX = os.path.join(TMP, sys.argv[1] if len(sys.argv) > 1 else 'r22')
OUTDIR = sys.argv[2] if len(sys.argv) > 2 else None
PAIRS = 16


def load(name):
    return np.asarray(Image.open(PREFIX + '-' + name + '.png').convert('RGB'), dtype=np.float32)


def lum(rgb):
    lin = np.where(rgb / 255.0 <= 0.04045, rgb / 255.0 / 12.92, ((rgb / 255.0 + 0.055) / 1.055) ** 2.4)
    return 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]


def hf(img):
    """|Laplacian| of the mean channel: glyph-edge detail energy."""
    g = img.mean(axis=2)
    p = np.pad(g, 1, mode='edge')
    lap = -4 * p[1:-1, 1:-1] + p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]
    return np.abs(lap)


def teal(rgb):
    """teal excess of a mean RGB triple: how far green/blue sit above red."""
    return float((rgb[1] + rgb[2]) / 2.0 - rgb[0])


out = {}

# ------------------------------------------------- 0. main-page reference tokens
main_css = open(MAIN_CSS, encoding='utf-8').read()
ref = {
    'radius': re.search(r'--m-radius:\s*([^;]+);', main_css).group(1).strip(),
    'edge': re.search(r'--m-edge:\s*([^;]+);', main_css).group(1).strip(),
    'highlight': re.search(r'--m-highlight:\s*([^;]+);', main_css).group(1).strip(),
    'shadow': re.search(r'--m-shadow:\s*([^;]+);', main_css).group(1).strip(),
    'glass': re.search(r'--m-glass:\s*([^;]+);', main_css).group(1).strip(),
    'tealPill': re.search(r'\.m-hero__contact\s*\{[^}]*background:\s*([^;]+);', main_css).group(1).strip(),
}
out['reference'] = ref
# expected white-wash lift over a dark field, from the token's own alphas
alphas = [float(x) for x in re.findall(r'rgba\(255,\s*255,\s*255,\s*([\d.]+)\)', ref['glass'])]
wash_mean_alpha = sum(alphas) / len(alphas)

# ------------------------------------------------- paired captures: pane vs raw field
H = W = None
pairs = []
for i in range(PAIRS):
    try:
        raw = load('raw%d' % i)
        mat = load('mat%d' % i)
    except FileNotFoundError:
        continue
    H, W, _ = raw.shape
    X0 = Y0 = 26
    X1, Y1 = W - 26, H - 26
    inner = np.zeros((H, W), bool)
    inner[Y0 + 30:Y1 - 30, X0 + 30:X1 - 30] = True
    a, b = raw[inner], mat[inner]
    ag, bg = a.mean(axis=1), b.mean(axis=1)
    pairs.append({
        'i': i, 'rawStd': float(ag.std()), 'matStd': float(bg.std()),
        'rawRGB': a.mean(axis=0), 'matRGB': b.mean(axis=0),
        'trans': float(hf(mat)[inner].mean() / max(hf(raw)[inner].mean(), 1e-6)),
        'corr': float(np.corrcoef(ag, bg)[0, 1]),
    })
bright = [p for p in pairs if p['rawStd'] >= 25.0]  # frames where the field behind the pane carries glyphs
if not bright:
    bright = sorted(pairs, key=lambda p: -p['rawStd'])[:4]
out['pairs'] = {'count': len(pairs), 'bright': [p['i'] for p in bright],
                'rawStd': [round(p['rawStd'], 1) for p in bright], 'corr': [round(p['corr'], 2) for p in bright]}

# ------------------------------------------------- 1. pane lift and neutrality
raw_rgb = np.median([p['rawRGB'] for p in bright], axis=0)
mat_rgb = np.median([p['matRGB'] for p in bright], axis=0)
delta_rgb = mat_rgb - raw_rgb
lift = float(delta_rgb.mean())
expected_lift = wash_mean_alpha * (255.0 - float(raw_rgb.mean()))
delta_teal = teal(mat_rgb) - teal(raw_rgb)
out['surface'] = {'rawRGB': [round(float(x), 1) for x in raw_rgb], 'matRGB': [round(float(x), 1) for x in mat_rgb],
                  'deltaRGB': [round(float(x), 2) for x in delta_rgb], 'liftLevels': round(lift, 2),
                  'washMeanAlpha': round(wash_mean_alpha, 4), 'expectedWashLift': round(expected_lift, 2),
                  'tealRaw': round(teal(raw_rgb), 2), 'tealMat': round(teal(mat_rgb), 2), 'deltaTeal': round(delta_teal, 2)}

# ------------------------------------------------- 2. clarity: detail transmitted through the pane
transmission = float(np.median([p['trans'] for p in bright]))
modulation = float(np.median([p['matStd'] / max(p['rawStd'], 1e-6) for p in bright]))
out['clarity'] = {'transmission': round(transmission, 3), 'modulationRetained': round(modulation, 3),
                  'transmissionAll': [round(p['trans'], 3) for p in bright],
                  'note': 'main-page panels have no backdrop blur (transmission 1.0); the card pane trades some clarity for AA over the bright field'}

# ------------------------------------------------- 3. hairline edge + 1px top highlight (pixels)
best = max(bright, key=lambda p: p['rawStd'])
raw = load('raw%d' % best['i'])
mat = load('mat%d' % best['i'])
Lm = lum(mat)
cols = slice(X0 + 40, X1 - 40)
top_rows = Lm[Y0 - 3:Y0 + 10, cols].mean(axis=1)
interior = float(np.median(Lm[Y0 + 110:Y0 + 230, cols].mean(axis=1)))  # below the scatter ramp, averaged over glyph rows
edge_peak = float(top_rows[3:5].max())  # rows Y0 / Y0+1
row2 = float(top_rows[5])               # row Y0+2: back to interior if the highlight is 1px
out['edge'] = {'pair': best['i'], 'topRowsLinear': [round(float(x), 4) for x in top_rows],
               'edgePeakLinear': round(edge_peak, 4), 'interiorLinear': round(interior, 4),
               'peakToInterior': round(edge_peak / max(interior, 1e-6), 2),
               'row2ToInterior': round(row2 / max(interior, 1e-6), 2)}

# ------------------------------------------------- 4. restrained teal corner light (Contact pill accent)
def block(img, y0, y1, x0, x1):
    return img[y0:y1, x0:x1].reshape(-1, 3).mean(axis=0)

corners = {}
for name, (y0, y1, x0, x1) in {'TL': (Y0 + 6, Y0 + 86, X0 + 6, X0 + 150), 'TR': (Y0 + 6, Y0 + 86, X1 - 150, X1 - 6),
                               'BL': (Y1 - 86, Y1 - 6, X0 + 6, X0 + 150), 'BR': (Y1 - 86, Y1 - 6, X1 - 150, X1 - 6)}.items():
    a, b = block(raw, y0, y1, x0, x1), block(mat, y0, y1, x0, x1)
    corners[name] = {'dTeal': round(teal(b) - teal(a), 2), 'dLum': round(float(lum(b) - lum(a)), 4)}
teal_relative = corners['TL']['dTeal'] - corners['BR']['dTeal']
out['accent'] = {'corners': corners, 'tealKeptTLvsBR': round(teal_relative, 2),
                 'lumLiftTL': corners['TL']['dLum'], 'lumLiftBR': corners['BR']['dLum']}

# ------------------------------------------------- 5. quiet top-edge scatter (mat vs mat-nofrost)
mat_a = load('mat')
nof_a = load('mat-nofrost')
band = (slice(Y0 + 2, Y0 + 70), slice(X0 + 20, X1 - 20))
scatter = float((lum(mat_a) - lum(nof_a))[band].mean())
out['scatter'] = {'topBandMeanDeltaLinear': round(scatter, 4), 'topBandMeanDeltaSRGB': round(float((mat_a - nof_a)[band].mean()), 2)}

# ------------------------------------------------- 6. pointer light pool (glint vs rest)
glint, rest = load('card2-glint'), load('card2-tl')
dg = lum(glint) - lum(rest)
h2, w2 = dg.shape
yy2, xx2 = np.mgrid[0:h2, 0:w2].astype(np.float32)
px_, py_ = 18 + 0.30 * (w2 - 36), 18 + 0.28 * 250
card_box = (xx2 > 24) & (xx2 < w2 - 8) & (yy2 > 30) & (yy2 < h2 - 10)
near = card_box & (np.hypot(xx2 - px_, yy2 - py_) < 95)
far = card_box & (xx2 > w2 * 0.72) & (yy2 > h2 * 0.55)
near_rgb = (glint[near] - rest[near]).mean(axis=0)
far_rgb = (glint[far] - rest[far]).mean(axis=0)
out['pointer'] = {'nearDeltaRGB': [round(float(x), 2) for x in near_rgb], 'farDeltaRGB': [round(float(x), 2) for x in far_rgb],
                  'nearLumDelta': round(float(lum(glint[near]).mean() - lum(rest[near]).mean()), 3),
                  'note': 'the ASCII backdrop animates between frames; the DOM contract (G3) is the authoritative pointer check'}

# ------------------------------------------------- 7. no refraction zoom (lens override pair)
on, off = load('lens-on'), load('lens-off')
lens_diff = float(np.abs(on - off).mean())
out['neutralPane'] = {'lensOverrideDiffMean': round(lens_diff, 4), 'lensOverrideDiffMax': round(float(np.abs(on - off).max()), 2),
                      'note': 'the old zoom lens changed pixels when neutralised; the clear pane must be pixel-identical'}

# ------------------------------------------------- QA audit evidence
aud = json.load(open(REF, encoding='utf-8'))
g1, g2, g3, g5 = aud['g1'], aud.get('g2', {}), aud.get('g3', {}), aud['g5']
shape = g2.get('shape') or [{}]
sample = g2.get('sample') or {}
card = sample  # g2.sample is the first card's computed read: {featured, radius, shadow, border, corner, lens:{...}, tint:{...}}
lens = sample.get('lens') or {}
tint = sample.get('tint') or {}
out['qa'] = {'g1Pass': all(g1.values()), 'g1FailedKeys': [k for k, v in g1.items() if not v],
             'g2Count': g2.get('count'), 'g2Shape': shape, 'g2SvgFilters': g2.get('svgFilters'),
             'g2LensAssetFetched': g2.get('lensAssetFetched'),
             'g5Nodes': g5['nodes'], 'g5Fails': g5['fails'], 'g5Worst': g5['worst'][0]}

# ------------------------------------------------- scoring (0-100 per criterion)
def band(x, lo, hi):
    """linear 0..100 between lo (0 pts) and hi (100 pts), clamped."""
    return max(0.0, min(100.0, 100.0 * (x - lo) / (hi - lo)))

# 1. token conformance: the main page's recipe copied verbatim, verified in source + computed styles
token_checks = {
    'mainTokensInMobileCss': bool(g1.get('mainTokens')) and all(g1['mainTokens'].values()),
    'radius22': g1.get('radiusToken') and card.get('radius') == 22,
    'hairlineEdge': g1.get('rimToken') and str(card.get('border', '')).startswith('rgba(255, 255, 255, 0.08'),
    'topHighlight': g1.get('highlightToken') and 'rgba(255, 255, 255, 0.086) 0px 1px 0px 0px inset' in str(card.get('shadow', '')),
    'softShadow': g1.get('shadowToken') and 'rgba(0, 0, 0, 0.24) 0px 18px 42px 0px' in str(card.get('shadow', '')),
    'whiteWash': g1.get('fillToken') and str(tint.get('bg', '')).endswith('linear-gradient(rgba(255, 255, 255, 0.055) 0%, rgba(255, 255, 255, 0.02) 100%)'),
    'noSquircle': bool(g1.get('noSquircle')) and card.get('corner') == 'superellipse(1)',
}
token_score = 100.0 * sum(1 for v in token_checks.values() if v) / len(token_checks)

# 2. pane lift & neutrality vs the main-page white wash
lift_score = band(14.0 - abs(lift - expected_lift), 0.0, 14.0)
neutral_score = band(6.0 - abs(delta_teal), 0.0, 6.0)
surface_score = 0.5 * lift_score + 0.5 * neutral_score

# 3. clarity: how much of the field survives the pane (main page = 1.0 / 1.0, no blur)
clarity_score = 0.5 * band(transmission, 0.04, 0.55) + 0.5 * band(modulation, 0.12, 0.72)

# 4. hairline edge + 1px top highlight
edge_score = 0.6 * band(out['edge']['peakToInterior'], 1.3, 2.8) + 0.4 * band(1.0 - abs(out['edge']['row2ToInterior'] - 1.0), 0.7, 0.98)

# 5. round 22px geometry, concentric layers, clear (non-refracting) pane
geom_checks = {
    'round22': all(s.get('round') for s in shape) and bool(shape),
    'concentricLens': all((s.get('lens') or {}) for s in shape) and lens.get('radius') == 22 and lens.get('inset') == '0px',
    'noZoomNoMask': lens.get('transform') == 'none' and lens.get('mask') == 'none' and bool(g1.get('lensLayer')),
    'pixelIdenticalOverride': lens_diff == 0.0,
    'noSvgLens': bool(g1.get('noSvgLens')) and g2.get('svgFilters') == 0 and not g2.get('lensAssetFetched'),
}
geom_score = 100.0 * sum(1 for v in geom_checks.values() if v) / len(geom_checks)

# 6. restrained teal accent (Contact-pill corner light): present, quiet, top-left only
accent_px = band(teal_relative, 0.4, 2.5) * (1.0 if teal_relative <= 8.0 else 0.5)
accent_token = 100.0 if (g1.get('tintTeal') and g1.get('featuredHeavier')) else 60.0
accent_score = 0.6 * accent_px + 0.4 * accent_token

# 7. quiet top-edge scatter + pointer light pool
scatter_score = band(scatter, 0.001, 0.012) * (1.0 if scatter <= 0.04 else 0.5)
pool_score = band(float(near_rgb.mean()), 0.5, 4.0) * (1.0 if float(far_rgb.mean()) < 1.0 else 0.6)
sheen_score = 0.5 * scatter_score + 0.5 * pool_score

# 8. interactive light / plasticity (DOM contract G3)
g3_ok = bool(g3) and g3.get('moved', {}).get('lit') == 1 and g3.get('moved', {}).get('litIsFirst') is True and \
    g3.get('moved', {}).get('beforeOpacity') == '1' and g3.get('left', {}).get('lit') == 0 and \
    g3.get('left', {}).get('beforeOpacity') == '0.75' and bool(g3.get('focused')) and g3.get('focused', {}).get('before') == '1' and \
    g3.get('reducedMotion', {}).get('lit') == 0 and g3.get('reducedMotion', {}).get('transform') == 'none'
behav_score = 100.0 if g3_ok else 60.0

# 9. legibility & accessibility on glass (G5 pixel audit)
access_score = 100.0 if (g5['fails'] == 0 and g5['nodes'] >= 250) else band(288 - 3 * g5['fails'], 250, 288)

# 10. featured card: same family, a breath heavier (computed styles, G2)
feat = [s for s in shape if s.get('featured')]
reg = [s for s in shape if not s.get('featured')]
feat_ok = len(feat) == 1 and all(feat[0].get(k) for k in ('shadow', 'border', 'lens', 'tint', 'before', 'after')) and \
    all(all(s.get(k) for k in ('shadow', 'border', 'lens', 'tint', 'before', 'after')) for s in reg)
thick_score = 100.0 if feat_ok else 60.0

# 11. compositor-only craft: one backdrop-filter, no SVG filter, no external asset
craft_checks = {
    'singleBackdrop': bool(g1.get('singleBackdrop')),
    'noExternal': bool(g1.get('noExternal')),
    'reducedMotion': bool(g1.get('reducedMotion')),
    'pointerTracking': bool(g1.get('pointerTracking')),
    'noInnerHtml': bool(g1.get('noInnerHtml')),
    'oneBackdropLayer': len([s for s in shape if (s.get('lens') or {})]) == len(shape),
}
craft_score = 100.0 * sum(1 for v in craft_checks.values() if v) / len(craft_checks)
perf = None
if os.path.exists(PERF):
    try:
        perf = json.load(open(PERF, encoding='utf-8'))
    except Exception:
        perf = None
out['perfEvidence'] = perf

criteria = [
    ('Main-page token conformance', 0.16, token_score, 'mobile.css .m-page --m-radius/--m-edge/--m-highlight/--m-shadow/--m-glass'),
    ('Pane lift and neutrality', 0.12, surface_score, 'main-page white wash 5.5%->1.8% over the field, no face tint'),
    ('Clarity of the field through the pane', 0.14, clarity_score, 'main-page panels are unblurred (transmission 1.0)'),
    ('Hairline edge and 1px top highlight', 0.12, edge_score, '--m-edge + --m-highlight measured in pixels'),
    ('Round 22px geometry, clear pane', 0.08, geom_score, '--m-radius, concentric layers, no zoom/mask'),
    ('Restrained teal accent (Contact pill)', 0.07, accent_score, '.m-hero__contact teal gradient as a corner light only'),
    ('Quiet top scatter and pointer pool', 0.07, sheen_score, '::before scatter + --lg-x/--lg-y light pool'),
    ('Interactive light / plasticity', 0.08, behav_score, 'G3: pointer, leave, keyboard focus, reduced motion'),
    ('Legibility and accessibility on glass', 0.10, access_score, 'G5: WCAG AA on real pixels, 1440/768/390'),
    ('Featured card: same family, a breath heavier', 0.04, thick_score, 'G2 computed styles: deeper veil/blur, more teal, longer shadow'),
    ('Compositor-only craft', 0.04, craft_score, 'one backdrop-filter, no SVG filter, no external asset'),
]
total = sum(w * s for _, w, s, _ in criteria)
out['checks'] = {'token': token_checks, 'geometry': geom_checks, 'craft': craft_checks}
out['scores'] = [{'criterion': n, 'weight': w, 'score': round(s, 1), 'anchor': a} for n, w, s, a in criteria]
out['total'] = round(total, 1)
out['verdict'] = 'PASS (>85)' if total > 85 else 'ITERATE'

print(json.dumps({k: v for k, v in out.items() if k not in ('scores', 'qa', 'perfEvidence')}, indent=2))
print('\n'.join(f"  {n:46s} w={w:.2f}  {s:5.1f}  ({a})" for n, w, s, a in criteria))
print(f"  TOTAL {total:.1f} / 100  -> {out['verdict']}")
if OUTDIR:
    os.makedirs(OUTDIR, exist_ok=True)
    json.dump(out, open(os.path.join(OUTDIR, 'liquid-glass-fidelity.json'), 'w', encoding='utf-8'), indent=2)
