/* ============================================================================
 *  《苦昼短》 Act III / IV shader prototype — standalone WebGL2 player
 *  Self-contained, no dependencies, runs from file://.
 *  URL params:
 *    p=0..1        local act progress (default from __PROTO__.defaultP)
 *    still=1       freeze time (stills); t=6.0 sets the frozen time
 *    t=seconds     initial time
 *    mx,my=-1..1   simulated pointer (cold lantern / parallax); default 0,0
 *    q=low|med|high|auto   quality tier (default: auto = high desktop, med mobile)
 *    dpr=1.5       override device pixel ratio
 *    auto=1        auto-advance progress
 *    ui=0          hide the control panel; guides=1 draw layout guides
 *    debug=1       debug HUD + console info; adapt=0 disables adaptive scaling
 *  Readiness: window.__ready = true and <html data-ready="1"> after first frames.
 *  API: window.__proto = {setProgress, setPointer, setPaused, setQuality, getState}
 * ========================================================================== */
(function () {
  'use strict';
  var CFG = window.__PROTO__ || { act: 3, title: '第三幕「煎人寿」', defaultP: 0.1875 };
  var ACT = CFG.act;
  var qs = new URLSearchParams(location.search);
  function has(k) { return qs.has(k); }
  function num(k, d) {
    if (!qs.has(k)) return d;
    var v = parseFloat(qs.get(k));
    return isFinite(v) ? v : d;
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function $(id) { return document.getElementById(id); }

  var el = {
    canvas: $('stage'), guides: $('guides'), fallback: $('fallback'), dbg: $('dbg'),
    panel: $('panel'), pslider: $('pslider'), pval: $('pval'), pbause: $('pauseBtn'),
    autoBtn: $('autoBtn'), resetBtn: $('resetBtn'), qsel: $('qsel'), ptoggle: $('ptoggle'),
    fbmsg: $('fbmsg'), fbpre: $('fbpre')
  };

  // ---------------------------------------------------------------- state --
  var state = {
    p: clamp(num('p', CFG.defaultP), 0, 1),
    time: has('t') ? num('t', 6.0) : 6.0,
    paused: qs.get('still') === '1',
    still: qs.get('still') === '1',
    autoP: qs.get('auto') === '1',
    pointer: { x: 0, y: 0 },
    target: { x: 0, y: 0 },
    debug: qs.get('debug') === '1',
    guides: qs.get('guides') === '1',
    showUI: qs.get('ui') !== '0',
    adapt: qs.get('adapt') !== '0'
  };
  var initMx = clamp(num('mx', 0), -1, 1), initMy = clamp(num('my', 0), -1, 1);
  state.pointer.x = state.target.x = initMx;
  state.pointer.y = state.target.y = initMy;
  if (state.still) state.paused = true;
  if (!has('still') && window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) state.paused = true;

  // -------------------------------------------------------------- quality --
  var QUAL = {
    low:  { name: 'low',  tier: 0, dprCap: 1.0, scale: 0.72, maxPix: 700000 },
    med:  { name: 'med',  tier: 1, dprCap: 1.5, scale: 0.86, maxPix: 1400000 },
    high: { name: 'high', tier: 2, dprCap: 2.0, scale: 1.00, maxPix: 2800000 }
  };
  function autoQuality() {
    var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
                 Math.min(window.innerWidth, window.innerHeight) < 600;
    return mobile ? QUAL.med : QUAL.high;
  }
  function pickQuality() {
    var q = (qs.get('q') || 'auto').toLowerCase();
    if (q === 'low') return QUAL.low;
    if (q === 'med' || q === 'medium') return QUAL.med;
    if (q === 'high') return QUAL.high;
    return autoQuality();
  }
  var Q = pickQuality();
  var dprOverride = num('dpr', 0);
  var adaptScale = 1.0;

  // ---------------------------------------------------------------- WebGL --
  var canvas = el.canvas;
  var gl = null, prog = null, vao = null, loc = {};
  var rendererName = 'unknown';
  var glReady = false;
  var shaderMs = 0;

  function fail(msg, detail) {
    try { console.error('[shader-proto] ' + msg, detail || ''); } catch (e) {}
    if (el.fallback) {
      el.fallback.hidden = false;
      if (el.fbmsg) el.fbmsg.textContent = msg;
      if (el.fbpre) el.fbpre.textContent = detail || '';
    }
    if (el.panel) el.panel.hidden = true;
    if (el.dbg) el.dbg.hidden = true;
    window.__error = msg;
  }

  function compile(kind, src, label) {
    var sh = gl.createShader(kind);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(sh) || '';
      gl.deleteShader(sh);
      throw new Error(label + ' shader compile failed:\n' + log);
    }
    return sh;
  }

  function initGL() {
    gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      preserveDrawingBuffer: false, powerPreference: 'high-performance',
      desynchronized: false
    });
    if (!gl) { fail('此浏览器不支持 WebGL2，无法呈现着色器场景。', '请使用较新的 Chrome / Edge / Firefox / Safari 16+，并确认已启用硬件加速。'); return false; }
    var ext = gl.getExtension('WEBGL_debug_renderer_info');
    rendererName = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);

    var vsSrc = '#version 300 es\n' +
      'void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }';
    // NOTE: the inline <script> block starts on the line after the tag; trim the
    // leading newline so `#version 300 es` stays on line 1 (required by GLSL ES).
    var fsSrc = String(document.getElementById('frag').textContent || '').replace(/^\s+/, '');
    var t0 = performance.now();
    try {
      var vs = compile(gl.VERTEX_SHADER, vsSrc, 'vertex');
      var fs = compile(gl.FRAGMENT_SHADER, fsSrc, 'fragment');
      prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error('program link failed:\n' + (gl.getProgramInfoLog(prog) || ''));
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    } catch (e) {
      fail('着色器编译失败（WebGL2 / GLSL ES 3.00）。', String(e && e.message || e));
      return false;
    }
    shaderMs = Math.round(performance.now() - t0);
    gl.useProgram(prog);
    loc.res = gl.getUniformLocation(prog, 'uResolution');
    loc.prog = gl.getUniformLocation(prog, 'uProgress');
    loc.time = gl.getUniformLocation(prog, 'uTime');
    loc.ptr = gl.getUniformLocation(prog, 'uPointer');
    loc.q = gl.getUniformLocation(prog, 'uQuality');
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1);
    glReady = true;
    return true;
  }

  // ------------------------------------------------------------- sizing ----
  var cssW = 1, cssH = 1, backing = { w: 1, h: 1 };
  function computeBacking() {
    cssW = Math.max(1, window.innerWidth);
    cssH = Math.max(1, window.innerHeight);
    var dpr = dprOverride > 0 ? dprOverride : Math.min(window.devicePixelRatio || 1, Q.dprCap);
    var s = Q.scale * adaptScale;
    var w = Math.max(2, Math.round(cssW * dpr * s));
    var h = Math.max(2, Math.round(cssH * dpr * s));
    var pix = w * h;
    if (pix > Q.maxPix) {
      var f = Math.sqrt(Q.maxPix / pix);
      w = Math.max(2, Math.round(w * f));
      h = Math.max(2, Math.round(h * f));
    }
    // safe cap for odd drivers
    var cap = 4096;
    if (w > cap) { h = Math.round(h * cap / w); w = cap; }
    if (h > cap) { w = Math.round(w * cap / h); h = cap; }
    return { w: w, h: h };
  }
  function resize() {
    var b = computeBacking();
    backing = b;
    if (canvas.width !== b.w || canvas.height !== b.h) { canvas.width = b.w; canvas.height = b.h; }
    if (gl && glReady) gl.viewport(0, 0, b.w, b.h);
    draw();
  }

  // --------------------------------------------------------------- render --
  function draw() {
    if (!gl || !glReady) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(prog);
    if (loc.res) gl.uniform2f(loc.res, canvas.width, canvas.height);
    if (loc.prog) gl.uniform1f(loc.prog, state.p);
    if (loc.time) gl.uniform1f(loc.time, state.time);
    if (loc.ptr) gl.uniform2f(loc.ptr, state.pointer.x, state.pointer.y);
    if (loc.q) gl.uniform1f(loc.q, Q.tier);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ---------------------------------------------------------------- input --
  function setTargetFromEvent(e) {
    var x = clamp((e.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1);
    var y = clamp(1 - (e.clientY / Math.max(1, window.innerHeight)) * 2, -1, 1);
    state.target.x = x; state.target.y = y;
  }
  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch' || e.pointerType === 'mouse' || e.pointerType === 'pen' || !e.pointerType) setTargetFromEvent(e);
  }, { passive: true });
  window.addEventListener('pointerdown', function (e) {
    if (e.target === canvas || (el.panel && el.panel.contains(e.target) === false && e.target !== el.panel)) {
      if (e.pointerType === 'touch') setTargetFromEvent(e);
    }
  }, { passive: true });
  document.addEventListener('mouseleave', function () {
    if (!has('mx') && !has('my')) { state.target.x = 0; state.target.y = 0; }
  });
  window.addEventListener('blur', function () { state.target.x = 0; state.target.y = 0; });

  // ------------------------------------------------------------------- UI --
  function fmtP(v) { return v.toFixed(3); }
  function syncUI() {
    if (el.pslider && Math.abs(parseFloat(el.pslider.value) - state.p) > 0.0005) el.pslider.value = String(state.p);
    if (el.pval) el.pval.textContent = fmtP(state.p);
    if (el.pbause) {
      el.pbause.textContent = state.paused ? '继续时间' : '暂停时间';
      el.pbause.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
    }
    if (el.autoBtn) el.autoBtn.setAttribute('aria-pressed', state.autoP ? 'true' : 'false');
  }
  function setPaused(v) { state.paused = !!v; syncUI(); }
  function setProgress(v) { state.p = clamp(Number(v) || 0, 0, 1); syncUI(); }
  function setQualityLabel() { if (el.qsel) el.qsel.value = Q.name; }
  function applyQuality(name) {
    Q = name === 'low' ? QUAL.low : (name === 'med' ? QUAL.med : QUAL.high);
    adaptScale = 1.0;
    if (el.qsel) el.qsel.value = Q.name;
    resize();
  }

  if (el.pslider) {
    el.pslider.value = String(state.p);
    el.pslider.addEventListener('input', function () { setProgress(parseFloat(el.pslider.value)); });
  }
  if (el.pbause) el.pbause.addEventListener('click', function () { setPaused(!state.paused); });
  if (el.autoBtn) el.autoBtn.addEventListener('click', function () { state.autoP = !state.autoP; syncUI(); });
  if (el.resetBtn) el.resetBtn.addEventListener('click', function () {
    state.target.x = 0; state.target.y = 0; state.pointer.x = 0; state.pointer.y = 0;
  });
  if (el.qsel) {
    el.qsel.value = Q.name;
    el.qsel.addEventListener('change', function () { applyQuality(el.qsel.value); });
  }
  function togglePanel() {
    if (!el.panel) return;
    el.panel.classList.toggle('collapsed');
    if (el.ptoggle) el.ptoggle.textContent = el.panel.classList.contains('collapsed') ? '展开' : '收起';
    if (el.ptoggle) el.ptoggle.setAttribute('aria-expanded', el.panel.classList.contains('collapsed') ? 'false' : 'true');
  }
  if (el.ptoggle) el.ptoggle.addEventListener('click', togglePanel);
  if (el.panel && state.showUI && window.innerWidth < 700) {
    el.panel.classList.add('collapsed');
    if (el.ptoggle) { el.ptoggle.textContent = '展开'; el.ptoggle.setAttribute('aria-expanded', 'false'); }
  }
  if (el.panel && !state.showUI) el.panel.hidden = true;

  window.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      if (e.code !== 'Space' && e.key !== 'h' && e.key !== 'H') return;
    }
    if (e.code === 'Space') { e.preventDefault(); setPaused(!state.paused); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setProgress(state.p - (e.shiftKey ? 0.05 : 0.005)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); setProgress(state.p + (e.shiftKey ? 0.05 : 0.005)); }
    else if (e.key === 'h' || e.key === 'H') { if (el.panel) { el.panel.hidden = !el.panel.hidden; } }
    else if (e.key === 'd' || e.key === 'D') { state.debug = !state.debug; if (el.dbg) el.dbg.hidden = !state.debug; }
  });

  // --------------------------------------------------------------- guides --
  function addGuide(cls, x, y, w, h, label) {
    var d = document.createElement('div');
    d.className = 'guide ' + (cls || '');
    d.style.left = (x * 100) + '%'; d.style.top = (y * 100) + '%';
    d.style.width = (w * 100) + '%'; d.style.height = (h * 100) + '%';
    if (label) { var s = document.createElement('span'); s.textContent = label; d.appendChild(s); }
    el.guides.appendChild(d);
  }
  function buildGuides() {
    if (!state.guides || !el.guides) return;
    el.guides.hidden = false;
    var k = window.innerWidth / Math.max(1, window.innerHeight) < 0.78 ? 1 : 0;
    el.guides.innerHTML = '';
    if (ACT === 3) {
      if (k) {
        addGuide('', 0.08, 0.66, 0.84, 0.27, 'text safe y 0.66–0.93');
        addGuide('warm', 0.42, 0.14, 0.16, 0.46, 'effigy 14–60%');
        addGuide('cold', 0.0, 0.795, 1.0, 0.012, 'waterline 80%');
      } else {
        addGuide('', 0.25, 0.60, 0.50, 0.33, 'text safe x25–75% y0.60–0.93');
        addGuide('warm', 0.455, 0.08, 0.15, 0.47, 'effigy 53%, y 8–55%');
        addGuide('cold', 0.0, 0.795, 1.0, 0.008, 'waterline 80%');
      }
    } else {
      if (k) {
        addGuide('', 0.34, 0.24, 0.32, 0.42, 'niche y 24–66%');
        addGuide('warm', 0.02, 0.44, 0.30, 0.24, 'fat');
        addGuide('cold', 0.80, 0.34, 0.08, 0.28, 'thin');
        addGuide('', 0.10, 0.16, 0.80, 0.06, '问句 y≈0.19');
        addGuide('', 0.10, 0.74, 0.80, 0.06, '问句 y≈0.82');
      } else {
        addGuide('', 0.415, 0.26, 0.17, 0.48, 'niche y 26–74%');
        addGuide('warm', 0.10, 0.45, 0.22, 0.30, 'fat');
        addGuide('cold', 0.765, 0.30, 0.05, 0.32, 'thin');
        addGuide('', 0.25, 0.16, 0.50, 0.05, '问句 y≈0.19');
        addGuide('', 0.25, 0.79, 0.50, 0.05, '问句 y≈0.82');
      }
    }
  }

  // ---------------------------------------------------------------- debug --
  var dbg = { fps: 0, ms: 0, last: 0, acc: 0, n: 0 };
  function updateDebug(now) {
    if (!state.debug || !el.dbg) return;
    if (el.dbg.hidden) el.dbg.hidden = false;
    if (el.dbg._t && now - el.dbg._t < 250) return;
    el.dbg._t = now;
    el.dbg.textContent =
      'act ' + ACT + '   p ' + fmtP(state.p) + '   t ' + state.time.toFixed(2) + (state.paused ? ' (paused)' : '') + '\n' +
      'backing ' + backing.w + '×' + backing.h + '   css ' + cssW + '×' + cssH + '   dpr ' + (window.devicePixelRatio || 1).toFixed(2) + '\n' +
      'quality ' + Q.name + ' (tier ' + Q.tier + ')   adapt×' + adaptScale.toFixed(2) + '\n' +
      'fps ' + dbg.fps.toFixed(0) + '   frame ' + dbg.ms.toFixed(1) + ' ms   shader ' + shaderMs + ' ms\n' +
      'pointer ' + state.pointer.x.toFixed(2) + ', ' + state.pointer.y.toFixed(2) + '\n' +
      'gpu ' + rendererName;
  }

  // ------------------------------------------------------------ frame loop --
  var last = 0, raf = 0, frames = 0, warned = false;
  var adapt = { acc: 0, n: 0, cool: 0, step: 0 };
  function ready() {
    if (window.__ready) return;
    window.__ready = true;
    document.documentElement.dataset.ready = '1';
    try {
      console.info('[shader-proto] ready act=' + ACT + ' p=' + fmtP(state.p) + ' time=' + state.time.toFixed(2) +
        ' quality=' + Q.name + ' backing=' + backing.w + 'x' + backing.h + ' gpu=' + rendererName +
        ' webgl2=' + (glReady ? 'ok' : 'fail'));
    } catch (e) {}
  }
  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (!last) last = now;
    var raw = (now - last) / 1000;
    last = now;
    var dt = Math.min(0.05, Math.max(0.001, raw));

    if (!state.paused) state.time += dt;
    if (state.autoP) {
      state.p += dt / (ACT === 3 ? 34.0 : 24.0);
      if (state.p > 1) state.p = 0;
      syncUI();
    }
    // pointer easing
    var k = 1 - Math.exp(-dt * 4.6);
    state.pointer.x += (state.target.x - state.pointer.x) * k;
    state.pointer.y += (state.target.y - state.pointer.y) * k;

    draw();
    frames++;
    if (frames === 3) ready();

    // fps smoothing
    dbg.acc += raw; dbg.n++;
    if (dbg.acc >= 0.5) {
      dbg.ms = (dbg.acc / dbg.n) * 1000;
      dbg.fps = dbg.n / dbg.acc;
      dbg.acc = 0; dbg.n = 0;
      // adaptive pixel budget: only while animating, never in still mode
      if (state.adapt && !state.still && !state.paused && raw < 0.25) {
        adapt.acc += dbg.ms; adapt.n++;
        if (adapt.n >= 12) {
          var avg = adapt.acc / adapt.n; adapt.acc = 0; adapt.n = 0;
          if (adapt.cool > 0) { adapt.cool--; }
          else if (avg > 30 && adaptScale > 0.58) {
            adaptScale = Math.max(0.58, adaptScale * 0.86);
            resize(); adapt.cool = 2;
            console.info('[shader-proto] adaptive scale -> ' + adaptScale.toFixed(2));
          } else if (avg > 46 && Q.tier > 0) {
            applyQuality(Q.name === 'high' ? 'med' : 'low');
            console.info('[shader-proto] adaptive quality -> ' + Q.name);
          }
        }
      }
    }
    updateDebug(now);
  }

  // ------------------------------------------------------------------ boot --
  function boot() {
    if (state.guides) buildGuides();
    syncUI();
    if (!initGL()) return;
    resize();
    draw();
    last = 0;
    raf = requestAnimationFrame(tick);
    // context loss handling
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      glReady = false;
      cancelAnimationFrame(raf);
      fail('WebGL 上下文丢失。', '请刷新页面重试（若频繁发生，可降低画质 q=low 或关闭其他占用 GPU 的页面）。');
    });
    canvas.addEventListener('webglcontextrestored', function () {
      if (el.fallback) el.fallback.hidden = true;
      if (el.panel && state.showUI) el.panel.hidden = false;
      glReady = false;
      if (initGL()) {
        resize(); draw(); last = 0; frames = 0; window.__ready = false;
        raf = requestAnimationFrame(tick);
      }
    });
    window.addEventListener('resize', function () { clearTimeout(boot._rt); boot._rt = setTimeout(function () { resize(); buildGuides(); }, 70); });
    window.addEventListener('orientationchange', function () { setTimeout(function () { resize(); buildGuides(); }, 250); });
    if (state.debug) { if (el.dbg) el.dbg.hidden = false; updateDebug(performance.now()); }
    if (!warned && location.protocol === 'file:') warned = true;
  }

  // Public API for hosts / QA
  window.__proto = {
    act: ACT,
    setProgress: setProgress,
    setPointer: function (x, y) { state.target.x = clamp(Number(x) || 0, -1, 1); state.target.y = clamp(Number(y) || 0, -1, 1); },
    snapPointer: function (x, y) { state.target.x = state.pointer.x = clamp(Number(x) || 0, -1, 1); state.target.y = state.pointer.y = clamp(Number(y) || 0, -1, 1); draw(); },
    setPaused: setPaused,
    setQuality: applyQuality,
    getState: function () {
      return { p: state.p, time: state.time, paused: state.paused, pointer: { x: state.pointer.x, y: state.pointer.y },
               quality: Q.name, backing: backing, css: { w: cssW, h: cssH }, gpu: rendererName, fps: dbg.fps, frames: frames };
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
