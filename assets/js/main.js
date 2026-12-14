/* =========================================================================
   main.js â€” renders content from content.js and drives the logo sequence:
   hold â†’ clockwise spin (+ shrink, wordmarkâ†’mark swap) â†’ side copy appears
   left/right of the small symbol â†’ grow big at the left edge â†’ spin right
   across the screen to the right edge (both big states half clipped, 45Â°) â†’
   travel down into the footer dock. Renders the footer.
   Internal QA API: window.__heroState() returns live values (used by the QA
   harness; harmless otherwise). URL hook: ?qa=<0..1> pins progress.
   ========================================================================= */
(function () {
  "use strict";

  /* phone edition: mobile.js has already rendered the static page. The scroll
     sequence and every image it would load stay dormant below 1024px. */
  var mobileUI = document.documentElement.classList.contains("is-mobile") ||
    window.matchMedia("(max-width: 1023.98px)").matches;
  if (mobileUI) document.documentElement.classList.add("is-mobile");

  var C = window.SITE_CONTENT;
  if (!C) return;

  var doc = document;
  var root = doc.documentElement;

  /* the visible desktop headline is drawn as SVG; keep the real h1 in sync */
  var pageH1 = doc.querySelector("h1.sr-only");
  if (pageH1 && C.brand && C.brand.name) pageH1.textContent = C.brand.name;

  /* ---------------- theme ---------------- */
  var themeMap = {
    stage: "--stage",
    surface: "--surface",
    hairline: "--hairline",
    borderStrong: "--border-strong",
    ink1: "--ink-1",
    ink2: "--ink-2",
    ink3: "--ink-3",
    accent: "--accent",
    accentHover: "--accent-hover",
    accentActive: "--accent-active",
    focus: "--focus"
  };
  Object.keys(themeMap).forEach(function (k) {
    if (C.theme && C.theme[k]) root.style.setProperty(themeMap[k], C.theme[k]);
  });

  /* ---------------- meta ---------------- */
  if (C.meta) {
    if (C.meta.title) doc.title = C.meta.title;
    var md = doc.getElementById("meta-description");
    if (md && C.meta.description) md.setAttribute("content", C.meta.description);
    var tc = doc.querySelector('meta[name="theme-color"]');
    if (tc && C.theme && C.theme.stage) tc.setAttribute("content", C.theme.stage);
  }

  function setText(id, value) {
    var el = doc.getElementById(id);
    if (el && typeof value === "string") el.textContent = value;
  }

  /* ---------------- images ---------------- */
  var logoWordmark = C.logos ? C.logos.wordmark : "";
  var logoMark = C.logos ? C.logos.mark : "";
  ["hero-wordmark", "footer-logo"].forEach(function (id) {
    var el = doc.getElementById(id);
    if (el && logoWordmark) el.src = logoWordmark;
  });
  ["hero-mark", "footer-endmark"].forEach(function (id) {
    var el = doc.getElementById(id);
    if (el && logoMark) el.src = logoMark;
  });
  /* re-measure once late resources (e.g. the footer logo) change the footer height */
  var flogo = doc.getElementById("footer-logo");
  if (flogo) {
    flogo.setAttribute("width", "1304");
    flogo.setAttribute("height", "1022");
    flogo.addEventListener("load", function () { onResize(); });
    flogo.addEventListener("error", function () { onResize(); });
    if (flogo.complete) window.requestAnimationFrame(function () { onResize(); });
  }

  /* ---------------- footer content ---------------- */
  if (C.footer) {
    setText("footer-blurb", C.footer.blurb);
    setText("footer-legal", C.footer.legal);
    setText("footer-credit", C.footer.creditNote);
    setText("footer-photocredit", C.footer.photoCredit || "");

    /* one credit per edition: the logo-stage line on desktop, the footer line
       on the phone edition. Both read the same label. */
    var builtLabel = String(C.footer.builtBy || "");
    var builtMark = String(C.footer.builtMark || "");
    var builtWhite = String(C.footer.builtMarkWhite || "");

    /* the logo-stage credit is plain type: one line, no echo stack and no
       pointer trail. Both editions read the same label; the studio name inside
       it is wrapped so it alone can take its own face and colour. */
    Array.prototype.forEach.call(doc.querySelectorAll("[data-builtby]"), function (builtBy) {
      Array.prototype.forEach.call(
        builtBy.querySelectorAll(".builtby__word"),
        function (n) {
          var at = builtMark ? builtLabel.indexOf(builtMark) : -1;
          if (at < 0) { n.textContent = builtLabel; return; }
          n.textContent = "";
          if (at > 0) n.appendChild(doc.createTextNode(builtLabel.slice(0, at)));
          var mark = doc.createElement("span");
          mark.className = "builtby__mark";
          /* part of the studio name is set in white inside the cyan word */
          var whiteAt = builtWhite ? builtMark.indexOf(builtWhite) : -1;
          if (whiteAt < 0) {
            mark.textContent = builtMark;
          } else {
            if (whiteAt > 0) mark.appendChild(doc.createTextNode(builtMark.slice(0, whiteAt)));
            var part = doc.createElement("span");
            part.className = "builtby__mark-part";
            part.textContent = builtWhite;
            mark.appendChild(part);
            var tail = builtMark.slice(whiteAt + builtWhite.length);
            if (tail) mark.appendChild(doc.createTextNode(tail));
          }
          n.appendChild(mark);
          var rest = builtLabel.slice(at + builtMark.length);
          if (rest) n.appendChild(doc.createTextNode(rest));
        }
      );
      if (!builtLabel) builtBy.hidden = true;
    });

    var contact = C.footer.contact || {};
    var ph = doc.getElementById("footer-phone");
    if (ph) {
      if (contact.phone) {
        ph.href = "tel:" + String(contact.phone).replace(/[^+\d]/g, "");
        ph.textContent = contact.phone;
      } else {
        ph.parentNode.hidden = true;
      }
    }
    var mob = doc.getElementById("footer-mobile");
    if (mob) {
      if (contact.mobile) {
        mob.href = "tel:" + String(contact.mobile).replace(/[^+\d]/g, "");
        mob.textContent = contact.mobile;
      } else {
        mob.parentNode.hidden = true;
      }
    }
    var ig = doc.getElementById("footer-instagram");
    if (ig) {
      if (contact.instagram) {
        ig.href = contact.instagram;
        ig.textContent = "@robotic_mirzania";
      } else {
        ig.parentNode.hidden = true;
      }
    }
    setText("footer-address", contact.address || "");

    var explore = doc.getElementById("footer-explore");
    if (explore && Array.isArray(C.footer.explore)) {
      explore.innerHTML = "";
      C.footer.explore.forEach(function (l) {
        var li = doc.createElement("li");
        var a = doc.createElement("a");
        a.href = l.anchor;
        a.textContent = l.label;
        li.appendChild(a);
        explore.appendChild(li);
      });
    }
  }

  function ordinalOf(n) {
    var s = ["th", "st", "nd", "rd"], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  /* ---------------- international places (overlay in the big-left phase) ----------------
     Five flag+name rows beside the big mark at the left â€” each row gets its own
     offset (contour fan) so every line aligns differently to the mark's pointed
     right contour, sliding in from the right and clearing out before the mark
     sweeps back to the right. */
  var placesEl = doc.getElementById("hero-places");
  var hpRows = [];
  var hpPhotoEls = [];
  var hpPhotosWrap = null;
  var hpX = [];
  var plLeft = null;
  function measurePlaces() {
    if (!placesEl) return;
    plLeft = placesEl.getBoundingClientRect().left;
    for (var mi = 0; mi < hpPhotoEls.length; mi++) {
      var rEl = hpRows[mi + 1];
      if (!rEl) continue;
      hpPhotoEls[mi].style.top = (rEl.offsetTop + rEl.offsetHeight / 2) + "px";
    }
    hpX = [];

    /* Fit the collage to the gutter the rows actually leave free: the frames are
       height-driven by design, which on a short-and-wide window can push them under
       the longest country name. Measured once per layout pass, not per frame. */
    var contentRight = 0;
    for (var mi = 0; mi < hpRows.length; mi++) {
      var kids = hpRows[mi].children;
      for (var ki = 0; ki < kids.length; ki++) {
        var kb = kids[ki].getBoundingClientRect();
        if (kb.right > contentRight) contentRight = kb.right;
      }
    }
    var pageRight = geo.vw - Math.max(24, geo.vw * 0.06);
    var avail = contentRight ? pageRight - contentRight - 16 : 0;
    var base = geo.vh * 0.4;
    var fit = avail > 0 ? Math.min(base, avail) : base;
    fit = Math.max(150, Math.min(fit, 520));
    root.style.setProperty("--pl-photo-w", Math.round(fit) + "px");
  }
  if (!mobileUI && placesEl && C.places && Array.isArray(C.places.items)) {
    placesEl.innerHTML = "";
    if (C.places.kicker) {
      var pk = doc.createElement("p");
      pk.className = "hp-kicker";
      pk.textContent = C.places.kicker;
      placesEl.appendChild(pk);
      hpRows.push(pk);
    }
    C.places.items.forEach(function (it, idx) {
      var row = doc.createElement("div");
      row.className = "hp-row";
      var yr = doc.createElement("span");
      yr.className = "hp-year";
      yr.textContent = it.year || "\u2014";
      row.appendChild(yr);
      var chip = doc.createElement("span");
      chip.className = "hp-flag";
      var img = doc.createElement("img");
      img.alt = "";
      img.setAttribute("aria-hidden", "true");
      img.decoding = "async";
      if (it.flag) img.src = it.flag;
      chip.appendChild(img);
      row.appendChild(chip);
      var nm = doc.createElement("span");
      nm.className = "hp-name";
      nm.textContent = it.country || "";
      row.appendChild(nm);
      var ph = doc.createElement("span");
      ph.className = "hp-photo";
      var phRots = [-2.2, 1.6, -1.2, 2, -1.6];
      ph.setAttribute("data-rot", phRots[(hpPhotoEls.length) % phRots.length]);
      if (it.credit) {
        var cr = doc.createElement("span");
        cr.className = "hp-photo-credit";
        cr.textContent = it.credit;
        ph.appendChild(cr);
      }
      if (it.photo) {
        var pim = doc.createElement("img");
        pim.alt = "";
        pim.setAttribute("aria-hidden", "true");
        pim.decoding = "async";
        pim.src = it.photo;
        ph.appendChild(pim);
      } else {
        ph.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="9" cy="10" r="1.6" fill="currentColor"/><path d="M4.5 17.5 10 12l3.5 3.5L17 12l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
      }
      hpPhotoEls.push(ph);
      var rk = doc.createElement("span");
      rk.className = "hp-rank";
      rk.textContent = it.rank || ordinalOf(idx + 1);
      var rn = parseInt(rk.textContent, 10);
      if (rn >= 1 && rn <= 3) rk.className += " hp-rank--" + rn;
      row.appendChild(rk);
      placesEl.appendChild(row);
      hpRows.push(row);
    });
    if (hpPhotoEls.length) {
      hpPhotosWrap = doc.createElement("div");
      hpPhotosWrap.className = "hp-photos";
      for (var pi = 0; pi < hpPhotoEls.length; pi++) hpPhotosWrap.appendChild(hpPhotoEls[pi]);
      placesEl.appendChild(hpPhotosWrap);
    }
  }
  /* staircase timing per viewport: after the mark has swung fully left, the
     rows form beside it. Desktop rows use per-row tables: iu[] entry offsets,
     ou[] exit offsets (exit order tuned so each band clears the mark's sweep)
     and off[] x-offsets so every line sits at its own distance from the mark's
     pointed right contour (scaled by viewport). They hold briefly and clear out
     before the mark's lower-right sweep (~0.73). Phones keep the compact
     uniform stack (off all zero) and a shorter, lower window. */
  var plCleared = false;
  var hpGallery = doc.getElementById("gallery");
  var galleryLast = null, galleryLive = null;
  var builtHeroLast = null;
  /* the one display line on the desktop page that scrolls in and out: the
     gallery heading. Its two lines sit in the same grid cell so the scroll can
     carry one into the other instead of fading a line into an empty slot. */
  var galleryTitle = hpGallery ? hpGallery.querySelector(".gallery__title") : null;
  var galleryLines = galleryTitle ? galleryTitle.querySelectorAll(".morph-line") : null;
  var plScale = 1;

  var PL_D = { in0: 0.590, pd: 0.0025, dur: 0.045, out0: 0.770, odur: 0.040, slide: 24,
    iu: [0.004, 0.0125, 0.0155, 0.0065, 0.009, 0.0115],
    ou: [4, 4, 3, 2, 1, 0],
    v: [0.1412, 0.4421, 0.7755, 0.9861, 0.6944, 0.3472],
    off: [-352, -326, -196, -109, -230, -361] };
  var PL_M = { in0: 0.606, pd: 0.002, dur: 0.024, out0: 0.628, odur: 0.030, slide: 16, off: [0, 0, 0, 0, 0, 0] };

  /* ---------------- hero side copy (appears beside the small symbol) ------ */
  var sideLeftEl = doc.getElementById("hero-side-left");
  var sideRightEl = doc.getElementById("hero-side-right");
  function fillSide(el, data) {
    if (!el || !data) return;
    var k = el.querySelector(".hero__side-kicker");
    var h = el.querySelector(".hero__side-title");
    var b = el.querySelector(".hero__side-body");
    if (k && data.kicker) k.textContent = data.kicker;
    if (h && data.title) h.textContent = data.title;
    if (b && data.body) b.textContent = data.body;
  }
  if (C.heroSide) {
    fillSide(sideLeftEl, C.heroSide.left);
    fillSide(sideRightEl, C.heroSide.right);
  }

  /* ---------------- reduced motion ---------------- */
  var mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var reduced = mqReduce.matches;
  if (reduced) root.classList.add("reduced-motion");
  if (mqReduce.addEventListener) {
    mqReduce.addEventListener("change", function () { window.location.reload(); });
  }

  /* ---------------- QA hook ---------------- */
  var params = new URLSearchParams(window.location.search);
  var qaRaw = params.get("qa");
  var qaPinned = null;
  if (qaRaw !== null) {
    var qv = parseFloat(qaRaw);
    if (Number.isFinite(qv)) qaPinned = Math.min(1, Math.max(0, qv));
  }
  var qaMode = qaPinned !== null;
  if (qaMode) {
    root.classList.add("qa-active");
    root.dataset.qa = String(qaPinned);
  }

  /* ---------------- elements ---------------- */
  var heroEl = doc.getElementById("story");
  var frameEl = doc.getElementById("hero-frame");
  var wordmarkEl = doc.getElementById("hero-wordmark");
  var markboxEl = doc.getElementById("hero-markbox");
  var markEl = doc.getElementById("hero-mark");
  var mtxWrap = doc.getElementById("hero-matrix");
  var mtxCanvas = doc.getElementById("matrix-canvas");
  var builtHeroEl = doc.getElementById("hero-builtby");
  var footerEl = doc.getElementById("footer");
  var stickyEl = doc.querySelector(".hero__sticky");

  /* ---------------- math helpers ---------------- */
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function smooth(t) { t = clamp01(t); return t * t * (3 - 2 * t); }
  function cubic(t) { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function seg(p, a, b) { return smooth((p - a) / (b - a)); }
  function cub(p, a, b) { return cubic((p - a) / (b - a)); }

  var A = Object.assign(
    {
      spinTurns: 1,
      heroWidthVw: 92,
      heroWidthVh: 96,
      heroWidthMaxPx: 1600,
      bigDiameterVh: 0.96,
      footerScale: 0.42,
      footerMaxPx: 330,
      edgeMarginPx: 12
    },
    C.animation || {}
  );

  /* ---------------- geometry ---------------- */
  var geo = {};
  function computeGeo() {
    var vh = window.innerHeight;
    var vw = window.innerWidth;
    var rect = heroEl.getBoundingClientRect();
    geo.heroTop = rect.top + window.scrollY;
    geo.travel = Math.max(1, heroEl.offsetHeight - vh);
    geo.vh = vh;
    geo.vw = vw;

    /* hero logo size: as large as fits without being clipped at rest */
    var mobile = vw <= 640;
    var frameTargetW;
    if (mobile) {
      frameTargetW = Math.min(0.88 * vw, 0.62 * vh * 1.2757, 520);
    } else {
      frameTargetW = Math.min((A.heroWidthVw / 100) * vw, (A.heroWidthVh / 100) * vh * 1.2757, A.heroWidthMaxPx);
    }
    frameTargetW = Math.max(frameTargetW, 280);
    root.style.setProperty("--frame-w", frameTargetW.toFixed(2) + "px");
    geo.frameW = frameTargetW;
    geo.frameH = frameTargetW / 1.2757;
    geo.markBoxW = 0.5095 * frameTargetW;
    geo.sC = 0.71; /* side-copy mark: 9% under the old 0.782, to buy the columns width */
    if (!mobile) {
      /* Keep the mark clear of BOTH side columns on narrower desktops. These
         insets and widths mirror .hero__side--left/right in style.css; the
         12px reserve is the inner gutter the QA clearance check asserts. */
      var fLeft = Math.max(20, Math.min(0.045 * vw, 88));
      var fWidth = Math.max(300, Math.min(0.31 * vw, 430));
      var rInset = Math.max(20, Math.min(0.04 * vw, 80));
      var rWidth = Math.max(300, Math.min(0.31 * vw, 430));
      var halfMark = (0.5095 * frameTargetW) / 2;
      var sSafeL = (0.5 * vw - fLeft - fWidth - 12) / halfMark;
      var sSafeR = (0.5 * vw - rInset - rWidth - 12) / halfMark;
      geo.sC = Math.max(Math.min(geo.sC, sSafeL, sSafeR), 0.56);
    }

    var footerH = footerEl.offsetHeight;
    geo.footerH = footerH;

    /* enlarged state: exactly half hangs past the left edge (single-axis clip) */
    var rBig = Math.min((A.bigDiameterVh * vh) / 2, vw - A.edgeMarginPx);
    rBig = Math.max(rBig, 120);
    geo.rBig = rBig;

    /* landing state: centred in the footer band at a footer-appropriate size
       (also capped at half the viewport width so phones keep it modest) */
    var rFin = Math.max(Math.min(A.footerScale * footerH, A.footerMaxPx, 0.5 * vw) / 2, 70);
    geo.rFinal = rFin;

    /* vertical offset of the mark's centre from the frame centre inside the
       wordmark lockup (cancelled by the compensation term in render) */
    geo.offY = (0.5 - ((C.constants && C.constants.wordmarkDiamondCenterYFrac) || 0.3203)) * geo.frameH;

    geo.kBig = (2 * rBig) / geo.markBoxW;
    geo.kFin = (2 * rFin) / geo.markBoxW;
    geo.txBig = -vw / 2;                      /* centre-x at the left edge (half clipped) */
    geo.tyDock = vh - rFin - 20;              /* docked just above the viewport bottom edge */

    root.style.setProperty("--dock-r", rFin.toFixed(2) + "px");
    if (typeof measurePlaces === "function") measurePlaces();
  }

  /* ---------------- morph transition (scroll-driven) ----------------
     A port of the morphing-text recipe to the desktop scroll: every block of
     type the scroll brings on stage resolves out of a blur into sharp focus,
     and every outgoing block hands off to the text that follows it. The two
     layers overlap in time: while A is still visible and blurring out, B is
     already on stage and blurring in, so a slot never goes empty between
     texts. The timing is the scroll, not that component's 1.5s timer, so a
     flick and a slow drag both read.

     Hand-off chain: hero side copy -> places staircase -> gallery heading.
     The heading itself then carries a true word-to-word morph: its two lines
     share one grid cell, and as the gallery settles the first line resolves
     into the second instead of blurring out into nothing. The footer sits
     after the sticky stage and starts exactly at the viewport edge, so it has
     no co-visible frame with the gallery; that hand-off is left to normal
     document scroll instead of a forced cross-morph.

     Two deliberate departures from the component:
     - no alpha threshold (feColorMatrix). On its 40-96px bold sans the cut
       hardens the edge while the glyph is solid. On this Cormorant 500/600 the
       thin strokes either speck out or melt into a solid blob - exactly the
       "cheap" look this site is trying to lose. The blur carries the reveal.
     - the blur is quantised to 0.5px and written only when that value
       changes, so a 60fps scrub does not re-rasterise the same layer dozens of
       times per transition.
     At rest the filter is removed outright. */
  var MORPH_MAX_BLOCK = 5;   /* side copy: 17px prose under a 26px title */
  /* Place rows get no blur. Five rows of flag + text were being re-rasterised
     as filtered layers while the big mark, the side copy and the canvas were
     also animating; on an integrated GPU that was the frame cliff (p95 21ms,
     90ms stalls). The rows keep their slide and opacity hand-off, which is
     what carries the motion at that size, and the text stays crisp. */
  var MORPH_MAX_ROW = 0;
  var MORPH_MAX_TITLE = 12;  /* gallery heading: 30-46px display line. The
                                outgoing line has to be a fog by the crossover,
                                not a second legible sentence underneath the
                                incoming one; 6px read as a double exposure. */
  function applyMorph(el, f, max) {
    if (!el) return;
    var rec = el.__morph || (el.__morph = { last: -1, txt: "" });
    if (!max) {
      /* group opted out of blur: make sure a stale filter is never left on it */
      if (rec.txt !== "none") { el.style.filter = "none"; rec.txt = "none"; }
      return;
    }
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    if (Math.abs(f - rec.last) < 0.002) return;
    rec.last = f;
    var txt = "none";
    /* below a fifth of a percent the element is invisible; leave no filter
       running on it while it is parked off-stage. */
    if (f > 0.002 && f < 0.995) {
      /* complementary focus pull: the blur is linear in the opacity, so an
         outgoing block at 0.4 opacity carries 60% of its max blur while the
         incoming block at 0.5 carries 50% - the two layers cross-morph as a
         pair instead of A blurring out into an empty slot. */
      var blur = max * (1 - f);
      blur = Math.round(blur * 2) / 2;
      if (blur >= 0.5) txt = "blur(" + blur.toFixed(1) + "px)";
    }
    if (txt !== rec.txt) {
      el.style.filter = txt;
      rec.txt = txt;
    }
  }

  /* One layer of a stacked pair: opacity is the pair's clock, the blur runs
     against it, so the outgoing line is at its blurriest exactly when the
     incoming line is sharpest. Quantised like applyMorph, and parked with no
     filter once it is fully hidden. */
  function morphLayer(el, opacity, blur, shift, twin, max) {
    if (!el) return;
    var rec = el.__ml || (el.__ml = { o: -1, b: -1, t: "" });
    var o = Math.round((opacity < 0 ? 0 : opacity > 1 ? 1 : opacity) * 1000) / 1000;
    /* with a blurred twin the pair splits the same opacity: the sharp copy
       fades up as the twin fades out, so no filtered text is re-rasterised
       mid-scroll and the slot keeps its ink weight. */
    var focus = 1;
    if (twin && max) focus = 1 - Math.min(1, Math.max(0, blur / max));
    var sharpO = Math.round(o * focus * 1000) / 1000;
    if (sharpO !== rec.o) {
      rec.o = sharpO;
      el.style.opacity = sharpO.toFixed(3);
      if (twin) twin.style.opacity = (o - sharpO).toFixed(3);
    }
    var b = o < 0.002 ? 0 : Math.round(blur * 2) / 2;
    if (b < 0.5) b = 0;
    if (!twin && b !== rec.b) {
      rec.b = b;
      el.style.filter = b ? "blur(" + b.toFixed(1) + "px)" : "none";
    }
    /* a few pixels of separation: the pair reads as one line lifting into the
       next instead of two different sets of glyphs printing over each other
       at the 50/50 frame. The slot never moves - only the layers do. */
    var t = (o < 0.002 || Math.abs(shift) < 0.001) ? "" : "translateY(" + shift.toFixed(3) + "em)";
    if (t !== rec.t) {
      rec.t = t;
      el.style.transform = t;
      if (twin) twin.style.transform = t;
    }
  }

  /* A focus pull run through a live `filter: blur()` makes the browser
     rasterise the same prose once per quantised blur step, and the last step
     - the sharp one - is the ~28ms cold-load frame. So the side copy is split
     in two: the sharp block is never filtered and a twin carrying the blur
     baked in is painted once at load. The scroll only cross-fades them, so
     the eye still sees the prose pull focus, but the raster never runs again. */
  function softTwin(el, px, key) {
    if (!el || !px) return null;
    var twin = el.cloneNode(true);
    twin.removeAttribute("id");
    twin.setAttribute("aria-hidden", "true");
    twin.classList.add("morph-soft");
    if (key) twin.dataset.soft = key;
    twin.style.filter = "blur(" + px + "px)";
    twin.style.opacity = "0";
    twin.style.pointerEvents = "none";
    el.parentNode.insertBefore(twin, el);
    return twin;
  }
  var sideSoftL = softTwin(sideLeftEl, MORPH_MAX_BLOCK, "side-left");
  var sideSoftR = softTwin(sideRightEl, MORPH_MAX_BLOCK, "side-right");
  var gallerySoft = [];
  if (!reduced && galleryLines && galleryLines.length === 2) {
    gallerySoft[0] = softTwin(galleryLines[0], MORPH_MAX_TITLE, "title-a");
    gallerySoft[1] = softTwin(galleryLines[1], MORPH_MAX_TITLE, "title-b");
  }

  /* ---------------- render ---------------- */
  var st = { p: 0, spin: 0, tx: 0, ty: 0, sF: 1, fade: 0, side: 0 };

  function render(p) {
    p = clamp01(p);

    /* one continuous clockwise turn: spin + shrink (0.10â€“0.34), hold while the
       side copy shows (0.34â€“0.58), grow into the big half-clipped state at
       the LEFT edge (0.58â€“0.70, spin 270 â€” the 45-degree diamond pose), spin
       rightward across the screen to the big state at the RIGHT edge
       (0.70â€“0.84, spin 360 â€” the same exact 45-degree pose), then travel down
       into the footer dock holding that upright pose (0.84â€“0.94) */
    var spin =
      A.spinTurns * (180 * cub(p, 0.10, 0.34) +
        90 * cub(p, 0.58, 0.70) +
        90 * cub(p, 0.70, 0.84));

    var sF, targetX = geo.vw / 2, targetY = geo.vh / 2;
    if (p <= 0.34) {
      /* A/B: hold, then spin + shrink in place */
      sF = 1 - (1 - geo.sC) * cub(p, 0.10, 0.34);
    } else if (p <= 0.58) {
      /* C: small symbol holds in the centre; the side copy is visible */
      sF = geo.sC;
    } else if (p <= 0.70) {
      /* D1: grow into the big state at the LEFT edge â€” half hangs past it */
      var u1 = cub(p, 0.58, 0.70);
      sF = geo.sC + (geo.kBig - geo.sC) * u1;
      targetX = geo.vw / 2 - (geo.vw / 2) * u1;
    } else if (p <= 0.84) {
      /* D2: still big â€” spin to the right across the screen */
      var u2 = cub(p, 0.70, 0.84);
      sF = geo.kBig;
      targetX = geo.vw * u2;
    } else {
      /* E: travel down into the footer dock while settling to landing size */
      var v = cub(p, 0.84, 0.94);
      sF = geo.kBig + (geo.kFin - geo.kBig) * v;
      targetX = geo.vw - (geo.vw / 2) * v;
      targetY = geo.vh / 2 + (geo.tyDock - geo.vh / 2) * v;
    }
    var fade = seg(spin, 90, 150); /* wordmarkâ†’mark swap, done inside the turn */

    /* keep the MARK's centre on the target path: cancel the lockup-internal
       offset, including how it rotates with the spin (blended in after the
       turn, so the spin itself stays a natural rigid rotation) */
    var rad = spin * Math.PI / 180;
    var off = geo.offY * sF;
    var cb = seg(p, 0.34, 0.44);
    var tx = (targetX - geo.vw / 2) - off * Math.sin(rad) * cb;
    var ty = (targetY - geo.vh / 2) + off * Math.cos(rad) * cb;

    /* side copy fades in beside the small symbol, then hands off to the
       places staircase: the exit now runs past the rows' entrance, so at the
       crossover both layers are on stage with complementary blur. */
    var soIn = seg(p, 0.36, 0.44);
    var so = soIn * (1 - seg(p, 0.565, 0.645));
    var soShift = (1 - soIn) * 24;
    /* both columns pull focus with their fade, so the prose arrives as type
       rather than as a flat layer turning up. The sharp block and its blurred
       twin cross-fade; the two opacities sum to `so`, so the slot keeps the
       same ink weight it had while one filtered layer carried the blur. */
    var soFocus = reduced ? 1 : so;
    var soSharp = (so * soFocus).toFixed(3);
    var soSoft = (so * (1 - soFocus)).toFixed(3);
    var soX = "translateY(-50%) translateX(" + (-soShift).toFixed(1) + "px)";
    var soXr = "translateY(-50%) translateX(" + soShift.toFixed(1) + "px)";
    if (sideLeftEl) {
      sideLeftEl.style.opacity = soSharp;
      sideLeftEl.style.transform = soX;
    }
    if (sideSoftL) {
      sideSoftL.style.opacity = soSoft;
      sideSoftL.style.transform = soX;
    }
    if (sideRightEl) {
      sideRightEl.style.opacity = soSharp;
      sideRightEl.style.transform = soXr;
    }
    if (sideSoftR) {
      sideSoftR.style.opacity = soSoft;
      sideSoftR.style.transform = soXr;
    }

    /* binary rain: lives with the founder text â€” morphs in as it appears, out before the growth */
    if (mtxWrap) {
      var morphIn = seg(p, 0.34, 0.48);
      var morphOut = seg(p, 0.51, 0.58);
      var mop = seg(p, 0.34, 0.42) * (1 - morphOut);
      mtxWrap.style.opacity = mop.toFixed(3);
      mtxWrap.style.transform = "scale(" + (1.04 - 0.04 * morphIn + 0.03 * morphOut).toFixed(4) + ")";
      var wantMtx = mop > 0.01 && !reduced;
      if (wantMtx !== mtx.running) mtxSetActive(wantMtx);
    }

    /* international places: every row hugs the mark's contour â€” its x is a
       fixed fraction of the mark radius (plus a hairline gap), so the flush
       alignment holds on every viewport and through the spin */
    /* the overlay's flags and photographs are built with their sources set,
       so every file is fetched once at page load and the sequence never waits */

  /* ---- gallery phase: after the places overlay, with the mark docked left ---- */
  if (hpGallery) {
    /* the heading starts while the last country rows are still handing over,
       so the staircase's top lines cross-morph into the gallery head in the
       same top-left slot instead of clearing to an empty frame first */
    var gIn = seg(p, 0.782, 0.842);
    var gOut = seg(p, 0.905, 0.945);
    var gp = Math.max(0, gIn * (1 - gOut));
    /* the heading's two lines cross-morph in place: A dissolves and blurs out
       while B resolves from the other side of the same blur, so the words
       change rather than the line vanishing. The window sits inside the fully
       lit part of the phase; the kicker, hint and carousel never move. */
    if (!reduced && galleryLines && galleryLines.length === 2) {
      /* The hand-over starts the moment the section is fully lit and finishes
         early enough that the settled line is still read sharp before the
         section begins to fade at 0.905. 0.037 of the scroll is ~80px here,
         so a slow drag shows the whole change and a flick still lands on it. */
      var tm = seg(p, 0.845, 0.882);
      /* the two opacities add up to 1, so the slot keeps its ink weight through
         the hand-over instead of dipping to emptiness. The outgoing line is
         pushed into a fog faster than the incoming one resolves (0.7 vs 1.7),
         so the crossover is a focus pull onto the new words rather than two
         sentences printed over each other at full strength. */
      morphLayer(galleryLines[0], 1 - tm, MORPH_MAX_TITLE * Math.pow(tm, 0.7), -0.24 * tm, gallerySoft[0], MORPH_MAX_TITLE);
      morphLayer(galleryLines[1], tm, MORPH_MAX_TITLE * Math.pow(1 - tm, 1.7), 0.24 * (1 - tm), gallerySoft[1], MORPH_MAX_TITLE);
    }
    if (galleryLast === null || Math.abs(gp - galleryLast) > 0.002) {
      galleryLast = gp;
      hpGallery.style.opacity = gp.toFixed(3);
      var live = gp > 0.55;
      if (live !== galleryLive) {
        galleryLive = live;
        hpGallery.classList.toggle("is-live", live);
        /* an invisible carousel must not hold keyboard focus: the stage and its
           eight faces stay tabbable while the section is at opacity 0 otherwise */
        hpGallery.toggleAttribute("inert", !live);
      }
    }
  }
  /* A jump across the overlay window (anchor link, scrollbar drag, End key) can skip
     every frame in which the rows would have faded out. One clear pass when leaving
     the window keeps a stale overlay from riding into the dock phase. */
  if (hpRows.length && (p <= 0.575 || p >= 0.90)) {
    if (!plCleared) {
      for (var pc = 0; pc < hpRows.length; pc++) {
        hpRows[pc].style.opacity = "0";
        hpRows[pc]._plO = "0.000";
        if (!reduced) applyMorph(hpRows[pc], 0, MORPH_MAX_ROW);
        if (hpPhotoEls[pc]) {
          hpPhotoEls[pc].style.opacity = "0";
          hpPhotoEls[pc]._plO = "0.000";
        }
      }
      plCleared = true;
    }
  }
  if (hpRows.length) {
    /* below the 1024 design width the fan is wider than the viewport, so the whole
       places layer is scaled down about its left edge instead of being blocked */
    var plK = geo.vw < 1024 ? Math.max(0.78, Math.min(1, geo.vw / 1024)) : 1;
    if (plK !== plScale) {
      plScale = plK;
      root.style.setProperty("--pl-scale", plK.toFixed(3));
    }
  }

  if (hpRows.length && p > 0.575 && p < 0.90) {
    plCleared = false;
      if (plLeft === null) measurePlaces();
      var PL = geo.vw <= 640 ? PL_M : PL_D;
      var uS = geo.vh / 900;
      var tracked = PL === PL_D && plLeft !== null;
      for (var pj = 0; pj < hpRows.length; pj++) {
        var pIn = PL.in0 + (PL.iu ? PL.iu[pj] : pj * PL.pd);
        var pOut = PL.out0 + (PL.ou ? PL.ou[pj] : pj) * PL.pd;
        var rp = seg(p, pIn, pIn + PL.dur) * (1 - seg(p, pOut, pOut + PL.odur));
        /* Only touch the DOM when the quantised value actually changed. During the
           hold every rp is 1, so this drops from 20 style writes per frame to zero. */
        var rowEl = hpRows[pj];
        var rpTxt = rp.toFixed(3);
        if (rowEl._plO !== rpTxt) {
          rowEl.style.opacity = rpTxt;
          rowEl._plO = rpTxt;
        }
        /* each country row steps in on its slide and fade. It carries no blur:
           blurring five flag+text rows at once was the cost that made the whole
           scroll stutter, and at ~20px the focus pull was barely readable. */
        if (!reduced) applyMorph(rowEl, rp, MORPH_MAX_ROW);
        if (pj > 0 && hpPhotoEls[pj - 1]) {
          var phEl = hpPhotoEls[pj - 1];
          if (phEl._plRot === undefined) phEl._plRot = parseFloat(phEl.getAttribute("data-rot") || "0");
          var phRot = phEl._plRot;
          var phTxt = "translateY(-50%) translateX(" + ((1 - rp) * 14).toFixed(1) + "px) rotate(" +
            (phRot * (0.6 + 0.4 * rp)).toFixed(2) + "deg) scale(" + (0.84 + 0.16 * rp).toFixed(3) + ")";
          if (phEl._plO !== rpTxt) {
            phEl.style.opacity = rpTxt;
            phEl._plO = rpTxt;
            }
          if (phEl._plT !== phTxt) {
            phEl.style.transform = phTxt;
            phEl._plT = phTxt;
            }
        }
        var xo = (1 - rp) * PL.slide * uS;
        if (tracked) {
          /* static per-viewport target (the mark's hold-state contour): rows must
             NOT ride the mark's leftward travel — they fade in at their spot */
          xo += geo.rBig * PL.v[pj] + 14 * uS - plLeft;
        } else {
          xo += PL.off[pj] * Math.min(Math.max(geo.vw / 1440, 0.85), 1.4);
        }
        var xoTxt = "translateX(" + xo.toFixed(1) + "px)";
        if (rowEl._plT !== xoTxt) {
          rowEl.style.transform = xoTxt;
          rowEl._plT = xoTxt;
        }
      }
    }

    /* docking: hand the mark over to the footer-child layer (CSS .docked-footer) */
    root.classList.toggle("docked-footer", p >= 0.999);

    st.p = p; st.spin = spin; st.tx = tx; st.ty = ty; st.sF = sF; st.fade = fade; st.comp = cb; st.side = so;

    frameEl.style.transform =
      "translate(-50%, -50%) translate(" + tx.toFixed(2) + "px, " + ty.toFixed(2) + "px) rotate(" +
      spin.toFixed(2) + "deg) scale(" + sF.toFixed(4) + ")";
    wordmarkEl.style.opacity = (1 - fade).toFixed(3);
    markboxEl.style.opacity = fade.toFixed(3);

    /* the credit resolves just above the docked mark as the mark lands.
       Only opacity and a 10px lift are written, and only when the quantised
       value changes, so the reveal adds no scroll work of its own. */
    if (builtHeroEl) {
      var bb = seg(p, 0.940, 0.980);
      var bbTxt = bb.toFixed(3);
      if (builtHeroLast !== bbTxt) {
        builtHeroLast = bbTxt;
        builtHeroEl.style.opacity = bbTxt;
        builtHeroEl.style.transform =
          "translate(-50%, calc(-100% + " + ((1 - bb) * 10).toFixed(1) + "px))";
      }
    }
  }

  /* ---------------- phase-2 binary rain (matrix) ---------------- */
  var mtx = {
    ready: false, running: false, raf: null, lastT: 0, lastFrame: 0, t0: 0,
    w: 0, h: 0, dpr: 1, cols: [], ctx: null
  };

  function mtxSetup() {
    if (!mtxCanvas) return;
    /* 1x is deliberate: the rain is 32-76% alpha over ink and moves fast, so
       the extra pixels of a 1.5x buffer cost fill rate during the exact
       window where the side copy is also focused/blurred on screen. */
    var dpr = Math.min(1, window.devicePixelRatio || 1);
    var w = mtxCanvas.clientWidth || window.innerWidth;
    var h = mtxCanvas.clientHeight || window.innerHeight;
    mtx.dpr = dpr;
    mtx.w = w; mtx.h = h;
    mtxCanvas.width = Math.max(1, Math.round(w * dpr));
    mtxCanvas.height = Math.max(1, Math.round(h * dpr));
    mtx.ctx = mtxCanvas.getContext("2d");
    var fs = 14 * dpr;
    var cw = fs * 1.15;
    var nCols = Math.max(8, Math.ceil(mtxCanvas.width / cw));
    mtx.cols = [];
    for (var i = 0; i < nCols; i++) {
      mtx.cols.push({
        x: i * cw + cw / 2,
        y: -Math.random() * mtxCanvas.height * 1.5,
        speed: (140 + Math.random() * 240) * dpr,
        cells: 7 + Math.floor(Math.random() * 14),
        fs: fs,
        seed: Math.random() * 100,
        alpha: 0.32 + Math.random() * 0.44,
        delay: Math.random() * 0.6
      });
    }
    mtx.ready = true;
  }

  function mtxDraw(t) {
    var ctx = mtx.ctx;
    if (!ctx) return;
    var W = mtxCanvas.width, H = mtxCanvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.font = "600 " + (14 * mtx.dpr).toFixed(0) + "px ui-monospace, Consolas, 'Liberation Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    var dt = Math.min(0.05, (t - mtx.lastT) || 0.016);
    mtx.lastT = t;
    var age = t - mtx.t0;
    for (var i = 0; i < mtx.cols.length; i++) {
      var c = mtx.cols[i];
      if (age < c.delay) continue;
      c.y += c.speed * dt;
      var trail = c.cells * c.fs;
      if (c.y - trail > H) {
        c.y = -trail - Math.random() * H * 0.4;
        c.speed = (140 + Math.random() * 240) * mtx.dpr;
        c.cells = 7 + Math.floor(Math.random() * 14);
        c.seed = Math.random() * 100;
      }
      for (var k = 0; k < c.cells; k++) {
        var gy = c.y - k * c.fs;
        if (gy < -c.fs || gy > H) continue;
        var f = 1 - k / c.cells;
        var a = c.alpha * f * f;
        if (k === 0) a = Math.min(0.92, a * 1.8);
        var hh = Math.sin(c.seed * 12.9898 + k * 78.233 + Math.floor(t * 6) * 37.719) * 43758.5453;
        hh = hh - Math.floor(hh);
        var ch = hh < 0.5 ? "0" : "1";
        ctx.fillStyle = k === 0 ? "rgba(122, 211, 217, " + a.toFixed(3) + ")" : "rgba(86, 193, 201, " + a.toFixed(3) + ")";
        ctx.fillText(ch, c.x, gy);
      }
    }
  }

  function mtxTick(ms) {
    if (!mtx.running) return;
    mtx.raf = window.requestAnimationFrame(mtxTick);
    /* 30fps is the shader's own cadence; the rain is a 14px glyph wall, not a
       read-along, so half the fills buys back the side-copy morph window. */
    if (ms - mtx.lastFrame < 32) return;
    mtx.lastFrame = ms;
    mtxDraw(ms / 1000);
  }

  function mtxSetActive(on) {
    if (!mtxCanvas) return;
    if (on && !mtx.running) {
      if (!mtx.ready) mtxSetup();
      mtx.running = true;
      mtx.t0 = performance.now() / 1000;
      mtx.lastT = mtx.t0;
      mtx.lastFrame = 0;
      mtx.raf = window.requestAnimationFrame(mtxTick);
    } else if (!on && mtx.running) {
      mtx.running = false;
      if (mtx.raf) { window.cancelAnimationFrame(mtx.raf); mtx.raf = null; }
      if (mtx.ctx) mtx.ctx.clearRect(0, 0, mtxCanvas.width, mtxCanvas.height);
    }
  }

  /* ---------------- loop ---------------- */
  var pSmooth = 0;
  var pTarget = 0;
  var running = false;
  var rafId = null;
  var lastTime = 0;

  function wake() {
    if (qaMode || reduced) return;
    /* The background wash runs at its own steady cadence while the page
       scrolls (see bg-gradient.js); it never holds a frame. */
    if (running) return;
    /* the sequence has docked and the visitor is past the hero: gallery and
       footer scrolling have nothing to animate, so leave the loop asleep */
    if (pSmooth >= 1 && currentP() >= 1) return;
    running = true;
    lastTime = performance.now();
    rafId = window.requestAnimationFrame(tick);
  }

  function tick(now) {
    rafId = null;
    var dt = Math.min(64, Math.max(1, now - lastTime));
    lastTime = now;
    var y = window.scrollY || window.pageYOffset || 0;
    pTarget = clamp01((y - geo.heroTop) / geo.travel);
    var a = 1 - Math.pow(1 - 0.2, dt / 16.667);
    pSmooth += (pTarget - pSmooth) * a;
    if (Math.abs(pTarget - pSmooth) < 0.0015) pSmooth = pTarget;
    if (pTarget >= 0.999) pSmooth = 1;
    render(pSmooth);
    if (pSmooth !== pTarget) {
      rafId = window.requestAnimationFrame(tick);
    } else {
      running = false;
    }
  }

  function stopLoop() {
    running = false;
    if (rafId) { window.cancelAnimationFrame(rafId); rafId = null; }
  }

  function setWillChange(on) {
    if (frameEl) frameEl.style.willChange = on ? "transform" : "";
  }

  function currentP() {
    var y = window.scrollY || window.pageYOffset || 0;
    return clamp01((y - geo.heroTop) / geo.travel);
  }

  function onScroll() { wake(); }

  var resizeScheduled = false;
  function onResize() {
    if (mobileUI) return;
    if (resizeScheduled) return;
    resizeScheduled = true;
    window.requestAnimationFrame(function () {
      resizeScheduled = false;
      computeGeo();
      mtx.ready = false;
      if (mtx.running) mtxSetup();
      if (qaMode) {
        render(qaPinned);
        return;
      }
      if (reduced) return;
      pTarget = currentP();
      render(pSmooth);
      wake();
    });
  }

  if (!mobileUI && "IntersectionObserver" in window && heroEl) {
    var hio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          setWillChange(true);
          wake();
        } else {
          setWillChange(false);
          stopLoop();
        }
      });
    }, { rootMargin: "10%" });
    hio.observe(heroEl);
  }

  /* ---------------- footer signature: draw-in + cursor reveal -------------- */
  var sigWrap = doc.getElementById("footer-signature");
  var sigSvg = doc.getElementById("sig-svg");
  var revealMask = doc.getElementById("revealMask");
  if (sigWrap && sigSvg && revealMask) {
    var sigLabel = String(
      (C.footer && C.footer.signature && C.footer.signature.text) ||
      (C.brand && C.brand.name) || ""
    ).toUpperCase();
    Array.prototype.forEach.call(sigWrap.querySelectorAll("text"), function (t) {
      t.textContent = sigLabel;
    });

    var maskTarget = { cx: 50, cy: 50 };
    var maskNow = { cx: 50, cy: 50 };
    var maskRaf = null;
    var maskTick = function () {
      maskNow.cx += (maskTarget.cx - maskNow.cx) * 0.18;
      maskNow.cy += (maskTarget.cy - maskNow.cy) * 0.18;
      revealMask.setAttribute("cx", maskNow.cx.toFixed(2) + "%");
      revealMask.setAttribute("cy", maskNow.cy.toFixed(2) + "%");
      if (Math.abs(maskTarget.cx - maskNow.cx) > 0.05 || Math.abs(maskTarget.cy - maskNow.cy) > 0.05) {
        maskRaf = window.requestAnimationFrame(maskTick);
      } else {
        maskRaf = null;
      }
    };
    var applyMask = function () {
      revealMask.setAttribute("cx", maskTarget.cx.toFixed(2) + "%");
      revealMask.setAttribute("cy", maskTarget.cy.toFixed(2) + "%");
    };
    sigWrap.addEventListener("pointerenter", function () { sigWrap.classList.add("is-hover"); });
    sigWrap.addEventListener("pointerleave", function () { sigWrap.classList.remove("is-hover"); });
    sigWrap.addEventListener("pointermove", function (e) {
      var r = sigSvg.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      maskTarget.cx = ((e.clientX - r.left) / r.width) * 100;
      maskTarget.cy = ((e.clientY - r.top) / r.height) * 100;
      if (reduced) {
        applyMask();
      } else if (maskRaf === null) {
        maskRaf = window.requestAnimationFrame(maskTick);
      }
    });

    function sigStatic() {
      sigWrap.classList.add("is-drawn");
      var ds = sigWrap.querySelectorAll(".sig__draw");
      for (var di = 0; di < ds.length; di++) {
        ds[di].style.transition = "none";
        ds[di].style.strokeDashoffset = "0";
      }
    }
    if (reduced) {
      sigStatic();
    } else if ("IntersectionObserver" in window) {
      var sio = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) {
            sigWrap.classList.add("is-drawn");
            sio.unobserve(sigWrap);
          }
        });
      }, { threshold: 0.35 });
      sio.observe(sigWrap);
    } else {
      sigStatic();
    }
  }

  /* ---------------- init ---------------- */
  if (mobileUI) {
    /* The phone edition is fully static: footer + signature are already wired
       above, and the hidden stage is never measured or animated. */
    doc.documentElement.dataset.ready = "true";
    return;
  }

  computeGeo();
  window.addEventListener("load", function () { onResize(); });
  /* the prose column is set in a webfont; its line count changes the hero's
     height, which drives the scroll choreography. Re-measure once fonts settle. */
  if (doc.fonts && doc.fonts.ready) { doc.fonts.ready.then(function () { onResize(); }); }

  /* Every file is already downloaded. These two warm-ups move the one-off
     decode and raster costs of the later phases into idle time after load:
     the gallery frames and award photos get decoded now, and the matrix
     canvas gets its surface and glyph atlas allocated now, so the first
     scroll into each phase never stalls on a first-use cost. */
  var decodePending = 0;
  var warmRepainted = false;
  function decodeImage(im, counts) {
    if (!im.decode) return;
    var done = function () {
      if (!counts) return;
      decodePending--;
      /* the first paint ran before these photos arrived; paint the later
         layers once more now that every frame has its picture */
      if (decodePending <= 0 && !warmRepainted) { warmRepainted = true; prewarmPaint(); }
    };
    im.decode().then(done, done);
  }
  function prewarmImages() {
    var imgs = doc.images;
    for (var pi = 0; pi < imgs.length; pi++) {
      (function (im) {
        if (!im.decode) return;
        if (im.complete && im.naturalWidth) { decodeImage(im, false); return; }
        /* still downloading: decode the moment it lands, so a slower
           connection does not push the first decode into the first scroll */
        decodePending++;
        im.addEventListener("load", function () { decodeImage(im, true); }, { once: true });
      })(imgs[pi]);
    }
  }
  function prewarmMatrix() {
    if (!mtxCanvas || mtx.ready || mtx.running) return;
    /* never draw into a canvas the page is already showing */
    if (mtxWrap && parseFloat(mtxWrap.style.opacity || "0") > 0.01) return;
    mtxSetup();
    /* leave the first rain frame on the canvas: the paint below composites it
       once at 0.2% opacity, which is what actually costs on the first scroll */
    mtxDraw(0.25);
  }
  /* The later phases are fully transparent until they open, so the compositor
     has never allocated their layers. Painting them once at 0.2% opacity (in-
     visible on this stage) moves that one-off raster work into load instead of
     the first scroll frame. */
  function prewarmPaint() {
    /* a pinned QA frame or a restored deep scroll already has the layers
       visible: leave their inline opacity exactly as the render left it */
    if (qaMode || reduced) return;
    /* a visitor who starts scrolling straight away must not have a stale
       opacity restored two frames later: the warm-up is for a page at rest */
    if ((window.scrollY || window.pageYOffset || 0) > 8) return;
    var layers = [];
    var saved = [];
    var li;
    if (mtxWrap) layers.push(mtxWrap);
    if (markboxEl) layers.push(markboxEl);
    /* the side copy and its blurred twin: the sharp one is filtered by nothing,
       so this paint is the raster the first scroll would otherwise pay for */
    if (sideLeftEl) layers.push(sideLeftEl);
    if (sideRightEl) layers.push(sideRightEl);
    if (sideSoftL) layers.push(sideSoftL);
    if (sideSoftR) layers.push(sideSoftR);
    for (li = 0; li < hpRows.length; li++) layers.push(hpRows[li]);
    for (li = 0; li < hpPhotoEls.length; li++) layers.push(hpPhotoEls[li]);
    if (hpGallery) layers.push(hpGallery);
    if (!layers.length) return;
    for (li = 0; li < layers.length; li++) {
      saved.push(layers[li].style.opacity);
      layers[li].style.opacity = "0.002";
    }
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        for (var ri = 0; ri < layers.length; ri++) layers[ri].style.opacity = saved[ri];
        if (mtx.ctx) mtx.ctx.clearRect(0, 0, mtxCanvas.width, mtxCanvas.height);
      });
    });
  }
  function prewarm() {
    prewarmImages();
    prewarmMatrix();
    prewarmPaint();
  }
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(prewarm, { timeout: 2500 });
  } else {
    window.addEventListener("load", prewarm);
  }

  if (qaMode) {
    pSmooth = pTarget = qaPinned;
    render(qaPinned);
  } else if (reduced) {
    /* static layout handled entirely by the .reduced-motion CSS; the gallery is a
       visible block there, so it must stay reachable by keyboard */
    if (hpGallery) hpGallery.removeAttribute("inert");
  } else {
    pSmooth = pTarget = currentP();
    render(pSmooth);
    setWillChange(true);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    wake();
  }

  /* ---------------- internal QA API ---------------- */
  window.__heroState = function () {
    var fr = frameEl.getBoundingClientRect();
    var mk = markboxEl.getBoundingClientRect();
    var ft = footerEl.getBoundingClientRect();
    return {
      scrollY: (window.scrollY || window.pageYOffset || 0),
      p: pSmooth,
      pTarget: pTarget,
      spin: st.spin,
      tx: st.tx,
      ty: st.ty,
      sF: st.sF,
      fade: st.fade,
      side: st.side || 0,
      reduced: reduced,
      qa: qaMode ? qaPinned : null,
      heroTop: geo.heroTop,
      travel: geo.travel,
      dockX: geo.vw / 2,
      dockR: geo.rFinal,
      dockY: geo.tyDock,
      rBig: geo.rBig,
      footerH: geo.footerH,
      frame: { x: fr.x, y: fr.y, w: fr.width, h: fr.height },
      markbox: { x: mk.x, y: mk.y, w: mk.width, h: mk.height },
      footer: { top: ft.top, height: ft.height },
      frameTransform: frameEl.style.transform,
      wordmarkOpacity: wordmarkEl ? parseFloat(wordmarkEl.style.opacity || "1") : null,
      markboxOpacity: markboxEl ? parseFloat(markboxEl.style.opacity || "1") : null,
      builtby: builtHeroEl ? (function () {
        var br = builtHeroEl.getBoundingClientRect();
        return {
          x: br.x, y: br.y, w: br.width, h: br.height,
          opacity: parseFloat(builtHeroEl.style.opacity || "0"),
          text: (builtHeroEl.querySelector(".builtby__word") || {}).textContent || ""
        };
      })() : null
    };
  };

  root.dataset.ready = "true";
})();


