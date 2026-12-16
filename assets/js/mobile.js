/* =========================================================================
   mobile.js — the phone edition.
   -------------------------------------------------------------------------
   Below 1024px (and on a phone reporting a desktop-width layout) the site
   swaps the scroll choreography for a static page: the finished mark, the
   real heading, the founder story, the medal wall, the gallery and contact.
   Every string comes from content.js, so the phone page never drifts from
   the desktop copy. Above 1024px this file does nothing but leave a class.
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

  /* Phone tiles are drawn at ~168 CSS px, so a 512px source covers them even at
     a 3x screen: the thumbs take the smaller file and the lightbox keeps the
     full one. Desktop never runs this file, so the cylinder is untouched. */
  function phoneSrc(src) {
    var s = String(src || "");
    var i = s.lastIndexOf("/");
    return i < 0 ? s : s.slice(0, i) + "/512/" + s.slice(i + 1);
  }
  function fullWidth(src) {
    return /\/photos\//.test(src) ? 720 : 640;
  }

  function byId(id) { return document.getElementById(id); }
  function setText(id, value) {
    var el = byId(id);
    if (el && typeof value === "string" && value) el.textContent = value;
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
  setText("m-story-body", left.body);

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
  setText("m-compete-body", right.body);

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
        /* the odd last tile spans both columns (see .m-medal:last-child rule),
           so only it asks for the wide size */
        var wide = mi === places.length - 1 && places.length % 2 === 1;
        photo.srcset = phoneSrc(place.photo) + " 512w, " + place.photo + " " + fullWidth(place.photo) + "w";
        photo.sizes = wide ? "calc(100vw - 40px)" : "calc((100vw - 52px) / 2)";
        photo.width = 720;
        photo.height = 405;
        photo.decoding = "async";
        photo.alt = (place.country || "Award") + ", " + (place.year || "") + " \u2014 " + (place.credit || "");
        li.appendChild(photo);
      }

      var badge = document.createElement("span");
      badge.className = "m-medal__badge";
      badge.textContent = place.rank || "";
      badge.setAttribute("aria-hidden", "true");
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
      body.appendChild(top);

      var metaRow = document.createElement("div");
      metaRow.className = "m-medal__meta";
      var year = document.createElement("span");
      year.textContent = place.year || "";
      var rank = document.createElement("span");
      rank.textContent = place.rank ? place.rank + " place" : "";
      metaRow.appendChild(year);
      metaRow.appendChild(rank);
      body.appendChild(metaRow);

      if (place.credit) {
        var credit = document.createElement("span");
        credit.className = "m-medal__credit";
        credit.textContent = place.credit;
        body.appendChild(credit);
      }

      li.appendChild(body);
      list.appendChild(li);
    }
  }

  /* ---------------- gallery + lightbox ---------------- */
  var galleryItems = C.gallery || [];
  var shots = byId("m-shots");
  var lightbox = byId("m-lightbox");
  var lastFocus = null;

  function openShot(index) {
    if (!lightbox) return;
    var shot = galleryItems[index];
    if (!shot) return;
    var img = lightbox.querySelector("img");
    var cap = lightbox.querySelector(".m-lightbox__cap");
    lastFocus = document.activeElement;
    img.src = shot.src;
    img.width = 640;
    img.height = 640;
    img.alt = shot.caption || "Award photograph";
    if (cap) {
      cap.textContent = (shot.caption ? shot.caption + " \u2014 " : "") + (shot.credit || "");
    }
    lightbox.hidden = false;
    window.requestAnimationFrame(function () { lightbox.classList.add("is-open"); });
    root.classList.add("m-lightbox-open");
    var closeBtn = lightbox.querySelector(".m-lightbox__close");
    (closeBtn || lightbox).focus();
  }

  function closeShot() {
    if (!lightbox || lightbox.hidden) return;
    lightbox.classList.remove("is-open");
    root.classList.remove("m-lightbox-open");
    window.setTimeout(function () { lightbox.hidden = true; }, 200);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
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
        img.sizes = "calc((100vw - 52px) / 2)";
        img.width = 640;
        img.height = 640;
        img.decoding = "async";
        img.alt = shot.caption || "Award photograph";
        var cap = document.createElement("span");
        cap.className = "m-shot__cap";
        cap.textContent = shot.credit || "";
        btn.appendChild(img);
        btn.appendChild(cap);
        btn.addEventListener("click", function () { openShot(index); });
        shots.appendChild(btn);
      })(gi);
    }
  }

  if (lightbox) {
    lightbox.addEventListener("click", function (e) {
      if (e.target === lightbox || e.target.classList.contains("m-lightbox__close")) closeShot();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !lightbox.hidden) closeShot();
    });
    lightbox.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;
      e.preventDefault();
      var btn = lightbox.querySelector(".m-lightbox__close");
      (btn || lightbox).focus();
    });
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
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  });

})();
