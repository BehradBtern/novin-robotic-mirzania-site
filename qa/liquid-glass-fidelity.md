# Liquid Glass course cards — WWDC25-anchored fidelity rubric

Threshold: **> 85 / 100**. Result for the shipped round (`r9`, CSS as of this change):
**93.0 / 100 — PASS**.

- Script: `qa/liquid-glass-fidelity.py` (`python qa/liquid-glass-fidelity.py r9 qa/evidence/academy`)
- Machine-readable metrics + scores: `qa/evidence/academy/liquid-glass-fidelity.json` (regenerated output, git-ignored)
- Behavioural contract: `qa/academy-qa.mjs` G1–G5 → `qa/evidence/academy/liquid-glass-audit.json`
- Reference frames: Apple WWDC25 session 219 "Meet Liquid Glass"
  (`qa/.tmp/liquid-glass-refs/wwdc219/t*.jpg`, HIG `hig-materials.md`, `apple-ref-*.jpg`)

## Why this rubric is different from the rejected earlier passes

The first web-searched "Apple glass" attempt was a dark smoked panel, and the next single-layer
lens attempts blurred the backdrop so hard the glass went opaque. This rubric is anchored only on
what WWDC25 actually shows and measures the rendered pixels of the card material itself (children
hidden, warm-up frame before every capture):

1. the backdrop is **bent at a clear rim** and left **neutral in the pane centre**,
2. the **interior is frosted** but the backdrop still modulates through it (translucent, not opaque),
3. a bright **specular hairline** rides the rim with a teal counter-reflection,
4. surfaces are **squircles** and thicker when larger,
5. the material responds to **pointer light** and stays legible.

## Method

Captures (`qa/.tmp/lg-r10/r9-*.png`, Chromium 1440×900 @1x, card 02, 436×360 clip, 26 px pad):

| File | What it shows |
| --- | --- |
| `r9-mat.png` | card glass only (children hidden): pane lens + frosted `::before` well |
| `r9-mat-nofrost.png` | same with `.card::before { display: none }`: raw lensed pane |
| `r9-lens-on.png` / `r9-lens-off.png` | card with `url("#lg-lens")` vs the identical filter chain without the lens; the ASCII stage is frozen between the two captures so only the lens differs |
| `r9-featured-tl.png`, `r9-cards-top.png`, `r9-cards-bottom.png`, `r9-phone-card.png` | visual review of the featured card, grid and 390 px layout |

The ASCII backdrop animation is frozen with `cancelAnimationFrame` for the lens pair. Before the
freeze was added, backdrop drift between frames added ~1.4–3.3 grey levels of false difference
inside the pane and hid how cleanly localised the lens is (frozen: **0.033** grey levels inside).

## Criteria, weights, measurements, scores

| # | Criterion | Weight | WWDC25 anchor | Measured (r9) | Score |
| --- | --- | --- | --- | --- | --- |
| 1 | Refractive edge lensing | 0.16 | t260, t100, t650, t680 — clear content visibly bends at the edge | rim band mean abs shift **4.74** levels on local contrast σ **27.7** → relative shift **0.171**; **16.6%** of rim pixels move > 10 levels (max **31.3**); pane centre moves **0.033** levels (max 1.0), leak ratio **0.007** | **84.6** |
| 2 | Frosted well vs clear lensed rim | 0.16 | t440, t560, t500 (frosted, readable interior), t260 (clear edge band) | well detail attenuation **43.4%** (hf 3.64 vs 6.43 raw); rim transmission **0.996** (left 0.992, right 0.992, top 0.998, corners 1.00) → the rim is now fully outside the frost mask | **87.0** |
| 3 | Translucency, tint and depth | 0.12 | t440, t410, t560 — tinted glass you can still see through | frosted well luminance CV **0.452** vs raw **0.674** → **45%** of the backdrop modulation survives the frost; mean sRGB (14, 39, 46) = deep teal regular material over a stage mean of (25, 38, 41) with CV 1.23 | **97.1** |
| 4 | Specular rim highlights | 0.10 | t650, t260, t740 — bright hairline on the lit arc | top rim peak **sRGB 250.7** (linear 0.967), **14.2×** the interior median; left arc peak linear 0.901; teal counter-reflection in the conic ring | **93.2** |
| 5 | Squircle geometry and concentric rim | 0.10 | t070, t740, t410 | `corner-shape: squircle`, radius `clamp(26px, 2.9vw, 38px)` (computed ≥ 30 px), 1 px `::after` ring with `mask-composite: exclude`; confirmed in zooms | **96.0** |
| 6 | Adaptive thickness (featured card) | 0.08 | t440 vs t680 — larger surfaces read denser | featured: lens `#lg-lens-deep` scale **176** vs 136, blur **1.5px** vs 1.2px, frost **16px** vs 14px, longer outer shadow; computed styles verified by G2 | **94.0** |
| 7 | Interactive light / plasticity | 0.10 | t230, t260, t170 — light and lensing respond to touch/pointer | G3: hover adds `.card--lit`, sets `--lg-x/--lg-y` following the pointer, opacity 0.92→0.97 over 260 ms, cleared on leave, lit by keyboard focus, disabled under reduced motion; visible soft caustic pool in `glass-glint.png` | **100.0** |
| 8 | Legibility and accessibility on glass | 0.10 | HIG Materials: text must stay legible on glass | G5 pixel audit: **288 / 288** text nodes pass WCAG AA across rest + 4 pointer glints at 1440 / 768 / 390, **0 fails**, worst **6.31:1** (12 px index label, tablet rest); reduced-transparency / contrast / forced-colors / no-backdrop fallbacks pass G4 | **100.0** |
| 9 | Craft: identity, typography, responsiveness | 0.08 | HIG Adopting Liquid Glass — don't fight the app's identity | teal tint, Cormorant Garamond / Inter, halftone ASCII stage kept; desktop 1440, tablet 768, phone 390 shots clean, no console/page errors, no horizontal overflow | **93.0** |
| | **Weighted total** | **1.00** | | | **93.0** |

Criteria 5, 6, 7, 9 are partly or wholly verified by the source/computed/DOM contract (G1–G5)
rather than image statistics; criteria 1–4 are measured directly from the rendered pixels.

## Round history

| Round | Change | Outcome |
| --- | --- | --- |
| pre-r1 | Smoked dark glass panel, single heavy blur | rejected — not WWDC25 Liquid Glass |
| r1 | Lens + 5 px blur, single layer | opaque, dark, unreadable |
| sweep 2–6 | blur / saturation / brightness sweep | proved the two-optical-layer structure is needed |
| r2 | Dual layer: `#lg-lens` pane + masked `::before` frost (78% → 100%) | visual structure right; 40 contrast fails |
| r3 → r4 | Token lifts, veil / frost tuning | 4 fails, all 12 px corner labels |
| r5 | Rim-dim layer moved onto the pane (unmasked) so clear corners are dimmed | 0 contrast fails, worst ≈ 6.3; but rim clarity ≈ 1.00 (rim not clearer than well) |
| r7 → r8 | Frost mask widened to clear rim band (opaque to 68%, 62% at 79%, 20% at 89%, gone at 97%) | rim transmission 0.85 → **0.996**, well attenuation held at 0.454, contrast still 0 fails / worst 6.31; rubric 93.0 > 85 → **stop** |

## Residual gaps (why not higher)

- The interior keeps more teal tint than Apple's lightest dark-mode widgets, deliberately, to hold
  AA on the busy halftone stage (the brief's legibility constraint).
- On very bright parts of the ASCII stage the frosted well still shows a soft dot pattern through
  the text area; it reads as translucent glass but is busier than Apple's uniform blur over a
  smooth photo.
- Pointer light is deliberately soft (pool alpha ≈ 0.075) so it never lifts text contrast; Apple's
  demo glass has brighter specular sweeps because its backdrops are bright photos.
- The lens bends the backdrop in 2D (`feDisplacementMap` over an RGB map); there is no real
  thickness-based chromatic dispersion, only the teal/white sheen layers approximating it.
