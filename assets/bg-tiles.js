/*
 * Tiled background: a fixed grid of square tiles behind the page, each holding
 * a faint line motif (arcs, circles, diagonals, diamonds) and, on a few tiles,
 * a muted colour shape. Like background music: tiles drift on their own very
 * slowly, and moving the pointer nudges the tiles it passes over to rotate,
 * swap motif, or gain/lose a colour shape, each with a slow crossfade.
 *
 * Everything stays low-contrast so text in front remains easy to read.
 * Tuning knobs are grouped in CONFIG below.
 */
(function () {
  'use strict';

  var CONFIG = {
    tileDesktop: 112,        // px, tile size on wide screens
    tileMobile: 76,          // px, tile size under 600px wide
    gridAlpha: 0.055,        // tile border lines
    motifAlpha: 0.11,        // line motifs at rest
    motifAlphaNear: 0.2,     // line motifs right under the pointer
    fillAlpha: 0.10,         // colour shapes
    fillShare: 0.16,         // share of tiles carrying a colour shape
    fadeMs: 2600,            // crossfade duration of a tile change
    ambientEveryMs: 1400,    // one random tile changes this often
    pointerRadius: 1.6,      // in tiles: how far the pointer's influence reaches
    pointerChance: 0.015,    // change probability per tile per px of pointer travel
    cooldownMs: 5000,        // a tile won't change again before this
    glowEase: 0.06,          // how quickly the near-pointer emphasis follows
    fps: 30
  };

  var canvas = document.createElement('canvas');
  canvas.id = 'bg-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;';
  document.body.insertBefore(canvas, document.body.firstChild);
  var ctx = canvas.getContext('2d');

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var css = getComputedStyle(document.documentElement);
  function v(name, fallback) { return (css.getPropertyValue(name) || fallback).trim() || fallback; }
  var PAPER = v('--paper', '#F5F6F3');
  var INK = hexToRgb(v('--blue-ink', '#2E4A66'));
  // Muted palette drawn from the site: copper, copper-dark, blue ink, sage, warm sand.
  var FILLS = [v('--copper', '#A8582E'), v('--copper-dark', '#7C3F1F'), v('--blue-ink', '#2E4A66'), '#5F7A62', '#C9A27E']
    .map(hexToRgb);

  function hexToRgb(hex) {
    var m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec((hex || '').trim());
    return m ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) } : { r: 46, g: 74, b: 102 };
  }
  function rgba(c, a) { return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a.toFixed(3) + ')'; }
  function rnd(n) { return Math.floor(Math.random() * n); }

  /* ---------- motifs: drawn in a unit square [0,1]², stroked ---------- */
  var MOTIFS = [
    function () {},                                                        // empty
    function (c) { c.arc(0, 1, 1, -Math.PI / 2, 0); },                      // quarter arc
    function (c) { c.arc(1, 0, 1, Math.PI / 2, Math.PI);                    // leaf / lens
                   c.moveTo(1, 1); c.arc(0, 1, 1, 0, -Math.PI / 2, true); },
    function (c) { c.moveTo(0.95, 0.5); c.arc(0.5, 0.5, 0.45, 0, Math.PI * 2); }, // circle
    function (c) { c.moveTo(1, 1); c.arc(0.5, 1, 0.5, 0, Math.PI, true); }, // half circle on an edge
    function (c) { c.moveTo(0.5, 0); c.lineTo(1, 0.5); c.lineTo(0.5, 1);     // diamond
                   c.lineTo(0, 0.5); c.closePath(); },
    function (c) { c.moveTo(0, 0); c.lineTo(1, 1); },                       // diagonal
    function (c) { for (var r = 1 / 3; r <= 1.001; r += 1 / 3) {            // concentric quarter arcs
                     c.moveTo(r, 1); c.arc(0, 1, r, 0, -Math.PI / 2, true); } },
    function (c) { c.moveTo(0, 0.5); c.arc(0, 0, 0.5, Math.PI / 2, 0, true); // two small corner arcs
                   c.moveTo(1, 0.5); c.arc(1, 1, 0.5, -Math.PI / 2, Math.PI, true); }
  ];

  /* ---------- colour shapes: filled ---------- */
  var SHAPES = [
    function (c) { c.rect(0, 0, 1, 1); },                                   // full tile
    function (c) { c.moveTo(0, 1); c.arc(0, 1, 1, -Math.PI / 2, 0); c.closePath(); }, // quarter disc
    function (c) { c.moveTo(0, 1); c.arc(0.5, 1, 0.5, Math.PI, 0); c.closePath(); },  // half disc
    function (c) { c.arc(0.5, 0.5, 0.32, 0, Math.PI * 2); },               // circle
    function (c) { c.moveTo(0, 0); c.lineTo(1, 1); c.lineTo(0, 1); c.closePath(); }  // triangle
  ];

  function randomState() {
    var s = { motif: 1 + rnd(MOTIFS.length - 1), rot: rnd(4), shape: -1, color: 0 };
    if (Math.random() < 0.12) s.motif = 0;
    if (Math.random() < CONFIG.fillShare) { s.shape = rnd(SHAPES.length); s.color = rnd(FILLS.length); }
    return s;
  }
  function mutate(s) {
    var n = { motif: s.motif, rot: s.rot, shape: s.shape, color: s.color };
    var r = Math.random();
    if (r < 0.4) n.rot = (s.rot + (Math.random() < 0.5 ? 1 : 3)) % 4;      // rotate
    else if (r < 0.75) n.motif = rnd(MOTIFS.length);                       // swap motif
    else if (s.shape >= 0) n.shape = Math.random() < 0.6 ? -1 : rnd(SHAPES.length); // drop / change shape
    else if (Math.random() < 0.6) { n.shape = rnd(SHAPES.length); n.color = rnd(FILLS.length); } // add shape
    else n.rot = (s.rot + 2) % 4;
    return n;
  }

  /* ---------- grid ---------- */
  var W, H, DPR, T, cols, rows, ox, oy, tiles = [];
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    T = W < 600 ? CONFIG.tileMobile : CONFIG.tileDesktop;
    cols = Math.ceil(W / T) + 1; rows = Math.ceil(H / T) + 1;
    ox = Math.round((W - cols * T) / 2); oy = Math.round((H - rows * T) / 2);
    var old = tiles; tiles = [];
    for (var i = 0; i < cols * rows; i++) {
      tiles.push(old[i] || { cur: randomState(), prev: null, start: 0, last: 0, glow: 0 });
    }
    dirty = true;
  }

  function change(tile, now) {
    if (now - tile.last < CONFIG.cooldownMs) return;
    tile.prev = tile.cur; tile.cur = mutate(tile.cur);
    tile.start = now; tile.last = now;
  }

  /* ---------- pointer ---------- */
  var px = -1e4, py = -1e4, lastX = null, lastY = null;
  function onMove(x, y) {
    px = x; py = y;
    if (lastX !== null) {
      var dist = Math.hypot(x - lastX, y - lastY);
      if (dist > 0) nudge(x, y, Math.min(dist, 80));
    }
    lastX = x; lastY = y;
  }
  function nudge(x, y, dist) {
    var now = performance.now(), R = CONFIG.pointerRadius * T;
    var c0 = Math.max(0, Math.floor((x - ox - R) / T)), c1 = Math.min(cols - 1, Math.floor((x - ox + R) / T));
    var r0 = Math.max(0, Math.floor((y - oy - R) / T)), r1 = Math.min(rows - 1, Math.floor((y - oy + R) / T));
    for (var r = r0; r <= r1; r++) for (var c = c0; c <= c1; c++) {
      var cx = ox + (c + 0.5) * T, cy = oy + (r + 0.5) * T;
      var d = Math.hypot(cx - x, cy - y) / R;
      if (d < 1 && Math.random() < CONFIG.pointerChance * dist * (1 - d) / 10) change(tiles[r * cols + c], now);
    }
  }
  window.addEventListener('mousemove', function (e) { onMove(e.clientX, e.clientY); }, { passive: true });
  window.addEventListener('touchmove', function (e) {
    if (e.touches && e.touches[0]) onMove(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  document.addEventListener('mouseleave', function () { px = py = -1e4; lastX = lastY = null; });

  /* ---------- drawing ---------- */
  function tileTransform(x, y, rot) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.translate(x + T / 2, y + T / 2);
    ctx.rotate(rot * Math.PI / 2);
    ctx.translate(-T / 2, -T / 2);
    ctx.scale(T, T);
  }
  function drawState(s, x, y, alpha, lineA) {
    if (alpha <= 0.001) return;
    tileTransform(x, y, s.rot);
    if (s.shape >= 0) {
      ctx.beginPath(); SHAPES[s.shape](ctx);
      ctx.fillStyle = rgba(FILLS[s.color], CONFIG.fillAlpha * alpha); ctx.fill();
    }
    if (s.motif > 0) {
      ctx.beginPath(); MOTIFS[s.motif](ctx);
      ctx.lineWidth = 1 / T;
      ctx.strokeStyle = rgba(INK, lineA * alpha); ctx.stroke();
    }
  }
  function ease(p) { return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }

  var dirty = true, lastFrame = 0, lastAmbient = 0;
  function frame(now) {
    if (!reduced) requestAnimationFrame(frame);
    if (now - lastFrame < 1000 / CONFIG.fps && !dirty) return;
    lastFrame = now;

    if (!reduced && now - lastAmbient > CONFIG.ambientEveryMs) {
      lastAmbient = now; change(tiles[rnd(tiles.length)], now);
    }

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);

    // grid lines
    ctx.beginPath();
    for (var c = 0; c <= cols; c++) { var gx = ox + c * T + 0.5; ctx.moveTo(gx, 0); ctx.lineTo(gx, H); }
    for (var r = 0; r <= rows; r++) { var gy = oy + r * T + 0.5; ctx.moveTo(0, gy); ctx.lineTo(W, gy); }
    ctx.lineWidth = 1; ctx.strokeStyle = rgba(INK, CONFIG.gridAlpha); ctx.stroke();

    var R = CONFIG.pointerRadius * T;
    for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) {
      var t = tiles[r * cols + c], x = ox + c * T, y = oy + r * T;
      var d = Math.hypot(x + T / 2 - px, y + T / 2 - py) / R;
      t.glow += ((d < 1 ? 1 - d : 0) - t.glow) * CONFIG.glowEase;
      var lineA = CONFIG.motifAlpha + (CONFIG.motifAlphaNear - CONFIG.motifAlpha) * t.glow;
      if (t.prev) {
        var p = Math.min(1, (now - t.start) / CONFIG.fadeMs), e = ease(p);
        drawState(t.prev, x, y, 1 - e, lineA);
        drawState(t.cur, x, y, e, lineA);
        if (p >= 1) t.prev = null;
      } else {
        drawState(t.cur, x, y, 1, lineA);
      }
    }
    dirty = false;
  }

  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
})();
