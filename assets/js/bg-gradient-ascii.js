/* Animated ASCII background — the site's gradient shader, drawn in characters.
   The WebGL plane (assets/js/bg-gradient.js) swirls two value-noise fields
   through six cosine iterations and a checker wave, then blends three colours
   (stage ink, brand teal, deep ink) into soft washes and dark troughs. This
   script evaluates that same field in JavaScript at every character cell and
   paints a monospace ASCII glyph on a 2D canvas: the brighter the wash at a
   cell, the denser and brighter the glyph; dark troughs fall away to bare ink.
   Behaviour matches the WebGL plane: ~30 fps, pauses on hidden tabs, inside
   the phone lightbox and once the host scrolls out of view, draws a single
   static frame under prefers-reduced-motion, and leaves the flat stage colour
   when ?bg=0 (or when 2D canvas is unavailable). No WebGL required. */
(function () {
  "use strict";

  /* the phone edition has its own host pinned behind the page (#page-bg-m),
     styled in mobile.css; the desktop stage keeps #page-bg. mobile.js sets
     .is-mobile before this deferred script runs. */
  var mobileHost = document.documentElement.classList.contains("is-mobile");
  var host = document.getElementById(mobileHost ? "page-bg-m" : "page-bg") || document.getElementById("page-bg");
  if (!host) return;
  /* support / diagnostics: ?bg=0 keeps the flat stage colour; ?bg=gl hands
     the plane back to the original WebGL shader (assets/js/bg-gradient.js) */
  var bgParam = null;
  try {
    bgParam = new URLSearchParams(window.location.search).get("bg");
  } catch (e) {}
  if (bgParam === "0") return;
  if (bgParam === "gl") {
    var me = document.currentScript;
    var glSrc = me && me.src ? me.src : "";
    if (/bg-gradient-ascii\.js(\?.*)?$/i.test(glSrc)) glSrc = glSrc.replace(/bg-gradient-ascii\.js(\?.*)?$/i, "bg-gradient.js");
    else glSrc = "/assets/js/bg-gradient.js";
    var glScript = document.createElement("script");
    glScript.src = glSrc;
    document.head.appendChild(glScript);
    return;
  }

  var canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  var ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) {
    canvas.remove();
    return;
  }

  var CFG = {
    color1: "#17191B",
    color2: "#56C1C982",
    color3: "#0E1214",
    rotation: -35,
    proportion: 0.58,
    scale: 0.014,
    speed: 14,
    distortion: 3,
    swirl: 52,
    swirlIterations: 6,
    softness: 94,
    offset: -299,
    shape: 0,        /* 0 checks, 1 stripes, 2 edge */
    shapeSize: 30,
    ascii: {
      /* deep ink floor the shader's troughs settle to (color3) */
      ink: [14, 18, 20],
      /* sparse to dense monospace glyphs; the leading space is the blank cell */
      ramp: " .,:;-+=*xoaX#%&@",
      /* glyph tints, deep teal to brand cyan (same hue as the wash), pulled
         down to about .81 of the brand lift from the ink floor. The WebGL
         plane is dimmed on screen by its .86 canvas opacity and the dark
         ::after veil; these tints land its mean luminance (31-41) so the
         printed frame reads as dark as the smooth shader, not brighter */
      tints: [[30, 68, 74], [41, 86, 92], [51, 103, 110], [62, 121, 128],
        [72, 138, 146], [83, 156, 164], [93, 173, 182], [104, 191, 200]],
      /* how the wash maps onto the ramp: composed luminance (0-255) below yLo
         stays bare ink, yHi asks for the densest glyph; gamma bends density
         and tint so mid-tones open up the way the smooth shader does */
      yLo: 21, yHi: 84, gamma: 0.86, gammaTint: 1.05,
      /* how strongly the ramp's density and tint track brightness, relative
         to an exact luminance match, when choosing a cell's glyph */
      densW: 0.55, tintW: 0.30,
      font: 'ui-monospace, "Cascadia Mono", Consolas, "SF Mono", Menlo, "DejaVu Sans Mono", "Liberation Mono", monospace',
      weight: 600,
      cellW: 9, cellH: 14, fontPx: 12,
      smallW: 7, smallH: 12, smallFont: 10,
      smallBreak: 620
    }
  };
  if (window.__BG_OVERRIDE) {
    for (var k in window.__BG_OVERRIDE) {
      if (!Object.prototype.hasOwnProperty.call(window.__BG_OVERRIDE, k)) continue;
      if (k === "ascii" && window.__BG_OVERRIDE.ascii && typeof window.__BG_OVERRIDE.ascii === "object") {
        for (var ak in window.__BG_OVERRIDE.ascii) {
          if (Object.prototype.hasOwnProperty.call(window.__BG_OVERRIDE.ascii, ak)) CFG.ascii[ak] = window.__BG_OVERRIDE.ascii[ak];
        }
      } else CFG[k] = window.__BG_OVERRIDE[k];
    }
  }

  var TWO_PI = 6.283185307179586;
  var fround = Math.fround;
  /* float32 constants: the GLSL highp literals in random() */
  var K12 = fround(12.9898), K78 = fround(78.233), K43 = fround(43758.5453123);

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function sstep(e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  /* random() from the shader, rounded step by step to float32 so the noise
     field lands on the same lattice the GPU computes */
  function rnd(x, y) {
    x = fround(x); y = fround(y);
    var d = fround(fround(x * K12) + fround(y * K78));
    var s = fround(Math.sin(d));
    var p = fround(s * K43);
    return p - Math.floor(p);
  }
  function noise(x, y) {
    x = fround(x); y = fround(y);
    var ix = Math.floor(x), iy = Math.floor(y);
    var fx = x - ix, fy = y - iy;
    var a = rnd(ix, iy), b = rnd(ix + 1, iy), c = rnd(ix, iy + 1), d = rnd(ix + 1, iy + 1);
    var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    var top = a + (b - a) * ux, bot = c + (d - c) * ux;
    return top + (bot - top) * uy;
  }
  function hexToRgba(hex) {
    var r = 0, g = 0, b = 0, a = 1, c;
    if (hex.charAt(0) === "#") {
      c = hex.slice(1);
      if (c.length === 3) {
        r = parseInt(c[0] + c[0], 16) / 255;
        g = parseInt(c[1] + c[1], 16) / 255;
        b = parseInt(c[2] + c[2], 16) / 255;
      } else if (c.length >= 6) {
        r = parseInt(c.slice(0, 2), 16) / 255;
        g = parseInt(c.slice(2, 4), 16) / 255;
        b = parseInt(c.slice(4, 6), 16) / 255;
        if (c.length === 8) a = parseInt(c.slice(6, 8), 16) / 255;
      }
    }
    return [r, g, b, a];
  }

  /* ---------- shader constants derived from CFG ---------- */
  var M = null;
  function buildModel() {
    var c1 = hexToRgba(CFG.color1), c2 = hexToRgba(CFG.color2), c3 = hexToRgba(CFG.color3);
    var soft = clamp(CFG.softness / 100, 0, 1);
    var edgesWidth = 1 - soft;
    var edgeBlur = 0.01 + 0.01 * CFG.scale;
    var prop = CFG.proportion - 0.5;
    var th = (CFG.rotation * Math.PI / 180) * 0.5 * Math.PI;
    M = {
      c1p: [c1[0] * c1[3], c1[1] * c1[3], c1[2] * c1[3]], a1: c1[3],
      c2p: [c2[0] * c2[3], c2[1] * c2[3], c2[2] * c2[3]], a2: c2[3],
      c3p: [c3[0] * c3[3], c3[1] * c3[3], c3[2] * c3[3]], a3: c3[3],
      timeK: (CFG.speed / 100) * 5, timeOff: CFG.offset * 0.01,
      noiseScale: 0.0005 + 0.006 * CFG.scale,
      ct: Math.cos(th), st: Math.sin(th),
      dist: 4 * (CFG.distortion / 50),
      swirl: CFG.swirl === 0 ? 0 : clamp(CFG.swirl / 100, 0, 2),
      iters: CFG.swirl === 0 ? 0 : Math.ceil(clamp(CFG.swirlIterations, 1, 30)),
      shape: CFG.shape,
      shapeFactor: 0.5 + 3.5 * CFG.shapeSize / 100,
      stripeFactor: 0.25 + 3 * CFG.shapeSize / 100,
      prop: 0.48 * (prop > 0 ? 1 : prop < 0 ? -1 : 0) * Math.pow(Math.abs(prop), 0.5),
      proportion: CFG.proportion,
      e1a: 0.35 * edgesWidth, e1b: 0.7 - 0.35 * edgesWidth + 0.5 * edgeBlur,
      e2a: 0.3 + 0.35 * edgesWidth, e2b: 1 - 0.35 * edgesWidth + edgeBlur,
      edgeScale: 0.2 * (1 - CFG.shapeSize / 100)
    };
  }

  /* ---------- CSS radial base under the canvas (stage light, mid, high) ---------- */
  function baseLum(nx, ny, W, H) {
    var x = nx * W, y = ny * H;
    /* g1: radial-gradient(90% 70% at 12% 0%, #1E3C41 0%, rgba(23,25,27,0) 62%) */
    var dx1 = (x - 0.12 * W) / (0.9 * W), dy1 = y / (0.7 * H);
    var t1 = Math.sqrt(dx1 * dx1 + dy1 * dy1) / 0.62; if (t1 > 1) t1 = 1;
    var a1 = 1 - t1;
    /* g2: radial-gradient(70% 60% at 100% 88%, #17303555 0%, rgba(23,25,27,0) 60%) */
    var dx2 = (x - W) / (0.7 * W), dy2 = (y - 0.88 * H) / (0.6 * H);
    var t2 = Math.sqrt(dx2 * dx2 + dy2 * dy2) / 0.6; if (t2 > 1) t2 = 1;
    var a2s = 0x55 / 255, a2 = a2s * (1 - t2);
    var r = 30 * a1 + (1 - a1) * (48 * a2 + (1 - a2) * 23);
    var g = 60 * a1 + (1 - a1) * (64 * a2 + (1 - a2) * 25);
    var b = 65 * a1 + (1 - a1) * (65 * a2 + (1 - a2) * 27);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  /* ---------- character grid, glyph atlas and tone LUT ---------- */
  var grid = null;      /* per-cell geometry, shader inputs and base luminance */
  var atlas = null, atlasCtx = null;
  var tiles = null, lut = null;

  function dpr() {
    return Math.min(window.devicePixelRatio || 1, 2);
  }

  function buildGrid() {
    var W = Math.max(1, Math.round(host.clientWidth || window.innerWidth));
    var H = Math.max(1, Math.round(host.clientHeight || window.innerHeight));
    var scale = dpr();
    var A = CFG.ascii;
    var small = W <= A.smallBreak;
    var cellW = small ? A.smallW : A.cellW, cellH = small ? A.smallH : A.cellH;
    var fontPx = small ? A.smallFont : A.fontPx;
    if (grid && grid.W === W && grid.H === H && grid.scale === scale && grid.cellW === cellW && grid.cellH === cellH && grid.fontPx === fontPx) return;
    var bw = Math.max(1, Math.round(W * scale)), bh = Math.max(1, Math.round(H * scale));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    var cw = Math.max(1, Math.round(cellW * scale)), ch = Math.max(1, Math.round(cellH * scale));
    var cols = Math.max(1, Math.floor(W / cellW)), rows = Math.max(1, Math.floor(H / cellH));
    var x0 = Math.round((bw - cols * cw) / 2), y0 = Math.round((bh - rows * ch) / 2);
    var n = cols * rows;
    var bu = new Float32Array(n), bv = new Float32Array(n), dbase = new Float32Array(n);
    var resX = W * 0.8, resY = H * 0.8;   /* 0.8 internal resolution; the pixelRatio divide cancels the dpr multiply */
    var ns = M.noiseScale, ct = M.ct, st = M.st;
    var i = 0;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++, i++) {
        var nx = (x0 + (c + 0.5) * cw) / scale / W;
        var ny = (y0 + (r + 0.5) * ch) / scale / H;
        var ux = (nx - 0.5) * ns * resX, uy = ((1 - ny) - 0.5) * ns * resY;
        bu[i] = (ct * ux - st * uy) + 0.5;
        bv[i] = (st * ux + ct * uy) + 0.5;
        dbase[i] = baseLum(nx, ny, W, H);
      }
    }
    grid = {
      W: W, H: H, scale: scale, cols: cols, rows: rows, cw: cw, ch: ch, x0: x0, y0: y0,
      bu: bu, bv: bv, dbase: dbase, resYd: resY * scale, cellW: cellW, cellH: cellH, fontPx: fontPx,
      /* tile index currently painted in each cell (-2 = never painted) */
      prev: new Int16Array(n).fill(-2), painted: false
    };
    if (window.__bgAscii) { window.__bgAscii.cols = cols; window.__bgAscii.rows = rows; }
    buildAtlas();
  }

  function lum(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }

  function buildAtlas() {
    var G = grid, A = CFG.ascii;
    var ramp = A.ramp, tints = A.tints, ink = A.ink;
    var glyphs = [], g, t;
    for (g = 1; g < ramp.length; g++) glyphs.push(ramp.charAt(g));
    var ng = glyphs.length, nt = tints.length;
    atlas = atlas || document.createElement("canvas");
    atlas.width = ng * G.cw;
    atlas.height = nt * G.ch;
    atlasCtx = atlas.getContext("2d", { willReadFrequently: true });
    var actx = atlasCtx;
    actx.clearRect(0, 0, atlas.width, atlas.height);
    actx.font = A.weight + " " + Math.round(G.fontPx * G.scale) + "px " + A.font;
    actx.textAlign = "center";
    actx.textBaseline = "middle";
    var tintLum = [], tintCss = [];
    for (t = 0; t < nt; t++) {
      var col = tints[t];
      tintLum.push(lum(col[0], col[1], col[2]));
      tintCss.push("rgb(" + col[0] + "," + col[1] + "," + col[2] + ")");
    }
    for (t = 0; t < nt; t++) {
      actx.fillStyle = tintCss[t];
      for (g = 0; g < ng; g++) {
        actx.fillText(glyphs[g], g * G.cw + G.cw / 2, t * G.ch + G.ch / 2 + G.ch * 0.03);
      }
    }
    /* measure each glyph's ink coverage (alpha share of its cell) once */
    var img = actx.getImageData(0, 0, atlas.width, atlas.height).data;
    var aw = atlas.width, cov = [];
    for (g = 0; g < ng; g++) {
      var sa = 0, sx = g * G.cw;
      for (t = 0; t < nt; t++) {
        var sy = t * G.ch;
        for (var yy = 0; yy < G.ch; yy++) {
          var row = (sy + yy) * aw;
          for (var xx = 0; xx < G.cw; xx++) sa += img[(row + sx + xx) * 4 + 3];
        }
      }
      cov.push(sa / (255 * G.cw * G.ch * nt));
    }
    /* density rank: 0 for the lightest glyph, 1 for the heaviest */
    var order = [];
    for (g = 0; g < ng; g++) order.push(g);
    order.sort(function (a, b) { return cov[a] - cov[b]; });
    var dens = new Array(ng);
    for (g = 0; g < ng; g++) dens[order[g]] = (g + 1) / ng;

    /* every glyph x tint tile, with the mean luminance it puts on the ink floor */
    var bgLum = lum(ink[0], ink[1], ink[2]);
    tiles = [];
    for (t = 0; t < nt; t++) {
      for (g = 0; g < ng; g++) {
        tiles.push({ sx: g * G.cw, sy: t * G.ch, Y: bgLum + cov[g] * (tintLum[t] - bgLum), dens: dens[g] });
      }
    }
    /* tone LUT: composed brightness (quarter steps) -> tile, or -1 for bare ink */
    var LN = 128 * 4 + 1, span = Math.max(1, A.yHi - A.yLo);
    lut = new Int16Array(LN);
    for (var yv = 0; yv < LN; yv++) {
      var Y = yv / 4;
      var rel = (Y - A.yLo) / span;
      if (rel <= 0) { lut[yv] = -1; continue; }
      var rc = Math.min(rel, 1);
      var wantD = Math.pow(rc, A.gamma), wantT = Math.pow(rc, A.gammaTint);
      var best = -1, bc = 1e9;
      for (var q = 0; q < tiles.length; q++) {
        var tl = tiles[q], tt = Math.floor(q / ng);
        var cost = Math.abs(tl.Y - Y) + A.densW * Math.abs(tl.dens - wantD) * span + A.tintW * Math.abs(tt / (nt - 1) - wantT) * span;
        if (cost < bc) { bc = cost; best = q; }
      }
      lut[yv] = best;
    }
  }

  /* ---------- one frame ----------
     Every cell re-evaluates the shader field, but only cells whose glyph tile
     changed are repainted: the wash drifts slowly, so most of the grid keeps
     its glyph from one frame to the next and a frame costs a few hundred
     blits instead of the whole grid. A cell whose tile stays put is already
     on screen. */
  function draw(elapsed) {
    if (!grid || !lut) return;
    var G = grid, m = M, A = CFG.ascii;
    var ink = A.ink;
    var inkCss = "rgb(" + ink[0] + "," + ink[1] + "," + ink[2] + ")";
    if (!G.painted) {
      /* new grid (first frame or after a resize): lay down the ink floor */
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = inkCss;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      G.painted = true;
    }
    ctx.fillStyle = inkCss;

    var t = 0.5 * (elapsed * m.timeK + m.timeOff);
    var cols = G.cols, rows = G.rows, cw = G.cw, ch = G.ch, x0 = G.x0, y0 = G.y0;
    var bu = G.bu, bv = G.bv, dbase = G.dbase, at = atlas, T = tiles, L = lut, prev = G.prev;
    var c1p = m.c1p, c2p = m.c2p, c3p = m.c3p, a1 = m.a1, a2 = m.a2, a3 = m.a3;
    var e1a = m.e1a, e1b = m.e1b, e2a = m.e2a, e2b = m.e2b;
    var prop = m.prop, dist = m.dist, swirl = m.swirl, iters = m.iters, shapeMode = m.shape;
    var sf = m.shapeFactor, stf = m.stripeFactor, propP = m.proportion, edgeScale = m.edgeScale;
    var nsY = m.noiseScale * G.resYd;
    var d11 = c2p[0] - c1p[0], d12 = c2p[1] - c1p[1], d13 = c2p[2] - c1p[2];
    var da1 = a2 - a1;
    var LN1 = L.length - 1;
    var i = 0;
    for (var r = 0; r < rows; r++) {
      var py = y0 + r * ch;
      for (var c = 0; c < cols; c++, i++) {
        var ux = bu[i], uy = bv[i];
        var n1 = noise(ux + t, uy + t);
        var n2 = noise(ux * 2 - t, uy * 2 - t);
        var ang = n1 * TWO_PI;
        var x = ux + dist * n2 * Math.cos(ang);
        var y = uy + dist * n2 * Math.sin(ang);
        for (var n = 1; n <= iters; n++) {
          x += (swirl / n) * Math.cos(t + n * 1.5 * y);
          y += (swirl / n) * Math.cos(t + n * x);
        }
        var shape;
        if (shapeMode < 0.5) {
          shape = 0.5 + 0.5 * Math.sin(x * sf) * Math.cos(y * sf);
        } else if (shapeMode < 1.5) {
          var fy = y * stf; fy -= Math.floor(fy);
          shape = sstep(0, 0.55, fy) * sstep(1, 0.45, fy);
        } else {
          var sh = (1 - y - 0.5) / nsY + 0.5;
          shape = sstep(0.45 - edgeScale, 0.55 + edgeScale, sh + 0.3 * (propP - 0.5));
        }
        var mixer = shape + prop;
        var r1 = sstep(e1a, e1b, mixer);
        var r2 = sstep(e2a, e2b, mixer);
        /* blend_colors() in the shader, weighted by r1 and r2: one lerp along
           the ink -> teal -> deep-ink path gives colour and opacity */
        var cr = c1p[0] + d11 * r1 + (c3p[0] - (c1p[0] + d11 * r1)) * r2;
        var cg = c1p[1] + d12 * r1 + (c3p[1] - (c1p[1] + d12 * r1)) * r2;
        var cb = c1p[2] + d13 * r1 + (c3p[2] - (c1p[2] + d13 * r1)) * r2;
        var o = a1 + da1 * r1 + (a3 - (a1 + da1 * r1)) * r2;
        /* shader output is premultiplied over the stage's CSS radial base:
           bright washes let the base show through, troughs end in flat ink */
        var inv = 1 - o;
        var Y = 0.2126 * cr * 255 + 0.7152 * cg * 255 + 0.0722 * cb * 255 + inv * dbase[i];
        var yi = (Y * 4) | 0;
        if (yi > LN1) yi = LN1;
        var ti = L[yi];
        if (ti !== prev[i]) {
          var px = x0 + c * cw;
          if (prev[i] !== -2) ctx.fillRect(px, py, cw, ch);
          prev[i] = ti;
          if (ti >= 0) {
            var tl = T[ti];
            ctx.drawImage(at, tl.sx, tl.sy, cw, ch, px, py, cw, ch);
          }
        }
      }
    }
    window.__bgFrames = (window.__bgFrames || 0) + 1;
  }

  /* ---------- lifecycle: same cadence and pauses as the WebGL plane ---------- */
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var rafId = null, start = 0, lastDraw = 0, tBase = 0;
  var FRAME_MS = 32;

  function tick(now) {
    rafId = window.requestAnimationFrame(tick);
    /* the phone lightbox covers the plane with a near-opaque sheet: skip
       drawing until it closes (the clock keeps running, so the wash resumes on
       the same timeline without a jump) */
    if (document.documentElement.classList.contains("m-lightbox-open")) return;
    if (now - lastDraw < FRAME_MS) return;
    lastDraw = now;
    draw(tBase + (now - start) / 1000);
  }

  function stop() {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    /* remember where the animation was so resuming does not snap the phase */
    if (start) {
      tBase += Math.max(0, (performance.now() - start) / 1000);
      start = 0;
    }
  }

  function run() {
    stop();
    buildModel();
    buildGrid();
    if (reduced.matches) {
      draw(tBase);
      return;
    }
    start = performance.now();
    lastDraw = 0;
    rafId = window.requestAnimationFrame(tick);
  }

  var resizeTimer = null;
  window.addEventListener("resize", function () {
    if (resizeTimer) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(run, 180);
  }, { passive: true });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stop();
    else run();
  });

  if (reduced.addEventListener) {
    reduced.addEventListener("change", run);
  }

  /* stop paying for frames once the stage has scrolled away */
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) run();
        else stop();
      }
    }, { threshold: 0 });
    io.observe(host);
  }

  window.__bgAscii = { glyphs: CFG.ascii.ramp.length - 1, cols: 0, rows: 0 };
  host.dataset.ready = "true";
  run();
  if (grid) { window.__bgAscii.cols = grid.cols; window.__bgAscii.rows = grid.rows; }
})();
