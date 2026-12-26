/* ==========================================================================
   苦昼短 · 李贺 — 空间化诗学排版原型 (type-designer)
   Scroll-driven timeline (p 0..1), pointer lamp / parallax, broken reticle,
   giant 煎人寿 overlay (KuzhouMega), controls, pause veil, end card, glossary.
   No dependencies. Audio is optional (window.KuzhouAudio from src/audio.js).
   ========================================================================== */
(function () {
  'use strict';

  const html = document.documentElement;
  const body = document.body;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => {
    if (a === b) return x >= b ? 1 : 0;
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const round = (v, n) => Math.round(v * Math.pow(10, n || 3)) / Math.pow(10, n || 3);

  const params = new URLSearchParams(location.search);
  const STILL = params.get('still') === '1';
  const URL_P = params.has('p') ? clamp(parseFloat(params.get('p')) || 0, 0, 1) : null;
  const SCENE_OFF = params.get('scene') === 'off';
  const GUIDES = params.get('guides') === '1';
  const QUALITY = params.get('q') === 'low' ? 'low' : 'high';
  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedQuery.matches || params.get('motion') === '0';
  let mobile = window.innerWidth <= 860;

  /* ------------------------------------------------------------------ config */
  const BOUNDS = [
    { act: 0, start: 0.00, end: 0.06, num: '序', name: '入昼', en: 'PROLOGUE' },
    { act: 1, start: 0.06, end: 0.26, num: 'I', name: '飞光', en: 'FLYING LIGHT' },
    { act: 2, start: 0.26, end: 0.47, num: 'II', name: '天地', en: 'HEAVEN AND EARTH' },
    { act: 3, start: 0.47, end: 0.79, num: 'III', name: '煎人寿', en: 'FRYING A LIFE' },
    { act: 4, start: 0.79, end: 0.95, num: 'IV', name: '命运', en: 'FATE' },
    { act: 5, start: 0.95, end: 1.0001, num: '终', name: '昼尽', en: 'DAYLIGHT’S END' },
  ];

  // char-reveal schedules in global p — mirrors docs/type-system.md §3
  const LINE_DEFS = {
    oneFar:    { in: 0.066, stag: 0.018, dur: 0.020, out: [0.186, 0.212] },
    oneNear:   { in: 0.100, stag: 0.022, dur: 0.026, out: [0.184, 0.212] },
    oneArc:    { in: 0.152, stag: 0.009, dur: 0.012, out: [0.228, 0.255] },
    twoUnknown:{ in: 0.268, stag: 0.010, dur: 0.022, out: [0.448, 0.462] },
    twoSky:    { in: 0.302, stag: 0.010, dur: 0.016, out: [0.372, 0.392] },
    twoEarth:  { in: 0.402, stag: 0.010, dur: 0.016, out: [0.452, 0.468] },
    threeSee:  { in: 0.474, stag: 0.008, dur: 0.020, out: [0.600, 0.612] },
    threeCold: { in: 0.497, stag: 0.009, dur: 0.020, out: [0.635, 0.665] },
    threeWarm: { in: 0.528, stag: 0.009, dur: 0.018, out: [0.580, 0.600] },
    fourHeavy: { in: 0.792, stag: 0.008, dur: 0.018, out: [0.852, 0.874] },
    fourThin:  { in: 0.818, stag: 0.007, dur: 0.011, out: [0.858, 0.878] },
    fourQ1:    { in: 0.885, stag: 0.005, dur: 0.012, out: [0.935, 0.945] },
    fourQ2:    { in: 0.905, stag: 0.005, dur: 0.012, out: [0.937, 0.947] },
  };
  const ACT_RANGES = [
    [0.000, 0.064], [0.056, 0.274], [0.258, 0.474], [0.466, 0.794], [0.786, 0.952], [],
  ];
  const LIGHT_DESK = [
    [0.060, 0.820, 0.400], [0.100, 0.720, 0.375], [0.150, 0.580, 0.415], [0.180, 0.500, 0.480],
    [0.200, 0.455, 0.600], [0.222, 0.430, 0.700], [0.232, 0.430, 0.700], [0.242, 0.400, 0.755], [0.250, 0.400, 0.755],
  ];
  const LIGHT_MOB = [
    [0.060, 0.860, 0.340], [0.100, 0.760, 0.350], [0.150, 0.620, 0.420], [0.180, 0.540, 0.500],
    [0.200, 0.500, 0.600], [0.222, 0.460, 0.680], [0.232, 0.460, 0.680], [0.242, 0.440, 0.750], [0.250, 0.440, 0.750],
  ];

  /* ------------------------------------------------------------------ cache */
  const el = {
    stage: $('#stage'), scene: $('#scene'),
    scPrologue: $('#scPrologue'), scOne: $('#scOne'), scTwo: $('#scTwo'), scThree: $('#scThree'), scFour: $('#scFour'),
    prologue: $('#prologue'), prologueEmber: $('#prologueEmber'),
    sc1Cup: $('#sc1Cup'), sc1Mote: $('#sc1Mote'), moteCore: $('#sc1Mote .core'), moteTail: $('#sc1Mote .tail'),
    sc2Arcs: $('#sc2Arcs'), arcOuter: $('#arcOuter'), arcInner: $('#arcInner'), arcTicks: $('#arcTicks'),
    sc2Sea: $('#sc2Sea'), sc2Figure: $('#sc2Figure'), sc2FigRefl: $('#sc2FigRefl'), figLamp: $('#sc2Figure .fig__lamp'),
    sc2LampGlow: $('#sc2LampGlow'), sc2SeaGlow: $('#sc2SeaGlow'), sc2Earth: $('#sc2Earth'), sc2Depth: $('#sc2Depth'),
    skyLine: $('#skyLine'), twoDepth: $('#twoDepth'), reticle: $('#reticle'), reticleLabel: $('#reticleLabel'),
    sc3Moon: $('#sc3Moon'), sc3Sun: $('#sc3Sun'), sc3SunGlow: $('#sc3SunGlow'), sc3Water: $('#sc3Water'),
    sc3Wax: $('#sc3Wax'), waxCavity: $('#sc3Wax .wax__cavity'), sc3PoolRefl: $('#sc3PoolRefl'), lai: $('#lai'),
    sc4Fat: $('#sc4Fat'), sc4FatSheen: $('#sc4FatSheen'), sc4Thin: $('#sc4Thin'), sc4Niche: $('#sc4Niche'),
    sc4Cup: $('#sc4Cup'), sc4Orbits: $('#sc4Orbits'), sc4Center: $('#sc4Center'), orbitDots: $('#orbitDots'),
    fourHeavy: $('#fourHeavy'), fourThin: $('#fourThin'), fourQ1: $('.four-q1'), fourQ2: $('.four-q2'),
    mega: $('#mega'), megaGl: $('#mega-gl'),
    hud: $('#hud'), actReadout: $('#actReadout'), actNum: $('#actNum'), actName: $('#actName'), actEn: $('#actEn'),
    btnSound: $('#btn-sound'), btnPause: $('#btn-pause'), pauseLabel: $('#pauseLabel'), btnReplay: $('#btn-replay'),
    btnGlossary: $('#btn-glossary'), btnResume: $('#btn-resume'), pauseVeil: $('#pauseVeil'),
    scrollHint: $('#scrollHint'), wick: $('#wick'), progressbar: $('#progressbar'),
    endCard: $('#endCard'), endReplay: $('#end-replay'), glossary: $('#glossary'), btnCloseGlossary: $('#btn-close-glossary'),
    curtain: $('#curtain'), loader: $('#loader'), toast: $('#toast'), pointerGlow: $('#pointerGlow'),
    acts: $$('.act'),
  };

  /* ------------------------------------------------------------------ state */
  const state = {
    currentP: 0, targetP: 0, paused: false, modalOpen: false, endShown: false, endAccum: 0,
    soundOn: false, soundReady: false, time: 0, orbitT: 0.6, lastTs: 0, lastAct: -1, lastPct: -1,
    pointerActive: false, lastPointerMove: -1e9, pointerX: 0, pointerY: 0, pointerTargetX: 0, pointerTargetY: 0,
    rawX: 0, rawY: 0, retX: 0, retY: 0, hz: 0.70, reticleAlpha: 0, reticleLabel: '', lastGlowOn: false,
    lastInteract: 0, lastFrozen: null, megaP: -1, megaFrozen: null, modalPaused: false, lockY: 0,
    lastFocus: null, lineState: {}, guides: null, booted: false, soundMissingWarned: false,
    fixedP: 0, hintHidden: false, pointerRawX: 0, pointerRawY: 0, megaReady: false, blackout: false,
  };

  /* ------------------------------------------------------------------ helpers */
  function isFrozen() { return state.paused || state.modalOpen || STILL; }
  function maxScroll() { return Math.max(1, document.documentElement.scrollHeight - window.innerHeight); }
  function readScrollP() { return clamp(window.scrollY / maxScroll(), 0, 1); }
  function actFor(p) {
    for (let i = BOUNDS.length - 1; i >= 0; i--) if (p >= BOUNDS[i].start) return BOUNDS[i];
    return BOUNDS[0];
  }
  function setText(node, txt) { if (node && node.textContent !== txt) node.textContent = txt; }
  function px() { return STILL || reduced ? 0 : state.pointerX * 10; }
  function py() { return STILL || reduced ? 0 : state.pointerY * 8; }
  function vh(v) { return v * window.innerHeight / 100; }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.toast.classList.remove('is-on'), 2800);
  }

  /* ------------------------------------------------------------------ text splitting */
  function splitChars(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    let n;
    while ((n = walker.nextNode())) if (n.nodeValue && n.nodeValue.trim()) nodes.push(n);
    nodes.forEach((node) => {
      const text = node.nodeValue;
      const frag = document.createDocumentFragment();
      Array.from(text).forEach((ch) => {
        if (/\s/.test(ch)) { frag.appendChild(document.createTextNode(ch)); return; }
        const sp = document.createElement('span');
        sp.className = 'ch' + (/[，。？！、；：]/.test(ch) ? ' ch--dot' : '');
        sp.textContent = ch;
        frag.appendChild(sp);
      });
      node.parentNode.replaceChild(frag, node);
    });
  }

  function initLines() {
    const SPLIT = ['oneFar', 'oneNear', 'oneArc', 'twoUnknown', 'twoSky', 'twoEarth', 'threeSee', 'threeCold', 'threeWarm', 'fourQ1', 'fourQ2'];
    $$('[data-line]').forEach((lineEl) => {
      const id = lineEl.dataset.line;
      if (!LINE_DEFS[id]) return;
      let chars;
      if (id === 'fourHeavy' || id === 'fourThin') {
        chars = $$(id === 'fourHeavy' ? '.fh-ch' : '.ft-ch', lineEl);
        chars.forEach((c) => c.classList.add('ch'));
      } else {
        if (SPLIT.indexOf(id) !== -1) splitChars(lineEl);
        chars = $$('.ch', lineEl);
      }
      state.lineState[id] = { el: lineEl, def: LINE_DEFS[id], chars };
    });
  }

  function initArcTicks() {
    if (!el.arcTicks) return;
    const NS = 'http://www.w3.org/2000/svg';
    for (let deg = 0; deg < 360; deg += 5) {
      if ((deg % 45 === 0) || ((deg * 7) % 13 < 3)) continue;
      const a = (deg - 90) * Math.PI / 180;
      const r1 = 336, r2 = deg % 15 === 0 ? 352 : 345;
      const ln = document.createElementNS(NS, 'line');
      ln.setAttribute('x1', (400 + r1 * Math.cos(a)).toFixed(1));
      ln.setAttribute('y1', (400 + r1 * Math.sin(a)).toFixed(1));
      ln.setAttribute('x2', (400 + r2 * Math.cos(a)).toFixed(1));
      ln.setAttribute('y2', (400 + r2 * Math.sin(a)).toFixed(1));
      if ((deg * 11) % 17 < 5) ln.setAttribute('opacity', '0.35');
      el.arcTicks.appendChild(ln);
    }
  }

  function initOrbitDots() {
    if (!el.orbitDots) return;
    const NS = 'http://www.w3.org/2000/svg';
    const dots = [{ rx: 440, ry: 96, k: 0 }, { rx: 440, ry: 96, k: 1 }, { rx: 440, ry: 96, k: 2 }, { rx: 250, ry: 54, k: 0 }, { rx: 250, ry: 54, k: 1 }];
    state.orbitDots = dots.map((d, i) => {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('r', i < 3 ? '2.4' : '2');
      c.setAttribute('opacity', i < 3 ? '0.8' : '0.65');
      el.orbitDots.appendChild(c);
      return { node: c, rx: d.rx, ry: d.ry, base: d.k * (i < 3 ? Math.PI * 2 / 3 : Math.PI), dir: i < 3 ? 1 : -1 };
    });
  }

  function makeGuides() {
    if (!GUIDES) return;
    const wrap = document.createElement('div');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:70;pointer-events:none;font:10px/1.5 ui-monospace,Consolas,monospace;letter-spacing:.12em;color:rgba(231,211,167,.75)';
    wrap.innerHTML =
      '<div style="position:absolute;left:25%;right:25%;top:67%;height:24%;border-top:1px dashed rgba(201,122,62,.55);border-bottom:1px dashed rgba(201,122,62,.55)"><span style="position:absolute;left:0;top:-16px">字面安全区 y 67–91% · x 25–75%</span></div>' +
      '<div id="guideQuad" style="position:absolute;border:1px dashed rgba(141,133,120,.5)"><span style="position:absolute;left:0;bottom:-15px">glyph quad（含 0.16em pad）</span></div>';
    document.body.appendChild(wrap);
    state.guides = { quad: $('#guideQuad') };
    updateGuides();
  }
  function updateGuides() {
    if (!state.guides) return;
    const M = window.KuzhouMega;
    const L = M && M.getLayout ? M.getLayout() : null;
    if (!L || !state.guides.quad) return;
    const q = state.guides.quad;
    q.style.left = L.x + 'px'; q.style.top = L.y + 'px'; q.style.width = L.w + 'px'; q.style.height = L.h + 'px';
  }

  /* ------------------------------------------------------------------ timeline updates */
  function updateActs(p) {
    for (let i = 0; i < el.acts.length; i++) {
      const a = el.acts[i];
      const act = Number(a.dataset.act);
      const r = ACT_RANGES[act];
      const on = r.length === 2 && p >= r[0] && p < r[1];
      if (on !== a.classList.contains('is-on')) a.classList.toggle('is-on', on);
    }
    const b = actFor(p);
    if (b.act !== state.lastAct) {
      state.lastAct = b.act;
      html.dataset.act = String(b.act);
      setText(el.actNum, b.num); setText(el.actName, b.name); setText(el.actEn, b.en);
      el.actReadout.classList.remove('is-swap');
      void el.actReadout.offsetWidth;
      el.actReadout.classList.add('is-swap');
    }
  }

  function updateLines(p) {
    Object.keys(state.lineState).forEach((id) => {
      const st = state.lineState[id];
      const d = st.def;
      const out = 1 - sstep(d.out[0], d.out[1], p);
      for (let i = 0; i < st.chars.length; i++) {
        const start = d.in + i * d.stag;
        const a = round(sstep(start, start + d.dur, p) * out, 3);
        const c = st.chars[i];
        if (c.__a !== a) { c.__a = a; c.style.setProperty('--a', a.toFixed(3)); }
      }
    });
  }

  function updatePrologue(p) {
    const fade = 1 - sstep(0.030, 0.058, p);
    const X = px(), Y = py();
    el.prologue.style.opacity = fade.toFixed(3);
    el.prologue.style.transform = 'translate(calc(-50% + ' + (X * 0.8).toFixed(1) + 'px), calc(-50% - ' + ((1 - fade) * 1.4).toFixed(2) + 'vh + ' + (Y * 0.6).toFixed(1) + 'px))';
    // ember rises into the far 飞光
    const u = sstep(0.018, 0.060, p);
    const ex = lerp(50, 68, u), ey = lerp(60, 32, u);
    const eo = (0.45 + 0.55 * sstep(0.0, 0.02, p)) * (1 - sstep(0.052, 0.064, p));
    el.prologueEmber.style.left = ex.toFixed(2) + '%';
    el.prologueEmber.style.top = ey.toFixed(2) + '%';
    el.prologueEmber.style.opacity = eo.toFixed(3);
  }

  function along(path, p) {
    if (p <= path[0][0]) return [path[0][1], path[0][2]];
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      if (p <= b[0]) {
        const u = (p - a[0]) / (b[0] - a[0] || 1);
        return [lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
      }
    }
    const last = path[path.length - 1];
    return [last[1], last[2]];
  }

  function updateOne(p) {
    const on = p > 0.056 && p < 0.274;
    if (!on) {
      if (el.scOne.classList.contains('is-on')) { el.scOne.classList.remove('is-on'); el.scOne.style.opacity = '0'; }
      return;
    }
    el.scOne.classList.add('is-on');
    const fade = sstep(0.058, 0.072, p) * (1 - sstep(0.252, 0.270, p));
    el.scOne.style.opacity = fade.toFixed(3);
    const cupIn = sstep(0.095, 0.165, p);
    el.sc1Cup.style.opacity = (cupIn * 0.96).toFixed(3);
    // cup: rim catches light as the mote approaches; wine flashes when the light falls in
    const rim = clamp(0.18 + 0.34 * sstep(0.13, 0.23, p) + 0.35 * sstep(0.226, 0.238, p) * (1 - sstep(0.252, 0.268, p)), 0, 1);
    const flash = sstep(0.228, 0.240, p) * (1 - sstep(0.250, 0.264, p));
    const steady = sstep(0.238, 0.252, p) * 0.36;
    const fill = clamp(flash * 1.0 + steady, 0, 1);
    const rip = (p >= 0.234 && p <= 0.272) ? (((p - 0.234) / 0.0185) % 1) : 0;
    el.sc1Cup.style.setProperty('--cup-rim', rim.toFixed(3));
    el.sc1Cup.style.setProperty('--cup-fill', fill.toFixed(3));
    el.sc1Cup.style.setProperty('--cup-rip', rip.toFixed(3));
    // flying light
    const path = mobile ? LIGHT_MOB : LIGHT_DESK;
    const pos = along(path, p);
    const mo = sstep(0.062, 0.074, p) * (1 - sstep(0.236, 0.248, p));
    el.sc1Mote.style.left = (pos[0] * 100).toFixed(2) + '%';
    el.sc1Mote.style.top = (pos[1] * 100).toFixed(2) + '%';
    el.sc1Mote.style.opacity = mo.toFixed(3);
    const growing = sstep(0.10, 0.16, p);
    if (el.moteCore) el.moteCore.style.transform = 'scale(' + (0.8 + 0.9 * growing).toFixed(2) + ')';
    if (el.moteTail) el.moteTail.style.opacity = (0.9 * (1 - sstep(0.218, 0.230, p)) * (1 - 0.5 * sstep(0.15, 0.22, p))).toFixed(3);
  }

  function updateTwo(p, time) {
    const on = p > 0.256 && p < 0.474;
    if (!on) {
      if (el.scTwo.classList.contains('is-on')) { el.scTwo.classList.remove('is-on'); el.scTwo.style.opacity = '0'; }
      return;
    }
    el.scTwo.classList.add('is-on');
    const fade = sstep(0.258, 0.288, p) * (1 - sstep(0.452, 0.470, p));
    el.scTwo.style.opacity = fade.toFixed(3);
    // horizon & lantern-bearer
    let hz = 0.70 - 0.04 * sstep(0.300, 0.355, p) - 0.06 * sstep(0.400, 0.445, p);
    state.hz = hz;
    const humanX = mobile ? 40 : 42;
    html.style.setProperty('--horizonY', (hz * 100).toFixed(3) + 'vh');
    html.style.setProperty('--humanX', humanX + 'vw');
    html.style.setProperty('--sky-shift', (-(mobile ? 2 : 5) * sstep(0.335, 0.350, p)).toFixed(2));
    html.style.setProperty('--earth-shift', ((mobile ? 1.4 : 4.2) * sstep(0.432, 0.446, p)).toFixed(2));
    el.sc2Sea.style.top = (hz * 100).toFixed(3) + '%';
    el.sc2Depth.style.top = (hz * 100).toFixed(3) + '%';
    el.sc2Depth.style.height = (26 * sstep(0.404, 0.432, p)).toFixed(2) + 'vh';
    el.sc2Depth.style.opacity = (sstep(0.404, 0.428, p) * (1 - sstep(0.452, 0.468, p)) * 0.85).toFixed(3);
    // arcs: slow turn, then lose calibration and fall apart
    const arcIn = sstep(0.285, 0.318, p), arcOut = 1 - sstep(0.384, 0.402, p);
    let ang = (p - 0.26) * 460;
    const mis = Math.max(0, p - 0.355);
    ang += mis * 900;
    const tx = mis * 700, ty = -mis * 520, sc = 1 + mis * 2.2;
    el.sc2Arcs.style.opacity = (arcIn * arcOut * 0.9).toFixed(3);
    el.sc2Arcs.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) rotate(' + ang.toFixed(2) + 'deg) scale(' + sc.toFixed(3) + ')';
    if (el.arcInner) el.arcInner.setAttribute('transform', 'rotate(' + (-ang * 1.35).toFixed(2) + ' 400 400)');
    el.sc2Arcs.style.color = '#8e8f8c';
    // plumb
    const plumbO = sstep(0.300, 0.335, p) * (1 - sstep(0.438, 0.458, p)) * 0.85;
    const plumb = $('.sc2__plumb');
    if (plumb) plumb.style.opacity = plumbO.toFixed(3);
    // lamp dies 0.448–0.455
    const lamp = 1 - sstep(0.446, 0.456, p);
    el.sc2LampGlow.style.opacity = (0.9 * lamp).toFixed(3);
    el.sc2SeaGlow.style.opacity = (0.85 * lamp).toFixed(3);
    if (el.figLamp) el.figLamp.style.opacity = (0.15 + 0.85 * lamp).toFixed(3);
    el.sc2FigRefl.style.opacity = (0.62 * (0.35 + 0.65 * lamp)).toFixed(3);
    // earth strata & depth
    const earth = sstep(0.400, 0.446, p) * (1 - sstep(0.460, 0.470, p));
    el.sc2Earth.style.opacity = (earth * 0.95).toFixed(3);
    el.sc2Earth.style.transform = 'translateY(' + ((1 - sstep(0.400, 0.446, p)) * 4).toFixed(2) + 'vh)';
    if (el.skyLine) el.skyLine.style.opacity = (sstep(0.335, 0.350, p) * (1 - sstep(0.372, 0.386, p)) * 0.9).toFixed(3);
  }

  function updateThree(p, time) {
    const on = p > 0.466 && p < 0.794;
    if (!on) {
      if (el.scThree.classList.contains('is-on')) { el.scThree.classList.remove('is-on'); el.scThree.style.opacity = '0'; }
      if (el.lai.style.opacity !== '0') el.lai.style.opacity = '0';
      return;
    }
    el.scThree.classList.add('is-on');
    const fade = sstep(0.468, 0.492, p) * (1 - sstep(0.778, 0.790, p));
    el.scThree.style.opacity = fade.toFixed(3);
    // moon drifts after 0.555
    const ms = sstep(0.555, 0.780, p);
    el.sc3Moon.style.left = lerp(20, 30, ms).toFixed(2) + '%';
    el.sc3Moon.style.top = lerp(22, 28, ms).toFixed(2) + '%';
    el.sc3Moon.style.opacity = (sstep(0.470, 0.492, p) * (1 - sstep(0.775, 0.790, p)) * 0.78).toFixed(3);
    // sun swells from the right edge, then cools
    const grow = sstep(0.525, 0.690, p);
    const diam = mobile ? lerp(13, 25, grow) : lerp(12, 42, grow);
    const sx = mobile ? 86 : 92, sy = mobile ? 40 : 42;
    el.sc3Sun.style.width = diam.toFixed(2) + 'vh';
    el.sc3Sun.style.height = diam.toFixed(2) + 'vh';
    el.sc3Sun.style.marginLeft = (-diam / 2).toFixed(2) + 'vh';
    el.sc3Sun.style.marginTop = (-diam / 2).toFixed(2) + 'vh';
    el.sc3Sun.style.left = sx + '%'; el.sc3Sun.style.top = sy + '%';
    const appear = sstep(0.525, 0.565, p);
    const decay = sstep(0.690, 0.775, p);
    el.sc3Sun.style.opacity = (appear * (1 - 0.80 * decay) * 0.82 * (1 - sstep(0.775, 0.790, p))).toFixed(3);
    el.sc3Sun.style.filter = 'brightness(' + (1 - 0.38 * decay).toFixed(2) + ')';
    const gd = diam * 2.2;
    el.sc3SunGlow.style.width = gd.toFixed(2) + 'vh'; el.sc3SunGlow.style.height = gd.toFixed(2) + 'vh';
    el.sc3SunGlow.style.marginLeft = (-gd / 2).toFixed(2) + 'vh'; el.sc3SunGlow.style.marginTop = (-gd / 2).toFixed(2) + 'vh';
    el.sc3SunGlow.style.left = sx + '%'; el.sc3SunGlow.style.top = sy + '%';
    el.sc3SunGlow.style.opacity = (appear * (1 - 0.62 * decay) * 0.58 * (1 - sstep(0.772, 0.790, p))).toFixed(3);
    // black water
    el.sc3Water.style.top = (mobile ? 80 : 79) + '%';
    el.sc3Water.style.opacity = sstep(0.470, 0.506, p).toFixed(3);
    el.sc3PoolRefl.style.opacity = (0.15 + 0.72 * appear * (1 - 0.45 * decay)).toFixed(3);
    // wax effigy: softens, sags, chars; chest cavity opens
    const burn = sstep(0.620, 0.748, p);
    el.sc3Wax.style.opacity = (sstep(0.478, 0.506, p) * (1 - sstep(0.742, 0.780, p)) * 0.86).toFixed(3);
    el.sc3Wax.style.transform = 'translate3d(' + (px() * 0.5).toFixed(1) + 'px,' + (py() * 0.35 + vh(1.2) * burn).toFixed(1) + 'px,0) rotate(' + (burn * 1.6).toFixed(2) + 'deg)';
    el.sc3Wax.style.filter = 'saturate(' + (1 - 0.24 * burn).toFixed(2) + ') brightness(' + (1 - 0.22 * burn).toFixed(2) + ')';
    if (el.waxCavity) el.waxCavity.style.opacity = (sstep(0.695, 0.720, p) * (1 - sstep(0.760, 0.782, p)) * 0.92).toFixed(3);
    // 来 — the only moving character
    const u = sstep(0.555, 0.600, p);
    const x0 = mobile ? 0.76 : 0.74, x1 = mobile ? 0.60 : 0.61;
    const lx = lerp(x0, x1, u), ly = 0.44 + 0.005 * Math.sin(u * Math.PI);
    el.lai.style.setProperty('--lx', (lx * 100).toFixed(2) + '%');
    el.lai.style.setProperty('--ly', (ly * 100).toFixed(2) + '%');
    el.lai.style.opacity = (sstep(0.553, 0.568, p) * (1 - sstep(0.598, 0.610, p))).toFixed(3);
  }

  function updateFour(p, time) {
    const on = p > 0.786 && p < 0.958;
    if (on) {
      el.scFour.classList.add('is-on');
      el.scFour.style.opacity = (sstep(0.788, 0.802, p) * (1 - sstep(0.942, 0.950, p))).toFixed(3);
    } else if (el.scFour.classList.contains('is-on')) {
      el.scFour.classList.remove('is-on'); el.scFour.style.opacity = '0';
    }
    // --- scene (kept updating even when hidden so entering is continuous) ---
    const fin = sstep(0.790, 0.832, p), fout = 1 - sstep(0.852, 0.876, p);
    const fatOp = fin * fout;
    el.sc4Fat.style.opacity = (fatOp * 0.95).toFixed(3);
    const fsc = 0.74 + 0.38 * sstep(0.790, 0.852, p);
    el.sc4Fat.style.transform = 'translate3d(' + (px() * 0.7).toFixed(1) + 'px,' + (py() * 0.4 + vh(3) * sstep(0.852, 0.876, p)).toFixed(1) + 'px,0) scale(' + fsc.toFixed(3) + ')';
    el.sc4FatSheen.style.opacity = (fin * fout * (0.55 + 0.26 * Math.sin(time * 0.9))).toFixed(3);
    const tin = sstep(0.818, 0.836, p), tout = 1 - sstep(0.860, 0.878, p);
    el.sc4Thin.style.opacity = (tin * tout * 0.9).toFixed(3);
    const shake = reduced ? 0 : Math.sin(time * 7.5) * 1.7 * (1 - sstep(0.852, 0.872, p));
    el.sc4Thin.style.transform = 'translate3d(' + (px() * 0.5 + shake).toFixed(2) + 'px,' + (py() * 0.3 - vh(0.8) * sstep(0.818, 0.856, p)).toFixed(1) + 'px,0)';
    // empty niche, cup, orbits
    const nin = sstep(0.876, 0.892, p);
    el.sc4Niche.style.opacity = nin.toFixed(3);
    const edge = sstep(0.878, 0.892, p) * (1 - sstep(0.938, 0.950, p));
    el.sc4Niche.style.setProperty('--niche-edge', edge.toFixed(3));
    el.sc4Niche.style.borderColor = 'rgba(160,168,175,' + (edge * 0.16).toFixed(3) + ')';
    el.sc4Niche.style.borderBottomColor = 'transparent';
    el.sc4Cup.style.opacity = (sstep(0.882, 0.896, p) * (1 - sstep(0.942, 0.950, p))).toFixed(3);
    el.sc4Orbits.style.opacity = (sstep(0.885, 0.900, p) * (1 - sstep(0.934, 0.947, p)) * 0.9).toFixed(3);
    // orbit dots (stop dead at 0.930)
    if (state.orbitDots) {
      const active = state.orbitDots.length && p > 0.885;
      for (let i = 0; i < state.orbitDots.length; i++) {
        const d = state.orbitDots[i];
        const a = d.base + d.dir * state.orbitT * (d.rx > 300 ? 0.55 : 0.85);
        d.node.setAttribute('cx', (500 + d.rx * Math.cos(a)).toFixed(1));
        d.node.setAttribute('cy', (250 + d.ry * Math.sin(a)).toFixed(1));
      }
      void active;
    }
    // the centre almost lights — and fails
    el.sc4Center.style.opacity = (sstep(0.918, 0.923, p) * (1 - sstep(0.925, 0.930, p)) * 0.62).toFixed(3);
    el.sc4Center.style.transform = 'scale(' + (0.6 + 0.7 * sstep(0.918, 0.924, p)).toFixed(2) + ')';

    // --- text groups with their own motion ---
    const H = window.innerHeight;
    const hSink = sstep(0.852, 0.874, p) * 1.4;
    const hScale = 1 + 0.018 * sstep(0.840, 0.854, p);
    el.fourHeavy.style.transform = 'translate3d(' + (px() * 0.6).toFixed(1) + 'px,' + (py() * 0.35 + vh(hSink)).toFixed(1) + 'px,0) scale(' + hScale.toFixed(3) + ')';
    el.fourHeavy.style.filter = 'brightness(' + (1 - 0.48 * sstep(0.852, 0.874, p)).toFixed(2) + ')';
    const tFloat = -sstep(0.824, 0.864, p) * 1.0;
    const tSink = sstep(0.852, 0.874, p) * 1.2;
    el.fourThin.style.transform = 'translateX(-50%) translate3d(' + (px() * 0.5).toFixed(1) + 'px,' + (py() * 0.3 + vh(tFloat + tSink)).toFixed(1) + 'px,0)';
    el.fourThin.style.filter = 'brightness(' + (1 - 0.5 * sstep(0.852, 0.874, p)).toFixed(2) + ')';
    if (el.fourQ1) el.fourQ1.style.transform = 'translate(-50%,-50%) translate3d(' + (px() * 0.3).toFixed(1) + 'px,' + (py() * 0.2 - vh(0.5) * sstep(0.885, 0.945, p)).toFixed(1) + 'px,0)';
    if (el.fourQ2) el.fourQ2.style.transform = 'translate(-50%,-50%) translate3d(' + (px() * 0.3).toFixed(1) + 'px,' + (py() * 0.2 - vh(0.5) * sstep(0.905, 0.945, p)).toFixed(1) + 'px,0)';
  }

  function updateChrome(p, now, dt) {
    // wick
    const wickOp = p >= 0.950 ? 0 : ((p >= 0.60 && p < 0.79) ? 0.40 : 0.84);
    el.wick.style.setProperty('--p', p.toFixed(4));
    el.wick.style.setProperty('--wick-op', wickOp.toFixed(2));
    // from 0.950 on, only sound + glossary remain in the chrome (pure black before the end card)
    const blackout = p >= 0.950;
    if (blackout !== state.blackout) {
      state.blackout = blackout;
      html.classList.toggle('is-blackout', blackout);
    }
    // sr progressbar
    const pct = Math.round(p * 100);
    if (pct !== state.lastPct) {
      state.lastPct = pct;
      el.progressbar.setAttribute('aria-valuenow', String(pct));
    }
    // scroll hint
    const hideHint = p > 0.022;
    if (hideHint !== state.hintHidden) {
      state.hintHidden = hideHint;
      el.scrollHint.classList.toggle('is-hidden', hideHint);
    }
    // idle chrome
    if (!STILL && !state.paused && !state.modalOpen && state.booted) {
      if (now - state.lastInteract > 2600 && !el.hud.classList.contains('is-idle')) el.hud.classList.add('is-idle');
    } else if (el.hud.classList.contains('is-idle')) el.hud.classList.remove('is-idle');
    // orbit clock (runs only while visible and not frozen)
    if (!isFrozen() && p > 0.878 && p < 0.930) state.orbitT += dt * 0.9;
  }

  function updatePointer(p, now, dt, frozen) {
    const k = (STILL || reduced) ? 1 : 1 - Math.exp(-dt * 6.0);
    state.pointerX += (state.pointerTargetX - state.pointerX) * k;
    state.pointerY += (state.pointerTargetY - state.pointerY) * k;
    html.style.setProperty('--px', (px()).toFixed(2) + 'px');
    html.style.setProperty('--py', (py()).toFixed(2) + 'px');
    // pointer lamp
    const glowOn = !STILL && !reduced && state.pointerActive && (now - state.lastPointerMove < 2400);
    if (glowOn !== state.lastGlowOn) { state.lastGlowOn = glowOn; el.pointerGlow.classList.toggle('is-on', glowOn); }
    if (glowOn) {
      const gx = state.pointerTargetX * window.innerWidth * 0.5 + window.innerWidth * 0.5;
      const gy = state.pointerTargetY * window.innerHeight * 0.5 + window.innerHeight * 0.5;
      // smooth raw pointer position is tracked in rawX/rawY (with lag)
      state.rawX += (state.pointerRawX - state.rawX) * (reduced ? 1 : 1 - Math.exp(-dt * 7.5));
      state.rawY += (state.pointerRawY - state.rawY) * (reduced ? 1 : 1 - Math.exp(-dt * 7.5));
      el.pointerGlow.style.transform = 'translate3d(' + state.rawX.toFixed(1) + 'px,' + state.rawY.toFixed(1) + 'px,0)';
      void gx; void gy;
    }
    // reticle in Act II
    const inAct = !STILL && !state.modalOpen && p > 0.295 && p < 0.464 && state.pointerActive && (now - state.lastPointerMove < 1800);
    const target = inAct ? 1 : 0;
    state.reticleAlpha += (target - state.reticleAlpha) * (reduced ? 1 : 0.18);
    if (state.reticleAlpha < 0.012) {
      if (state.reticleAlpha !== 0) { state.reticleAlpha = 0; el.reticle.style.opacity = '0'; }
      return;
    }
    el.reticle.style.opacity = state.reticleAlpha.toFixed(3);
    state.retX += (state.pointerRawX - state.retX) * (reduced ? 1 : 0.25);
    state.retY += (state.pointerRawY - state.retY) * (reduced ? 1 : 0.25);
    el.reticle.style.transform = 'translate3d(' + state.retX.toFixed(1) + 'px,' + state.retY.toFixed(1) + 'px,0)';
    const hzPx = state.hz * window.innerHeight;
    const humanPx = (mobile ? 0.40 : 0.42) * window.innerWidth;
    let label = '天高';
    if (Math.abs(state.retY - hzPx) <= 0.05 * window.innerHeight && Math.abs(state.retX - humanPx) <= 0.10 * window.innerWidth) label = '人寿';
    else if (state.retY > hzPx) label = '地厚';
    if (label !== state.reticleLabel) { state.reticleLabel = label; setText(el.reticleLabel, label); }
  }

  function updateMega(p, frozen) {
    const M = window.KuzhouMega;
    if (!M || !state.megaReady) return;
    if (frozen !== state.megaFrozen) { state.megaFrozen = frozen; try { M.setPaused(frozen); } catch (e) {} }
    if (p !== state.megaP) { state.megaP = p; try { M.setProgress(p); } catch (e) {} }
    updateGuides();
  }

  function setEnd(v) {
    if (v === state.endShown) return;
    state.endShown = v;
    html.classList.toggle('at-end', v);
    el.endCard.classList.toggle('is-visible', v);
    if (v) {
      el.endCard.removeAttribute('inert');
      el.endCard.setAttribute('aria-hidden', 'false');
    } else {
      el.endCard.setAttribute('inert', '');
      el.endCard.setAttribute('aria-hidden', 'true');
      state.endAccum = 0;
    }
  }

  function updateEnd(p, dt, canTick) {
    if (STILL) { setEnd(p >= 0.958); return; }
    // use the scroll target for the end card so low-FPS devices / fast scrolls do not stall the ending
    const pe = Math.max(p, state.targetP);
    if (pe >= 0.955) {
      if (canTick) state.endAccum += dt;
      if (pe >= 0.965 || state.endAccum >= 1.2) setEnd(true);
    } else if (pe < 0.940) {
      setEnd(false);
    }
  }

  /* ------------------------------------------------------------------ frame */
  function renderFrame(now, dt, force) {
    let p;
    if (STILL) {
      p = state.currentP = state.targetP = state.fixedP;
      state.time = 0;
    } else {
      state.targetP = state.modalOpen ? state.targetP : (state.paused ? state.targetP : readScrollP());
      const k = reduced ? 1 : 1 - Math.exp(-dt * 6.5);
      state.currentP += (state.targetP - state.currentP) * k;
      if (Math.abs(state.targetP - state.currentP) < 0.00012) state.currentP = state.targetP;
      p = state.currentP;
    }
    const frozen = isFrozen();
    if (!frozen && !STILL) state.time += dt;
    const time = state.time;

    updateActs(p);
    updateLines(p);
    updatePrologue(p);
    updateOne(p);
    updateTwo(p, time);
    updateThree(p, time);
    updateFour(p, time);
    updateChrome(p, now, dt);
    updatePointer(p, now, dt, frozen);
    updateMega(p, frozen);
    updateEnd(p, dt, !frozen && !STILL);
    html.dataset.progress = p.toFixed(3);
    void force;
  }

  function loop(ts) {
    requestAnimationFrame(loop);
    if (!state.lastTs) state.lastTs = ts;
    let dt = (ts - state.lastTs) / 1000;
    state.lastTs = ts;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.05);
    if (document.hidden) return;
    renderFrame(performance.now(), dt, false);
  }

  /* ------------------------------------------------------------------ pause / replay / sound / glossary */
  function setPaused(v, opts) {
    opts = opts || {};
    if (STILL) return;
    if (v && state.endShown) return;
    if (v === state.paused) return;
    state.paused = v;
    el.btnPause.setAttribute('aria-pressed', String(v));
    el.btnPause.setAttribute('aria-label', v ? '继续体验' : '暂停体验');
    setText(el.pauseLabel, v ? '续行' : '暂停');
    if (v) {
      state.lastFocus = document.activeElement;
      state.lockY = window.scrollY;
      html.classList.add('is-paused');
      el.pauseVeil.classList.add('is-open');
      el.pauseVeil.removeAttribute('inert');
      el.pauseVeil.setAttribute('aria-hidden', 'false');
      el.hud.classList.remove('is-idle');
      // focus after the veil is visible (visibility is no longer transitioned, rAF is belt-and-braces)
      try { el.btnResume.focus({ preventScroll: true }); } catch (e) {}
      requestAnimationFrame(() => { try { if (state.paused) el.btnResume.focus({ preventScroll: true }); } catch (e) {} });
    } else {
      el.pauseVeil.classList.remove('is-open');
      el.pauseVeil.setAttribute('inert', '');
      el.pauseVeil.setAttribute('aria-hidden', 'true');
      html.classList.remove('is-paused');
      state.lastTs = 0;
      if (!opts.noFocus) {
        const f = state.lastFocus;
        if (f && f !== document.body && typeof f.focus === 'function' && document.contains(f)) { try { f.focus({ preventScroll: true }); } catch (e) {} }
        else { try { el.btnPause.focus({ preventScroll: true }); } catch (e) {} }
      }
    }
    updateAudioPaused();
  }

  function togglePause() { if (STILL || state.endShown || state.modalOpen) return; setPaused(!state.paused); }

  function replay() {
    if (STILL) { state.fixedP = 0; state.currentP = 0; state.targetP = 0; renderFrame(performance.now(), 0, true); return; }
    if (state.modalOpen) closeGlossary(true);
    setEnd(false);
    el.curtain.classList.add('is-on');
    if (state.paused) setPaused(false, { noFocus: true });
    setTimeout(() => {
      window.scrollTo(0, 0);
      state.targetP = 0; state.currentP = 0; state.endAccum = 0; state.orbitT = 0.6;
      html.classList.remove('is-ready');
      void html.offsetWidth;
      if (!STILL && !reduced) void el.prologue.offsetWidth;
      requestAnimationFrame(() => html.classList.add('is-ready'));
      if (el.btnReplay) el.btnReplay.blur();
      if (el.endReplay) el.endReplay.blur();
      const A = window.KuzhouAudio;
      if (A && state.soundOn) { try { A.reset(); A.setProgress(0); A.setPaused(false); } catch (e) {} }
    }, 480);
    setTimeout(() => el.curtain.classList.remove('is-on'), 570);
  }

  function syncSoundUI() {
    el.btnSound.setAttribute('aria-pressed', String(state.soundOn));
    el.btnSound.setAttribute('aria-label', state.soundOn ? '关闭声景' : '开启声景');
    el.btnSound.title = state.soundOn ? '关闭声景（M）' : '开启声景（M）';
  }
  function updateAudioPaused() {
    const A = window.KuzhouAudio;
    if (!A || !state.soundOn) return;
    try { A.setPaused(state.paused || state.modalOpen || state.endShown); } catch (e) {}
  }
  async function toggleSound() {
    const A = window.KuzhouAudio;
    if (!A || typeof A.toggle !== 'function') {
      if (!state.soundMissingWarned) { state.soundMissingWarned = true; showToast('声景模块未随此原型加载'); }
      return;
    }
    try {
      if (!state.soundReady) {
        if (typeof A.init === 'function') await A.init();
        state.soundReady = true;
      }
      const on = await A.toggle();
      state.soundOn = !!on;
      syncSoundUI();
      if (state.soundOn) {
        if (typeof A.setProgress === 'function') A.setProgress(state.currentP);
        if (typeof A.setPaused === 'function') A.setPaused(isFrozen());
      }
    } catch (e) {
      showToast('声景启动失败');
    }
  }

  function openGlossary() {
    if (state.modalOpen) return;
    state.modalOpen = true;
    state.lockY = window.scrollY;
    state.lastFocus = document.activeElement;
    html.classList.add('is-modal');
    el.btnGlossary.setAttribute('aria-expanded', 'true');
    try { el.glossary.showModal(); } catch (e) { el.glossary.setAttribute('open', ''); }
    updateAudioPaused();
  }
  function closeGlossary(silent) {
    if (!state.modalOpen) return;
    state.modalOpen = false;
    html.classList.remove('is-modal');
    el.btnGlossary.setAttribute('aria-expanded', 'false');
    try { if (el.glossary.open) el.glossary.close(); } catch (e) { el.glossary.removeAttribute('open'); }
    state.lastTs = 0;
    if (!silent) {
      const f = state.lastFocus;
      if (f && f !== document.body && typeof f.focus === 'function' && document.contains(f)) { try { f.focus({ preventScroll: true }); } catch (e) {} }
      else { try { el.btnGlossary.focus({ preventScroll: true }); } catch (e) {} }
    }
    updateAudioPaused();
  }

  /* ------------------------------------------------------------------ events */
  function bindEvents() {
    if (!STILL) {
      el.btnPause.addEventListener('click', togglePause);
      el.btnResume.addEventListener('click', () => setPaused(false));
      el.pauseVeil.addEventListener('click', (e) => { if (e.target === el.pauseVeil || e.target.closest('.pause-veil__inner')) setPaused(false); });
      el.btnReplay.addEventListener('click', replay);
      el.endReplay.addEventListener('click', replay);
      el.btnGlossary.addEventListener('click', openGlossary);
      el.btnCloseGlossary.addEventListener('click', () => closeGlossary());
      el.glossary.addEventListener('close', () => closeGlossary(true));
      el.glossary.addEventListener('click', (e) => { if (e.target === el.glossary) closeGlossary(); });
      el.btnSound.addEventListener('click', toggleSound);

      window.addEventListener('pointermove', (e) => {
        state.pointerActive = true;
        state.lastPointerMove = performance.now();
        state.pointerRawX = e.clientX; state.pointerRawY = e.clientY;
        state.pointerTargetX = (e.clientX / window.innerWidth - 0.5) * 2;
        state.pointerTargetY = (e.clientY / window.innerHeight - 0.5) * 2;
        activity();
      }, { passive: true });
      window.addEventListener('pointerdown', (e) => {
        state.pointerActive = true; state.lastPointerMove = performance.now();
        state.pointerRawX = e.clientX; state.pointerRawY = e.clientY;
        state.pointerTargetX = (e.clientX / window.innerWidth - 0.5) * 2;
        state.pointerTargetY = (e.clientY / window.innerHeight - 0.5) * 2;
        activity();
      }, { passive: true });
      document.addEventListener('pointerleave', () => { state.pointerActive = false; }, { passive: true });

      window.addEventListener('keydown', (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        activity();
        if (state.modalOpen) return;
        const key = e.key;
        const code = e.code;
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        const inField = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);
        if (code === 'Space' || key === ' ') {
          if (inField || (e.target && e.target.closest && e.target.closest('button, a, [role="button"]'))) return;
          e.preventDefault();
          togglePause();
          return;
        }
        const k = key.toLowerCase();
        if (k === 'p') { e.preventDefault(); togglePause(); }
        else if (k === 'r') { e.preventDefault(); replay(); }
        else if (k === 'g') { e.preventDefault(); openGlossary(); }
        else if (k === 'm') { e.preventDefault(); toggleSound(); }
        else if (key === 'Escape') { if (state.paused) setPaused(false); }
      });
    } else {
      // still frame: only sound + glossary remain interactive
      el.btnSound.addEventListener('click', toggleSound);
      el.btnGlossary.addEventListener('click', openGlossary);
      el.btnCloseGlossary.addEventListener('click', () => closeGlossary());
      el.glossary.addEventListener('close', () => closeGlossary(true));
      el.glossary.addEventListener('click', (e) => { if (e.target === el.glossary) closeGlossary(); });
    }
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onResize, { passive: true });
    document.addEventListener('visibilitychange', () => { state.lastTs = 0; });
    document.addEventListener('wheel', activity, { passive: true });
    document.addEventListener('touchstart', activity, { passive: true });
    document.addEventListener('touchmove', activity, { passive: true });
    if (reducedQuery.addEventListener) reducedQuery.addEventListener('change', (e) => { reduced = e.matches || params.get('motion') === '0'; html.classList.toggle('motion-reduced', reduced); });
  }

  function activity() {
    state.lastInteract = performance.now();
    if (el.hud.classList.contains('is-idle')) el.hud.classList.remove('is-idle');
  }

  function onResize() {
    mobile = window.innerWidth <= 860;
    state.lastTs = 0;
    updateGuides();
  }

  /* ------------------------------------------------------------------ boot */
  async function boot() {
    if (STILL) {
      html.classList.add('still');
      state.fixedP = state.currentP = state.targetP = URL_P == null ? 0 : URL_P;
    } else {
      state.currentP = state.targetP = URL_P == null ? readScrollP() : URL_P;
      state.fixedP = 0;
      if (URL_P != null) window.scrollTo(0, Math.round(URL_P * maxScroll()));
    }
    if (reduced) html.classList.add('motion-reduced');
    if (SCENE_OFF) el.scene.classList.add('is-off');
    state.lastInteract = performance.now();
    initLines();
    initArcTicks();
    initOrbitDots();
    bindEvents();
    makeGuides();
    syncSoundUI();
    requestAnimationFrame(loop);

    // fonts + giant overlay
    try { await Promise.race([document.fonts.ready, wait(1600)]); } catch (e) {}
    try {
      if (document.fonts && document.fonts.load) {
        await Promise.race([
          Promise.all([
            document.fonts.load('900 100px "KZSerifHeavy"', '煎人寿'),
            document.fonts.load('300 40px "Noto Serif SC"', '月寒日暖'),
            document.fonts.load('400 40px "Noto Serif SC"', '飞光飞光劝尔一杯酒'),
            document.fonts.load('900 40px "Noto Serif SC"', '食熊则肥'),
          ]).catch(() => {}),
          wait(1800),
        ]);
      }
    } catch (e) {}
    const M = window.KuzhouMega;
    if (M) {
      try {
        M.init('#mega-gl', { dom: '#mega', layoutDom: false, hideDom: true, fx: true, quality: QUALITY, paused: true, forceDom: params.get('dom') === '1' });
        await Promise.race([M.whenReady(), wait(6000)]);
      } catch (e) { console.warn('[type] mega init failed', e); }
    }
    state.megaReady = true;
    state.megaP = -1; state.megaFrozen = null;
    // one deterministic frame, then reveal
    state.lastTs = 0;
    renderFrame(performance.now(), 0, true);
    html.classList.add('is-ready');
    html.classList.remove('is-loading');
    state.booted = true;
    el.loader.classList.add('is-done');
    if (STILL) { el.loader.style.display = 'none'; }
    await nextFrame(); await nextFrame();
    el.loader.style.display = 'none';
    updateGuides();
    html.dataset.ready = '1';
    window.__ready = true;
  }

  // debug / QA API
  window.__type = {
    getState() {
      return {
        p: round(state.currentP, 4), act: actFor(state.currentP).act, paused: state.paused, still: STILL,
        endShown: state.endShown, glossaryOpen: state.modalOpen, soundOn: state.soundOn,
        mega: window.KuzhouMega ? window.KuzhouMega.state : null,
        ready: html.dataset.ready === '1', reduced, quality: QUALITY,
        layout: window.KuzhouMega && window.KuzhouMega.getLayout ? window.KuzhouMega.getLayout() : null,
      };
    },
    setProgress(p) {
      p = clamp(Number(p) || 0, 0, 1);
      if (STILL) { state.fixedP = state.currentP = state.targetP = p; renderFrame(performance.now(), 0, true); }
      else { window.scrollTo(0, Math.round(p * maxScroll())); state.targetP = p; }
      return p;
    },
    pause() { if (!STILL) setPaused(true); },
    resume() { if (!STILL) setPaused(false); },
    replay, toggleSound, openGlossary, closeGlossary,
    elements: el,
  };
  window.__kuzhouType = window.__type;
  window.__kuzhou = window.__type; // allows tools/shot.mjs & tools/audit.mjs to drive this prototype

  const _bootOnce = () => {
    if (state.booted || boot._started) return;
    boot._started = true;
    boot().catch((e) => {
      console.error('[type] boot failed', e);
      html.dataset.ready = '1'; window.__ready = true;
      el.loader.style.display = 'none'; html.classList.add('is-ready');
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _bootOnce, { once: true });
  else _bootOnce();
})();
