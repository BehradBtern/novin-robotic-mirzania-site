# Course-card glass — main-page fidelity rubric

Threshold: **> 85 / 100**. Result for the shipped round (`r22`, v1.6.138 clear glass):
**89.3 / 100 — PASS**.

- Script: `qa/liquid-glass-fidelity.py` (`python qa/liquid-glass-fidelity.py r22 qa/evidence/academy`)
- Machine-readable metrics + scores: `qa/evidence/academy/liquid-glass-fidelity.json` (regenerated output, git-ignored)
- Behavioural contract: `qa/academy-qa.mjs` G1–G5 → `qa/evidence/academy/liquid-glass-audit.json`
- Performance A/B: `qa/perf-liquid-glass.mjs` → `qa/evidence/academy/liquid-glass-perf.json`
- Main-page reference: `assets/css/mobile.css` `.m-page` tokens (read live by the script) and the
  phone-edition captures `qa/.tmp/lg-r11/main-phone-{hero,stats,medals,contact}.png`

## What is being matched

The brief for v1.6.138: *"make the liquid glass on the courses cards similar to the ones used in
the main page."* The main page's glass is the phone edition's grouped panels — `.m-stats`,
`.m-medal`, `.m-contact__list`, `.m-flag` — built from one set of tokens:

| Token | Value | Where on the main page |
| --- | --- | --- |
| `--m-radius` | `22px` | every grouped panel |
| `--m-edge` | `rgba(255,255,255,0.085)` | 1px hairline border |
| `--m-highlight` | `inset 0 1px 0 rgba(255,255,255,0.085)` | 1px top highlight |
| `--m-shadow` | `0 18px 42px rgba(0,0,0,0.24)` | one soft shadow |
| `--m-glass` | `linear-gradient(180deg, rgba(255,255,255,0.055) 0%, rgba(255,255,255,0.018) 100%)` | the pane's white wash |
| `.m-hero__contact` | `linear-gradient(180deg, rgba(86,193,201,0.2), rgba(86,193,201,0.08))` | teal accent pill only |

So the main-page glass is **clear, neutral, barely-there**: the ASCII field is fully crisp through
it (those panels have no `backdrop-filter` at all; the only blur on the main page is the lightbox),
teal appears only as a small accent, the corners are round 22px, and there is one soft shadow.
The desktop main page has no glass surfaces.

The previous courses material (v1.6.136–137) was the opposite: a 2.44× zoom lens at the rim, a
deep teal-tinted face, six inner bevels, two backdrop-filter layers, a conic specular ring, four
shadows and 26–38px squircles. It scored 94.1 on a WWDC25-anchored rubric, but it did not resemble
the main page. This rubric replaces that one and measures similarity to the main-page recipe.

## What changed in v1.6.138

- **Tokens copied verbatim**: `--card-radius: 22px`, `--glass-rim: rgba(255,255,255,0.085)`,
  `--glass-highlight: inset 0 1px 0 rgba(255,255,255,0.085)`, `--glass-shadow: 0 18px 42px
  rgba(0,0,0,0.24)`, `--glass-fill` = `--m-glass`. `.card` uses them directly; no squircle.
- **`.card__lens` is now the optical layer** at the card box itself (`inset: 0`, no transform, no
  mask): one gentle `backdrop-filter: blur(0.7px) saturate(135%) brightness(0.92)` plus a
  stage-coloured veil (`rgba(20,24,26,0.32)` → `rgba(14,18,20,0.41)`; featured 1px, 0.36 → 0.45).
  This is the single deliberate departure from the main page: the cards cross the bright halftone
  field (raw ASCII peaks L≈131), so a light veil + 0.7px softness keeps the 11–12px labels at AA
  while the glyphs stay visible through the pane.
- **`.card__tint`** = main-page white wash + Contact-pill teal as a quiet top-left corner light
  (7%, featured 10%) + the pointer light pool (white 5%, 300px, at `--lg-x` / `--lg-y`). No shadow,
  no bevels.
- **`.card::before`** = pale top-edge scatter only (white 7% → 1.8% → 0 by 34%, opacity 0.75 → 1
  when lit); no backdrop-filter, no mask. **`.card::after`** = 1px pointer-fed rim catch-light
  masked to the ring; no conic gradient.
- **Dividers** → `rgba(255,255,255,0.07)` pale hairlines. **Featured card** = same sheet, a breath
  heavier (edge 11%, highlight 10%, shadow 22px/52px/.28, deeper veil/blur, teal 10%).
- **Fallbacks** simplified for one blur layer: no backdrop-filter → opaque gradient + lens removed;
  reduced transparency → solid gradient, lens removed, tint = plain white wash, scatter 0.4, rim
  removed; contrast more → `#12171A`, no shadow, `#93B0B5` border, lens/tint/pseudos removed;
  forced colors → Canvas/CanvasText, layers removed.

## Method

Captures (`qa/.tmp/lg-r10/r22-*.png`, Chromium 1440×900 @1x, card 02, 436×360 clip, 26 px pad,
warm-up frame before every capture):

| File | What it shows |
| --- | --- |
| `r22-mat0..15.png` / `r22-raw0..15.png` | paired frames across the ASCII animation cycle: card glass only (text children hidden; lens + tint + `::before` scatter kept) vs the stage alone behind those same pixels (material and children hidden). Pairs 6–15 are the bright phase where the field behind the pane carries glyphs (raw inner σ ≥ 25 grey levels) and are the ones scored. |
| `r22-mat.png` / `r22-mat-nofrost.png` | glass only vs the same with `::before` scatter disabled (scatter measurement) |
| `r22-lens-on.png` / `r22-lens-off.png` | full card, stage frozen, before/after the `transform: none; inset: 0; border-radius: inherit` override. The old zoom lens moved pixels here; the clear pane is pixel-identical. |
| `r22-card2-glint.png` / `r22-card2-tl.png` | pointer parked at 30% / 28% of card 02 vs at rest (light pool) |
| `r22-cards-top.png`, `r22-cards-bottom.png`, `r22-phone-card.png` | visual review at 1440 and 390 |

The animation drifts slightly between the raw and material frame of a pair, so the paired energy
measurements are reported as medians over the ten bright pairs; the DOM contract (G3) is the
authoritative pointer check and the computed styles (G2) the authoritative token check.

## Criteria, weights, measurements, scores

| # | Criterion | Weight | Main-page anchor | Measured (r22) | Score |
| --- | --- | --- | --- | --- | --- |
| 1 | Main-page token conformance | 0.16 | `--m-radius` / `--m-edge` / `--m-highlight` / `--m-shadow` / `--m-glass` in `mobile.css` | all six tokens read verbatim from `mobile.css` and matched in source + computed styles: radius 22px, border `rgba(255,255,255,0.086)` (computed rounding of 8.5%), shadow `inset 0 1px 0 rgba(255,255,255,0.086), rgba(0,0,0,0.24) 0 18px 42px`, wash ends in `linear-gradient(rgba(255,255,255,0.055) 0%, rgba(255,255,255,0.02) 100%)`, no squircle | **100.0** |
| 2 | Pane lift and neutrality | 0.12 | white wash adds ~+12 levels at the top over a dark field, ~+4 at the bottom; no tint across the face | paired medians: raw (31.4, 48.1, 51.1) → pane (36.6, 51.4, 54.5), lift **+3.98 levels** (RGB +5.21 / +3.37 / +3.36) vs **+7.72** the wash alone would give over that field (the veil takes back ~3.7); teal excess raw 18.21 → pane 16.37 (**−1.84**, neutral, no added face tint; main page wash is neutral) | **71.3** |
| 3 | Clarity of the field through the pane | 0.14 | main-page panels are unblurred: detail transmission 1.0, modulation 1.0 | median glyph-edge detail transmission **0.229** (0.155–0.321 across the bright pairs, main page 1.0); luminance modulation retained **0.50** of the raw field — dots read clearly through the pane but softened and dimmed | **50.2** |
| 4 | Hairline edge and 1px top highlight | 0.12 | `--m-edge` + `--m-highlight` | top-edge luminance peak **2.86×** the pane interior (linear 0.1063 vs 0.0371); the next row is **1.00×** the interior — the highlight is one pixel tall; hairline visible on all sides in the captures | **100.0** |
| 5 | Round 22px geometry, clear pane | 0.08 | `--m-radius: 22px`, concentric layers, nothing bent | computed radius 22px on `.card` and `.card__lens`, corner `superellipse(1)` (no squircle), lens `transform: none`, `mask: none`; lens-override pair pixel-identical (max diff **0.0**); no SVG filter nodes, no lens PNG fetched | **100.0** |
| 6 | Restrained teal accent (Contact pill) | 0.07 | `.m-hero__contact` teal gradient as accent only | top-left corner keeps **+1.96** more teal excess than bottom-right (dTeal TL −0.63 vs BR −2.59) and lifts **+0.023** linear luminance vs −0.004 at bottom-right; tint teal tokens 7% (featured 10%) vs the pill's 20% → 8% | **84.6** |
| 7 | Quiet top scatter and pointer pool | 0.07 | clear pane; light only as a restrained accent | `::before` scatter adds **+0.0083** linear (**+7.4** sRGB levels) in the top 70px band — a soft top light, not a frost; pointer pool adds RGB (+2.23, +4.69, +4.83) near the pointer vs (+0.27, +0.02, −0.02) far from it | **82.0** |
| 8 | Interactive light / plasticity | 0.08 | — (site identity kept from v1.6.136) | G3: hover adds `.card--lit` (scatter 0.75 → 1) and `--lg-x/--lg-y` following the pointer (198,145 → 594,294 px), cleared on leave; keyboard focus lights the card; reduced motion keeps light still and `transform: none` | **100.0** |
| 9 | Legibility and accessibility on glass | 0.10 | WCAG AA | G5 pixel audit: **288 / 288** text nodes pass across rest + 4 pointer lights at 1440 / 768 / 390, **0 fails**, worst **4.94:1** (12px card index "02", card 02, desktop, rest — bg (64,104,110)); G4 fallbacks pass | **100.0** |
| 10 | Featured card: same family, a breath heavier | 0.04 | larger surfaces read denser | G2 computed: featured edge 11%, highlight 10%, shadow 22px/52px/.28, blur 1px, veil 0.36 → 0.45, teal 10% → 3%; all shape checks pass | **100.0** |
| 11 | Compositor-only craft | 0.04 | — | one `backdrop-filter` in the stylesheet, applied by `.card__lens` on all five cards; no SVG filter, no external asset, no `innerHTML`, reduced motion + pointer tracking present; perf: 142.5 fps idle / 137.5 fps pointer (hiding the optical layer: 143.8 / 142.5) | **100.0** |
| | **Weighted total** | **1.00** | | | **89.3** |

Criteria 1, 4–11 are verified by source/computed styles, the DOM contract or direct pixel
measurement on single frames; criteria 2 and 3 are measured from the paired raw/material captures.

## Why the score is not higher

- **Clarity (50.2) and pane lift (71.3) are the honest gap.** The main-page panels are a pure white
  wash over a dimmer part of the stage; the course cards cross the bright halftone field (raw ASCII
  peaks L≈131, p99≈123) and carry dense 11–12px labels. A pure wash there fails AA. Veil tuning was
  swept: veil 0.28 → 0.36 with 0.8px blur dropped the worst label to 4.43:1 (1 fail); 0.32 → 0.41
  with 0.7px blur holds 4.94:1 with 0.13 linear-level detail transmission and 0.50 modulation. The
  pane is therefore a clear-but-veiled pane, not a crystal-clear one: dots read through every card
  (see `r22-cards-top.png`) but softer and dimmer than on the main page.
- The ASCII animation drifts between the raw and material frame of a pair, which adds noise to the
  lift measurement (paired deltas vary by a few levels); the median is reported and the token-level
  wash is verified independently in criterion 1.

## Round history

| Round | Change | Outcome |
| --- | --- | --- |
| v1.6.135 | SVG displacement lens, teal smoked panel | 93.0 on the old WWDC25 rubric; ~45 fps idle / ~28 fps pointer (CPU-rasterised SVG backdrop) |
| v1.6.136–137 | GPU zoom-lens rework (2.44× rim lens, masked frost well, tint + bevels, conic rim, squircle 26–38px) | 94.1 on the old rubric, 129 fps idle / 60 fps pointer — but the brief is the main page's glass, which is the opposite material |
| r14–r21 (v1.6.138 dev) | Clear pane: main-page tokens verbatim, 22px round, single soft shadow, white wash + teal corner light + pointer pool, optical layer reduced to one light blur + veil; veil/blur tuned against the G5 pixel audit | veil 0.28/0.36 + 0.8px: 1 fail (worst 4.43); 0.31/0.40 + 1px: 0 fails, worst 4.73; **0.32/0.41 + 0.7px: 0 fails, worst 4.94, clarity 50.2** |
| r22 (v1.6.138) | Final captures, rubric rewritten against the main-page tokens, perf + QA refreshed | **89.3 / 100 PASS**, 288/288 AA (worst 4.94), perf **142.5 fps idle / 137.5 fps pointer** (p95 7.1 ms, 0 long frames) → shipped |
