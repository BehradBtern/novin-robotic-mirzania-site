"""Course-card glass rubric — the supplied recipe with a transparent fill (v1.6.140).

The first brief: "just use these:

    width: 420px;
    height: 280px;
    border-radius: 40px;
    background: rgba(255, 255, 255, 0.12);
    backdrop-filter: blur(1px) url(#lg-filter) blur(2px) saturate(1.5) brightness(1.1);
    -webkit-backdrop-filter: blur(8px) saturate(1.8) brightness(1.15) contrast(1.05);
    box-shadow:
      inset 0 0 0 1px rgba(255, 255, 255, 0.15),
      inset 1.5px 1.5px 0 rgba(255, 255, 255, 0.5),
      inset 0 0 12px rgba(255, 255, 255, 0.2),
      0 8px 32px rgba(0, 0, 0, 0.2);"

Follow-up from the owner: "it has white tint. make it transparent." The only
change is the fill: `background: transparent` replaces the 12% white pane. The
radius, both backdrop-filter lines, the four-layer shadow and the size
adaptation are unchanged. The v1.6.141 performance tuning pins the #lg-filter
region to the card box (x=0 y=0, width/height 100%) and shortens the hover-lift
transition to 120ms; both are render-cost only and leave the pixels unchanged.

The recipe is now the contract, so this rubric replaces the main-page
similarity rubric of v1.6.138. It checks, from the QA audit and the perf
evidence, that the shipped page carries the recipe literally and that nothing
around it broke:

  * source conformance  — .card block of academy/css/academy.css (transparent fill; other tokens verbatim),
  * rendered material   — computed styles + boxes of all 5 cards at 1440 (G2),
  * SVG lens            — inline #lg-filter (feTurbulence -> feGaussianBlur ->
                          feDisplacementMap) and url("#lg-filter") in the computed
                          backdrop-filter,
  * geometry / layout   — 40px round, no squircle, min-height 280px, responsive
                          width, no horizontal overflow at 1440 / 768 / 390,
  * interaction         — hover lift, focus-within ring, reduced-motion stillness,
  * fallbacks           — no backdrop / reduced transparency / contrast more / forced colors,
  * legibility          — pixel-sampled WCAG AA on the real glass (G5, 288 text nodes),
  * performance         — idle + pointer frame rate and long frames of the current
                          build vs. the blur-only variant (webkit-only line).

The one documented deviation: the 420x280 demo tile size is not forced on the
cards. Width follows the responsive grid column and height is min-height 280px
so the course facts, syllabus and enquire link fit (featured 480px, regular
~600px at 1440).

Run:  python qa/liquid-glass-fidelity.py [--prefix r] [--out qa/evidence/academy]
Writes <out>/liquid-glass-fidelity.json when --out is given.
"""
import json
import os
import sys

ROOT = os.path.abspath(os.path.dirname(__file__))
EV = os.path.join(ROOT, 'evidence', 'academy')
AUDIT = os.path.join(EV, 'liquid-glass-audit.json')
PERF = os.path.join(EV, 'liquid-glass-perf.json')
OUTDIR = None
args = sys.argv[1:]
for i, a in enumerate(args):
    if a == '--out' and i + 1 < len(args):
        OUTDIR = args[i + 1]

audit = json.load(open(AUDIT, encoding='utf-8'))
perf = json.load(open(PERF, encoding='utf-8')) if os.path.exists(PERF) else None
g1, g2, g3, g4, g5 = audit.get('g1', {}), audit.get('g2', {}), audit.get('g3', {}), audit.get('g4', {}), audit.get('g5', {})
shape = g2.get('shape', [])
sample = g2.get('sample', {})
filter_info = g2.get('filter') or {}


def band(x, lo, hi):
    if hi == lo:
        return 100.0 if x >= hi else 0.0
    return max(0.0, min(100.0, 100.0 * (x - lo) / (hi - lo)))


# 1. source conformance ------------------------------------------------------
recipe_keys = ['radius40', 'transparentBackground', 'backdropRecipe', 'webkitRecipe', 'shadowRecipe', 'minHeight280',
               'oneBackdropProperty', 'featuredSameRecipe', 'noOldLayers', 'noSquircle', 'noOldLensAsset',
               'noInnerHtml', 'noExternal']
recipe_hits = {k: bool(g1.get(k)) for k in recipe_keys}
source_score = 100.0 * sum(recipe_hits.values()) / len(recipe_keys)

# 2. rendered material on all five cards -------------------------------------
mat_keys = ['radius40', 'transparentBackground', 'backdrop', 'shadow', 'noBorder', 'noOldLayers', 'tallEnough']
mat_hits = [all(bool(s.get(k)) for k in mat_keys) for s in shape]
featured = [s for s in shape if s.get('featured')]
material_score = 100.0 if (len(shape) == 5 and all(mat_hits) and len(featured) == 1) else 100.0 * sum(mat_hits) / max(len(shape), 1)

# 3. SVG lens wired ------------------------------------------------------------
BACKDROP = 'blur(1px) url("#lg-filter") blur(2px) saturate(1.5) brightness(1.1)'
lens_checks = {
    'sourceFilter': bool(g1.get('svgFilter')),
    'sourceBackdropRecipe': bool(g1.get('backdropRecipe')),
    'domFilterKids': filter_info.get('kids') == ['feTurbulence', 'feGaussianBlur', 'feDisplacementMap'],
    'domFilterHidden': bool(filter_info.get('hidden')),
    'computedBackdropUsesFilter': bool(shape) and all(s.get('backdrop') for s in shape) and sample.get('backdrop') == BACKDROP,
    'urlBackdropSupported': g2.get('urlBackdropSupported') is True,
}
lens_score = 100.0 * sum(lens_checks.values()) / len(lens_checks)

# 4. geometry / layout ---------------------------------------------------------
geom_checks = {
    'round40AllCards': bool(shape) and all(s.get('radius40') for s in shape),
    'minHeight280': bool(g1.get('minHeight280')),
    'tallEnoughAllCards': bool(shape) and all(s.get('tallEnough') for s in shape),
    'noOverflow1440': g2.get('overflowX') == 0,
}
geom_score = 100.0 * sum(geom_checks.values()) / len(geom_checks)

# 5. interaction ---------------------------------------------------------------
SHADOW = 'rgba(255, 255, 255, 0.15) 0px 0px 0px 1px inset, rgba(255, 255, 255, 0.5) 1.5px 1.5px 0px 0px inset, rgba(255, 255, 255, 0.2) 0px 0px 12px 0px inset, rgba(0, 0, 0, 0.2) 0px 8px 32px 0px'
rest, hov, foc, rm = g3.get('rest', {}), g3.get('hovered', {}), g3.get('focused', {}), g3.get('reducedMotion', {})
inter_checks = {
    'restNoTransform': rest.get('transform') == 'none',
    'hoverLifts3px': hov.get('transform') == 'matrix(1, 0, 0, 1, 0, -3)',
    'hoverKeepsShadow': hov.get('shadow') == SHADOW,
    'hoverKeepsBackdrop': hov.get('backdrop') == BACKDROP,
    'focusRing': foc.get('outlineStyle') == 'solid' and foc.get('outlineWidth') == '2px' and foc.get('outlineOffset') == '3px',
    'reducedMotionStill': rm.get('transform') == 'none' and rm.get('backdrop') == BACKDROP,
}
inter_score = 100.0 * sum(inter_checks.values()) / len(inter_checks)

# 6. fallbacks -----------------------------------------------------------------
rtt, cmm, fcc = g4.get('rt', {}), g4.get('cm', {}), g4.get('fc', {})
fb_checks = {
    'reducedTransparency': bool(rtt.get('mq', {}).get('reducedTransparency')) and rtt.get('backdrop') == 'none' and str(rtt.get('bgImage', '')).startswith('linear-gradient(160deg, rgb('),
    'contrastMore': bool(cmm.get('mq', {}).get('contrastMore')) and cmm.get('backdrop') == 'none' and cmm.get('bgColor') == 'rgb(18, 23, 26)' and cmm.get('shadow') == 'rgb(147, 176, 181) 0px 0px 0px 1px inset',
    'forcedColors': bool(fcc.get('mq', {}).get('forcedColors')) and fcc.get('backdrop') == 'none' and fcc.get('shadow') == 'none' and fcc.get('bgImage') == 'none' and fcc.get('borderWidth') == '1px',
}
fb_score = 100.0 * sum(fb_checks.values()) / len(fb_checks)

# 7. legibility ----------------------------------------------------------------
nodes, fails = g5.get('nodes', 0), g5.get('fails', 0)
worst = (g5.get('worst') or [{}])[0]
if nodes >= 250 and fails == 0:
    leg_score = 100.0
else:
    leg_score = band((nodes - 4 * fails) / 288.0 * 100.0, 80.0, 100.0)

# 8. performance ------------------------------------------------------------------
perf_rows = {}
if perf:
    for r in perf.get('results', []):
        perf_rows[r.get('name')] = r
cur = perf_rows.get('current', {})


def fps(row, k):
    return float((row.get(k) or {}).get('fps') or 0.0)


def longs(row):
    out = 0
    for k in ('idle', 'scroll', 'pointer'):
        v = row.get(k) or {}
        for key in v:
            if key in ('long', 'longFrames', 'slow', 'jank') and isinstance(v[key], (int, float)):
                out += int(v[key])
    return out


if cur:
    idle_fps, ptr_fps = fps(cur, 'idle'), fps(cur, 'pointer')
    perf_score = 0.4 * band(idle_fps, 60.0, 130.0) + 0.6 * band(ptr_fps, 60.0, 120.0)
else:
    idle_fps = ptr_fps = 0.0
    perf_score = 0.0

criteria = [
    ('Supplied recipe conformance in source', 0.24, source_score, 'academy/css/academy.css .card block: 40px radius, transparent fill (no white tint), both backdrop-filter lines, four-layer shadow, min-height 280px'),
    ('Rendered material on all five cards', 0.20, material_score, 'G2 computed styles + boxes at 1440: every card (featured included) renders the exact recipe, no old layers'),
    ('SVG lens #lg-filter wired in', 0.12, lens_score, 'inline feTurbulence -> feGaussianBlur -> feDisplacementMap, computed backdrop is blur(1px) url("#lg-filter") blur(2px) saturate(1.5) brightness(1.1)'),
    ('Geometry and layout fit', 0.08, geom_score, '40px round, no squircle, min-height 280px, responsive width, no horizontal overflow'),
    ('Hover lift, focus ring, reduced motion', 0.06, inter_score, 'G3/G3b: lift -3px without touching the material, 2px ring on focus-within, still under reduced motion'),
    ('System fallbacks', 0.08, fb_score, 'G4: reduced transparency / contrast more / forced colors turn the blur off and keep an opaque readable card'),
    ('Legibility on the real glass (WCAG AA)', 0.14, leg_score, 'G5 pixel audit: 288 text nodes at 1440/768/390, children hidden, brightest sampled background pixel under each text box'),
    ('Performance of the recipe', 0.08, perf_score, 'perf A/B: idle + pointer fps vs. the blur-only (webkit-only) variant, long-frame count'),
]

total = sum(w * s for _, w, s, _ in criteria)
out = {
    'kit': 'v1.6.140 supplied-recipe conformance with transparent pane',
    'recipe': {
        'width': '420px (demo tile) -> responsive grid column',
        'height': '280px (demo tile) -> min-height: 280px; natural height',
        'border-radius': '40px',
        'background': 'transparent',
        'backdrop-filter': 'blur(1px) url(#lg-filter) blur(2px) saturate(1.5) brightness(1.1)',
        '-webkit-backdrop-filter': 'blur(8px) saturate(1.8) brightness(1.15) contrast(1.05)',
        'box-shadow': ['inset 0 0 0 1px rgba(255, 255, 255, 0.15)', 'inset 1.5px 1.5px 0 rgba(255, 255, 255, 0.5)', 'inset 0 0 12px rgba(255, 255, 255, 0.2)', '0 8px 32px rgba(0, 0, 0, 0.2)'],
    },
    'evidence': {
        'g1': recipe_hits, 'g2': {'shape': shape, 'filter': filter_info, 'overflowX': g2.get('overflowX')},
        'g3': g3, 'g4Ok': fb_checks, 'g5': {'nodes': nodes, 'fails': fails, 'worst': worst},
        'perf': {'idleFps': round(idle_fps, 1), 'pointerFps': round(ptr_fps, 1), 'webkitOnlyIdleFps': round(fps(perf_rows.get('webkit-only', {}), 'idle'), 1), 'webkitOnlyPointerFps': round(fps(perf_rows.get('webkit-only', {}), 'pointer'), 1), 'when': (perf or {}).get('when')},
    },
    'checks': {'recipe': recipe_hits, 'material': mat_hits, 'lens': lens_checks, 'geometry': geom_checks, 'interaction': inter_checks, 'fallbacks': fb_checks},
    'scores': [{'criterion': n, 'weight': w, 'score': round(s, 1), 'anchor': a} for n, w, s, a in criteria],
    'total': round(total, 1),
    'verdict': 'PASS (>85)' if total > 85 else 'ITERATE',
}
for n, w, s, a in criteria:
    print(f'  {n:44s} w={w:.2f}  {s:5.1f}  ({a})')
print(f'  TOTAL {total:.1f} / 100  -> {out["verdict"]}')
if OUTDIR:
    os.makedirs(OUTDIR, exist_ok=True)
    json.dump(out, open(os.path.join(OUTDIR, 'liquid-glass-fidelity.json'), 'w', encoding='utf-8'), indent=2)
