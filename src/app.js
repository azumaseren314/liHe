/* ==========================================================================
   苦昼短 · 李贺 — BITTER DAYLIGHT
   Interaction, timeline, WebGL compositor, accessibility, sound wiring.
   No dependencies. Everything is procedural and offline.
   ========================================================================== */
(() => {
  'use strict';

  const html = document.documentElement;
  const body = document.body;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    if (a === b) return x >= b ? 1 : 0;
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const params = new URLSearchParams(location.search);

  /* ------------------------------------------------------------------------
     configuration
     ------------------------------------------------------------------------ */
  const STILL = params.get('still') === '1';
  const URL_P = params.has('p') ? clamp(parseFloat(params.get('p')) || 0, 0, 1) : null;
  const STILL_TIME = 21.0;
  const IS_MOBILE = () => window.innerWidth <= 860;
  const HEADLESS = (() => {
    try {
      return !!(navigator.webdriver || /HeadlessChrome/i.test(navigator.userAgent || ''));
    } catch { return false; }
  })();
  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = reducedQuery.matches;

  const BOUNDS = [
    { id: 'prologue', act: 0, start: 0.00, end: 0.06, num: '序', name: '入昼', en: 'PROLOGUE' },
    { id: 'act1', act: 1, start: 0.06, end: 0.26, num: 'I', name: '飞光', en: 'FLYING LIGHT' },
    { id: 'act2', act: 2, start: 0.26, end: 0.47, num: 'II', name: '天地', en: 'HEAVEN AND EARTH' },
    { id: 'act3', act: 3, start: 0.47, end: 0.79, num: 'III', name: '煎人寿', en: 'FRYING A LIFE' },
    { id: 'act4', act: 4, start: 0.79, end: 0.95, num: 'IV', name: '命运', en: 'FATE' },
    { id: 'coda', act: 5, start: 0.95, end: 1.0001, num: '终', name: '昼尽', en: 'DAYLIGHT’S END' },
  ];
  const END_CARD_P = 0.955;        // live: card timer starts once progress passes this
  const END_CARD_STILL = 0.982;    // deterministic frames / deep links: pure black before this
  const END_HIDE_P = 0.94;

  /* dissolve / reveal schedules, all in global scroll progress p (0..1).
     Windows are tuned so every line is fully legible before it leaves, and so
     Act II's "青天高" and "黄地厚" never share the screen. */
  const LINE_DEFS = {
    oneFar:     { in: 0.070, stagger: 0.028, dur: 0.050, out: [0.200, 0.230] },
    oneNear:    { in: 0.098, stagger: 0.034, dur: 0.055, out: [0.240, 0.266] },
    oneArc:     { in: 0.146, stagger: 0.010, dur: 0.030, out: [0.230, 0.252] },
    twoUnknown: { in: 0.264, stagger: 0.010, dur: 0.036, out: [0.448, 0.462] },
    twoSky:     { in: 0.296, stagger: 0.010, dur: 0.034, out: [0.366, 0.382] },
    twoEarth:   { in: 0.380, stagger: 0.008, dur: 0.032, out: [0.450, 0.466] },
    threeSee:   { in: 0.474, stagger: 0.012, dur: 0.036, out: [0.600, 0.612] },
    threeCold:  { in: 0.497, stagger: 0.014, dur: 0.040, out: [0.635, 0.665] },
    threeWarm:  { in: 0.528, stagger: 0.014, dur: 0.036, out: [0.580, 0.600] },
    fourHeavy:  { in: 0.790, stagger: 0.006, dur: 0.026, out: [0.856, 0.880] },
    fourThin:   { in: 0.800, stagger: 0.005, dur: 0.022, out: [0.858, 0.882] },
    fourQ1:     { in: 0.880, stagger: 0.003, dur: 0.016, out: [0.934, 0.946] },
    fourQ2:     { in: 0.898, stagger: 0.0025, dur: 0.014, out: [0.936, 0.948] },
  };
  const LINE_IDS = Object.keys(LINE_DEFS);

  const MEGA = {
    start: [0.600, 0.628, 0.655],
    igniteDur: 0.026,
    burnStart: [0.715, 0.730, 0.745],
    burnDur: 0.020,
    fadeStart: [0.726, 0.740, 0.768],
    fadeEnd: [0.746, 0.760, 0.786],
  };
  const LAI = {
    appear: [0.553, 0.568],
    move: [0.555, 0.600],
    out: [0.598, 0.610],
    desk: { x0: 0.74, y0: 0.44, x1: 0.61, y1: 0.445 },
    mob: { x0: 0.76, y0: 0.44, x1: 0.60, y1: 0.45 },
  };

  /* ------------------------------------------------------------------------
     play button — play the whole day slowly from WHERE YOU ARE.
     Pressing 播放 picks up at the current progress (no reset), walks through
     the remaining movements at the chosen speed, and stops on the end card
     (≈ 1 min 50 s at 1×; the old 2× pace is the new 1×). Playback never starts on its own. Pressing 停止,
     scrolling, touching, arrow keys, Home/End or clicking the stage hands
     control back; pause holds playback; 重历 returns to the beginning and
     stops. Speeds: 0.5 / 0.75 / 1 / 1.25 / 1.5 / 2 × (button, or [ and ]).
     ------------------------------------------------------------------------ */
  // v2.1 pacing: the old 2× is now 1× (the new "normal" pace), so every base
  // duration is halved: 4.5+18+23+35+23+7 = 110.5 s (≈ 1 min 50 s) at 1×.
  const AUTO_PROGRAM = [
    { from: 0.00, to: 0.06, dur: 4.5 },
    { from: 0.06, to: 0.26, dur: 18.0 },
    { from: 0.26, to: 0.47, dur: 23.0 },
    { from: 0.47, to: 0.79, dur: 35.0 },
    { from: 0.79, to: 0.95, dur: 23.0 },
    { from: 0.95, to: 1.00, dur: 7.0 },
  ];
  const AUTO = (() => {
    const segs = [];
    let t = 0;
    for (const step of AUTO_PROGRAM) {
      segs.push({ from: step.from, to: step.to, dur: step.dur, t0: t, t1: t + step.dur });
      t += step.dur;
    }
    return { segs, total: t };
  })();
  const AUTO_TOTAL = AUTO.total;
  const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

  function autoPAt(t) {
    if (!(t > 0)) return 0;
    for (const s of AUTO.segs) {
      if (t < s.t0) return s.from;
      if (t <= s.t1) return s.from + (s.to - s.from) * ((t - s.t0) / s.dur);
    }
    return 1;
  }
  function autoClockForP(p) {
    if (!(p > 0)) return 0;
    for (const s of AUTO.segs) {
      if (p <= s.to) {
        const f = clamp((p - s.from) / (s.to - s.from), 0, 1);
        return s.t0 + f * s.dur;
      }
    }
    return AUTO.segs[AUTO.segs.length - 1].t1;
  }
  const QUALITY_PRESETS = {
    high: { label: 'high', dprCap: 1.5, baseScale: 1.0, maxPixels: 2600000, q: 2 },
    med:  { label: 'med',  dprCap: 1.25, baseScale: 0.9, maxPixels: 1900000, q: 1 },
    low:  { label: 'low',  dprCap: 1.0, baseScale: 0.72, maxPixels: 1100000, q: 0 },
  };
  const requestedQuality = (params.get('q') || '').toLowerCase();
  let qualityName = QUALITY_PRESETS[requestedQuality]
    ? requestedQuality
    : (IS_MOBILE() && !STILL && !HEADLESS ? 'med' : 'high');
  let autoQuality = !requestedQuality && !STILL && !HEADLESS;
  let adaptiveScale = 1.0;
  let autoForced = false;

  /* ------------------------------------------------------------------------
     element cache
     ------------------------------------------------------------------------ */
  const el = {
    app: $('#app'),
    gl: $('#gl'),
    stage: $('#stage'),
    prologue: $('.prologue'),
    lai: $('#lai'),
    mega: $('#mega'),
    megaGl: $('#mega-gl'),
    megaCh: $$('.mega__ch'),
    reticle: $('#reticle'),
    reticleLabel: $('#reticleLabel'),
    actReadout: $('.act-readout'),
    actNum: $('#actNum'),
    actName: $('#actName'),
    actEn: $('#actEn'),
    hud: $('.hud'),
    controls: $('#controls'),
    btnSound: $('#btn-sound'),
    btnPause: $('#btn-pause'),
    btnAuto: $('#btn-autoplay'),
    btnSpeed: $('#btn-speed'),
    speedLabel: $('#speedLabel'),
    pauseLabel: $('#pauseLabel'),
    btnReplay: $('#btn-replay'),
    btnGlossary: $('#btn-glossary'),
    pauseVeil: $('#pauseVeil'),
    btnResume: $('#btn-resume'),
    scrollHint: $('#scrollHint'),
    wick: $('#wick'),
    endCard: $('#endCard'),
    endReplay: $('#end-replay'),
    glossary: $('#glossary'),
    glossarySheet: $('.glossary__sheet'),
    btnCloseGlossary: $('#btn-close-glossary'),
    glossaryMode: $('#glossary-mode'),
    toast: $('#toast'),
    liveStatus: $('#live-status'),
    curtain: $('#curtain'),
    skipLink: $('#skipLink'),
  };

  /* ------------------------------------------------------------------------
     state
     ------------------------------------------------------------------------ */
  let currentP = 0;
  let targetP = 0;
  let fixedP = 0;
  let time = 0;
  let lastTs = 0;
  let userPaused = false;
  let glossaryOpen = false;
  let replaying = false;
  let endShown = false;
  let endAccum = 0;
  let scrollLocked = false;
  let savedY = 0;
  let ready = false;
  let readyResolve;
  const readyPromise = new Promise((res) => { readyResolve = res; });
  let webglOk = false;
  let webglLost = false;
  let gl = null; // active GL context bundle
  let dirty = true;
  let replayTimer = 0;
  let toastTimer = 0;
  let reticleAlpha = 0;
  let reticleLastLabel = '';
  let wickDark = false;
  let hintHidden = false;
  let hintHideTimer = 0;
  let lastPStr = '';
  let currentAct = -1;
  let firstSoundToast = true;
  let soundOn = false;
  let audioEngine = window.KuzhouAudio || null;
  let audioReady = false;
  let mega = null;
  let megaReady = false;
  let ending = false;
  let prologueMode = null;
  let softwareGL = false;
  let lastInputAt = 0;
  let lastSoftwarePaint = 0;
  let stillRendered = false;
  let autoOn = false;
  let autoEnded = false;
  let autoClock = 0;
  let autoExpectedY = 0;
  let playbackSpeed = 1;
  let speedIndex = PLAYBACK_SPEEDS.indexOf(1);
  let glossaryOpener = null;
  let fps = 60;
  let fpsAccum = 0;
  let fpsFrames = 0;
  let lastAdapt = 0;
  let glRenderer = '';

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const pointerInfo = { x: 0, y: 0, active: false, lastMove: -1e9, type: 'mouse' };

  /* ------------------------------------------------------------------------
     small helpers
     ------------------------------------------------------------------------ */
  function isFrozen() { return userPaused || glossaryOpen || replaying; }
  function announce(text) {
    if (!el.liveStatus) return;
    el.liveStatus.textContent = '';
    window.setTimeout(() => { el.liveStatus.textContent = text; }, 30);
  }
  function showToast(text, ms = 2800) {
    if (!el.toast) return;
    el.toast.textContent = text;
    el.toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el.toast.classList.remove('is-visible'), ms);
  }
  function setAttrInert(node, on) {
    if (!node) return;
    if (on) node.setAttribute('inert', '');
    else node.removeAttribute('inert');
  }
  function maxScroll() {
    return Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  }
  function readScrollP() {
    return clamp(window.scrollY / maxScroll(), 0, 1);
  }
  function actFor(p) {
    for (let i = BOUNDS.length - 1; i >= 0; i--) {
      if (p >= BOUNDS[i].start) return BOUNDS[i];
    }
    return BOUNDS[0];
  }
  function currentPreset() {
    const base = QUALITY_PRESETS[qualityName] || QUALITY_PRESETS.high;
    if (!IS_MOBILE()) return base;
    return {
      label: base.label,
      dprCap: Math.min(base.dprCap, 1.25),
      baseScale: base.baseScale,
      maxPixels: Math.min(base.maxPixels, 1350000),
      q: base.q,
    };
  }

  /* ------------------------------------------------------------------------
     text splitting & timeline
     ------------------------------------------------------------------------ */
  const lineState = {};
  const lineLookup = {};

  function splitLine(lineEl) {
    const chars = [];
    let index = 0;
    const words = Array.from(lineEl.children).filter((c) => c.classList.contains('w'));
    words.forEach((word, wi) => {
      const text = word.textContent || '';
      word.textContent = '';
      Array.from(text).forEach((char, ci) => {
        const span = document.createElement('span');
        span.className = 'ch';
        span.textContent = char;
        span.style.setProperty('--i', String(index));
        word.appendChild(span);
        chars.push({ el: span, i: index, w: wi, wi: ci, punct: false, lastA: -1 });
        index += 1;
      });
    });
    const puncts = Array.from(lineEl.children).filter((c) => c.classList.contains('p'));
    puncts.forEach((punct) => {
      const text = punct.textContent || '';
      punct.textContent = '';
      Array.from(text).forEach((char, ci) => {
        const span = document.createElement('span');
        span.className = 'ch ch--p';
        span.textContent = char;
        span.style.setProperty('--i', String(index));
        punct.appendChild(span);
        chars.push({
          el: span, i: index, w: Math.max(0, words.length - 1), wi: 100 + ci,
          punct: true, lastA: -1,
        });
        index += 1;
      });
    });
    return chars;
  }

  function charStart(def, ch) {
    if (def.wordIn) {
      if (ch.punct) return def.punctIn != null ? def.punctIn : def.wordIn[def.wordIn.length - 1] + 0.025;
      const wi = Math.min(ch.w, def.wordIn.length - 1);
      return def.wordIn[wi] + ch.wi * (def.wordStagger != null ? def.wordStagger : 0.012);
    }
    return def.in + ch.i * (def.stagger != null ? def.stagger : 0.014);
  }

  function initLines() {
    LINE_IDS.forEach((id) => {
      const lineEl = document.querySelector(`[data-line="${id}"]`);
      if (!lineEl) return;
      lineState[id] = { el: lineEl, def: LINE_DEFS[id], chars: splitLine(lineEl) };
      lineLookup[id] = lineEl;
    });
  }

  function updateLine(id, p) {
    const st = lineState[id];
    if (!st) return;
    const def = st.def;
    for (let k = 0; k < st.chars.length; k++) {
      const ch = st.chars[k];
      const start = charStart(def, ch);
      const reveal = smoothstep(start, start + def.dur, p);
      const out = def.out ? 1 - smoothstep(def.out[0], def.out[1], p) : 1;
      const a = Math.round(reveal * out * 1000) / 1000;
      if (a !== ch.lastA) {
        ch.el.style.setProperty('--a', a.toFixed(3));
        ch.lastA = a;
      }
    }
  }

  function updateMega(p) {
    if (!el.mega || !el.megaCh.length) return;
    for (let i = 0; i < el.megaCh.length; i++) {
      const ch = el.megaCh[i];
      const reveal = smoothstep(MEGA.start[i], MEGA.start[i] + MEGA.igniteDur, p);
      const fade = 1 - smoothstep(MEGA.fadeStart[i], MEGA.fadeEnd[i], p);
      const a = Math.round(reveal * fade * 1000) / 1000;
      const burn = Math.round(smoothstep(MEGA.burnStart[i], MEGA.burnStart[i] + MEGA.burnDur, p) * 1000) / 1000;
      ch.style.setProperty('--ma', a.toFixed(3));
      ch.style.setProperty('--burn', burn.toFixed(3));
    }
  }

  function updateLai(p) {
    if (!el.lai) return;
    const u = smoothstep(LAI.move[0], LAI.move[1], p);
    const pos = IS_MOBILE() ? LAI.mob : LAI.desk;
    const x = lerp(pos.x0, pos.x1, u);
    const y = lerp(pos.y0, pos.y1, u) - 0.012 * Math.sin(u * Math.PI);
    const op = smoothstep(LAI.appear[0], LAI.appear[1], p) * (1 - smoothstep(LAI.out[0], LAI.out[1], p));
    el.lai.style.setProperty('--lx', (x * 100).toFixed(3) + '%');
    el.lai.style.setProperty('--ly', (y * 100).toFixed(3) + '%');
    el.lai.style.opacity = op.toFixed(3);
    el.lai.style.setProperty('--px', (pointer.x * 5 * (reducedMotion ? 0.4 : 1)).toFixed(2) + 'px');
    el.lai.style.setProperty('--py', (-pointer.y * 4 * (reducedMotion ? 0.4 : 1)).toFixed(2) + 'px');
  }

  /* line / element motion: CSS custom props --px/--py, flat typography moves gently with the lamp */
  function updateMotion(p) {
    if (!pointer) return;
    const s = reducedMotion ? 0.38 : 1;
    const mx = pointer.x * s;
    const my = -pointer.y * s; // CSS y: down positive
    const set = (node, x, y) => {
      if (!node) return;
      node.style.setProperty('--px', x.toFixed(2) + 'px');
      node.style.setProperty('--py', y.toFixed(2) + 'px');
    };
    // prologue
    if (el.prologue) {
      const fade = 1 - smoothstep(0.028, 0.062, p);
      el.prologue.style.opacity = fade.toFixed(3);
      set(el.prologue, mx * 9, my * 6 - smoothstep(0.028, 0.062, p) * 22);
    }
    set(lineLookup.oneFar, mx * 6, my * 4);
    set(lineLookup.oneNear, mx * 12, my * 8);
    set(lineLookup.oneArc, mx * 7, my * 5);
    set(lineLookup.twoUnknown, mx * 5, my * 3);
    const skyOut = smoothstep(0.330, 0.382, p);
    const earthSink = smoothstep(0.424, 0.466, p);
    set(lineLookup.twoSky, mx * 4, my * 2 - skyOut * 16);
    set(lineLookup.twoEarth, mx * 8, my * 5 + earthSink * 16);
    set(lineLookup.threeSee, mx * 4, my * 3);
    set(lineLookup.threeCold, mx * 6, my * 4);
    set(lineLookup.threeWarm, mx * 7, my * 4);
    const sink4 = smoothstep(0.790, 0.900, p);
    set(lineLookup.fourHeavy, mx * 6, my * 4 + sink4 * 14);
    set(lineLookup.fourThin, mx * 7, my * 4 - sink4 * 16);
    set(lineLookup.fourQ1, mx * 4, my * 3 - smoothstep(0.885, 0.956, p) * 6);
    set(lineLookup.fourQ2, mx * 4, my * 3 - smoothstep(0.905, 0.960, p) * 6);
    if (el.mega) {
      const sink = smoothstep(0.730, 0.790, p) * 10;
      set(el.mega, mx * 6, my * 4 + sink);
    }
  }

  function updateChrome(p) {
    const b = actFor(p);
    if (b.act !== currentAct) {
      currentAct = b.act;
      html.dataset.act = String(b.act);
      if (el.actNum && el.actName && el.actEn) {
        el.actNum.textContent = b.num;
        el.actName.textContent = b.name;
        el.actEn.textContent = b.en;
        el.actReadout.classList.remove('is-swap');
        void el.actReadout.offsetWidth;
        el.actReadout.classList.add('is-swap');
      }
    }
    if (el.wick) {
      el.wick.style.setProperty('--p', p.toFixed(4));
      let wickOp = 0.82;
      if (p >= 0.60 && p < 0.79) wickOp = 0.4;
      if (p >= END_CARD_P) wickOp = 0;
      el.wick.style.setProperty('--wick-op', wickOp.toFixed(2));
      const dark = p >= 0.945;
      if (dark !== wickDark) {
        wickDark = dark;
        el.wick.classList.toggle('is-dark', dark);
      }
    }
    const hideHint = p > 0.018;
    if (hideHint !== hintHidden) {
      hintHidden = hideHint;
      window.clearTimeout(hintHideTimer);
      if (hideHint) {
        el.scrollHint.classList.add('is-hidden');
        hintHideTimer = window.setTimeout(() => {
          if (hintHidden) el.scrollHint.style.visibility = 'hidden';
        }, 520);
      } else {
        el.scrollHint.style.visibility = '';
        el.scrollHint.classList.remove('is-hidden');
      }
    }
    const isEnding = p >= 0.95;
    if (isEnding !== ending) {
      ending = isEnding;
      html.classList.toggle('is-ending', ending);
    }
    const isPrologue = p < 0.058;
    if (isPrologue !== prologueMode) {
      prologueMode = isPrologue;
      html.classList.toggle('is-prologue', prologueMode);
    }
    const pStr = p.toFixed(3);
    if (pStr !== lastPStr) {
      lastPStr = pStr;
      html.dataset.progress = pStr;
    }
  }

  function updateReticle(p, now) {
    if (!el.reticle) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const active = pointerInfo.active || (now - pointerInfo.lastMove < 1800);
    const inAct = smoothstep(0.300, 0.335, p) * (1 - smoothstep(0.452, 0.468, p));
    const want = inAct * (active ? 1 : 0);
    reticleAlpha += (want - reticleAlpha) * 0.18;
    if (reticleAlpha < 0.01) {
      if (reticleAlpha !== 0) {
        el.reticle.style.opacity = '0';
        reticleAlpha = 0;
      }
      return;
    }
    const horizonY = H * 0.685;
    const eyeY = H * 0.635;
    const band = H * 0.045;
    let label = '天高';
    let low = false;
    if (Math.abs(pointerInfo.y - eyeY) <= band && Math.abs(pointerInfo.x - W * 0.5) <= W * 0.1) {
      label = '人寿';
    } else if (pointerInfo.y > horizonY) {
      label = '地厚';
      low = true;
    }
    if (label !== reticleLastLabel) {
      reticleLastLabel = label;
      if (el.reticleLabel) el.reticleLabel.textContent = label;
      el.reticle.classList.toggle('is-low', low);
    }
    el.reticle.style.opacity = reticleAlpha.toFixed(3);
    el.reticle.style.transform = `translate3d(${pointerInfo.x.toFixed(1)}px, ${pointerInfo.y.toFixed(1)}px, 0)`;
  }

  function updateScene(p, dt, now) {
    updateMotion(p);
    for (let i = 0; i < LINE_IDS.length; i++) updateLine(LINE_IDS[i], p);
    updateMega(p);
    updateLai(p);
    updateChrome(p);
    updateReticle(p, now == null ? performance.now() : now);
    if (mega) {
      try { mega.setProgress(p); } catch { /* overlay is optional */ }
    }
  }

  /* ------------------------------------------------------------------------
     WebGL renderer
     ------------------------------------------------------------------------ */
  const VERT_SRC = `#version 300 es
precision highp float;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

  function compileShader(g, type, src, label) {
    const sh = g.createShader(type);
    g.shaderSource(sh, src);
    g.compileShader(sh);
    if (!g.getShaderParameter(sh, g.COMPILE_STATUS)) {
      console.error(`[苦昼短] shader compile failed (${label}):`, g.getShaderInfoLog(sh));
      g.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function makeProgram(g, fragSrc, label) {
    const vs = compileShader(g, g.VERTEX_SHADER, VERT_SRC, label + ':vs');
    const fs = compileShader(g, g.FRAGMENT_SHADER, fragSrc, label + ':fs');
    if (!vs || !fs) return null;
    const program = g.createProgram();
    g.attachShader(program, vs);
    g.attachShader(program, fs);
    g.linkProgram(program);
    g.deleteShader(vs);
    g.deleteShader(fs);
    if (!g.getProgramParameter(program, g.LINK_STATUS)) {
      console.error(`[苦昼短] program link failed (${label}):`, g.getProgramInfoLog(program));
      g.deleteProgram(program);
      return null;
    }
    return { program, locs: new Map() };
  }

  function initGL() {
    if (!window.WebGL2RenderingContext || !window.KZ_SHADERS) return false;
    let g;
    try {
      g = el.gl.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
      });
    } catch { g = null; }
    if (!g) return false;

    const art = (window.KZ_SHADERS_ART && typeof window.KZ_SHADERS_ART === 'object') ? window.KZ_SHADERS_ART : {};
    const sources = {
      cosmos: KZ_SHADERS.cosmos,
      solar: art.solar || KZ_SHADERS.solar,
      fate: art.fate || KZ_SHADERS.fate,
      post: KZ_SHADERS.post,
    };
    const programs = {};
    for (const name of Object.keys(sources)) {
      const p = makeProgram(g, sources[name], name);
      if (!p) return false;
      programs[name] = p;
    }

    const vao = g.createVertexArray();
    const fbo = g.createFramebuffer();
    const tex = g.createTexture();

    g.bindTexture(g.TEXTURE_2D, tex);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);

    g.disable(g.DEPTH_TEST);
    g.disable(g.CULL_FACE);
    g.disable(g.BLEND);
    g.disable(g.SCISSOR_TEST);
    g.bindVertexArray(vao);

    let renderer = '';
    try {
      const ext = g.getExtension('WEBGL_debug_renderer_info');
      renderer = ext ? String(g.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(g.getParameter(g.RENDERER));
    } catch { renderer = ''; }
    glRenderer = renderer;
    softwareGL = /swiftshader|llvmpipe|software/i.test(renderer);

    gl = { g, programs, fbo, tex, vao, w: 0, h: 0, renderer };
    if (!resizeGL()) return false;
    return true;
  }

  function getUniform(prog, name) {
    if (!prog.locs.has(name)) prog.locs.set(name, gl.g.getUniformLocation(prog.program, name));
    return prog.locs.get(name);
  }
  function u1f(prog, name, v) { const loc = getUniform(prog, name); if (loc !== null) gl.g.uniform1f(loc, v); }
  function u2f(prog, name, x, y) { const loc = getUniform(prog, name); if (loc !== null) gl.g.uniform2f(loc, x, y); }
  function u1i(prog, name, v) { const loc = getUniform(prog, name); if (loc !== null) gl.g.uniform1i(loc, v); }

  function computeCanvasSize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const preset = currentPreset();
    const dpr = Math.min(window.devicePixelRatio || 1, preset.dprCap);
    const rawPixels = Math.max(1, w * h * dpr * dpr);
    const budget = Math.min(1, Math.sqrt(preset.maxPixels / rawPixels));
    const scale = preset.baseScale * adaptiveScale * budget;
    return {
      w: Math.max(240, Math.round(w * dpr * scale)),
      h: Math.max(160, Math.round(h * dpr * scale)),
    };
  }

  function resizeGL() {
    if (!gl) return false;
    const { g } = gl;
    const size = computeCanvasSize();
    if (el.gl.width !== size.w || el.gl.height !== size.h) {
      el.gl.width = size.w;
      el.gl.height = size.h;
    }
    const w = el.gl.width;
    const h = el.gl.height;
    g.bindTexture(g.TEXTURE_2D, gl.tex);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null);
    g.bindFramebuffer(g.FRAMEBUFFER, gl.fbo);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, gl.tex, 0);
    const status = g.checkFramebufferStatus(g.FRAMEBUFFER);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    if (status !== g.FRAMEBUFFER_COMPLETE) {
      console.error('[苦昼短] framebuffer incomplete:', status);
      return false;
    }
    gl.w = w;
    gl.h = h;
    dirty = true;
    return true;
  }

  function drawScene(name, weight, pValue, uTime, uPointer, uMotion, uQuality) {
    const { g } = gl;
    const prog = gl.programs[name];
    if (!prog) return;
    g.useProgram(prog.program);
    u2f(prog, 'uRes', gl.w, gl.h);
    u1f(prog, 'uTime', uTime);
    u1f(prog, 'uP', pValue);
    u2f(prog, 'uPointer', uPointer.x, uPointer.y);
    u1f(prog, 'uMotion', uMotion);
    u1f(prog, 'uWeight', weight);
    u1f(prog, 'uQuality', uQuality);
    g.drawArrays(g.TRIANGLES, 0, 3);
  }

  function renderNow() {
    if (!gl || webglLost || !webglOk) return;
    const { g } = gl;
    const p = currentP;
    const timeValue = STILL ? STILL_TIME : time;
    const motion = reducedMotion ? 0.38 : 1.0;
    const qualityU = currentPreset().q;

    // scene weights
    const s1 = smoothstep(0.450, 0.492, p);
    const s2 = smoothstep(0.772, 0.800, p);
    const wCosmos = 1 - s1;
    const wSolar = s1 * (1 - s2);
    const wFate = s2;
    // brief breath of black at the Act II → III seam: no double exposure of lantern, moon and ghost text
    const dip = smoothstep(0.452, 0.460, p) * (1 - smoothstep(0.463, 0.474, p));
    const master = (1 - smoothstep(0.936, 0.951, p)) * (1 - 0.95 * dip);

    g.bindFramebuffer(g.FRAMEBUFFER, gl.fbo);
    g.viewport(0, 0, gl.w, gl.h);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    g.enable(g.BLEND);
    g.blendEquation(g.FUNC_ADD);
    g.blendFunc(g.ONE, g.ONE);
    g.bindVertexArray(gl.vao);

    if (wCosmos > 0.0015) {
      drawScene('cosmos', wCosmos, p, timeValue, pointer, motion, qualityU);
    }
    if (wSolar > 0.0015) {
      drawScene('solar', wSolar, clamp((p - 0.470) / 0.320, 0, 1), timeValue, pointer, motion, qualityU);
    }
    if (wFate > 0.0015) {
      drawScene('fate', wFate, clamp((p - 0.790) / 0.160, 0, 1), timeValue, pointer, motion, qualityU);
    }

    g.disable(g.BLEND);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, gl.w, gl.h);
    const post = gl.programs.post;
    g.useProgram(post.program);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, gl.tex);
    u1i(post, 'uTex', 0);
    u2f(post, 'uRes', gl.w, gl.h);
    u1f(post, 'uTime', timeValue);
    u1f(post, 'uMotion', motion);
    u1f(post, 'uMaster', master);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.bindVertexArray(null);
  }

  /* ------------------------------------------------------------------------
     WebGL state / fallback
     ------------------------------------------------------------------------ */
  function setWebGLState(ok) {
    webglOk = ok;
    html.dataset.webgl = ok ? 'ok' : 'fallback';
    html.classList.toggle('no-webgl', !ok);
    if (el.glossaryMode) el.glossaryMode.hidden = ok;
    document.body.classList.toggle('has-webgl', ok);
  }

  function bindContextEvents() {
    el.gl.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      webglLost = true;
      gl = null;
      setWebGLState(false);
      showToast('图形上下文暂失 · 已退回文字光影版', 3200);
      updateScene(currentP, 0, performance.now());
      dirty = true;
    }, false);
    el.gl.addEventListener('webglcontextrestored', () => {
      webglLost = false;
      const ok = initGL();
      if (ok) {
        setWebGLState(true);
        resizeGL();
        updateScene(currentP, 0, performance.now());
        renderNow();
        dirty = false;
      }
    }, false);
  }

  /* ------------------------------------------------------------------------
     end card / pause / freeze / glossary
     ------------------------------------------------------------------------ */
  function syncBackgroundInert() {
    const modal = glossaryOpen;
    const pauseVis = userPaused && !glossaryOpen && !replaying;
    setAttrInert(el.hud, modal);
    setAttrInert(el.stage, modal);
    setAttrInert(el.wick, modal);
    setAttrInert(el.scrollHint, modal);
    setAttrInert(el.endCard, modal || !endShown);
    setAttrInert(el.pauseVeil, modal || !pauseVis);
  }

  function updatePauseUI() {
    const vis = userPaused && !glossaryOpen && !replaying;
    if (el.pauseVeil) {
      el.pauseVeil.classList.toggle('is-visible', vis);
      el.pauseVeil.setAttribute('aria-hidden', vis ? 'false' : 'true');
    }
    html.classList.toggle('is-paused', userPaused);
    html.dataset.paused = userPaused ? 'true' : 'false';
    if (el.btnPause) {
      el.btnPause.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
      el.btnPause.setAttribute('aria-label', userPaused ? '继续体验' : '暂停体验');
      el.btnPause.setAttribute('title', userPaused ? '继续（空格）' : '暂停（空格）');
    }
    if (el.pauseLabel) el.pauseLabel.textContent = userPaused ? '继续' : '暂停';
    syncBackgroundInert();
  }

  function updateFreeze() {
    const now = isFrozen();
    if (now && !scrollLocked) {
      savedY = window.scrollY;
      scrollLocked = true;
      html.classList.add('is-frozen');
    } else if (!now && scrollLocked) {
      scrollLocked = false;
      html.classList.remove('is-frozen');
      if (!STILL) {
        window.scrollTo(0, savedY);
        targetP = readScrollP();
      }
    }
    dirty = true;
    if (mega) {
      try { mega.setPaused(now || STILL); } catch { /* overlay is optional */ }
    }
    if (audioEngine) {
      try { audioEngine.setPaused(now); } catch { /* silent */ }
    }
  }

  function setEndCard(show, immediate) {
    endShown = !!show;
    if (!el.endCard) return;
    el.endCard.classList.toggle('is-visible', endShown);
    el.endCard.setAttribute('aria-hidden', endShown ? 'false' : 'true');
    syncBackgroundInert();
  }

  function updateEndCard(p, dt, canTick) {
    if (STILL) {
      const show = p >= END_CARD_STILL;
      if (show !== endShown) setEndCard(show, true);
      return;
    }
    if (p < END_HIDE_P) {
      endAccum = 0;
      if (endShown) setEndCard(false);
      return;
    }
    if (p >= END_CARD_P) {
      if (!endShown) {
        if (canTick) endAccum += dt;
        if (endAccum >= 1.2) setEndCard(true);
      }
    } else if (!endShown) {
      endAccum = 0;
    }
  }

  function pause() {
    if (replaying || glossaryOpen || userPaused) return false;
    userPaused = true;
    updatePauseUI();
    updateFreeze();
    announce('已暂停，时间停驻');
    // Move focus to the visible 「轻触继续」 control so Enter/Space can resume immediately.
    requestAnimationFrame(() => {
      if (userPaused && !glossaryOpen && el.btnResume && !el.pauseVeil.hasAttribute('inert')) {
        try { el.btnResume.focus({ preventScroll: true }); } catch { /* silent */ }
      }
    });
    return true;
  }
  function resume() {
    if (!userPaused) return false;
    userPaused = false;
    updatePauseUI();
    updateFreeze();
    announce('继续');
    // Return focus to the pause toggle so keyboard users can pause again with Space/Enter.
    requestAnimationFrame(() => {
      if (!userPaused && !glossaryOpen && !replaying && el.btnPause && !el.hud.hasAttribute('inert')) {
        const ae = document.activeElement;
        if (!ae || ae === document.body || (el.pauseVeil && el.pauseVeil.contains(ae))) {
          try { el.btnPause.focus({ preventScroll: true }); } catch { /* silent */ }
        }
      }
    });
    return true;
  }
  function togglePause() {
    if (replaying) return false;
    if (glossaryOpen) { closeGlossary(); return false; }
    return userPaused ? resume() : pause();
  }

  /* ------------------------------------------------------------------------
     playback + speed controls
     ------------------------------------------------------------------------ */
  function formatSpeed(v) { return String(v) + '×'; }

  function updateSpeedUI() {
    if (el.speedLabel) el.speedLabel.textContent = formatSpeed(playbackSpeed);
    if (el.btnSpeed) {
      el.btnSpeed.setAttribute('aria-label', '播放速度：' + playbackSpeed + ' 倍（点击切换）');
      el.btnSpeed.setAttribute('title', '播放速度 ' + formatSpeed(playbackSpeed) + '（点击切换；[ 减速 / ] 加速）');
      el.btnSpeed.classList.toggle('is-fast', playbackSpeed > 1);
      el.btnSpeed.classList.toggle('is-slow', playbackSpeed < 1);
    }
    html.dataset.speed = String(playbackSpeed);
  }

  function setPlaybackSpeed(v, opts = {}) {
    const n = Number(v);
    if (!isFinite(n)) return playbackSpeed;
    let best = 0;
    let bd = 1e9;
    PLAYBACK_SPEEDS.forEach((s, i) => {
      const d = Math.abs(s - n);
      if (d < bd) { bd = d; best = i; }
    });
    const prev = playbackSpeed;
    speedIndex = best;
    playbackSpeed = PLAYBACK_SPEEDS[best];
    updateSpeedUI();
    if (playbackSpeed !== prev && !opts.silent) {
      showToast('播放速度 ' + formatSpeed(playbackSpeed), 1300);
      announce('播放速度 ' + playbackSpeed + ' 倍');
    }
    return playbackSpeed;
  }

  function cycleSpeed(dir = 1) {
    const n = PLAYBACK_SPEEDS.length;
    speedIndex = (speedIndex + (dir < 0 ? -1 : 1) + n) % n;
    return setPlaybackSpeed(PLAYBACK_SPEEDS[speedIndex]);
  }

  function updateAutoUI() {
    if (el.btnAuto) {
      el.btnAuto.setAttribute('aria-pressed', autoOn ? 'true' : 'false');
      el.btnAuto.setAttribute('aria-label', autoOn ? '停止播放' : '从当前位置播放');
      el.btnAuto.setAttribute('title', autoOn ? '停止播放（A）' : '从当前位置播放（A）');
      el.btnAuto.classList.toggle('is-on', autoOn);
      const lab = $('#playLabel');
      if (lab) lab.textContent = autoOn ? '停止' : '播放';
    }
    html.classList.toggle('is-auto', autoOn);
    html.dataset.auto = autoOn ? 'on' : 'off';
  }

  function stopAuto(reason = 'manual', opts = {}) {
    if (!autoOn) return false;
    autoOn = false;
    autoClock = 0;
    autoEnded = reason === 'end';
    updateAutoUI();
    if (!opts.silent) {
      if (reason === 'manual') {
        showToast('已由你接管 · 播放已停', 2200);
        announce('已由你接管，播放停止');
      } else if (reason === 'end') {
        announce('播放结束');
      } else if (reason === 'reduced') {
        showToast('已按“减少动态”偏好停止播放', 2400);
        announce('已停止播放');
      } else {
        showToast('播放已停', 1400);
        announce('播放已停');
      }
    }
    return true;
  }

  // Pick up at the current progress and play the rest of the day — never resets.
  function startPlayback(opts = {}) {
    if (STILL || replaying || glossaryOpen) return false;
    if (currentP >= 0.999) {
      if (!opts.silent) {
        showToast('已是终章 · 按 R 重历后再播放', 2000);
        announce('已是终章');
      }
      return false;
    }
    if (userPaused) {
      userPaused = false;
      updatePauseUI();
      updateFreeze();
    }
    autoEnded = false;
    autoOn = true;
    autoClock = autoClockForP(currentP);
    autoExpectedY = Math.round(currentP * maxScroll());
    updateAutoUI();
    if (!opts.silent) {
      const remain = Math.max(1, Math.ceil((AUTO_TOTAL - autoClock) / playbackSpeed));
      showToast('从当前位置播放 · ' + formatSpeed(playbackSpeed) + ' · 约 ' + Math.floor(remain / 60) + ' 分 ' + String(remain % 60).padStart(2, '0') + ' 秒', 2800);
      announce('从当前位置继续播放，速度 ' + playbackSpeed + ' 倍，约 ' + Math.floor(remain / 60) + ' 分 ' + (remain % 60) + ' 秒');
    }
    return true;
  }

  function togglePlayback() {
    if (replaying) return false;
    if (autoOn) return stopAuto('button');
    return startPlayback();
  }

  function lockBackgroundInert(modal) {
    setAttrInert(el.hud, modal);
    setAttrInert(el.stage, modal);
    setAttrInert(el.wick, modal);
    setAttrInert(el.scrollHint, modal);
    setAttrInert(el.endCard, modal || !endShown);
    setAttrInert(el.pauseVeil, modal || !(userPaused && !replaying));
  }

  function openGlossary() {
    if (glossaryOpen || replaying) return false;
    glossaryOpener = document.activeElement && document.activeElement !== document.body
      ? document.activeElement : el.btnGlossary;
    glossaryOpen = true;
    html.dataset.glossary = 'open';
    if (el.btnGlossary) el.btnGlossary.setAttribute('aria-expanded', 'true');
    el.glossary.classList.add('is-open');
    el.glossary.setAttribute('aria-hidden', 'false');
    el.glossary.removeAttribute('inert');
    updatePauseUI();
    updateFreeze();
    lockBackgroundInert(true);
    if (audioEngine) { try { audioEngine.setPaused(true); } catch { /* silent */ } }
    announce('释文与作品说明已打开');
    requestAnimationFrame(() => {
      if (glossaryOpen && el.btnCloseGlossary) el.btnCloseGlossary.focus({ preventScroll: true });
    });
    return true;
  }

  function closeGlossary(opts = {}) {
    if (!glossaryOpen) return false;
    glossaryOpen = false;
    html.dataset.glossary = 'closed';
    if (el.btnGlossary) el.btnGlossary.setAttribute('aria-expanded', 'false');
    el.glossary.classList.remove('is-open');
    el.glossary.setAttribute('aria-hidden', 'true');
    el.glossary.setAttribute('inert', '');
    updatePauseUI();
    updateFreeze();
    lockBackgroundInert(false);
    if (opts.restoreFocus !== false) {
      const op = glossaryOpener;
      glossaryOpener = null;
      if (op && document.contains(op) && op.focus && !op.hasAttribute('inert')) {
        try { op.focus({ preventScroll: true }); } catch { /* silent */ }
      } else if (el.btnGlossary) {
        try { el.btnGlossary.focus({ preventScroll: true }); } catch { /* silent */ }
      }
    }
    announce('已合上释文');
    if (!opts.silent && !userPaused) announce('回到此昼');
    return true;
  }

  /* ------------------------------------------------------------------------
     replay
     ------------------------------------------------------------------------ */
  function replay() {
    if (replaying) return;
    if (glossaryOpen) closeGlossary({ restoreFocus: false, silent: true });
    // 重历 / R / 终章「再斟一杯」 return to a still, manual beginning and stop playback.
    autoOn = false;
    autoClock = 0;
    autoEnded = false;
    updateAutoUI();
    replaying = true;
    userPaused = false;
    endAccum = 0;
    html.classList.add('is-replaying');
    html.classList.remove('is-ready');
    updatePauseUI();
    updateFreeze();
    if (audioEngine) {
      try { audioEngine.reset(); audioEngine.setPaused(true); } catch { /* silent */ }
    }
    window.clearTimeout(replayTimer);
    const delay = reducedMotion ? 90 : 360;
    replayTimer = window.setTimeout(() => {
      currentP = 0;
      targetP = 0;
      if (STILL) fixedP = 0;
      time = 0;
      endAccum = 0;
      autoOn = false;
      autoEnded = false;
      autoClock = 0;
      autoExpectedY = 0;
      updateAutoUI();
      if (endShown) setEndCard(false);
      savedY = 0;
      window.scrollTo(0, 0);
      updateScene(0, 0, performance.now());
      renderNow();
      void el.prologue.offsetWidth;
      html.classList.add('is-ready');
      html.classList.remove('is-replaying');
      replaying = false;
      updateFreeze();
      updatePauseUI();
      if (audioEngine) {
        try { audioEngine.reset(); audioEngine.setProgress(0); audioEngine.setPaused(isFrozen()); } catch { /* silent */ }
      }
      if (!STILL) targetP = readScrollP();
      dirty = true;
      const ae = document.activeElement;
      if (ae && (ae === el.endReplay || (el.endCard && el.endCard.contains(ae)))) {
        try { el.btnReplay.focus({ preventScroll: true }); } catch { /* silent */ }
      }
      announce('已重历此昼');
    }, delay);
  }

  /* ------------------------------------------------------------------------
     sound wiring
     ------------------------------------------------------------------------ */
  function updateSoundUI() {
    if (!el.btnSound) return;
    html.dataset.sound = soundOn ? 'on' : 'off';
    el.btnSound.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    el.btnSound.setAttribute('aria-label', soundOn ? '关闭声音' : '开启声音');
    el.btnSound.setAttribute('title', soundOn ? '关闭声音（M）' : '开启声音（M）');
    el.btnSound.classList.toggle('is-on', soundOn);
  }

  function bindAudio() {
    if (!audioEngine) { updateSoundUI(); return; }
    try {
      if (audioEngine.onStateChange) {
        audioEngine.onStateChange((s) => {
          if (!s) return;
          soundOn = !!s.enabled;
          updateSoundUI();
        });
      }
    } catch { /* silent */ }
    try {
      const p = audioEngine.init ? audioEngine.init() : Promise.resolve(true);
      Promise.resolve(p).then(() => {
        audioReady = true;
        try {
          const s = audioEngine.getState ? audioEngine.getState() : null;
          if (s) soundOn = !!s.enabled;
          audioEngine.setProgress(currentP);
          audioEngine.setPaused(isFrozen());
        } catch { /* silent */ }
        updateSoundUI();
      }).catch(() => { audioReady = false; });
    } catch { audioReady = false; }
    updateSoundUI();
  }

  function toggleSound(force) {
    if (!audioEngine) {
      showToast('当前环境不支持实时声景');
      return Promise.resolve(false);
    }
    let result;
    try {
      if (typeof force === 'boolean' && audioEngine.setEnabled) result = audioEngine.setEnabled(force);
      else result = audioEngine.toggle();
    } catch (err) {
      showToast('声景未能开启');
      return Promise.resolve(false);
    }
    // NOTE: engine call above is synchronous inside the user gesture (iOS unlock).
    return Promise.resolve(result).then((on) => {
      soundOn = !!on;
      try { audioEngine.setPaused(isFrozen()); } catch { /* silent */ }
      updateSoundUI();
      if (soundOn) {
        showToast(firstSoundToast ? '声音已入 · 建议佩戴耳机' : '声音已入');
        firstSoundToast = false;
      } else {
        showToast('声音已静');
      }
      return soundOn;
    }).catch(() => {
      showToast('声景未能开启');
      return false;
    });
  }

  /* ------------------------------------------------------------------------
     pointer / reticle / lamp
     ------------------------------------------------------------------------ */
  function setPointerVisual(clientX, clientY) {
    const W = Math.max(1, window.innerWidth);
    const H = Math.max(1, window.innerHeight);
    pointerInfo.x = clientX;
    pointerInfo.y = clientY;
    html.style.setProperty('--gx', ((clientX / W) * 100).toFixed(2) + '%');
    html.style.setProperty('--gy', ((clientY / H) * 100).toFixed(2) + '%');
    pointer.tx = clamp((clientX / W - 0.5) * 2, -1, 1);
    pointer.ty = -clamp((clientY / H - 0.5) * 2, -1, 1);
  }

  function onPointerMove(e) {
    pointerInfo.active = true;
    pointerInfo.lastMove = performance.now();
    noteInput();
    if (e.pointerType) pointerInfo.type = e.pointerType;
    setPointerVisual(e.clientX, e.clientY);
  }
  function onPointerDown(e) {
    pointerInfo.active = true;
    pointerInfo.lastMove = performance.now();
    noteInput();
    if (autoOn && !isFrozen()) {
      const t = e.target;
      const keep = t && t.closest && t.closest('.controls, .pause-veil, .glossary, .end-card');
      // a click on the stage (or scrollbar) is a takeover; buttons keep their own meaning
      if (!keep) stopAuto('manual');
    }
    if (e.pointerType) pointerInfo.type = e.pointerType;
    setPointerVisual(e.clientX, e.clientY);
  }
  function onPointerUp(e) {
    if (e.pointerType && e.pointerType !== 'mouse') {
      pointerInfo.active = false;
      pointerInfo.lastMove = performance.now();
    }
  }
  function onPointerLeave() {
    pointerInfo.active = false;
    pointerInfo.lastMove = -1e9;
  }
  function onTouch(e) {
    const t = e.touches && e.touches[0];
    if (!t) return;
    pointerInfo.active = true;
    pointerInfo.lastMove = performance.now();
    pointerInfo.type = 'touch';
    noteInput();
    setPointerVisual(t.clientX, t.clientY);
  }
  function onTouchEnd() {
    pointerInfo.active = false;
    pointerInfo.lastMove = performance.now();
  }

  /* ------------------------------------------------------------------------
     events
     ------------------------------------------------------------------------ */
  function noteInput() {
    lastInputAt = performance.now();
    if (STILL) dirty = true;
  }

  function onScroll() {
    if (isFrozen() || STILL) return;
    // While the film is playing, auto-play owns the scroll position; manual
    // wheel / touch / keys / stage clicks stop auto-play before they scroll.
    if (autoOn) return;
    noteInput();
    targetP = readScrollP();
  }

  function bindEvents() {
    window.addEventListener('scroll', onScroll, { passive: true });

    // controls
    el.btnSound.addEventListener('click', () => { toggleSound(); });
    el.btnPause.addEventListener('click', () => { togglePause(); });
    if (el.btnAuto) el.btnAuto.addEventListener('click', () => { togglePlayback(); });
    if (el.btnSpeed) el.btnSpeed.addEventListener('click', () => { cycleSpeed(1); });
    el.btnReplay.addEventListener('click', () => { replay(); });
    // (playback toggle is bound with the other controls above)
    el.btnGlossary.addEventListener('click', () => { openGlossary(); });
    el.btnResume.addEventListener('click', (e) => { e.stopPropagation(); resume(); });
    el.pauseVeil.addEventListener('click', () => { resume(); });
    el.endReplay.addEventListener('click', () => { replay(); });
    el.btnCloseGlossary.addEventListener('click', () => { closeGlossary(); });
    el.glossary.addEventListener('click', (e) => {
      if (e.target && e.target.matches && e.target.matches('[data-close-glossary]')) closeGlossary();
    });
    el.skipLink.addEventListener('click', (e) => { e.preventDefault(); openGlossary(); });

    // pointer
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave, { passive: true });
    window.addEventListener('blur', () => { pointerInfo.active = false; });
    window.addEventListener('touchstart', onTouch, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });

    // prevent background scroll while frozen; a wheel / swipe also takes over from auto-play
    window.addEventListener('wheel', (e) => {
      if (!isFrozen() && autoOn) stopAuto('manual');
      if (!isFrozen()) return;
      const inSheet = glossaryOpen && e.target && e.target.closest && e.target.closest('.glossary__sheet');
      if (!inSheet) e.preventDefault();
    }, { passive: false });
    window.addEventListener('touchmove', (e) => {
      if (!isFrozen() && autoOn) stopAuto('manual');
      if (!isFrozen()) return;
      const inSheet = glossaryOpen && e.target && e.target.closest && e.target.closest('.glossary__sheet');
      if (!inSheet) e.preventDefault();
    }, { passive: false });

    // keyboard
    document.addEventListener('keydown', onKeyDown, false);

    // resize / orientation
    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(onResize, 90);
    }, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(onResize, 140);
      }, { passive: true });
    }

    // reduced motion
    if (reducedQuery.addEventListener) {
      reducedQuery.addEventListener('change', (e) => {
        reducedMotion = e.matches;
        if (reducedMotion) {
          pointer.x *= 0.5;
          if (autoOn) stopAuto('reduced');
        }
        dirty = true;
      });
    }

    document.addEventListener('visibilitychange', () => {
      lastTs = performance.now();
    }, false);
  }

  function isInteractiveTarget(target) {
    if (!target || !target.closest) return false;
    return !!target.closest('button, a, input, textarea, select, [contenteditable="true"], [role="button"], [role="link"]');
  }

  function trapGlossaryFocus(e) {
    const focusables = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', el.glossary)
      .filter((n) => !n.disabled && n.getAttribute('aria-hidden') !== 'true' && n.offsetParent !== null);
    if (!focusables.length) { e.preventDefault(); return; }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !el.glossary.contains(active)) { e.preventDefault(); last.focus(); }
    } else if (active === last || !el.glossary.contains(active)) {
      e.preventDefault(); first.focus();
    }
  }

  function onKeyDown(e) {
    noteInput();
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key;
    const lower = key.length === 1 ? key.toLowerCase() : key;
    const target = e.target;
    const interactive = isInteractiveTarget(target);

    if (glossaryOpen) {
      if (key === 'Escape' || lower === 'g') {
        e.preventDefault();
        closeGlossary();
        return;
      }
      if (key === 'Tab') { trapGlossaryFocus(e); return; }
      return;
    }
    if (replaying) return;

    const inSheet = false; // no sheet when modal is closed
    if (key === 'Escape') {
      if (userPaused) { e.preventDefault(); resume(); }
      return;
    }
    if (lower === 'a') {
      e.preventDefault();
      togglePlayback();
      return;
    }
    if (key === '[' || key === ']') {
      e.preventDefault();
      cycleSpeed(key === ']' ? 1 : -1);
      return;
    }
    if (lower === 'p' || (key === ' ' && !interactive)) {
      e.preventDefault();
      togglePause();
      return;
    }
    if (lower === 'r') {
      e.preventDefault();
      replay();
      return;
    }
    if (lower === 'g') {
      e.preventDefault();
      openGlossary();
      return;
    }
    if (lower === 'm') {
      e.preventDefault();
      toggleSound();
      return;
    }
    // Home / End: explicit narrative jump (browser native Home/End is inconsistent
    // when focus has just moved off a control or the HUD has changed state).
    if (key === 'Home' || key === 'End') {
      e.preventDefault();
      if (!isFrozen()) {
        noteInput();
        setProgress(key === 'Home' ? 0 : 1);
      }
      return;
    }
    // Arrow / page keys hand the film back to the visitor before the browser scrolls.
    if (!isFrozen() && autoOn && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown'].includes(key)) {
      stopAuto('manual');
    }
    // while paused, keep the frame pinned against scroll keys.
    // Do NOT swallow Space on a focused button — native button activation is how
    // Enter/Space resume from 「轻触继续」 or toggle controls. Non-button Space is
    // already handled above (resume), and interactive Space falls through to the button.
    if (isFrozen()) {
      const scrollKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'];
      if (scrollKeys.includes(key) && !interactive) e.preventDefault();
      return;
    }
    // Home / End and arrow keys are handled natively by the browser scroll
  }

  function onResize() {
    if (gl) resizeGL(); else dirty = true;
    const p = currentP;
    if (!STILL && !isFrozen()) {
      // keep the narrative position through a viewport change
      window.scrollTo(0, Math.round(p * maxScroll()));
      targetP = p;
    }
    updateScene(currentP, 0, performance.now());
    if (!isFrozen() && !STILL) targetP = readScrollP();
    renderNow();
    dirty = true;
  }

  /* ------------------------------------------------------------------------
     debug / automation API
     ------------------------------------------------------------------------ */
  function setProgress(p, opts = {}) {
    p = clamp(Number(p) || 0, 0, 1);
    const immediate = opts.immediate !== false;
    if (autoOn) stopAuto('manual', { silent: !!opts.silentAuto });
    if (STILL) fixedP = p;
    if (!isFrozen()) {
      window.scrollTo(0, Math.round(p * maxScroll()));
      targetP = p;
    }
    if (immediate) {
      currentP = p;
      targetP = p;
      updateScene(p, 0, performance.now());
      if (p >= END_CARD_STILL) {
        endAccum = 1.2;
        if (!endShown) setEndCard(true, true);
      } else {
        endAccum = 0;
        if (endShown) setEndCard(false, true);
      }
      renderNow();
      if (audioEngine && soundOn) { try { audioEngine.setProgress(p); } catch { /* silent */ } }
    }
    return p;
  }

  function getState() {
    const b = actFor(currentP);
    return {
      p: Math.round(currentP * 10000) / 10000,
      targetP: Math.round(targetP * 10000) / 10000,
      progress: Math.round(currentP * 10000) / 10000,
      act: b.act,
      actId: b.id,
      actName: b.name,
      actEn: b.en,
      paused: userPaused,
      autoPlaying: autoOn,
      autoEnded,
      autoElapsed: Math.round(autoClock * 100) / 100,
      autoTotal: AUTO_TOTAL,
      playbackSpeed,
      soundOn,
      glossaryOpen,
      webgl: webglOk ? 'ok' : 'fallback',
      ready,
      quality: qualityName,
      qualityAuto: autoQuality,
      renderScale: adaptiveScale,
      renderSize: gl ? [gl.w, gl.h] : null,
      still: STILL,
      reducedMotion,
      pointer: { x: Number(pointer.x.toFixed(3)), y: Number(pointer.y.toFixed(3)) },
      fps: Math.round(fps),
      audio: audioEngine ? { supported: audioReady } : null,
      webglRenderer: glRenderer,
      mega: html.dataset.megaState || (window.KuzhouMega ? 'ready' : 'dom'),
    };
  }

  function setQuality(q) {
    const name = String(q || '').toLowerCase();
    if (!QUALITY_PRESETS[name]) return qualityName;
    qualityName = name;
    autoQuality = false;
    adaptiveScale = 1;
    if (gl) { resizeGL(); renderNow(); }
    if (mega) { try { mega.setQuality(name === 'low' ? 'low' : 'high'); } catch { /* optional */ } }
    dirty = true;
    return qualityName;
  }

  function setAutoQuality(on) {
    autoQuality = !!on;
    autoForced = autoQuality;
    adaptiveScale = 1;
    if (gl) { resizeGL(); renderNow(); }
    return autoQuality;
  }

  function setRenderScale(scale) {
    const s = clamp(Number(scale) || 1, 0.4, 1.5);
    autoQuality = false;
    adaptiveScale = s;
    if (gl) { resizeGL(); renderNow(); }
    return s;
  }

  window.__kuzhou = {
    ready: readyPromise,
    getState,
    setProgress,
    goTo: setProgress,
    pause,
    resume,
    togglePause,
    replay,
    togglePlayback,
    play: startPlayback,
    stopPlayback() { return stopAuto('button'); },
    toggleAuto: togglePlayback,
    setAuto(on) { return on ? startPlayback() : stopAuto('button'); },
    setSpeed(v) { return setPlaybackSpeed(v); },
    cycleSpeed,
    toggleGlossary(open) {
      if (open === true) return openGlossary();
      if (open === false) return closeGlossary();
      return glossaryOpen ? closeGlossary() : openGlossary();
    },
    openGlossary,
    closeGlossary,
    toggleSound,
    setSound(on) { return toggleSound(!!on); },
    setQuality,
    setAutoQuality,
    setRenderScale,
    get elements() { return el; },
  };

  /* ------------------------------------------------------------------------
     render loop
     ------------------------------------------------------------------------ */
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    let rawDt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (!(rawDt > 0)) rawDt = 0.016;
    const dt = Math.min(rawDt, 0.05);
    const autoDt = Math.min(rawDt, 0.25); // keep auto-play close to real time on slow frames

    const frozen = isFrozen();

    if (frozen) {
      if (dirty) {
        updateScene(currentP, 0, ts);
        renderNow();
        dirty = false;
      }
      return;
    }

    // pointer smoothing
    const pk = 1 - Math.exp(-dt * 5.0);
    pointer.x += (pointer.tx - pointer.x) * pk;
    pointer.y += (pointer.ty - pointer.y) * pk;

    if (STILL) {
      currentP = fixedP;
      targetP = fixedP;
      // no time drift; deterministic frame. Paint only when something changed:
      // this keeps large still-frame batches light and identical batch-to-batch.
      if (dirty || !stillRendered) {
        updateScene(currentP, 0, ts);
        updateEndCard(currentP, 0, false);
        renderNow();
        if (audioEngine && soundOn) { try { audioEngine.setProgress(currentP); } catch { /* silent */ } }
        stillRendered = true;
        dirty = false;
      }
      return;
    }

    // time advances only while not frozen
    time += dt;

    // playback: the only writer of the scroll position while it runs.
    // Pause / glossary / replay / tab-hidden all stop the clock via `frozen` or rAF.
    if (autoOn && ready) {
      autoClock += autoDt * playbackSpeed;
      if (autoClock >= AUTO_TOTAL) {
        autoClock = AUTO_TOTAL;
        targetP = 1;
        const yEnd = Math.max(0, Math.round(maxScroll()));
        autoExpectedY = yEnd;
        if (Math.abs(window.scrollY - yEnd) > 1) window.scrollTo(0, yEnd);
        stopAuto('end');
      } else {
        const ap = autoPAt(autoClock);
        targetP = ap;
        const y = Math.max(0, Math.round(ap * maxScroll()));
        autoExpectedY = y;
        if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
      }
    }

    // Follow the scroll with a little weight: gentle for small wheel steps, quicker for big jumps
    // (Home/End, scrollbar drags) so the narrative never feels stuck.
    const gap = Math.abs(targetP - currentP);
    const followRate = reducedMotion ? 30.0 : (gap > 0.08 ? 22.0 : 13.0);
    const pK = 1 - Math.exp(-dt * followRate);
    currentP += (targetP - currentP) * pK;
    if (Math.abs(targetP - currentP) < 0.00035) currentP = targetP;

    updateScene(currentP, dt, ts);
    updateEndCard(currentP, dt, true);

    if (gl && webglOk) {
      // On a pure software renderer (no GPU), keep the ambient breath alive when idle
      // but paint at a low cadence; interaction resumes full-rate painting immediately.
      const softwareIdle = softwareGL && (ts - lastInputAt > 600);
      if (!softwareIdle || (ts - lastSoftwarePaint > 420)) {
        renderNow();
        lastSoftwarePaint = ts;
      }
    }
    if (audioEngine && soundOn) {
      try { audioEngine.setProgress(currentP); } catch { /* silent */ }
    }

    // FPS / adaptive resolution (disabled for fixed-quality / QA / still frames)
    fpsAccum += dt;
    fpsFrames += 1;
    if (fpsAccum >= 1.1) {
      fps = fpsFrames / fpsAccum;
      fpsAccum = 0;
      fpsFrames = 0;
      if (autoQuality && gl && webglOk && !replaying) {
        const nowMs = performance.now();
        if (nowMs - lastAdapt > 1600) {
          if (fps < 42 && adaptiveScale > 0.62) {
            adaptiveScale = Math.max(0.62, adaptiveScale * 0.86);
            resizeGL();
            lastAdapt = nowMs;
          } else if (fps > 57 && adaptiveScale < 1) {
            adaptiveScale = Math.min(1, adaptiveScale * 1.06);
            resizeGL();
            lastAdapt = nowMs;
          }
        }
      }
    }
  }

  /* ------------------------------------------------------------------------
     boot
     ------------------------------------------------------------------------ */
  async function boot() {
    try { history.scrollRestoration = 'manual'; } catch { /* silent */ }

    // initial state
    targetP = 0;
    currentP = 0;
    fixedP = 0;
    endAccum = 0;
    endShown = false;
    if (STILL) html.classList.add('is-still');

    initLines();
    bindEvents();
    bindAudio();
    bindContextEvents();

    // initial progress from URL / top of page
    const initialP = URL_P != null ? URL_P : 0;
    if (STILL) {
      fixedP = initialP;
      currentP = initialP;
      targetP = initialP;
      window.scrollTo(0, Math.round(initialP * maxScroll()));
    } else {
      window.scrollTo(0, Math.round(initialP * maxScroll()));
      currentP = initialP;
      targetP = initialP;
    }
    // WebGL — may fail gracefully
    let ok = false;
    try { ok = initGL(); } catch (err) { console.error('[苦昼短] WebGL init failed:', err); ok = false; }
    if (!ok) {
      webglOk = false;
      html.dataset.webgl = 'fallback';
      html.classList.add('no-webgl');
      if (el.glossaryMode) el.glossaryMode.hidden = false;
    } else {
      setWebGLState(true);
    }

    // monumental type overlay (transparent WebGL; falls back to DOM internally)
    try {
      if (window.KuzhouMega && el.megaGl) {
        mega = window.KuzhouMega.init('#mega-gl', {
          dom: '#mega',
          fx: true,
          layoutDom: false,
          hideDom: true,
          quality: qualityName === 'low' ? 'low' : 'high',
          paused: STILL,
          fontStack: '"KZSerifHeavy","Source Han Serif SC Heavy","Source Han Serif SC","Noto Serif SC","Songti SC","STSong","SimSun",serif',
        });
        mega.setProgress(initialP);
        mega.setPaused(STILL);
      }
    } catch (err) {
      console.warn('[苦昼短] giant type overlay failed, using DOM fallback:', err);
      mega = null;
    }

    updatePauseUI();
    updateAutoUI();
    updateSpeedUI();
    syncBackgroundInert();
    updateScene(currentP, 0, performance.now());
    if (initialP >= END_CARD_STILL) {
      endAccum = 1.2;
      setEndCard(true, true);
    }
    if (webglOk) renderNow();
    updateSoundUI();
    lastTs = 0;
    requestAnimationFrame(frame);

    // wait for the display face (if present), the SDF glyph build, and the first frames
    try {
      await Promise.race([
        document.fonts.load('900 96px "KZSerifHeavy"', '苦昼漫长煎人寿'),
        wait(1500),
      ]);
    } catch { /* font optional */ }
    try { await Promise.race([document.fonts.ready, wait(1600)]); } catch { /* optional */ }
    if (mega) {
      try {
        await Promise.race([mega.whenReady(), wait(2800)]);
        megaReady = true;
        mega.setProgress(currentP);
        mega.setPaused(STILL || isFrozen());
      } catch { /* overlay optional */ }
    }
    await nextFrame();
    await nextFrame();

    if (STILL) {
      html.classList.add('is-ready');
      html.classList.remove('is-loading');
      body.classList.remove('is-loading');
      await wait(460);
    } else {
      html.classList.add('is-ready');
      html.classList.remove('is-loading');
      body.classList.remove('is-loading');
      await wait(1450);
    }

    if (initialP >= END_CARD_STILL) {
      setEndCard(true, true);
      endAccum = 1.2;
    }
    ready = true;
    html.dataset.ready = '1';
    window.__ready = true;
    try { readyResolve(true); } catch { /* silent */ }
    document.dispatchEvent(new CustomEvent('kuzhou:ready', { detail: getState() }));
  }

  // expose promise early so QA can await before boot finishes
  try {
    if (window.__kuzhou && !window.__kuzhou.ready) window.__kuzhou.ready = readyPromise;
  } catch { /* silent */ }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { boot().catch((err) => console.error('[苦昼短] boot failed:', err)); }, { once: true });
  } else {
    boot().catch((err) => console.error('[苦昼短] boot failed:', err));
  }
})();
