# Course-card glass - supplied-recipe conformance with transparent pane (v1.6.140, performance tuning v1.6.141)

Threshold: **> 85 / 100**. Result for the shipped round: **100.0 / 100 - PASS**.

- Script: `qa/liquid-glass-fidelity.py` (`python qa/liquid-glass-fidelity.py --out qa/evidence/academy`)
- Machine-readable metrics + scores: `qa/evidence/academy/liquid-glass-fidelity.json` (regenerated output, git-ignored)
- Behavioural contract: `qa/academy-qa.mjs` G1–G5 → `qa/evidence/academy/liquid-glass-audit.json`
- Performance A/B: `qa/perf-liquid-glass.mjs current webkit-only --out qa/evidence/academy/liquid-glass-perf.json`

## What is being checked

v1.6.139 overrides the clear-glass round (v1.6.138, main-page similarity, 89.3/100) with the
recipe the person supplied for the course cards, "just use these". Their follow-up in v1.6.140,
"it has white tint. make it transparent.", changes only the fill to `transparent`; radius, both
backdrop lines and the four-layer shadow stay verbatim:

```css
width: 420px;
height: 280px;
border-radius: 40px;
background: transparent;
backdrop-filter: blur(1px) url(#lg-filter) blur(2px) saturate(1.5) brightness(1.1);
-webkit-backdrop-filter: blur(8px) saturate(1.8) brightness(1.15) contrast(1.05);
box-shadow:
  inset 0 0 0 1px rgba(255, 255, 255, 0.15),
  inset 1.5px 1.5px 0 rgba(255, 255, 255, 0.5),
  inset 0 0 12px rgba(255, 255, 255, 0.2),
  0 8px 32px rgba(0, 0, 0, 0.2);
```

The recipe is the contract. `qa/liquid-glass-fidelity.py` reads the QA audit and the perf
evidence and scores, with weights:

| Criterion | Weight | What it checks |
| --- | --- | --- |
| Supplied recipe conformance in source | 0.24 | `.card` block: 40px radius, `transparent` fill with no white tint, both backdrop lines verbatim, four-layer shadow, `min-height: 280px`, one unprefixed `backdrop-filter: blur(...)`, no material overrides on `.card--featured`, old layers/pointer vars/squircle/old lens PNG gone, no innerHTML or external URLs |
| Rendered material on all five cards | 0.20 | G2 computed styles + boxes at 1440 for all 5 cards |
| SVG lens `#lg-filter` wired in | 0.12 | inline `feTurbulence → feGaussianBlur → feDisplacementMap`, hidden, computed backdrop uses `url("#lg-filter")`, `CSS.supports` accepts it |
| Geometry and layout fit | 0.08 | 40px round, no squircle, `min-height: 280px`, ≥ 279.5px rendered, no horizontal overflow |
| Hover lift, focus ring, reduced motion | 0.06 | G3/G3b |
| System fallbacks | 0.08 | G4 reduced transparency / contrast more / forced colors |
| Legibility on the real glass (WCAG AA) | 0.14 | G5 pixel audit, 288 text nodes at 1440/768/390, children hidden, brightest sampled background pixel under each text box |
| Performance of the recipe | 0.08 | current idle/pointer fps vs the `webkit-only` blur-only variant |

## Transparent fill and tile size

At the owner's request the pane's fill changed from `rgba(255, 255, 255, 0.12)` to `transparent`
so the card no longer carries a grey/white wash over the animated background. This is the only
change to the supplied recipe besides tile size: the rim highlights, outer shadow, blur and SVG
displacement filter are untouched. The v1.6.141 performance follow-up pins the `#lg-filter` region
to the card box (`x="0" y="0" width="100%" height="100%"`) and shortens the hover-lift transition
from 300ms to 120ms; rendered pixels are unchanged (frozen-background diff mean < 0.2/255 outside
the hover state), while the pointer sweep recovers ~10-17 fps on the Intel UHD test machine.

`width: 420px; height: 280px` remains a demo tile. The cards keep the responsive grid column width
and use `min-height: 280px` with natural height (featured 792×480.7, regular 384×600.2 at 1440;
a 420px card overflows a 390px phone and a fixed 280px height clips the course facts and open
syllabus).

## `#lg-filter`

The brief referenced `url(#lg-filter)` without its body; no definition existed in the repo. The
inline SVG in `academy/courses.html` uses the canonical liquid-glass chain:

```xml
<filter id="lg-filter" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency="0.008 0.008" numOctaves="2" seed="92" result="noise"/>
  <feGaussianBlur in="noise" stdDeviation="2" result="blurred"/>
  <feDisplacementMap in="SourceGraphic" in2="blurred" scale="70" xChannelSelector="R" yChannelSelector="G"/>
</filter>
```

The filter region is pinned to the card box (no 10% bleed rasterised per frame).

## Empirical result in Chromium

- Computed `backdrop-filter` on every card at 1440: `blur(1px) url("#lg-filter") blur(2px)
  saturate(1.5) brightness(1.1)`. `CSS.supports('-webkit-backdrop-filter', 'blur(8px)')` is
  `false`, so the unprefixed line is the one applied and the SVG displacement stage is live; the
  `-webkit-` line is kept verbatim for Safari-style engines (not measured here — no iOS device
  was available).
- Legacy ink tokens (`#F2F5F5` / `#EAF0F1` / `#E0E8EA`) failed AA on the brighter 12% white pane
  of v1.6.139 (10 nodes at 4.12-4.43:1). The cards keep the lifted ink: `--ink-1: #FFFFFF`,
  `--ink-2: #FFFFFF`, `--ink-3: #FCFDFD`, `--accent: #B4F4F8`. With the transparent fill, G5:
  **288 / 288 pass, 0 fails**; the measured worst ratio is recorded in
  `qa/evidence/academy/liquid-glass-audit.json` after the run.
- Computed `background-color` on all 5 cards is `rgba(0, 0, 0, 0)` with no background image, so
  the interior is untinted: the ASCII background passes straight through the glass.
- Performance (fresh browser per variant, Intel UHD, `qa/evidence/academy/liquid-glass-perf.json`):
  current **144 fps idle, 144 fps scroll, 141.3 fps pointer**, p95 7 ms, 0 long frames;
  `webkit-only` (blur 8px only, no SVG url) **144 / 144 / 144 fps**. Before the v1.6.141 tuning
  the same probe measured 123-125 fps while pointing; the pinned filter region and 120ms lift
  recover it to ~140 (1440 DPR1), 136 (DPR1.5), 144 (phone 390 DPR2).
- Old material was removed: `.card__lens`, `.card__tint`, `::before`, `::after`, `@property
  --lg-x/--lg-y`, `.card--lit`, `--glass-*` / `--card-radius` / `--lens-*`, pointer tracking in
  `courses.js`, `corner-shape`, `academy/assets/liquid-glass-lens.png` and its generator.
