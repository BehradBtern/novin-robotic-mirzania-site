# Liquid Glass course cards — WWDC25-anchored fidelity rubric

Threshold: **> 85 / 100**. Result for the shipped round (`r13`, v1.6.136 GPU-only lens):
**94.1 / 100 — PASS**.

- Script: `qa/liquid-glass-fidelity.py` (`python qa/liquid-glass-fidelity.py r13 qa/evidence/academy`)
- Machine-readable metrics + scores: `qa/evidence/academy/liquid-glass-fidelity.json` (regenerated output, git-ignored)
- Behavioural contract: `qa/academy-qa.mjs` G1–G5 → `qa/evidence/academy/liquid-glass-audit.json`
- Performance A/B: `qa/perf-liquid-glass.mjs` → `qa/evidence/academy/liquid-glass-perf.json`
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

## What changed in v1.6.136 (why the lens is no longer an SVG filter)

v1.6.135 shipped the look with `backdrop-filter: url("#lg-lens") …` over inline
`<feImage>`/`<feDisplacementMap>` filters and a 640×400 displacement-map PNG. It matched the WWDC25
frames (93.0 on this rubric) but Chromium rasterises an SVG-filtered backdrop on the CPU, so the
animated page ran at **44.6–45.7 fps idle and 26.6–29.5 fps while the pointer swept the grid** on
the QA machine's Intel UHD Graphics (and ~20–23 fps in earlier multi-variant profiling).

The rework keeps the same four-layer material and moves the refraction onto the compositor:

- `.card__lens` reaches 72% past the card on every side, is scaled back to the card box
  (0.409836 = 1 / 2.44) and is masked to its outer ring. The backdrop therefore arrives **magnified
  ~2.44× at the rim**, visibly growing and compressing the halftone dots as they cross the edge —
  the same read as a thick glass rim, with no SVG filter in the pipeline. It is lightly blurred
  (`blur(3.6px) saturate(200%) brightness(1.26) contrast(1.15)`).
- `.card__tint` (a new `aria-hidden` span) carries the rim-dim + sheen + teal settle gradients and
  six inset bevels; `.card` keeps the squircle, outer shadows and hover lift.
- `.card::before` frosts the centre (`blur(14px) saturate(170%) brightness(1.03) contrast(1.06)`,
  opaque to 50%, gone by 80%) and carries the pointer caustic pool; `.card::after` is the 1px conic
  specular rim.
- Glass ink tokens were lifted (`--ink-2: #EAF0F1`, `--ink-3: #E0E8EA`, `--accent: #B4F4F8`) and the
  rim dim balanced (0.18 at 88%, 0.38 at 100%) so the brighter magnified corner backdrop still
  holds AA for the 11–12px corner labels.

Measured effect on the same Intel UHD machine, fresh browser process per variant
(`qa/perf-liquid-glass.mjs`, two runs):

| Variant | idle | wheel scroll down | wheel scroll up | pointer sweep |
| --- | --- | --- | --- | --- |
| `before` (v1.6.135, SVG lens) | 44.6 / 45.7 fps | 38.2 / 33.3 fps | 63.1 / 56.9 fps | 26.6 / 29.5 fps |
| `current` (v1.6.136, GPU lens) | 129.3 / 128.5 fps | 122.4 / 130.8 fps | 113.9 / 116.3 fps | 58.1 / 60.3 fps |

Frame-time p95 also fell from ~35–42 ms (`before`) to ~14 ms (`current`) while idle/scrolling, with
0 long (>34 ms) frames in the idle window (vs 32–38 of ~180). The isolation variants in the same
evidence file (`no-lens`, `no-frost`) show neither backdrop-filter layer is the bottleneck now.

## Method

Captures (`qa/.tmp/lg-r10/r13-*.png`, Chromium 1440×900 @1x, card 02, 436×360 clip, 26 px pad):

| File | What it shows |
| --- | --- |
| `r13-mat.png` | card glass only (text children hidden; `.card__lens` + `.card__tint` + frosted `::before` well kept) |
| `r13-mat-nofrost.png` | same with `.card::before { display: none }`: raw lensed + tinted pane |
| `r13-lens-on.png` / `r13-lens-off.png` | card with the zoom lens as shipped vs the same lens layer neutralised (`transform: none; inset: 0; border-radius: inherit` — same mask, blur and tint), ASCII stage frozen between captures so only the magnification differs |
| `r13-featured-tl.png`, `r13-cards-top.png`, `r13-cards-bottom.png`, `r13-phone-card.png` | visual review of the featured card, grid and 390 px layout |

The ASCII backdrop animation is frozen with `cancelAnimationFrame` for the lens pair so backdrop
drift between frames cannot masquerade as refraction.

## Criteria, weights, measurements, scores

| # | Criterion | Weight | WWDC25 anchor | Measured (r13) | Score |
| --- | --- | --- | --- | --- | --- |
| 1 | Refractive edge lensing | 0.16 | t260, t100, t650, t680 — clear content visibly bends at the edge | rim band mean abs shift **6.97** levels on local contrast σ **25.6** → relative shift **0.273**; **25.6%** of rim pixels move > 10 levels (max **23.0**); pane centre moves **0.22** levels (leak ratio **0.032**) | **95.9** |
| 2 | Frosted well vs clear lensed rim | 0.16 | t440, t560, t500 (frosted, readable interior), t260 (clear edge band) | well detail attenuation **72.7%** (hf 9.27 vs 33.9 raw); rim transmission **1.000** (left/right/top/corners all 1.000) — the rim is fully outside the frost mask | **100.0** |
| 3 | Translucency, tint and depth | 0.12 | t440, t410, t560 — tinted glass you can still see through | frosted well luminance CV **0.529** vs raw **0.958** → **55%** of the backdrop modulation survives the frost; mean sRGB (19, 46, 53) = deep teal regular material over a stage mean of (25, 39, 41) with CV 1.40 | **85.2** |
| 4 | Specular rim highlights | 0.10 | t650, t260, t740 — bright hairline on the lit arc | top rim peak **sRGB 237.3** (linear 0.866), **12.4×** the interior median; left arc peak linear 0.888; teal counter-reflection in the conic ring | **80.2** |
| 5 | Squircle geometry and concentric rim | 0.10 | t070, t740, t410 | `corner-shape: squircle`, radius `clamp(26px, 2.9vw, 38px)` (computed 38 px at 1440), lens radius ×2.44/×2.45 (≥ 90 px computed) keeps the scaled layer concentric; 1px `::after` ring with `mask-composite: exclude`; confirmed in zooms | **96.0** |
| 6 | Adaptive thickness (featured card) | 0.08 | t440 vs t680 — larger surfaces read denser | featured: lens inset 72.5% / scale 0.408163 / radius ×2.45 vs 72% / 0.409836 / ×2.44, frost **16px** vs 14px, stronger inner glow, longer outer shadow; computed styles verified by G2 | **94.0** |
| 7 | Interactive light / plasticity | 0.10 | t230, t260, t170 — light and lensing respond to touch/pointer | G3: hover adds `.card--lit`, sets `--lg-x/--lg-y` following the pointer, opacity 0.92→0.97 over 260 ms, cleared on leave, lit by keyboard focus, disabled under reduced motion; visible soft caustic pool in `r13-card2-glint.png` | **100.0** |
| 8 | Legibility and accessibility on glass | 0.10 | HIG Materials: text must stay legible on glass | G5 pixel audit: **288 / 288** text nodes pass WCAG AA across rest + 4 pointer glints at 1440 / 768 / 390, **0 fails**, worst **5.54:1** (11 px "In focus" flag, featured card, phone 390 top-left glint); reduced-transparency / contrast / forced-colors / no-backdrop fallbacks pass G4 | **100.0** |
| 9 | Craft: identity, typography, responsiveness | 0.08 | HIG Adopting Liquid Glass — don't fight the app's identity | teal tint, Cormorant Garamond / Inter, halftone ASCII stage kept; desktop 1440, tablet 768, phone 390 shots clean, no console/page errors, no horizontal overflow | **93.0** |
| | **Weighted total** | **1.00** | | | **94.1** |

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
| r7 → r8 | Frost mask widened to clear rim band (opaque to 68%, 62% at 79%, 20% at 89%, gone at 97%) | rim transmission 0.85 → **0.996**, well attenuation held ~0.45, contrast 0 fails / worst 6.31; rubric 93.0 > 85 |
| r9 (v1.6.135) | Shipped SVG-lens dual layer | **93.0 / 100**; ~45 fps idle / ~28 fps pointer on Intel UHD (CPU-rasterised SVG backdrop) |
| r10 → r11 | GPU-only rework: masked zoom ring lens (72% inset, scale 0.41) + `.card__tint`, earlier frost fade (80%) | rubric 94.4 but the brighter magnified rim broke AA at the corner labels: 7 / 288 fails, worst 3.41 |
| r12 | Stronger rim dim (0.26 / 0.52) | AA restored (0 fails, worst 5.79) but the lens metric fell (60.7): total **88.4** |
| r13 (v1.6.136) | Rim dim balanced to 0.18 / 0.38; glass ink tokens lifted (#EAF0F1 / #E0E8EA / #B4F4F8) | lens **95.9**, total **94.1**, 288 / 288 AA worst 5.54; perf **129 fps idle / ~59 fps pointer** vs 45 / 28 before → **shipped** |

## Residual gaps (why not higher)

- The zoom lens is a magnification-and-mask approximation of refraction, not a per-pixel normal
  field: the rim content grows and compresses radially but does not bend along a continuous surface
  normal, and there is no chromatic dispersion. That is the price of keeping the whole material
  compositor-only (GPU) after the SVG displacement lens proved CPU-bound.
- The interior keeps more teal tint than Apple's lightest dark-mode widgets, deliberately, to hold
  AA on the busy halftone stage and over the brighter magnified rim (the brief's legibility
  constraint).
- On very bright parts of the ASCII stage the frosted well still shows a soft dot pattern through
  the text area; it reads as translucent glass but is busier than Apple's uniform blur over a
  smooth photo.
- Pointer light is deliberately soft (pool alpha ≤ 0.075) so it never lifts text contrast; Apple's
  demo glass has brighter specular sweeps because its backdrops are bright photos.
- The wheel-scroll and pointer-sweep frame rates are lower than idle because each wheel/mouse event
  and the `.card--lit` transitions add main-thread work on this integrated-GPU machine; they are
  still ~2–3× the old build and stay above 55 fps.
