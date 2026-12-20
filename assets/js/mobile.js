/* =========================================================================
   mobile.js — the phone edition.
   -------------------------------------------------------------------------
   Below 1024px (and on a phone reporting a desktop-width layout) the site
   swaps the scroll choreography for a static page: the finished mark, the
   real heading, the founder story, the medal wall, the gallery and contact.
   Every string comes from content.js, so the phone page never drifts from
   the desktop copy. Above 1024px this file does nothing but leave a class.

   Motion follows the apple-design skill: feedback starts on pointer-down,
   the gallery is a native momentum snap carousel, and the lightbox photo can
   be grabbed at any instant (1:1 tracking, velocity projection, rubber-band
   at the top, critically damped spring back, anchored exit to its thumbnail).
   ========================================================================= */
(function () {
  "use strict";

  var root = document.documentElement;
  var ua = navigator.userAgent;
  var phoneUA = /iPhone|iPod|Windows Phone|IEMobile|Opera Mini|BlackBerry|Android.*Mobile/i.test(ua);
  var screenW = (window.screen && window.screen.width) || window.innerWidth;
  var phoneDesktopMode = phoneUA && screenW < 600 && window.innerWidth >= 1024;
  var mobile = window.innerWidth < 1024 || phoneDesktopMode;

  root.classList.toggle("is-mobile", mobile);

  /* crossing the breakpoint needs a fresh layout: the desktop page never built
     the phone DOM, and the phone page never measured the stage. */
  var mq = window.matchMedia("(max-width: 1023.98px)");
  var reload = function () { window.location.reload(); };
  if (mq.addEventListener) mq.addEventListener("change", reload);
  else if (mq.addListener) mq.addListener(reload);

  if (!mobile) return;
  root.dataset.mobile = "1";

  /* a phone that reports a desktop-width layout: the stylesheet is linked
     with a width media query, so promote it to all before the page paints. */
  if (!window.matchMedia("(max-width: 1023.98px)").matches) {
    var sheet = document.getElementById("m-styles");
    if (sheet) sheet.media = "all";
  }

  var C = window.SITE_CONTENT;
  if (!C) return;

  var motionMQ = window.matchMedia("(prefers-reduced-motion: reduce)");
  function prefersReduced() { return motionMQ.matches; }

  /* Phone tiles are drawn at ~310 CSS px at 390 (and ~250 at 320), so a 512px
     source covers them even at a 3x screen: the thumbs take the smaller file
     and the lightbox keeps the full one. Desktop never runs this file, so the
     cylinder is untouched. */
  function phoneSrc(src) {
    var s = String(src || "");
    var i = s.lastIndexOf("/");
    return i < 0 ? s : s.slice(0, i) + "/512/" + s.slice(i + 1);
  }
  function fullWidth(src) {
    return /\/photos\//.test(src) ? 720 : 640;
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function byId(id) { return document.getElementById(id); }
  function setText(id, value) {
    var el = byId(id);
    if (el && typeof value === "string" && value) el.textContent = value;
  }
  /* the long body strings arrive with blank-line paragraph breaks; on a phone
     they become real paragraphs so the first line can carry the lede weight */
  function setParagraphs(id, value) {
    var el = byId(id);
    if (!el || typeof value !== "string" || !value) return;
    el.textContent = "";
    var parts = value.split(/\n{2,}/);
    for (var i = 0; i < parts.length; i++) {
      var text = parts[i].trim();
      if (!text) continue;
      var p = document.createElement("p");
      p.textContent = text;
      el.appendChild(p);
    }
  }

  var places = (C.places && Array.isArray(C.places.items)) ? C.places.items : [];
  var years = [];
  for (var yi = 0; yi < places.length; yi++) {
    var yr = parseInt(places[yi].year, 10);
    if (!isNaN(yr)) years.push(yr);
  }
  var firstYear = years.length ? Math.min.apply(null, years) : null;
  var lastYear = years.length ? Math.max.apply(null, years) : null;

  /* ---------------- hero ---------------- */
  setText("m-kicker", (C.brand && C.brand.kicker) || "");
  setText("m-title", C.brand && C.brand.name);
  setText("m-brandname", C.brand && C.brand.name);
  setText("m-tagline", C.brand && C.brand.tagline);
  var desktopH1 = document.querySelector("h1.sr-only");
  if (desktopH1 && C.brand && C.brand.name) desktopH1.textContent = C.brand.name;

  var meta = byId("m-meta");
  if (meta) {
    var contact = (C.footer && C.footer.contact) || {};
    var city = "";
    if (contact.address) {
      var parts = String(contact.address).split(",");
      city = parts.length > 1 ? parts[parts.length - 2].trim() : "";
    }
    var bits = [];
    if (city) bits.push(city);
    if (firstYear) bits.push("Since " + firstYear);
    if (places.length) bits.push(places.length + " countries");
    meta.textContent = bits.join(" \u00B7 ");
  }

  /* ---------------- founder story ---------------- */
  var left = (C.heroSide && C.heroSide.left) || {};
  setText("m-story-kicker", left.kicker);
  setText("m-story-title", left.title);
  setParagraphs("m-story-body", left.body);

  var stats = byId("m-stats");
  if (stats) {
    var podiums = 0;
    for (var pi = 0; pi < places.length; pi++) {
      var rk = parseInt(places[pi].rank, 10);
      if (rk >= 1 && rk <= 3) podiums++;
    }
    var rows = [
      [String(places.length), "countries"],
      [String(podiums), "podiums"],
      [firstYear ? firstYear + "\u2013" + String(lastYear).slice(-2) : "", "years"]
    ];
    for (var si = 0; si < rows.length; si++) {
      if (!rows[si][0]) continue;
      var cell = document.createElement("div");
      cell.className = "m-stat";
      var strong = document.createElement("strong");
      strong.textContent = rows[si][0];
      var label = document.createElement("span");
      label.textContent = rows[si][1];
      cell.appendChild(strong);
      cell.appendChild(label);
      stats.appendChild(cell);
    }
  }

  /* ---------------- where we compete ---------------- */
  var right = (C.heroSide && C.heroSide.right) || {};
  setText("m-compete-kicker", right.kicker);
  setText("m-compete-title", right.title);
  setParagraphs("m-compete-body", right.body);

  var flags = byId("m-flags");
  if (flags) {
    for (var fi = 0; fi < places.length; fi++) {
      var item = places[fi];
      if (!item.flag) continue;
      var chip = document.createElement("span");
      chip.className = "m-flag";
      var flag = document.createElement("img");
      flag.src = item.flag;
      flag.alt = "";
      flag.setAttribute("aria-hidden", "true");
      flag.width = 28;
      flag.height = 19;
      flag.decoding = "async";
      chip.appendChild(flag);
      var name = document.createElement("span");
      name.textContent = item.country || "";
      chip.appendChild(name);
      flags.appendChild(chip);
    }
  }

  /* ---------------- medal wall ---------------- */
  var list = byId("m-medals-list");
  if (list) {
    for (var mi = 0; mi < places.length; mi++) {
      var place = places[mi];
      var li = document.createElement("li");
      li.className = "m-medal";
      var rankNum = parseInt(place.rank, 10);
      if (rankNum >= 1 && rankNum <= 3) li.className += " is-" + rankNum;

      if (place.photo) {
        var photo = document.createElement("img");
        photo.className = "m-medal__photo";
        photo.src = place.photo;
        photo.srcset = phoneSrc(place.photo) + " 512w, " + place.photo + " " + fullWidth(place.photo) + "w";
        photo.sizes = "calc(100vw - 40px)";
        photo.width = 720;
        photo.height = 405;
        photo.decoding = "async";
        photo.alt = (place.country || "Award") + ", " + (place.year || "") + " \u2014 " + (place.credit || "");
        li.appendChild(photo);
      }

      var badge = document.createElement("span");
      badge.className = "m-medal__badge";
      badge.textContent = place.rank || "";
      li.appendChild(badge);

      var body = document.createElement("div");
      body.className = "m-medal__body";

      var top = document.createElement("div");
      top.className = "m-medal__top";
      if (place.flag) {
        var f = document.createElement("img");
        f.src = place.flag;
        f.alt = "";
        f.setAttribute("aria-hidden", "true");
        f.width = 24;
        f.height = 16;
        f.decoding = "async";
        top.appendChild(f);
      }
      var country = document.createElement("span");
      country.className = "m-medal__country";
      country.textContent = place.country || "";
      top.appendChild(country);
      var yearEl = document.createElement("span");
      yearEl.className = "m-medal__year";
      yearEl.textContent = place.year || "";
      top.appendChild(yearEl);
      body.appendChild(top);

      var metaRow = document.createElement("div");
      metaRow.className = "m-medal__meta";
      if (place.credit) {
        var credit = document.createElement("span");
        credit.className = "m-medal__credit";
        credit.textContent = place.credit;
        metaRow.appendChild(credit);
      }
      if (metaRow.children.length) body.appendChild(metaRow);

      li.appendChild(body);
      list.appendChild(li);
    }
  }

  /* ---------------- gallery: snap carousel + indicator ---------------- */
  var galleryItems = C.gallery || [];
  var galCount = galleryItems.length || 1;
  var shots = byId("m-shots");
  var shotCount = byId("m-shot-count");
  var shotThumb = byId("m-shot-thumb");
  var shotButtons = [];

  function setGalIndex(i) {
    i = Math.max(0, Math.min(galCount - 1, i));
    if (shotCount) shotCount.textContent = pad2(i + 1) + " / " + pad2(galCount);
    if (shotThumb) shotThumb.style.transform = "translateX(" + (i * 100) + "%)";
  }
  if (shotThumb) shotThumb.style.width = (100 / galCount) + "%";
  setGalIndex(0);

  function shotStep() {
    var first = shots && shots.firstElementChild;
    if (!first) return 0;
    var cs = window.getComputedStyle(shots);
    var gap = parseFloat(cs.columnGap || cs.gap) || 0;
    return first.getBoundingClientRect().width + gap;
  }
  var shotsTicking = false;
  function readShotIndex() {
    shotsTicking = false;
    var step = shotStep();
    if (step > 0) setGalIndex(Math.round(shots.scrollLeft / step));
  }
  if (shots) {
    shots.addEventListener("scroll", function () {
      if (shotsTicking) return;
      shotsTicking = true;
      window.requestAnimationFrame(readShotIndex);
    }, { passive: true });
  }
  function scrollGalleryTo(i) {
    if (!shots || !shotButtons[i]) return;
    var left = shotButtons[i].getBoundingClientRect().left - shots.getBoundingClientRect().left + shots.scrollLeft;
    try {
      shots.scrollTo({ left: left, behavior: prefersReduced() ? "auto" : "smooth" });
    } catch (e) {
      shots.scrollLeft = left;
    }
  }

  /* ---------------- lightbox: anchored zoom + grabbable sheet ---------------- */
  var lightbox = byId("m-lightbox");
  var lbSheet = byId("m-lightbox-sheet");
  var lbImg = lightbox ? lightbox.querySelector("img") : null;
  var lbCap = lightbox ? lightbox.querySelector(".m-lightbox__cap") : null;
  var lbCount = byId("m-lightbox-count");
  var lastFocus = null;
  var currentIndex = -1;
  var closing = false;
  var lbAnim = null;
  var settleRaf = null;
  var gesture = null;
  var LB_ALPHA = 0.86;

  function cancelSettle() {
    if (settleRaf !== null) {
      window.cancelAnimationFrame(settleRaf);
      settleRaf = null;
    }
  }
  function cancelLbAnim() {
    if (lbAnim) {
      try { lbAnim.cancel(); } catch (e) {}
      lbAnim = null;
    }
  }
  function resetSheet() {
    if (!lbSheet) return;
    lbSheet.style.transform = "";
    lbSheet.style.opacity = "";
    if (lightbox) lightbox.style.setProperty("--m-lb-a", String(LB_ALPHA));
  }

  function fillShot(index) {
    var shot = galleryItems[index];
    if (!shot || !lbImg) return;
    lbImg.src = shot.src;
    lbImg.removeAttribute("width");
    lbImg.removeAttribute("height");
    lbImg.alt = shot.caption || "Award photograph";
    if (lbCap) {
      lbCap.textContent = (shot.caption ? shot.caption + " \u2014 " : "") + (shot.credit || "");
    }
    if (lbCount) lbCount.textContent = pad2(index + 1) + " / " + pad2(galCount);
  }

  function openShot(index, sourceEl) {
    if (!lightbox || !galleryItems[index] || closing) return;
    cancelSettle();
    cancelLbAnim();
    gesture = null;
    currentIndex = index;
    lastFocus = sourceEl || document.activeElement;
    fillShot(index);
    resetSheet();
    lightbox.hidden = false;
    root.classList.add("m-lightbox-open");
    window.requestAnimationFrame(function () {
      if (!lightbox.hidden) lightbox.classList.add("is-open");
    });
    var closeBtn = lightbox.querySelector(".m-lightbox__close");
    (closeBtn || lightbox).focus();

    /* anchored opening: the sheet grows out of the thumbnail that was tapped */
    if (!prefersReduced() && lbSheet) {
      var sr = lbSheet.getBoundingClientRect();
      var tr = lastFocus && lastFocus.getBoundingClientRect ? lastFocus.getBoundingClientRect() : null;
      if (tr && tr.width > 8 && sr.width > 8 && sr.height > 8) {
        var dx = (tr.left + tr.width / 2) - (sr.left + sr.width / 2);
        var dy = (tr.top + tr.height / 2) - (sr.top + sr.height / 2);
        var sc = Math.max(0.18, Math.min(1, tr.width / sr.width));
        try {
          lbSheet.animate([
            { transform: "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px) scale(" + sc.toFixed(3) + ")", opacity: 0.35 },
            { transform: "translate(0px,0px) scale(1)", opacity: 1 }
          ], { duration: 340, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
        } catch (e) {}
      }
    }
  }

  function closeShot(mode) {
    if (!lightbox || lightbox.hidden || closing) return;
    closing = true;
    cancelSettle();
    cancelLbAnim();
    gesture = null;
    var idx = currentIndex;

    var finish = function () {
      if (!closing) return;
      closing = false;
      lightbox.hidden = true;
      lightbox.classList.remove("is-open");
      root.classList.remove("m-lightbox-open");
      resetSheet();
      currentIndex = -1;
      if (idx >= 0) scrollGalleryTo(idx);
      if (lastFocus && lastFocus.focus) {
        try { lastFocus.focus({ preventScroll: true }); } catch (e) { lastFocus.focus(); }
      }
      lastFocus = null;
    };

    if (prefersReduced() || mode === "swipe") {
      lightbox.classList.remove("is-open");
      window.setTimeout(finish, prefersReduced() ? 120 : 40);
      return;
    }

    /* anchored closing: back toward the frame this photograph came from */
    var targetBtn = shotButtons[idx] || lastFocus;
    var tr = targetBtn && targetBtn.getBoundingClientRect ? targetBtn.getBoundingClientRect() : null;
    var sr = lbSheet ? lbSheet.getBoundingClientRect() : null;
    lightbox.classList.remove("is-open");
    if (!lbSheet || !tr || tr.width < 8 || !sr || sr.width < 8 || Math.abs(tr.top - sr.top) > window.innerHeight) {
      resetSheet();
      window.setTimeout(finish, 190);
      return;
    }
    var dx = (tr.left + tr.width / 2) - (sr.left + sr.width / 2);
    var dy = (tr.top + tr.height / 2) - (sr.top + sr.height / 2);
    var sc = Math.max(0.18, Math.min(1, tr.width / sr.width));
    var done = false;
    var once = function () { if (done) return; done = true; finish(); };
    try {
      lbAnim = lbSheet.animate([
        { transform: "translate(0px,0px) scale(1)", opacity: 1 },
        { transform: "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px) scale(" + sc.toFixed(3) + ")", opacity: 0.2 }
      ], { duration: 250, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" });
      if (lbAnim.finished && lbAnim.finished.then) lbAnim.finished.then(once, once);
    } catch (e) {}
    window.setTimeout(once, 285);
  }

  /* rubber-band: the further past the edge, the less the sheet follows */
  function rubberband(overshoot, dimension) {
    var c = 0.55;
    return (overshoot * dimension * c) / (dimension + c * Math.abs(overshoot));
  }

  /* critically damped spring (damping 1.0, response 0.32s) from the live value */
  function springSheet(y0, vy0, x0, vx0) {
    cancelSettle();
    var w = (2 * Math.PI) / 0.32;
    var t0 = null;
    function step(ts) {
      if (t0 === null) t0 = ts;
      var t = Math.max(0, (ts - t0) / 1000);
      var e = Math.exp(-w * t);
      var y = (y0 + (vy0 + w * y0) * t) * e;
      var x = (x0 + (vx0 + w * x0) * t) * e;
      applySheet(y, x);
      if (t < 1.1 && (Math.abs(y) > 0.35 || Math.abs(x) > 0.35 || t < 0.06)) {
        settleRaf = window.requestAnimationFrame(step);
      } else {
        settleRaf = null;
        resetSheet();
      }
    }
    settleRaf = window.requestAnimationFrame(step);
  }

  function applySheet(y, x) {
    if (!lbSheet || !lightbox) return;
    if (Math.abs(x) > 0.01) {
      var rot = Math.max(-4, Math.min(4, x * 0.024));
      lbSheet.style.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0) rotate(" + rot.toFixed(2) + "deg)";
      lbSheet.style.opacity = String(Math.max(0.25, 1 - Math.abs(x) / 560));
    } else {
      var sc = 1 - Math.min(0.06, Math.abs(y) / 5200);
      lbSheet.style.transform = "translate3d(0," + y.toFixed(1) + "px,0) scale(" + sc.toFixed(4) + ")";
      lbSheet.style.opacity = String(1 - Math.min(0.32, Math.abs(y) / 720));
    }
    var dim = LB_ALPHA - Math.abs(y) / 620 - Math.abs(x) / 900;
    lightbox.style.setProperty("--m-lb-a", Math.max(0.18, dim).toFixed(3));
  }

  /* flick the sheet sideways to the next / previous photograph */
  function swipeTo(dir, velocity) {
    var idx = currentIndex + dir;
    if (idx < 0 || idx >= galleryItems.length) {
      springSheet(0, 0, (gesture && gesture.dx) || 0, (gesture && gesture.vx) || 0);
      return;
    }
    cancelLbAnim();
    var out = dir > 0 ? -(window.innerWidth * 0.55) : (window.innerWidth * 0.55);
    var inFrom = -out * 1.2;
    var dur = Math.max(110, Math.min(190, 190 - Math.min(70, Math.abs(velocity || 0) / 32)));
    var swapped = false;
    var swap = function () {
      if (swapped) return;
      swapped = true;
      cancelLbAnim();
      currentIndex = idx;
      fillShot(idx);
      resetSheet();
      if (prefersReduced()) return;
      try {
        lbAnim = lbSheet.animate([
          { transform: "translate3d(" + inFrom.toFixed(0) + "px,0,0)", opacity: 0 },
          { transform: "translate3d(0px,0,0)", opacity: 1 }
        ], { duration: 210, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" });
      } catch (e) {}
    };
    try {
      lbAnim = lbSheet.animate([
        { transform: lbSheet.style.transform || "translate3d(0px,0px,0)", opacity: lbSheet.style.opacity || "1" },
        { transform: "translate3d(" + out.toFixed(0) + "px,0,0) rotate(" + (out * 0.02).toFixed(1) + "deg)", opacity: 0 }
      ], { duration: dur, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" });
      if (lbAnim.finished && lbAnim.finished.then) lbAnim.finished.then(swap, swap);
    } catch (e) {}
    window.setTimeout(swap, dur + 24);
  }

  function releaseVelocity(samples) {
    if (!samples || samples.length < 2) return { vx: 0, vy: 0 };
    var last = samples[samples.length - 1];
    var first = samples[0];
    for (var i = samples.length - 1; i >= 0; i--) {
      if (last.t - samples[i].t <= 90) { first = samples[i]; break; }
    }
    var dt = (last.t - first.t) / 1000;
    if (dt <= 0) return { vx: 0, vy: 0 };
    return { vx: (last.x - first.x) / dt, vy: (last.y - first.y) / dt };
  }

  if (lbSheet) {
    lbSheet.addEventListener("pointerdown", function (e) {
      if (!lightbox || lightbox.hidden || closing || prefersReduced()) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      cancelSettle();
      cancelLbAnim();
      resetSheet();
      gesture = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        lastT: e.timeStamp,
        vx: 0,
        vy: 0,
        axis: null,
        dx: 0,
        dy: 0,
        samples: [{ t: e.timeStamp, x: e.clientX, y: e.clientY }]
      };
      try { lbSheet.setPointerCapture(e.pointerId); } catch (err) {}
    });

    lbSheet.addEventListener("pointermove", function (e) {
      if (!gesture || e.pointerId !== gesture.id) return;
      var dx = e.clientX - gesture.startX;
      var dy = e.clientY - gesture.startY;
      if (!gesture.axis) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; /* hysteresis */
        gesture.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      }
      var dt = e.timeStamp - gesture.lastT;
      if (dt > 0) {
        gesture.vx = ((e.clientX - gesture.lastX) / dt) * 1000;
        gesture.vy = ((e.clientY - gesture.lastY) / dt) * 1000;
      }
      gesture.lastX = e.clientX;
      gesture.lastY = e.clientY;
      gesture.lastT = e.timeStamp;
      gesture.samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
      if (gesture.samples.length > 7) gesture.samples.shift();

      if (gesture.axis === "y") {
        var y = dy;
        if (y < 0) y = -rubberband(-y, 280); /* pulling up resists */
        gesture.dy = y;
        applySheet(y, 0);
      } else {
        var dir = dx < 0 ? 1 : -1;
        var hasNeighbour = currentIndex + dir >= 0 && currentIndex + dir < galleryItems.length;
        gesture.dx = dx * (hasNeighbour ? 0.62 : 0.16);
        applySheet(0, gesture.dx);
      }
    });

    var endGesture = function (e) {
      if (!gesture || e.pointerId !== gesture.id) return;
      var g = gesture;
      gesture = null;
      try { lbSheet.releasePointerCapture(e.pointerId); } catch (err) {}
      if (!g.axis) return; /* it was a tap: let the click through */
      var v = releaseVelocity(g.samples);

      if (g.axis === "y") {
        /* momentum projection: decelerationRate 0.998 -> v * 0.499 */
        var endpoint = g.dy + v.vy * 0.499;
        var threshold = Math.max(110, window.innerHeight * 0.16);
        if (g.dy > threshold || (endpoint > threshold && v.vy > 150)) {
          var off = Math.max(window.innerHeight * 0.92, 640);
          var flingDur = Math.max(140, Math.min(230, Math.abs(off - g.dy) / Math.max(900, Math.abs(v.vy)) * 1000));
          lightbox.classList.remove("is-open");
          try {
            var outAnim = lbSheet.animate([
              { transform: lbSheet.style.transform || "translate3d(0,0,0)", opacity: lbSheet.style.opacity || "1" },
              { transform: "translate3d(0," + off.toFixed(0) + "px,0) scale(0.94)", opacity: 0 }
            ], { duration: flingDur, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" });
            lbAnim = outAnim;
          } catch (err) {}
          window.setTimeout(function () { closeShot("swipe"); }, flingDur);
        } else {
          springSheet(g.dy, v.vy, 0, 0);
        }
      } else {
        var far = g.dx + v.vx * 0.499;
        var dir = far < 0 ? 1 : -1;
        if (Math.abs(far) > 84 || Math.abs(v.vx) > 460) {
          if (currentIndex + dir >= 0 && currentIndex + dir < galleryItems.length) {
            swipeTo(dir, v.vx);
            return;
          }
        }
        springSheet(0, 0, g.dx, v.vx);
      }
    };
    lbSheet.addEventListener("pointerup", endGesture);
    lbSheet.addEventListener("pointercancel", endGesture);
  }

  if (lightbox) {
    lightbox.addEventListener("click", function (e) {
      if (e.target === lightbox || (e.target.closest && e.target.closest(".m-lightbox__close"))) closeShot();
    });
    document.addEventListener("keydown", function (e) {
      if (!lightbox.hidden) {
        if (e.key === "Escape") { e.preventDefault(); closeShot(); }
        else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          var dir = e.key === "ArrowRight" ? 1 : -1;
          var next = currentIndex + dir;
          if (next >= 0 && next < galleryItems.length) {
            e.preventDefault();
            if (prefersReduced()) {
              cancelLbAnim();
              currentIndex = next;
              fillShot(next);
              resetSheet();
            } else {
              swipeTo(dir, 0);
            }
          }
        }
      }
    });
    lightbox.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;
      e.preventDefault();
      var btn = lightbox.querySelector(".m-lightbox__close");
      (btn || lightbox).focus();
    });
  }

  if (shots) {
    for (var gi = 0; gi < galleryItems.length; gi++) {
      (function (index) {
        var shot = galleryItems[index];
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "m-shot";
        btn.setAttribute("aria-label", "Open photograph: " + (shot.caption || "Award photograph"));
        var img = document.createElement("img");
        img.src = shot.src;
        img.srcset = phoneSrc(shot.src) + " 512w, " + shot.src + " " + fullWidth(shot.src) + "w";
        img.sizes = "calc(100vw - 60px)";
        img.width = 640;
        img.height = 640;
        img.decoding = "async";
        img.alt = shot.caption || "Award photograph";
        var zoom = document.createElement("span");
        zoom.className = "m-shot__zoom";
        zoom.setAttribute("aria-hidden", "true");
        zoom.textContent = "\u2922";
        var cap = document.createElement("span");
        cap.className = "m-shot__cap";
        cap.textContent = shot.caption || shot.credit || "";
        btn.appendChild(img);
        btn.appendChild(zoom);
        btn.appendChild(cap);
        btn.addEventListener("click", function () { openShot(index, btn); });
        shots.appendChild(btn);
        shotButtons.push(btn);
      })(gi);
    }
  }

  /* ---------------- contact ---------------- */
  setText("m-contact-blurb", C.footer && C.footer.blurb);

  var contactList = byId("m-contact-list");
  if (contactList) {
    var info = (C.footer && C.footer.contact) || {};
    var tel = function (value) { return "tel:" + String(value).replace(/[^+\d]/g, ""); };

    function addRow(labelText, value, href, external) {
      var row;
      if (href) {
        row = document.createElement("a");
        row.href = href;
        if (external) {
          row.target = "_blank";
          row.rel = "noopener";
        }
      } else {
        row = document.createElement("div");
      }
      row.className = "m-contact__row";
      var label = document.createElement("span");
      label.className = "m-contact__label";
      label.textContent = labelText;
      var strong = document.createElement("span");
      strong.className = "m-contact__value";
      strong.textContent = value;
      row.appendChild(label);
      row.appendChild(strong);
      if (href) {
        var arrow = document.createElement("span");
        arrow.className = "m-contact__arrow";
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = external ? "\u2197" : "\u2192";
        row.appendChild(arrow);
      }
      contactList.appendChild(row);
    }

    if (info.phone) addRow("Institute", info.phone, tel(info.phone), false);
    if (info.mobile) addRow("Mobile", info.mobile, tel(info.mobile), false);
    if (info.instagram) {
      var handle = String(info.instagram)
        .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "@")
        .replace(/\/+$/, "");
      addRow("Instagram", handle, info.instagram, true);
    }
    if (info.address) addRow("Address", info.address, null, false);
  }

  /* ---------------- footer anchors follow the phone sections ---------------- */
  document.addEventListener("click", function (e) {
    var link = e.target && e.target.closest ? e.target.closest("#footer-explore a") : null;
    if (!link) return;
    var href = link.getAttribute("href");
    var map = { "#story": "#m-story", "#contact": "#m-contact" };
    var target = map[href] ? document.querySelector(map[href]) : null;
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth", block: "start" });
  });

})();
