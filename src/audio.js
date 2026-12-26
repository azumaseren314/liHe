/*!
 * KuzhouAudio — 李贺《苦昼短》生成式声景 / generative soundscape
 * ---------------------------------------------------------------------------
 * 纯经典脚本（IIFE），无外部素材、无网络、无模块依赖。暴露 window.KuzhouAudio。
 * 全部声音由 Web Audio 实时合成：多振荡器低频 drone、程序化噪声、模态泛音
 * （玻璃杯 / 远处共鸣 / 空钟）、受热金属簇、火裂脉冲、蜡泪滴落、程序化卷积混响。
 * 默认静音；无 autoplay。首次开启 2.0s 淡入；暂停/关闭 0.55–0.65s 淡出并 suspend。
 *
 * 公开 API（详见 docs/sound.md）：
 *   KuzhouAudio.init()                 -> Promise<boolean>
 *   KuzhouAudio.toggle()               -> Promise<boolean>   (解析为切换后的 enabled)
 *   KuzhouAudio.setEnabled(bool)       -> Promise<boolean>
 *   KuzhouAudio.setProgress(p, opts?)  -> void  (高频调用安全；opts.scene 可同时钉住幕)
 *   KuzhouAudio.setPaused(bool)        -> void
 *   KuzhouAudio.setScene(id|null)      -> string (当前生效幕 id)
 *   KuzhouAudio.setVolume(0..1)        -> void
 *   KuzhouAudio.reset()                -> void   (重历：平滑回 p=0)
 *   KuzhouAudio.cue('sear'|'ash'|'ember') -> boolean (可选：确定性单次事件，由页面按进度阈值触发)
 *   KuzhouAudio.getState()             -> object
 *   KuzhouAudio.onStateChange(cb)      -> function unsubscribe
 *   KuzhouAudio.destroy()              -> Promise<boolean>
 *   KuzhouAudio.__test                 -> 仅测试用（OfflineAudioContext 渲染）
 *
 * 幕边界（定稿）：prologue 0–0.06 / act1 飞光 0.06–0.26 / act2 天地 0.26–0.47 /
 *         act3 煎人寿 0.47–0.79 / act4 命运 0.79–0.95 / epilogue 0.95–1
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';
  var TWO_PI = Math.PI * 2;

  /* ======================================================================
   * 0. 场景表 / 调音 / 工具
   * ==================================================================== */

  // 幕边界（2026-12 定稿时间轴）：序 0–0.06｜I 0.06–0.26｜II 0.26–0.47｜III 0.47–0.79｜IV 0.79–0.95｜尾声 0.95–1
  var SCENES = [
    { id: 'prologue', index: 0, label: '序 · 深空', start: 0, end: 0.06 },
    { id: 'act1', index: 1, label: '第一幕 · 飞光', start: 0.06, end: 0.26 },
    { id: 'act2', index: 2, label: '第二幕 · 天地', start: 0.26, end: 0.47 },
    { id: 'act3', index: 3, label: '第三幕 · 煎人寿', start: 0.47, end: 0.79 },
    { id: 'act4', index: 4, label: '第四幕 · 命运', start: 0.79, end: 0.95 },
    { id: 'epilogue', index: 5, label: '尾声', start: 0.95, end: 1 }
  ];

  // 权重表在“设计坐标”中书写（旧边界 0.0525 / 0.265 / 0.475 / 0.77 / 0.96），
  // 运行时按幕做分段线性映射，因此改幕边界时无需重写全部关键帧。
  var DESIGN_P = [0, 0.0525, 0.265, 0.475, 0.77, 0.96, 1];
  function toDesignP(p) {
    for (var i = 0; i < 5; i++) {
      var a = SCENES[i].start, b = SCENES[i + 1].start;
      if (p <= b) {
        var u = (p - a) / ((b - a) || 1e-9);
        return DESIGN_P[i] + u * (DESIGN_P[i + 1] - DESIGN_P[i]);
      }
    }
    return p;
  }

  var SCENE_ALIASES = {
    prologue: 0, intro: 0, prelude: 0, '0': 0, '序': 0,
    act1: 1, light: 1, feiguang: 1, '1': 1, '飞光': 1,
    act2: 2, 'heaven-earth': 2, tiandi: 2, '2': 2, '天地': 2,
    act3: 3, frying: 3, jian: 3, '3': 3, '煎人寿': 3,
    act4: 4, fate: 4, mingyun: 4, '4': 4, '命运': 4,
    epilogue: 5, end: 5, coda: 5, outro: 5, '5': 5, '尾声': 5,
    auto: -1, '-1': -1, '': -1
  };

  // 调音：以 D 为轴，空五度 / 小六度色彩，无三度、无旋律
  var F = {
    D1: 36.708, A1: 55.000, Bb1: 58.270, D2: 73.416,
    D3: 146.832, F3: 174.614, A2: 110.000, C3: 130.813
  };

  // 主校准：层内增益以“乐器”为单位，CAL 是最终保守总衰减（实测校准，见 docs/sound.md）
  // 实测（Chrome 159 / OfflineAudioContext）：高潮约 −17.3 dBFS RMS / −16.6 LUFS，峰值被限幅器钳在约 −8 dBFS。
  var CAL = 0.45;
  var REVERB_SEND = 0.72;
  var REVERB_RETURN = 0.60;

  // 各层幅度常数
  var A_LOW = 0.34, A_FIFTH = 0.20, A_MINOR = 0.16, A_BODY = 0.26;
  var A_EARTH = 0.90, A_AIR = 1.20, A_AIRHI = 1.10, A_FIRE = 0.75;
  var A_VOID = 0.22, A_METAL = 0.075;

  var P_TAU = 0.30;          // progress 跟随时间常数（s）
  var LAYER_TAU = 0.30;      // 层增益 / 滤波平滑时间常数（s）
  var TICK_MS = 250;         // 调度器周期
  var HORIZON = 0.32;        // 事件预排程窗口（s）
  var MIN_PUSH_INTERVAL = 0.12; // setProgress 直接下发的节流间隔（s）

  var GLASS_BASE = [587.33, 698.46, 880.0];      // D5 / F5 / A5（非旋律，随机稀疏）
  var RES_BASE = [110.0, 146.832, 174.614];      // A2 / D3 / F3
  var BELL_BASE = [110.0, 130.813, 146.832];     // A2 / C3 / D3（空钟）

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function smooth(t) { t = clamp01(t); return t * t * (3 - 2 * t); }

  // 关键帧插值（平滑），pts = [[p, value], ...]
  function key(p, pts) {
    var n = pts.length;
    if (p <= pts[0][0]) return pts[0][1];
    for (var i = 1; i < n; i++) {
      if (p <= pts[i][0]) {
        var a = pts[i - 1], b = pts[i];
        var u = (p - a[0]) / ((b[0] - a[0]) || 1e-9);
        return a[1] + (b[1] - a[1]) * smooth(u);
      }
    }
    return pts[n - 1][1];
  }

  function sceneFromP(p) {
    if (p < SCENES[1].start) return 0;
    if (p < SCENES[2].start) return 1;
    if (p < SCENES[3].start) return 2;
    if (p < SCENES[4].start) return 3;
    if (p < SCENES[5].start) return 4;
    return 5;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 慢速有机漂移：三个不可通约频率之和，值域约 [-1, 1]
  function lfo(t, f1, f2, f3, ph) {
    return 0.55 * Math.sin(TWO_PI * f1 * t + ph) +
           0.30 * Math.sin(TWO_PI * f2 * t + ph * 2.3 + 1.7) +
           0.15 * Math.sin(TWO_PI * f3 * t + ph * 4.1 + 4.2);
  }

  /* ======================================================================
   * 1. 分层权重表 / 事件密度表（p 为形状进度；全部连续）
   * ==================================================================== */

  var W = {
    // ---- drone: D1 / A1 / Bb1 / D2 saw ----
    dLow: [[0, 0.07], [0.04, 0.10], [0.08, 0.22], [0.16, 0.29], [0.26, 0.34], [0.31, 0.54], [0.40, 0.58], [0.475, 0.52], [0.52, 0.60], [0.62, 0.72], [0.70, 0.80], [0.755, 0.74], [0.77, 0.62], [0.81, 0.72], [0.86, 0.66], [0.90, 0.48], [0.935, 0.22], [0.955, 0.10], [0.97, 0.035], [0.992, 0.004], [1, 0]],
    dFifth: [[0, 0.02], [0.05, 0.06], [0.09, 0.16], [0.17, 0.22], [0.26, 0.27], [0.32, 0.35], [0.40, 0.40], [0.475, 0.36], [0.52, 0.42], [0.62, 0.50], [0.70, 0.57], [0.755, 0.52], [0.77, 0.40], [0.82, 0.44], [0.87, 0.36], [0.91, 0.22], [0.94, 0.10], [0.96, 0.04], [0.985, 0.008], [1, 0]],
    dMinor: [[0, 0], [0.43, 0], [0.48, 0.08], [0.54, 0.30], [0.62, 0.52], [0.70, 0.66], [0.755, 0.60], [0.77, 0.42], [0.83, 0.30], [0.89, 0.15], [0.93, 0.04], [0.955, 0.01], [0.97, 0], [1, 0]],
    dBody: [[0, 0.03], [0.05, 0.06], [0.09, 0.12], [0.18, 0.17], [0.265, 0.20], [0.32, 0.36], [0.41, 0.42], [0.475, 0.36], [0.53, 0.40], [0.62, 0.56], [0.70, 0.70], [0.755, 0.62], [0.77, 0.40], [0.82, 0.38], [0.88, 0.28], [0.92, 0.14], [0.95, 0.05], [0.97, 0.015], [0.995, 0], [1, 0]],
    dBodyLP: [[0, 120], [0.06, 130], [0.10, 170], [0.20, 210], [0.265, 220], [0.32, 300], [0.42, 340], [0.475, 300], [0.55, 330], [0.64, 400], [0.70, 470], [0.75, 430], [0.77, 210], [0.82, 200], [0.88, 170], [0.94, 120], [0.97, 95], [1, 80]],
    dBodyDetune: [[0, 0], [0.48, 0], [0.58, 8], [0.68, 22], [0.755, 16], [0.775, -6], [0.85, -10], [0.95, -14], [1, -14]],

    // ---- earth: brown noise → LP ----
    earthG: [[0, 0], [0.055, 0], [0.09, 0.06], [0.18, 0.11], [0.26, 0.13], [0.32, 0.32], [0.40, 0.38], [0.475, 0.34], [0.53, 0.34], [0.62, 0.44], [0.70, 0.54], [0.755, 0.48], [0.77, 0.32], [0.82, 0.36], [0.87, 0.28], [0.91, 0.16], [0.945, 0.06], [0.965, 0.015], [0.985, 0], [1, 0]],
    earthLP: [[0, 70], [0.10, 80], [0.26, 75], [0.34, 95], [0.44, 105], [0.48, 95], [0.60, 105], [0.68, 125], [0.74, 135], [0.77, 95], [0.84, 90], [0.90, 75], [0.94, 60], [1, 55]],

    // ---- air / wind + airHi shimmer ----
    airG: [[0, 0.30], [0.035, 0.28], [0.06, 0.38], [0.10, 0.46], [0.20, 0.42], [0.265, 0.38], [0.32, 0.55], [0.42, 0.58], [0.475, 0.42], [0.55, 0.36], [0.64, 0.40], [0.72, 0.42], [0.77, 0.44], [0.82, 0.46], [0.88, 0.36], [0.93, 0.24], [0.955, 0.14], [0.97, 0.09], [0.99, 0.025], [1, 0]],
    airFC: [[0, 520], [0.06, 470], [0.12, 430], [0.22, 400], [0.30, 330], [0.40, 270], [0.475, 280], [0.56, 330], [0.66, 420], [0.74, 470], [0.77, 380], [0.84, 360], [0.90, 300], [0.96, 240], [1, 220]],
    airHiG: [[0, 0.20], [0.04, 0.22], [0.09, 0.34], [0.16, 0.42], [0.22, 0.34], [0.265, 0.24], [0.33, 0.14], [0.42, 0.14], [0.475, 0.10], [0.55, 0.12], [0.64, 0.18], [0.72, 0.22], [0.77, 0.10], [0.83, 0.16], [0.90, 0.10], [0.955, 0.05], [0.98, 0.012], [1, 0]],
    airHiFC: [[0, 1750], [0.10, 1950], [0.20, 1700], [0.265, 1600], [0.34, 1400], [0.42, 1450], [0.475, 1400], [0.56, 1500], [0.66, 1850], [0.74, 2000], [0.77, 1500], [0.85, 1600], [0.92, 1400], [0.97, 1200], [1, 1100]],

    // ---- fire breath, heat metal, void pad ----
    fireG: [[0, 0], [0.48, 0], [0.505, 0.12], [0.53, 0.30], [0.58, 0.56], [0.63, 0.78], [0.67, 0.92], [0.715, 1.0], [0.742, 0.92], [0.758, 0.62], [0.77, 0.22], [0.785, 0.04], [0.80, 0], [1, 0]],
    fireFC: [[0.46, 420], [0.52, 470], [0.60, 560], [0.66, 660], [0.72, 760], [0.745, 720], [0.77, 520], [0.80, 450], [1, 450]],
    metalG: [[0, 0], [0.50, 0], [0.55, 0.12], [0.60, 0.34], [0.65, 0.62], [0.70, 0.86], [0.735, 1.0], [0.76, 0.75], [0.775, 0.35], [0.788, 0.08], [0.80, 0], [1, 0]],
    voidG: [[0, 0], [0.755, 0], [0.79, 0.42], [0.83, 0.72], [0.87, 0.80], [0.90, 0.62], [0.925, 0.32], [0.94, 0.11], [0.952, 0.025], [0.962, 0], [1, 0]],

    // 分幕响度校准（乘在全部持续层与点状事件上；设计坐标）：I 略抬、IV 退 1.6 dB，保证高潮是全片最饱满处
    level: [[0, 1.0], [0.0525, 1.0], [0.075, 1.26], [0.24, 1.26], [0.28, 1.04], [0.43, 1.04], [0.475, 1.0], [0.70, 1.0], [0.755, 0.95], [0.79, 0.84], [0.90, 0.84], [0.93, 0.89], [0.96, 1.0], [1, 1.0]],

    // ---- 事件密度（次/秒）----
    rateGlass: [[0, 0], [0.05, 0], [0.065, 0.10], [0.09, 0.20], [0.14, 0.28], [0.19, 0.30], [0.24, 0.26], [0.265, 0.20], [0.285, 0.09], [0.30, 0.025], [0.315, 0], [1, 0]],
    rateRes: [[0, 0], [0.275, 0], [0.30, 0.04], [0.35, 0.085], [0.41, 0.10], [0.455, 0.075], [0.475, 0.04], [0.49, 0.012], [0.50, 0], [1, 0]],
    rateBell: [[0, 0], [0.775, 0], [0.79, 0.065], [0.82, 0.085], [0.86, 0.075], [0.89, 0.05], [0.92, 0.025], [0.94, 0.006], [0.95, 0], [1, 0]],
    rateCrackle: [[0, 0], [0.268, 0], [0.285, 0.10], [0.32, 0.18], [0.37, 0.20], [0.42, 0.16], [0.455, 0.10], [0.475, 0.05], [0.50, 0], [0.522, 0], [0.53, 0.20], [0.55, 0.60], [0.58, 1.1], [0.61, 1.9], [0.635, 2.8], [0.655, 3.8], [0.675, 4.3], [0.70, 4.5], [0.72, 4.2], [0.738, 3.0], [0.752, 1.8], [0.762, 0.8], [0.77, 0.3], [0.79, 0.05], [0.81, 0], [1, 0]],
    // 第二幕“测绘仪器”：干、细、不成节拍的“嗒/咔”（偶发卡住式连嗒）；设计坐标
    rateTick: [[0, 0], [0.27, 0], [0.29, 0.18], [0.32, 0.34], [0.36, 0.42], [0.41, 0.36], [0.44, 0.26], [0.465, 0.12], [0.48, 0], [1, 0]],
    // 第四幕“瘦”：极轻、干涩、不定速的短玻璃/金属细颤（右）；设计坐标
    rateLean: [[0, 0], [0.795, 0], [0.81, 0.18], [0.835, 0.36], [0.86, 0.42], [0.885, 0.34], [0.905, 0.20], [0.92, 0.08], [0.935, 0.02], [0.95, 0], [1, 0]],
    rateDrip: [[0, 0], [0.50, 0], [0.54, 0.10], [0.58, 0.18], [0.62, 0.28], [0.66, 0.38], [0.70, 0.40], [0.73, 0.34], [0.75, 0.24], [0.762, 0.14], [0.775, 0.06], [0.79, 0.01], [0.81, 0], [1, 0]]
  };

  // 事件族：进入指定幕时给一个“入场提示”，避免整幕没有标志性声音
  var FAMILIES = [
    { key: 'glass', rate: W.rateGlass, cueIn: 1, cue: [0.8, 2.0], gap: [0.8, 14], spawn: 'glass' },
    { key: 'resonance', rate: W.rateRes, cueIn: 2, cue: [2.2, 4.2], gap: [2.0, 16], spawn: 'resonance' },
    { key: 'tick', rate: W.rateTick, cueIn: 2, cue: [1.4, 3.0], gap: [0.32, 6], spawn: 'tick' },
    { key: 'bell', rate: W.rateBell, cueIn: 4, cue: [1.0, 2.4], gap: [3.0, 16], spawn: 'bell' },
    { key: 'lean', rate: W.rateLean, cueIn: 4, cue: [1.8, 3.2], gap: [0.5, 5], spawn: 'lean' },
    { key: 'crackle', rate: W.rateCrackle, cueIn: 3, cue: [0.25, 0.55], gap: [0.13, 14], spawn: 'crackle' },
    { key: 'drip', rate: W.rateDrip, cueIn: 3, cue: [0.9, 1.8], gap: [0.35, 14], spawn: 'drip' }
  ];

  /* ======================================================================
   * 2. 程序化缓冲区（噪声 / 脉冲响应）与波形
   * ==================================================================== */

  function normalizeRms(data, target, removeDc) {
    var n = data.length, i, sum = 0;
    if (removeDc) {
      for (i = 0; i < n; i++) sum += data[i];
      var mean = sum / n;
      for (i = 0; i < n; i++) data[i] -= mean;
    }
    var e = 0;
    for (i = 0; i < n; i++) e += data[i] * data[i];
    var rms = Math.sqrt(e / n);
    if (!(rms > 1e-9)) return;
    var s = target / rms;
    for (i = 0; i < n; i++) data[i] *= s;
  }

  // 无缝循环：将尾部 fade 长度与头部等功率交叉淡化
  function seamless(raw, len, fade) {
    var out = new Float32Array(len);
    for (var i = 0; i < len; i++) out[i] = raw[i];
    for (var k = 0; k < fade; k++) {
      var u = k / fade;
      out[k] = raw[k] * Math.sin(u * Math.PI * 0.5) + raw[len + k] * Math.cos(u * Math.PI * 0.5);
    }
    return out;
  }

  function makePinkBuffer(ctx, seconds, seed) {
    var sr = ctx.sampleRate, len = Math.round(seconds * sr), fade = Math.round(0.35 * sr);
    var buf = ctx.createBuffer(2, len, sr);
    for (var ch = 0; ch < 2; ch++) {
      var r = mulberry32((seed + ch * 7919) >>> 0);
      var raw = new Float32Array(len + fade);
      var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (var i = 0; i < len + fade; i++) {
        var w = r() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
      var data = buf.getChannelData(ch);
      data.set(seamless(raw, len, fade));
      normalizeRms(data, 0.22, true);
    }
    return buf;
  }

  function makeWhiteBuffer(ctx, seconds, seed) {
    var sr = ctx.sampleRate, len = Math.round(seconds * sr), fade = Math.round(0.08 * sr);
    var buf = ctx.createBuffer(2, len, sr);
    for (var ch = 0; ch < 2; ch++) {
      var r = mulberry32((seed + ch * 3571) >>> 0);
      var raw = new Float32Array(len + fade);
      for (var i = 0; i < len + fade; i++) raw[i] = r() * 2 - 1;
      var data = buf.getChannelData(ch);
      data.set(seamless(raw, len, fade));
      normalizeRms(data, 0.25, true);
    }
    return buf;
  }

  function makeBrownBuffer(ctx, seconds, seed) {
    var sr = ctx.sampleRate, len = Math.round(seconds * sr), fade = Math.round(0.8 * sr);
    var buf = ctx.createBuffer(1, len, sr);
    var r = mulberry32(seed >>> 0);
    var raw = new Float32Array(len + fade);
    var v = 0;
    for (var i = 0; i < len + fade; i++) {
      v = v * 0.998 + (r() * 2 - 1) * 0.04;
      raw[i] = v;
    }
    var data = buf.getChannelData(0);
    data.set(seamless(raw, len, fade));
    normalizeRms(data, 0.28, true);
    return buf;
  }

  // 程序化混响脉冲响应：预延迟 + 扩散噪声尾（高频随时间变暗）+ 早期反射；每声道能量归一
  function makeIRBuffer(ctx, seconds, rt60, seed) {
    var sr = ctx.sampleRate, len = Math.round(seconds * sr), pre = Math.round(0.030 * sr);
    var buf = ctx.createBuffer(2, len, sr);
    for (var ch = 0; ch < 2; ch++) {
      var r = mulberry32((seed + ch * 104729) >>> 0);
      var d = buf.getChannelData(ch);
      var lp = 0, lp2 = 0;
      for (var i = pre; i < len; i++) {
        var t = (i - pre) / sr;
        var env = Math.pow(10, -3 * t / rt60) * (1 - Math.exp(-t / 0.045));
        if (t > seconds - 0.55) env *= 0.5 + 0.5 * Math.cos(Math.PI * (t - (seconds - 0.55)) / 0.55);
        var cut = 3600 * Math.exp(-t * 0.62) + 700;
        var a = 1 - Math.exp(-TWO_PI * cut / sr);
        var w = r() * 2 - 1;
        lp += a * (w - lp);
        lp2 += a * (lp - lp2);
        d[i] = lp2 * env;
      }
      var er = [[0.013, 0.22], [0.021, -0.18], [0.034, 0.14], [0.049, 0.11], [0.068, -0.08], [0.091, 0.06], [0.117, 0.045]];
      for (var k = 0; k < er.length; k++) {
        var idx = pre + Math.round(er[k][0] * sr * (1 + ch * 0.035));
        if (idx < len) d[idx] += er[k][1] * 0.35;
      }
    }
    for (var c = 0; c < 2; c++) {
      var dc = buf.getChannelData(c), e = 0;
      for (var j = 0; j < len; j++) e += dc[j] * dc[j];
      var s = 1 / Math.sqrt(e || 1);
      for (var q = 0; q < len; q++) dc[q] *= s;
    }
    return buf;
  }

  // 软削波：|x| ≤ 0.6 完全线性；之上平滑压缩，输出上限 ≈ 0.885（−1.1 dBFS）
  function makeSoftClipCurve() {
    var n = 4097, curve = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var x = (i / (n - 1)) * 2 - 1;
      var a = Math.abs(x);
      if (a <= 0.6) curve[i] = x;
      else curve[i] = (x < 0 ? -1 : 1) * (0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35));
    }
    return curve;
  }

  // 自定义周期波：partials = [[谐波号, 幅度, 相位(可选)], ...]；返回 PeriodicWave
  function makePeriodic(ctx, partials) {
    var maxN = 1;
    for (var i = 0; i < partials.length; i++) maxN = Math.max(maxN, partials[i][0]);
    var real = new Float32Array(maxN + 1), imag = new Float32Array(maxN + 1);
    for (var k = 0; k < partials.length; k++) {
      var n = partials[k][0], amp = partials[k][1], ph = partials[k][2] || 0;
      real[n] += amp * Math.sin(ph);
      imag[n] += amp * Math.cos(ph);
    }
    try {
      return ctx.createPeriodicWave(real, imag, { disableNormalization: true });
    } catch (e) {
      try { return ctx.createPeriodicWave(real, imag); } catch (e2) { return null; }
    }
  }

  /* ======================================================================
   * 3. 引擎：建立节点图、按 p 连续调制、稀疏事件
   * ==================================================================== */

  function buildEngine(ctx, opts) {
    opts = opts || {};
    var offline = !!opts.offline;
    var rng = mulberry32((opts.seed != null ? opts.seed : 0x4b55) >>> 0);
    var rand = offline ? rng : Math.random;
    var trace = (typeof opts.trace === 'function') ? opts.trace : null;
    var stats = { persistent: 0, voicesCreated: 0, voiceActive: 0, voicePeak: 0 };

    // ---- buffers ----
    var pinkBuf = makePinkBuffer(ctx, 5.0, 0x51f15e);
    var whiteBuf = makeWhiteBuffer(ctx, 1.6, 0x77e17e);
    var brownBuf = makeBrownBuffer(ctx, 4.0, 0xb20a7);
    var irBuf = makeIRBuffer(ctx, 5.8, 5.0, 0x1a2b3c);

    // ---- helpers ----
    var allNodes = [];
    function nd(n) { stats.persistent++; allNodes.push(n); return n; }
    function gain(v) { var g = nd(ctx.createGain()); g.gain.value = v; return g; }
    function osc(type, freq) {
      var o = nd(ctx.createOscillator());
      o.type = type; o.frequency.value = freq;
      return o;
    }
    function biquad(type, freq, q) {
      var f = nd(ctx.createBiquadFilter());
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      return f;
    }
    function loopSource(buf) {
      var s = nd(ctx.createBufferSource());
      s.buffer = buf; s.loop = true;
      return s;
    }
    var srcNow = 0;
    function srcSet(param, value, tau) {
      try { param.setTargetAtTime(value, srcNow, tau); } catch (e) {}
    }

    // ---- master chain: (各层直接汇入) HP36（2 阶，Q≈-2dB，压掉 <30Hz 驻波）→ LP5.6k（Butterworth）→ limiter(comp) → softclip → master → destination ----
    // 注：Web Audio 的 lowpass/highpass 的 Q 以 dB 计；Q=-3dB 即 Butterworth（0.707 线性）。
    var hp = biquad('highpass', 36, -2);
    var tone = biquad('lowpass', 5600, -3);
    var comp = nd(ctx.createDynamicsCompressor());
    comp.threshold.value = -3; comp.knee.value = 2; comp.ratio.value = 12;
    comp.attack.value = 0.004; comp.release.value = 0.22;
    var soft = nd(ctx.createWaveShaper());
    soft.curve = makeSoftClipCurve(); soft.oversample = 'none';
    var master = gain(0);
    hp.connect(tone); tone.connect(comp); comp.connect(soft); soft.connect(master); master.connect(ctx.destination);

    // ---- reverb bus ----
    var wet = gain(1.0);
    var send = gain(REVERB_SEND);
    var conv = nd(ctx.createConvolver());
    conv.normalize = false; conv.buffer = irBuf;
    var ret = gain(REVERB_RETURN);
    wet.connect(hp);
    wet.connect(send); send.connect(conv); conv.connect(ret); ret.connect(hp);

    // ---- drone (直接汇入主总线，单声道居中) ----
    var oLow = osc('sine', F.D1); var gLow = gain(0); oLow.connect(gLow); gLow.connect(hp);
    var oFifth = osc('sine', F.A1); var gFifth = gain(0); oFifth.connect(gFifth); gFifth.connect(hp);
    var oMinor = osc('sine', F.Bb1); var gMinor = gain(0); oMinor.connect(gMinor); gMinor.connect(hp);
    // 低音“身体”：D2 的非纯谐波堆（加强 146.8 / 220.2 Hz 二、三次谐波），给手机单扬声器/小音箱 120–250 Hz 支撑
    var bodyWave = makePeriodic(ctx, [[1, 0.32], [2, 0.58], [3, 0.60], [4, 0.26], [5, 0.18], [6, 0.13], [7, 0.09], [8, 0.07]]);
    var oBody = nd(ctx.createOscillator()); oBody.frequency.value = F.D2;
    if (bodyWave) { try { oBody.setPeriodicWave(bodyWave); } catch (e) { bodyWave = null; } }
    if (!bodyWave) { oBody.type = 'sawtooth'; }
    var bodyLP = biquad('lowpass', 180, -3);
    var gBody = gain(0);
    oBody.connect(bodyLP); bodyLP.connect(gBody); gBody.connect(hp);

    // ---- earth rumble ----
    var earthSrc = loopSource(brownBuf);
    var earthLP = biquad('lowpass', 80, -3);
    var gEarth = gain(0);
    earthSrc.connect(earthLP); earthLP.connect(gEarth); gEarth.connect(hp);

    // ---- air / wind (to wet bus) ----
    var airSrc = loopSource(pinkBuf);
    var airBP = biquad('bandpass', 450, 0.75); var gAir = gain(0);
    airSrc.connect(airBP); airBP.connect(gAir); gAir.connect(wet);
    var airHiBP = biquad('bandpass', 1800, 1.6); var gAirHi = gain(0);
    airSrc.connect(airHiBP); airHiBP.connect(gAirHi); gAirHi.connect(wet);

    // ---- 声像（月左 / 日右；低频 drone、earth 始终居中；无 StereoPanner 时退化为居中）----
    function panNode(pan) {
      if (typeof ctx.createStereoPanner === 'function') {
        var p = nd(ctx.createStereoPanner());
        p.pan.value = pan;
        return p;
      }
      return gain(1.0);
    }
    var moonPan = panNode(-0.28); moonPan.connect(wet);   // 月：玻璃 / 金属冷光
    var sunPan = panNode(0.24); sunPan.connect(wet);      // 日：炉火 / 热噪 / 蜡泪

    // ---- fire breath (to sun pan) + irregular LFO flutter（深度直接烘焙进 LFO 波形：0.22）----
    var fireSrc = loopSource(pinkBuf);
    var fireBP = biquad('bandpass', 600, 0.7);
    var fireFlut = gain(1.0);
    var gFire = gain(0);
    fireSrc.connect(fireBP); fireBP.connect(fireFlut); fireFlut.connect(gFire); gFire.connect(sunPan);
    var lfoWave = (function () {
      var parts = [], sum = 0, n;
      for (n = 3; n <= 16; n++) { var a = Math.pow(1 / n, 0.8); parts.push([n, a, (n * 2.399) % TWO_PI]); sum += a; }
      for (var i = 0; i < parts.length; i++) parts[i][1] = 0.22 * parts[i][1] / sum;  // 输出约 ±0.22
      return makePeriodic(ctx, parts);
    })();
    var fireLfo = nd(ctx.createOscillator()); fireLfo.frequency.value = 0.7;
    if (lfoWave) { try { fireLfo.setPeriodicWave(lfoWave); } catch (e) { lfoWave = null; } }
    if (!lfoWave) { fireLfo.type = 'sine'; fireLfo.frequency.value = 3.1; }
    fireLfo.connect(fireFlut.gain);

    // ---- void pad（空五度 + 九度，无三度；两个微失谐周期波）----
    var voidWaveA = makePeriodic(ctx, [[2, 0.42], [3, 0.32], [4, 0.20], [6, 0.09], [8, 0.035], [9, 0.035], [10, 0.02], [12, 0.015]]);
    var voidWaveB = makePeriodic(ctx, [[2, 0.38], [3, 0.30], [4, 0.22], [6, 0.07], [7, 0.04], [8, 0.04], [9, 0.02], [11, 0.012]]);
    var voidA = nd(ctx.createOscillator()); voidA.frequency.value = F.D2;
    if (voidWaveA) { try { voidA.setPeriodicWave(voidWaveA); } catch (e) {} }
    var voidB = nd(ctx.createOscillator()); voidB.frequency.value = F.D2; voidB.detune.value = 9;
    if (voidWaveB) { try { voidB.setPeriodicWave(voidWaveB); } catch (e) {} }
    var gVoidA = gain(0), gVoidB = gain(0);
    voidA.connect(gVoidA); gVoidA.connect(wet);
    voidB.connect(gVoidB); gVoidB.connect(wet);

    // ---- heated metal cluster (inharmonic partials of 55 Hz: 11,13,17,19,23,29) ----
    var metalWave = makePeriodic(ctx, [[11, 0.50], [13, 0.32], [17, 0.38], [19, 0.20], [23, 0.22], [29, 0.10], [31, 0.06]]);
    var metalOsc = nd(ctx.createOscillator()); metalOsc.frequency.value = F.A1;
    if (metalWave) { try { metalOsc.setPeriodicWave(metalWave); } catch (e) {} }
    var gMetal = gain(0);
    metalOsc.connect(gMetal); gMetal.connect(moonPan);

    // ---- start persistent sources ----
    function start(at) {
      var t = Math.max(0, at || 0);
      var list = [oLow, oFifth, oMinor, oBody, earthSrc, airSrc, fireSrc, fireLfo, voidA, voidB, metalOsc];
      for (var i = 0; i < list.length; i++) { try { list[i].start(t); } catch (e) {} }
    }

    /* ---------------- voice helpers ---------------- */

    function track(nodes) {
      var n = nodes.length;
      stats.voicesCreated += n; stats.voiceActive += n;
      if (stats.voiceActive > stats.voicePeak) stats.voicePeak = stats.voiceActive;
      var done = false;
      return function () {
        if (done) return; done = true;
        stats.voiceActive -= n; if (stats.voiceActive < 0) stats.voiceActive = 0;
        for (var i = 0; i < nodes.length; i++) { try { nodes[i].disconnect(); } catch (e) {} }
      };
    }

    function pick(arr) { return arr[Math.floor(rand() * arr.length) % arr.length]; }
    function centsJitter(range) { return Math.pow(2, ((rand() * 2 - 1) * range) / 1200); }
    function poisson(rate) {
      if (!(rate > 0)) return 14;
      var u = rand();
      if (u > 0.9995) u = 0.9995;
      return -Math.log(1 - u) / rate;
    }

    // 模态合成：非谐泛音 + 慢起音 + 长指数衰减；每泛音 1 osc + 1 gain
    function spawnModal(at, base, lvl, attack, parts, dest) {
      var out = dest || wet;
      for (var i = 0; i < parts.length; i++) {
        var ratio = parts[i][0], amp = parts[i][1], decay = parts[i][2];
        var o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = base * ratio * (1 + (rand() - 0.5) * 0.003);
        var g = ctx.createGain();
        var peak = Math.max(0.0002, lvl * amp);
        var a = attack * (0.7 + 0.5 * rand());
        var endT = at + a + decay;
        try {
          g.gain.setValueAtTime(0, at);
          g.gain.linearRampToValueAtTime(peak, at + a);
          g.gain.exponentialRampToValueAtTime(Math.max(0.00001, peak * 0.0008), endT);
          g.gain.setValueAtTime(0, endT + 0.02);
        } catch (e) { continue; }
        o.connect(g); g.connect(out);
        var cleanup = track([o, g]);
        o.onended = cleanup;
        try { o.start(at); o.stop(endT + 0.07); } catch (e) {}
      }
    }

    // 玻璃杯 / 高泛音（第一幕）：1 : 2.32 : 4.25 非谐；月左
    function spawnGlass(at, lv) {
      var base = pick(GLASS_BASE) * centsJitter(14);
      var lvl = (0.120 + 0.060 * rand()) * (lv || 1);
      var attack = 0.10 + 0.28 * rand();
      var parts = [
        [1.0, 1.0, 2.4 + 1.6 * rand()],
        [2.32, 0.20 + 0.06 * rand(), 1.1 + 0.8 * rand()],
        [4.25, 0.055 + 0.02 * rand(), 0.55 + 0.4 * rand()]
      ];
      if (rand() < 0.25) parts.pop();
      spawnModal(at, base, lvl, attack, parts, moonPan);
    }

    // 远处共鸣（第二幕）：低频非谐泛音，起音缓慢
    function spawnResonance(at, lv) {
      var base = pick(RES_BASE) * centsJitter(5);
      var lvl = (0.110 + 0.050 * rand()) * (lv || 1);
      var attack = 0.45 + 0.45 * rand();
      spawnModal(at, base, lvl, attack, [
        [1.0, 1.0, 4.2 + 1.8 * rand()],
        [2.32, 0.22, 2.2 + 0.8 * rand()],
        [4.25, 0.045, 0.9 + 0.4 * rand()]
      ]);
    }

    // 第四幕“瘦”：极轻、干涩、带一次微颤的短玻璃/金属泛音（右）；与重低“肥”相对
    function spawnLean(at, lv) {
      var base = pick(GLASS_BASE) * centsJitter(10);
      var lvl = (0.075 + 0.035 * rand()) * (lv || 1);
      var parts = [
        [1.0, 1.0, 0.34 + 0.22 * rand()],
        [1.59, 0.32, 0.22 + 0.12 * rand()],
        [2.76, 0.08, 0.12 + 0.08 * rand()]
      ];
      if (rand() < 0.3) parts.pop();
      for (var i = 0; i < parts.length; i++) {
        var o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = base * parts[i][0] * (1 + (rand() - 0.5) * 0.004);
        var g = ctx.createGain();
        var peak = Math.max(0.0002, lvl * parts[i][1]);
        var endT = at + 0.14 + parts[i][2];
        try {
          g.gain.setValueAtTime(0, at);
          g.gain.linearRampToValueAtTime(peak, at + 0.012 + 0.018 * rand());
          g.gain.exponentialRampToValueAtTime(Math.max(0.00001, peak * 0.22), at + 0.075 + 0.02 * rand());
          g.gain.linearRampToValueAtTime(peak * 0.68, at + 0.125 + 0.03 * rand());
          g.gain.exponentialRampToValueAtTime(Math.max(0.00001, peak * 0.0006), endT);
          g.gain.setValueAtTime(0, endT + 0.02);
        } catch (e) { continue; }
        o.connect(g); g.connect(sunPan);
        var cleanup = track([o, g]);
        o.onended = cleanup;
        try { o.start(at); o.stop(endT + 0.07); } catch (e) {}
      }
    }

    // 空钟（第四幕）：hum / prime / tierce / quint / nominal
    function spawnBell(at, lv) {
      var base = pick(BELL_BASE) * centsJitter(4);
      var lvl = (0.180 + 0.080 * rand()) * (lv || 1);
      var attack = 0.45 + 0.50 * rand();
      spawnModal(at, base, lvl, attack, [
        [0.5, 0.42, 7.5 + 1.5 * rand()],
        [1.0, 1.0, 5.6 + 1.2 * rand()],
        [1.19, 0.34, 4.0 + 0.8 * rand()],
        [1.5, 0.16, 2.8 + 0.6 * rand()],
        [2.0, 0.13, 2.0 + 0.5 * rand()]
      ]);
    }

    // 第二幕干“嗒/咔”：极短带通噪声 + 偶发陶瓷/木质低频体；偶尔“卡住”式连嗒（至多一层）
    function spawnTick(at, lv, depth) {
      var LV = lv || 1;
      var DEPTH = depth || 0;
      var dur = 0.007 + rand() * 0.011;                       // 7–18 ms
      var src = ctx.createBufferSource(); src.buffer = whiteBuf;
      var off = 0.02 + rand() * Math.max(0.01, whiteBuf.duration - dur - 0.06);
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1150 + 1300 * Math.pow(rand(), 1.2); // 1.15–2.45 kHz，干而细
      bp.Q.value = 2.2 + 2.8 * rand();
      var g = ctx.createGain();
      var amp = (0.85 + 0.65 * rand()) * LV;
      var dec = dur + 0.035 + 0.03 * rand();
      try {
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(amp, at + 0.0012 + 0.0015 * rand());
        g.gain.exponentialRampToValueAtTime(Math.max(0.00001, amp * 0.0015), at + dec);
      } catch (e) { return; }
      src.connect(bp); bp.connect(g); g.connect(wet);
      var cleanup = track([src, bp, g]);
      src.onended = cleanup;
      try { src.start(at, off, dur); } catch (e) { cleanup(); }
      if (rand() < 0.38) {
        var o = ctx.createOscillator(); o.type = 'sine';
        var f0 = 240 + 180 * rand();
        try {
          o.frequency.setValueAtTime(f0 * 1.15, at);
          o.frequency.exponentialRampToValueAtTime(f0, at + 0.03);
        } catch (e) { o = null; }
        if (o) {
          var og = ctx.createGain();
          var op = (0.10 + 0.10 * rand()) * LV;
          try {
            og.gain.setValueAtTime(0, at);
            og.gain.linearRampToValueAtTime(op, at + 0.003);
            og.gain.exponentialRampToValueAtTime(0.00001, at + 0.055 + 0.04 * rand());
          } catch (e) { o = null; }
          if (o) {
            var oc = track([o, og]);
            o.connect(og); og.connect(wet); o.onended = oc;
            try { o.start(at); o.stop(at + 0.13); } catch (e) { oc(); }
          }
        }
      }
      if (DEPTH < 1 && rand() < 0.26) {
        var n = 1 + Math.floor(rand() * 2), delay = 0;
        for (var i = 0; i < n; i++) {
          delay += 0.065 + rand() * 0.10;
          spawnTick(at + delay, lv, DEPTH + 1);
        }
      }
    }

    // 火裂：极短带通噪声脉冲；偶尔低频“噗”与连簇
    function spawnCrackle(at, lv, depth) {
      var LV = lv || 1;
      var DEPTH = depth || 0;
      var dur = 0.012 + Math.pow(rand(), 1.6) * 0.055;
      var src = ctx.createBufferSource();
      src.buffer = whiteBuf;
      var off = 0.02 + rand() * Math.max(0.01, whiteBuf.duration - dur - 0.06);
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 520 + 1600 * Math.pow(rand(), 1.4);
      bp.Q.value = 0.7 + 1.8 * rand();
      var g = ctx.createGain();
      var amp = (0.32 + 0.42 * rand()) * LV;
      var att = 0.0015 + 0.003 * rand();
      try {
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(amp, at + att);
        g.gain.exponentialRampToValueAtTime(Math.max(0.00001, amp * 0.002), at + dur);
      } catch (e) { return; }
      src.connect(bp); bp.connect(g); g.connect(sunPan);
      var cleanup = track([src, bp, g]);
      src.onended = cleanup;
      try { src.start(at, off, dur); } catch (e) { cleanup(); }
      if (rand() < 0.18) {
        var o = ctx.createOscillator(); o.type = 'sine';
        var f0 = 85 + 70 * rand();
        o.frequency.setValueAtTime(f0 * 1.3, at);
        o.frequency.exponentialRampToValueAtTime(f0, at + 0.05);
        var og = ctx.createGain();
        var op = (0.06 + 0.06 * rand()) * LV;
        try {
          og.gain.setValueAtTime(0, at);
          og.gain.linearRampToValueAtTime(op, at + 0.006);
          og.gain.exponentialRampToValueAtTime(0.00001, at + 0.07 + 0.04 * rand());
        } catch (e) { o = null; }
        if (o) {
          var oc = track([o, og]);
          o.connect(og); og.connect(sunPan); o.onended = oc;
          try { o.start(at); o.stop(at + 0.16); } catch (e) { oc(); }
        }
      }
      // 至多一层连簇（1–2 个回声），避免递归级联造成瞬时节点峰值
      if (DEPTH < 1 && rand() < 0.16) {
        var n = 1 + Math.floor(rand() * 2), delay = 0;
        for (var i = 0; i < n; i++) {
          delay += 0.035 + rand() * 0.09;
          spawnCrackle(at + delay, lv, DEPTH + 1);
        }
      }
    }

    // 蜡泪滴落：下滑正弦“plip” + 偶发轻微“嘶”声
    function spawnDrip(at, lv) {
      var LV = lv || 1;
      var f0 = 400 + 380 * rand();
      var f1 = f0 * (0.42 + 0.16 * rand());
      var dur = 0.075 + 0.075 * rand();
      var peak = (0.085 + 0.055 * rand()) * LV;
      var o = ctx.createOscillator(); o.type = 'sine';
      try {
        o.frequency.setValueAtTime(f0, at);
        o.frequency.exponentialRampToValueAtTime(f1, at + dur);
      } catch (e) { return; }
      var g = ctx.createGain();
      var endT = at + dur + 0.10 + 0.08 * rand();
      try {
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(peak, at + 0.006 + 0.008 * rand());
        g.gain.exponentialRampToValueAtTime(Math.max(0.00001, peak * 0.001), endT);
      } catch (e) { return; }
      o.connect(g); g.connect(sunPan);
      var cleanup = track([o, g]);
      o.onended = cleanup;
      try { o.start(at); o.stop(endT + 0.06); } catch (e) { cleanup(); }
      if (rand() < 0.35) spawnSizzle(at + dur * 0.9, (0.10 + 0.08 * rand()) * LV);
    }

    function spawnSizzle(at, lvl) {
      var dur = 0.05 + 0.07 * rand();
      var src = ctx.createBufferSource(); src.buffer = whiteBuf;
      var off = rand() * Math.max(0.01, whiteBuf.duration - dur - 0.04);
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1100 + 900 * rand(); bp.Q.value = 0.6 + 0.8 * rand();
      var g = ctx.createGain();
      try {
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(lvl, at + 0.012);
        g.gain.exponentialRampToValueAtTime(Math.max(0.00001, lvl * 0.001), at + dur);
      } catch (e) { return; }
      src.connect(bp); bp.connect(g); g.connect(sunPan);
      var cleanup = track([src, bp, g]);
      src.onended = cleanup;
      try { src.start(at, off, dur); } catch (e) { cleanup(); }
    }

    /* ---------------- 确定性单次事件：供页面按进度阈值触发（KuzhouAudio.cue） ---------------- */

    // 烙/烫：一记低沉干涩的“烙” + 热嘶（不宏大，中置低体 + 右热嘶）
    function spawnSear(at, lv) {
      var LV = lv || 1;
      // 1) 低沉干涩 thud
      var o = ctx.createOscillator(); o.type = 'sine';
      try {
        o.frequency.setValueAtTime(84, at);
        o.frequency.exponentialRampToValueAtTime(47, at + 0.24);
      } catch (e) { o = null; }
      if (o) {
        var g = ctx.createGain();
        try {
          g.gain.setValueAtTime(0, at);
          g.gain.linearRampToValueAtTime(0.24 * LV, at + 0.018);
          g.gain.exponentialRampToValueAtTime(0.00002, at + 0.62);
          g.gain.setValueAtTime(0, at + 0.64);
        } catch (e) { g = null; }
        if (g) {
          var c1 = track([o, g]);
          o.connect(g); g.connect(wet); o.onended = c1;
          try { o.start(at); o.stop(at + 0.68); } catch (e) { c1(); }
        }
      }
      // 2) 干涩“木/石”触击
      var s1 = ctx.createBufferSource(); s1.buffer = whiteBuf;
      var off1 = 0.03 + rand() * 0.6;
      var b1 = ctx.createBiquadFilter(); b1.type = 'bandpass'; b1.frequency.value = 390; b1.Q.value = 1.1;
      var g1 = ctx.createGain();
      try {
        g1.gain.setValueAtTime(0, at);
        g1.gain.linearRampToValueAtTime(0.5 * LV, at + 0.004);
        g1.gain.exponentialRampToValueAtTime(0.00002, at + 0.10);
      } catch (e) { g1 = null; }
      if (g1) {
        s1.connect(b1); b1.connect(g1); g1.connect(sunPan);
        var c2 = track([s1, b1, g1]); s1.onended = c2;
        try { s1.start(at, off1, 0.055); } catch (e) { c2(); }
      }
      // 3) 热嘶（0.9 s）
      var s2 = ctx.createBufferSource(); s2.buffer = whiteBuf;
      var off2 = rand() * Math.max(0.01, whiteBuf.duration - 0.97);
      var b2 = ctx.createBiquadFilter(); b2.type = 'bandpass'; b2.frequency.value = 1180; b2.Q.value = 0.75;
      var g2 = ctx.createGain();
      try {
        g2.gain.setValueAtTime(0, at + 0.01);
        g2.gain.linearRampToValueAtTime(0.95 * LV, at + 0.10);
        g2.gain.exponentialRampToValueAtTime(0.0001, at + 0.93);
        g2.gain.setValueAtTime(0, at + 0.95);
      } catch (e) { g2 = null; }
      if (g2) {
        s2.connect(b2); b2.connect(g2); g2.connect(sunPan);
        var c3 = track([s2, b2, g2]); s2.onended = c3;
        try { s2.start(at + 0.01, off2, 0.92); } catch (e) { c3(); }
      }
    }

    // 灰烬/炭化：3–5 粒干脆的剥落细响 + 一声很轻的粉状气流
    function spawnAsh(at, lv) {
      var LV = lv || 1;
      var n = 3 + Math.floor(rand() * 3);
      var t = at;
      for (var i = 0; i < n; i++) {
        t += 0.025 + rand() * 0.11;
        var dur = 0.014 + rand() * 0.030;
        var src = ctx.createBufferSource(); src.buffer = whiteBuf;
        var off = 0.03 + rand() * 0.9;
        var bp = ctx.createBiquadFilter();
        bp.type = 'bandpass'; bp.frequency.value = 1300 + 1500 * rand(); bp.Q.value = 1.4 + 1.6 * rand();
        var g = ctx.createGain();
        var peak = (0.40 + 0.40 * rand()) * LV;
        var endT = t + dur + 0.035 + 0.035 * rand();
        try {
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(peak, t + 0.002 + 0.002 * rand());
          g.gain.exponentialRampToValueAtTime(Math.max(0.00001, peak * 0.002), endT);
        } catch (e) { continue; }
        src.connect(bp); bp.connect(g); g.connect(sunPan);
        var c = track([src, bp, g]); src.onended = c;
        try { src.start(t, off, dur); } catch (e) { c(); }
      }
      var s2 = ctx.createBufferSource(); s2.buffer = whiteBuf;
      var off2 = rand() * 0.9;
      var b2 = ctx.createBiquadFilter(); b2.type = 'bandpass'; b2.frequency.value = 640; b2.Q.value = 0.8;
      var g2 = ctx.createGain();
      try {
        g2.gain.setValueAtTime(0, at + 0.02);
        g2.gain.linearRampToValueAtTime(0.20 * LV, at + 0.06);
        g2.gain.exponentialRampToValueAtTime(0.00001, at + 0.22);
      } catch (e) { g2 = null; }
      if (g2) {
        s2.connect(b2); b2.connect(g2); g2.connect(sunPan);
        var c2 = track([s2, b2, g2]); s2.onended = c2;
        try { s2.start(at + 0.02, off2, 0.16); } catch (e) { c2(); }
      }
    }

    // 余烬：极轻的一记干“嗒” + 一点暖体
    function spawnEmber(at, lv) {
      var LV = lv || 1;
      var src = ctx.createBufferSource(); src.buffer = whiteBuf;
      var off = 0.03 + rand() * 0.9;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 980 + 380 * rand(); bp.Q.value = 2.0 + 1.2 * rand();
      var g = ctx.createGain();
      var peak = (0.42 + 0.18 * rand()) * LV;
      try {
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(peak, at + 0.0018);
        g.gain.exponentialRampToValueAtTime(Math.max(0.00001, peak * 0.002), at + 0.075);
      } catch (e) { src = null; }
      if (src) {
        src.connect(bp); bp.connect(g); g.connect(sunPan);
        var c = track([src, bp, g]); src.onended = c;
        try { src.start(at, off, 0.013); } catch (e) { c(); }
      }
      var o = ctx.createOscillator(); o.type = 'sine';
      var f0 = 300 + 60 * rand();
      try {
        o.frequency.setValueAtTime(f0 * 1.25, at);
        o.frequency.exponentialRampToValueAtTime(f0, at + 0.045);
      } catch (e) { o = null; }
      if (o) {
        var og = ctx.createGain();
        var op = (0.06 + 0.03 * rand()) * LV;
        try {
          og.gain.setValueAtTime(0, at);
          og.gain.linearRampToValueAtTime(op, at + 0.004);
          og.gain.exponentialRampToValueAtTime(0.00001, at + 0.11);
        } catch (e) { og = null; }
        if (og) {
          var oc = track([o, og]);
          o.connect(og); og.connect(sunPan); o.onended = oc;
          try { o.start(at); o.stop(at + 0.15); } catch (e) { oc(); }
        }
      }
    }

    var CUE_GAP = { sear: 0.45, ash: 0.35, ember: 0.25 };
    var CUE_SPAWN = { sear: spawnSear, ash: spawnAsh, ember: spawnEmber };
    var cueLast = {};
    // 确定性单次事件；at 为绝对 AudioContext 时间。重复触发过快时返回 false（防抖）。
    function cue(name, at) {
      var k = String(name == null ? '' : name).replace(/^\s+|\s+$/g, '').toLowerCase();
      var fn = CUE_SPAWN[k];
      if (!fn) return false;
      var t = (typeof at === 'number' && isFinite(at)) ? at : (srcNow + 0.025);
      if (t < 0) return false;
      var last = cueLast[k];
      if (last != null && (t - last) < CUE_GAP[k]) return false;
      cueLast[k] = t;
      try { fn(t, 1); } catch (e) { return false; }
      return true;
    }

    var SPAWN = { glass: spawnGlass, resonance: spawnResonance, tick: spawnTick, bell: spawnBell, lean: spawnLean, crackle: spawnCrackle, drip: spawnDrip };

    /* ---------------- scheduling state ---------------- */

    var pFollow = null;
    var lastApplyNow = 0;
    var lastScene = -1;
    var fam = {};
    for (var fi = 0; fi < FAMILIES.length; fi++) {
      fam[FAMILIES[fi].key] = { next: 1e9, prevRate: 0, lastEntry: -10, entry: false };
    }

    function resetSchedule(now) {
      lastScene = -1;
      for (var i = 0; i < FAMILIES.length; i++) {
        var f = fam[FAMILIES[i].key];
        f.next = now + 0.4;
        f.prevRate = 0;
        f.lastEntry = -10;
        f.entry = false;
      }
    }

    function scheduleEvents(now, horizon) {
      var scene = sceneFromP(pFollow);
      var sceneChanged = scene !== lastScene;
      lastScene = scene;
      var pD = toDesignP(pFollow);
      var lvEv = key(pD, W.level);
      for (var i = 0; i < FAMILIES.length; i++) {
        var def = FAMILIES[i], f = fam[def.key];
        var rate = key(pD, def.rate);

        // 离开某幕后取消尚未触发的“入场提示”，避免快速滚过时在后面的幕里堆叠残响
        if (f.entry && sceneChanged && scene !== def.cueIn) {
          f.entry = false;
          f.next = now + 0.4;
          f.prevRate = 0;
        }
        // 进入标志幕：即使密度表尚未升起，也安排一次标志声（玻璃 / 共鸣 / 空钟 / 火裂 / 滴落）
        if (sceneChanged && scene === def.cueIn && (now - f.lastEntry) > 2.0) {
          f.next = Math.min(f.next, now + def.cue[0] + rand() * (def.cue[1] - def.cue[0]));
          f.lastEntry = now;
          f.entry = true;
          if (trace) trace({ type: 'cue', key: def.key, at: +f.next.toFixed(3), now: +now.toFixed(3), rate: +rate.toFixed(4) });
        }

        if (rate <= 0.004) {
          if (f.entry) {
            // 等待入场提示触发（不重置 next）
          } else {
            f.next = now + 0.35;
            f.prevRate = 0;
            continue;
          }
        } else {
          if (f.entry) {
            // 保留入场提示时间
          } else if (f.prevRate <= 0.004) {
            f.next = now + Math.min(6, poisson(rate) + 0.1);
            if (trace) trace({ type: 'sched-first', key: def.key, now: +now.toFixed(3), next: +f.next.toFixed(3), rate: +rate.toFixed(4) });
          } else if (rate > f.prevRate * 1.7 + 0.08) {
            f.next = Math.min(f.next, now + Math.min(6, poisson(rate)));
            if (trace) trace({ type: 'sched-reset', key: def.key, now: +now.toFixed(3), next: +f.next.toFixed(3), rate: +rate.toFixed(4), prevRate: +f.prevRate.toFixed(4) });
          }
          f.prevRate = rate;
        }

        var spacing = Math.max(rate, 0.015);
        var guard = 0;
        while (f.next < now + horizon && guard++ < 32) {
          var at = Math.max(f.next, now + 0.012);
          var fn = SPAWN[def.spawn];
          if (trace) trace({ type: 'event', key: def.key, at: +at.toFixed(3), now: +now.toFixed(3), rate: +rate.toFixed(4), next: +f.next.toFixed(3) });
          // 火裂的幅度随炉火权重变化：第二幕提灯余烬只有 38%，第三幕炉火满幅
          var evLv = (def.key === 'crackle') ? lvEv * (0.38 + 0.62 * key(pD, W.fireG)) : lvEv;
          try { fn(at, evLv); } catch (e) {}
          f.next = at + Math.max(def.gap[0], Math.min(def.gap[1], poisson(spacing)));
          if (trace) trace({ type: 'rearm', key: def.key, at: +at.toFixed(3), next: +f.next.toFixed(3), spacing: +spacing.toFixed(4), prevRate: +f.prevRate.toFixed(4) });
          f.entry = false;
          if (rate <= 0.004) break;   // 密度为 0 时只送达入场提示，随后交给下一 tick 的 rate 逻辑
        }
      }
    }

    /* ---------------- main update ---------------- */

    function apply(now, pTarget, horizon) {
      var p = clamp01(pTarget);
      if (pFollow === null) {
        pFollow = p; lastApplyNow = now;
      } else {
        var dt = now - lastApplyNow;
        if (dt > 0.9) {
          pFollow = p; lastApplyNow = now;
          resetSchedule(now);
        } else if (dt > 0.0001) {
          pFollow += (p - pFollow) * (1 - Math.exp(-dt / P_TAU));
          lastApplyNow = now;
        }
      }
      var q = pFollow;
      var qd = toDesignP(q);   // 设计坐标（权重 / 密度表在旧边界下书写）
      var lv = key(qd, W.level); // 分幕响度校准
      var t = now;
      srcNow = now;

      // slow organic wanderers
      var m1 = lfo(t, 0.021, 0.037, 0.059, 0.4);
      var m2 = lfo(t, 0.016, 0.029, 0.047, 2.2);
      var m3 = lfo(t, 0.019, 0.033, 0.071, 4.1);
      var m4 = lfo(t, 0.024, 0.043, 0.061, 1.3);
      var m5 = lfo(t, 0.011, 0.023, 0.039, 5.0);
      var m6 = lfo(t, 0.014, 0.026, 0.044, 3.3);
      var m7 = lfo(t, 0.026, 0.037, 0.053, 0.9);

      // drone
      srcSet(gLow.gain, A_LOW * key(qd, W.dLow) * (1 + 0.10 * m1) * lv, LAYER_TAU);
      srcSet(gFifth.gain, A_FIFTH * key(qd, W.dFifth) * (1 + 0.14 * m1) * lv, LAYER_TAU);
      srcSet(gMinor.gain, A_MINOR * key(qd, W.dMinor) * (1 + 0.12 * m2) * lv, LAYER_TAU);
      srcSet(gBody.gain, A_BODY * key(qd, W.dBody) * (1 + 0.15 * m2) * lv, LAYER_TAU);
      srcSet(bodyLP.frequency, key(qd, W.dBodyLP) * (1 + 0.10 * m1), 0.38);
      srcSet(oLow.detune, -2 + 2.5 * m2, 0.7);
      srcSet(oFifth.detune, 3 + 7 * m1, 0.7);
      srcSet(oMinor.detune, -2 + 5 * m3, 0.7);
      srcSet(oBody.detune, key(qd, W.dBodyDetune) + 3 * m1, 0.55);

      // earth
      srcSet(gEarth.gain, A_EARTH * key(qd, W.earthG) * (1 + 0.26 * m2 + 0.09 * Math.sin(TWO_PI * 0.34 * t + 1.0)) * lv, LAYER_TAU);
      srcSet(earthLP.frequency, key(qd, W.earthLP) * (1 + 0.12 * m1), 0.42);

      // air
      srcSet(gAir.gain, A_AIR * key(qd, W.airG) * (1 + 0.24 * m3) * lv, LAYER_TAU);
      srcSet(airBP.frequency, key(qd, W.airFC) * (1 + 0.16 * m1), 0.42);
      srcSet(gAirHi.gain, A_AIRHI * key(qd, W.airHiG) * (1 + 0.32 * m4) * lv, LAYER_TAU);
      srcSet(airHiBP.frequency, key(qd, W.airHiFC) * (1 + 0.14 * m4), 0.42);

      // fire
      srcSet(gFire.gain, A_FIRE * key(qd, W.fireG) * (1 + 0.20 * m5) * lv, LAYER_TAU);
      srcSet(fireBP.frequency, key(qd, W.fireFC) * (1 + 0.16 * m2), 0.38);

      // void
      var vw = key(qd, W.voidG);
      srcSet(gVoidA.gain, A_VOID * 0.52 * vw * (1 + 0.18 * m6) * lv, 0.42);
      srcSet(gVoidB.gain, A_VOID * 0.48 * vw * (1 - 0.18 * m6 + 0.08 * m7) * lv, 0.42);
      srcSet(voidB.detune, 9 + 5 * m7, 0.8);

      // metal
      srcSet(gMetal.gain, A_METAL * key(qd, W.metalG) * (1 + 0.16 * m5) * lv, 0.38);
      srcSet(metalOsc.detune, 5 + 9 * m4, 0.8);

      if (horizon > 0) scheduleEvents(now, horizon);
    }

    function resetEvents() {
      for (var i = 0; i < FAMILIES.length; i++) {
        var f = fam[FAMILIES[i].key];
        f.next = 1e9; f.prevRate = 0; f.lastEntry = -10; f.entry = false;
      }
      lastScene = -1;
    }

    // 重历：把内部跟随进度直接对齐到 0 并清空待触发事件，
    // 让各层从当前值直接交叉淡化为“序”的层权重（不穿过中间各幕、不触发过场事件）。
    function rewind(now) {
      pFollow = 0;
      lastApplyNow = now;
      resetSchedule(now);
    }

    function dispose() {
      for (var i = 0; i < allNodes.length; i++) {
        var n = allNodes[i];
        try { if (typeof n.stop === 'function') n.stop(0); } catch (e) {}
      }
      for (var j = 0; j < allNodes.length; j++) { try { allNodes[j].disconnect(); } catch (e) {} }
    }

    return {
      context: ctx,
      nodes: { master: master },
      start: start,
      apply: apply,
      resetEvents: resetEvents,
      rewind: rewind,
      cue: cue,
      dispose: dispose,
      stats: stats
    };
  }

  /* ======================================================================
   * 4. 离线渲染测试钩子（复用同一引擎；OfflineAudioContext.suspend 步进）
   * ==================================================================== */

  function renderOffline(opts) {
    opts = opts || {};
    var Offline = global.OfflineAudioContext || global.webkitOfflineAudioContext;
    if (typeof Offline !== 'function') {
      return Promise.reject(new Error('OfflineAudioContext is not available'));
    }
    var sr = clamp(Math.round(opts.sampleRate || 48000), 8000, 96000);
    var seconds = clamp(opts.seconds || 8, 0.25, 60);
    var length = Math.ceil(seconds * sr);
    var octx;
    try { octx = new Offline(2, length, sr); } catch (e) { return Promise.reject(e); }

    var eng;
    try {
      eng = buildEngine(octx, { offline: true, seed: (opts.seed != null ? opts.seed : 0x4b55) >>> 0, trace: opts.trace });
    } catch (e) { return Promise.reject(e); }

    var volume = (opts.volume != null) ? clamp(opts.volume, 0, 1) : 1;
    var fadeIn = (opts.fadeIn != null) ? Math.max(0, opts.fadeIn) : 0;
    try {
      var mg = eng.nodes.master.gain;
      if (fadeIn > 0) {
        mg.setValueAtTime(0, 0);
        mg.linearRampToValueAtTime(volume * CAL, Math.min(fadeIn, seconds));
      } else {
        mg.setValueAtTime(volume * CAL, 0);
      }
    } catch (e) {}
    eng.start(0);

    // 确定性单次事件（测试用）：opts.cues = [{ t, name }, ...]
    if (opts.cues && opts.cues.length) {
      var cueList = opts.cues.slice(0);
      cueList.sort(function (a, b) { return a.t - b.t; });
      for (var ci = 0; ci < cueList.length; ci++) {
        try { eng.cue(cueList[ci].name, cueList[ci].t); } catch (e) {}
      }
    }

    var pfn = opts.progress;
    if (typeof pfn !== 'function') {
      var fixed = clamp01(typeof pfn === 'number' ? pfn : 0.6);
      pfn = function () { return fixed; };
    }

    var stepFrames = Math.max(128, Math.round(((opts.step || 0.25) * sr) / 128) * 128);
    var horizon = stepFrames / sr + 0.06;
    var totalSteps = Math.floor((length - 128) / stepFrames);
    var errors = [];

    try { eng.apply(0, clamp01(pfn(0, seconds)), horizon); } catch (e) { errors.push(String(e)); }

    for (var k = 1; k <= totalSteps; k++) {
      (function (k) {
        var t = (k * stepFrames) / sr;
        try {
          octx.suspend(t).then(function () {
            try { eng.apply(t, clamp01(pfn(t, seconds)), horizon); } catch (e) { errors.push(String(e)); }
            return octx.resume();
          }).catch(function (e) { errors.push('suspend@' + t + ': ' + e); });
        } catch (e) { errors.push('suspendSchedule@' + t + ': ' + e); }
      })(k);
    }

    var started;
    try { started = octx.startRendering(); } catch (e) { return Promise.reject(e); }
    return Promise.resolve(started).then(function (buf) {
      var L = new Float32Array(buf.length), R = new Float32Array(buf.length);
      try {
        if (typeof buf.copyFromChannel === 'function') {
          buf.copyFromChannel(L, 0, 0);
          buf.copyFromChannel(R, Math.min(1, buf.numberOfChannels - 1), 0);
        } else {
          L.set(buf.getChannelData(0));
          R.set(buf.getChannelData(Math.min(1, buf.numberOfChannels - 1)));
        }
      } catch (e) {
        L.set(buf.getChannelData(0));
        R.set(buf.getChannelData(Math.min(1, buf.numberOfChannels - 1)));
      }
      try { eng.dispose(); } catch (e) {}
      return {
        sampleRate: buf.sampleRate,
        length: buf.length,
        seconds: buf.length / buf.sampleRate,
        left: L,
        right: R,
        errors: errors,
        stats: { persistent: eng.stats.persistent, voicesCreated: eng.stats.voicesCreated, voicePeak: eng.stats.voicePeak },
        cal: CAL
      };
    });
  }

  /* ======================================================================
   * 5. 公开 API / 状态机
   * ==================================================================== */

  var state = {
    supported: false,
    initialized: false,
    enabled: false,
    paused: false,
    hidden: false,
    progress: 0,
    sceneOverride: null,
    sceneIndex: 0,
    volume: 1
  };

  var ctx = null;
  var engine = null;
  var master = null;
  var schedulerTimer = null;
  var suspendTimer = null;
  var suspendToken = 0;
  var applySeq = 0;
  var listeners = [];
  var bound = [];
  var unlocked = false;
  var hasAuditioned = false;
  var lastPushAt = -1;
  var destroyed = false;
  var contextsCreated = 0;
  var contextsClosed = 0;

  function hasWebAudio() {
    try {
      return typeof global.AudioContext === 'function' || typeof global.webkitAudioContext === 'function';
    } catch (e) { return false; }
  }

  function detectHidden() {
    try {
      if (typeof document !== 'undefined') {
        return !!(document.hidden || document.visibilityState === 'hidden');
      }
    } catch (e) {}
    return false;
  }

  function effectiveScene() {
    return state.sceneOverride != null ? state.sceneOverride : sceneFromP(state.progress);
  }

  function effectivePShape() {
    if (state.sceneOverride != null) {
      var sc = SCENES[state.sceneOverride];
      return clamp(state.progress, sc.start + 1e-6, sc.end - 1e-6);
    }
    return clamp01(state.progress);
  }

  function updateScene() {
    var sc = effectiveScene();
    if (sc !== state.sceneIndex) { state.sceneIndex = sc; return true; }
    return false;
  }

  function audibleNow() {
    return !!(state.enabled && !state.paused && !state.hidden);
  }

  function snapshot() {
    var sc = effectiveScene();
    return {
      version: VERSION,
      supported: state.supported,
      initialized: state.initialized,
      enabled: state.enabled,
      paused: state.paused,
      audible: !!(audibleNow() && ctx && ctx.state === 'running'),
      hidden: state.hidden,
      contextState: ctx ? ctx.state : 'none',
      scene: SCENES[sc].id,
      sceneIndex: sc,
      sceneLabel: SCENES[sc].label,
      sceneOverride: state.sceneOverride == null ? null : SCENES[state.sceneOverride].id,
      progress: state.progress,
      effectiveProgress: effectivePShape(),
      volume: state.volume
    };
  }

  function notify() {
    if (!listeners.length) return;
    var snap = snapshot();
    var list = listeners.slice();
    for (var i = 0; i < list.length; i++) {
      try { list[i](snap); } catch (e) {}
    }
  }

  function addBound(target, type, fn, capture) {
    if (!target || !target.addEventListener) return;
    try {
      target.addEventListener(type, fn, capture === true);
      bound.push([target, type, fn, capture === true]);
    } catch (e) {}
  }

  function bindGlobals() {
    if (bound.length) return;
    if (typeof document !== 'undefined') {
      addBound(document, 'visibilitychange', onVisibility, false);
      addBound(document, 'pointerdown', onGesture, true);
      addBound(document, 'touchend', onGesture, true);
      addBound(document, 'keydown', onGesture, true);
      addBound(document, 'click', onGesture, true);
    }
    addBound(global, 'pagehide', onPageHide, false);
    addBound(global, 'pageshow', onPageShow, false);
  }

  function unbindGlobals() {
    for (var i = 0; i < bound.length; i++) {
      var b = bound[i];
      try { b[0].removeEventListener(b[1], b[2], b[3]); } catch (e) {}
    }
    bound.length = 0;
  }

  // ---- master fade ----
  function fadeMasterTo(target, dur) {
    if (!master || !ctx) return;
    var t = ctx.currentTime;
    var g = master.gain;
    var cur = g.value;
    if (typeof cur !== 'number' || !isFinite(cur)) cur = 0;
    try { g.cancelScheduledValues(t); } catch (e) {}
    try {
      g.setValueAtTime(cur, t);
      g.linearRampToValueAtTime(Math.max(0, target), t + Math.max(0.02, dur));
    } catch (e) {
      try { g.value = Math.max(0, target); } catch (e2) {}
    }
  }

  function masterTarget() { return state.volume * CAL; }

  // ---- suspend scheduling ----
  function cancelScheduledSuspend() {
    suspendToken++;
    if (suspendTimer) { clearTimeout(suspendTimer); suspendTimer = null; }
  }

  function scheduleSuspend(delaySec) {
    cancelScheduledSuspend();
    var tok = suspendToken;
    suspendTimer = setTimeout(function () {
      suspendTimer = null;
      if (tok !== suspendToken) return;
      if (audibleNow()) return;
      stopTimer();
      if (!ctx || destroyed) return;
      if (ctx.state === 'running') {
        try {
          var p = ctx.suspend();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        } catch (e) {}
      }
    }, Math.max(0, delaySec * 1000));
  }

  // ---- context ----
  function ensureContext() {
    if (ctx && ctx.state === 'closed') { ctx = null; engine = null; master = null; }
    if (ctx) return true;
    var Ctor = global.AudioContext || global.webkitAudioContext;
    if (typeof Ctor !== 'function') { state.supported = false; return false; }
    try {
      try { ctx = new Ctor({ latencyHint: 'playback' }); } catch (e) { ctx = new Ctor(); }
    } catch (e2) { ctx = null; state.supported = false; return false; }
    unlocked = false;
    hasAuditioned = false;
    lastPushAt = -1;
    contextsCreated++;
    state.supported = true;
    try { ctx.onstatechange = onCtxState; } catch (e) {}
    return true;
  }

  function unlockSilent() {
    if (!ctx) return;
    try {
      var b = ctx.createBuffer(1, 1, ctx.sampleRate);
      var s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination);
      s.start(0);
      try { s.onended = function () { try { s.disconnect(); } catch (e) {} }; } catch (e) {}
    } catch (e) {}
  }

  function resumeContext() {
    if (!ctx) return Promise.resolve(false);
    if (!unlocked) { unlocked = true; unlockSilent(); }
    var p = null;
    try { p = ctx.resume(); } catch (e) {}
    if (!p || typeof p.then !== 'function') return Promise.resolve(!!(ctx && ctx.state === 'running'));
    return p.then(function () { return true; }, function () { return false; });
  }

  function onCtxState() {
    if (ctx && ctx.state === 'running' && engine && !destroyed) {
      if (audibleNow() && !schedulerTimer) {
        startTimer();
        fadeMasterTo(masterTarget(), 0.9);
      } else if (!audibleNow()) {
        // 上下文被外部恢复但当前不应发声：保持静默并尽快挂起
        stopTimer();
        fadeMasterTo(0, 0.1);
        scheduleSuspend(0.2);
      }
    }
    notify();
  }

  // ---- engine / timer ----
  function ensureEngine() {
    if (engine) return true;
    if (!ctx) return false;
    try {
      engine = buildEngine(ctx, { offline: false, seed: (Date.now() ^ 0x9e3779b9) >>> 0 });
      master = engine.nodes.master;
      engine.start(ctx.currentTime + 0.02);
      engine.apply(ctx.currentTime, effectivePShape(), HORIZON);
    } catch (e) {
      engine = null; master = null;
      try { if (global.console && global.console.warn) global.console.warn('[KuzhouAudio] engine init failed', e); } catch (e2) {}
      return false;
    }
    return true;
  }

  function tick() {
    if (!engine || !ctx || !audibleNow()) return;
    lastPushAt = ctx.currentTime;
    try { engine.apply(ctx.currentTime, effectivePShape(), HORIZON); } catch (e) {}
  }

  function startTimer() {
    if (schedulerTimer || !engine) return;
    schedulerTimer = setInterval(tick, TICK_MS);
  }

  function stopTimer() {
    if (schedulerTimer) { clearInterval(schedulerTimer); schedulerTimer = null; }
  }

  // setProgress 时直接下发（若距上次下发 > MIN_PUSH_INTERVAL），让滚动更“跟手”
  function pushProgress(force) {
    if (!engine || !ctx || ctx.state !== 'running' || !audibleNow()) return;
    var now = ctx.currentTime;
    if (!force && lastPushAt >= 0 && now - lastPushAt < MIN_PUSH_INTERVAL) return;
    if (now < lastPushAt && !force) return;
    lastPushAt = now;
    try { engine.apply(now, effectivePShape(), HORIZON); } catch (e) {}
  }

  // ---- core transition ----
  function applyIntent() {
    var seq = ++applySeq;
    var want = audibleNow();
    cancelScheduledSuspend();
    if (!want) {
      // 无论上下文此刻是否已 running（resume 可能仍在 pending），都安排淡出并停表；
      // 若 resume 稍后完成，主增益已指向 0，不会突然出声；定时器会在淡出后 suspend。
      stopTimer();
      if (engine && ctx) {
        var off = !state.enabled;
        fadeMasterTo(0, off ? 0.65 : 0.55);
        scheduleSuspend(off ? 0.72 : 0.62);
      }
      return Promise.resolve(false);
    }
    if (!ensureContext()) return Promise.resolve(false);
    if (!ensureEngine()) return Promise.resolve(false);
    startTimer();
    var resumeP = resumeContext();           // 必须在用户手势调用栈内同步调用
    var dur = hasAuditioned ? 0.9 : 2.0;     // 首次开启 ≥1.5s 淡入
    hasAuditioned = true;
    fadeMasterTo(masterTarget(), dur);
    return resumeP.then(function () {
      if (seq !== applySeq) return audibleNow();
      notify();
      return audibleNow();
    });
  }

  // ---- visibility / lifecycle handlers ----
  function onVisibility() {
    var hidden = detectHidden();
    if (hidden === state.hidden) return;
    state.hidden = hidden;
    notify();
    applyIntent();
  }

  function onPageHide() {
    if (!ctx) return;
    if (ctx.state === 'running' && engine) {
      fadeMasterTo(0, 0.25);
      scheduleSuspend(0.32);
    }
  }

  function onPageShow() {
    var hidden = detectHidden();
    if (state.hidden !== hidden) { state.hidden = hidden; notify(); }
    if (audibleNow()) applyIntent();
  }

  function onGesture() {
    if (!state.enabled || state.paused || state.hidden || destroyed) return;
    if (!ctx || ctx.state === 'running') return;
    resumeContext().then(function () {
      if (audibleNow() && engine) {
        startTimer();
        fadeMasterTo(masterTarget(), 0.9);
        notify();
      }
    });
  }

  function doInit() {
    if (state.initialized) return state.supported;
    state.supported = hasWebAudio();
    state.initialized = true;
    state.hidden = detectHidden();
    if (state.supported) bindGlobals();
    updateScene();
    notify();
    return state.supported;
  }

  // ---- public methods ----
  function init() {
    return Promise.resolve(doInit());
  }

  function setEnabled(v) {
    v = !!v;
    if (v) {
      if (!state.initialized) doInit();
      if (!state.supported) { notify(); return Promise.resolve(false); }
      if (state.enabled) {
        return applyIntent().then(function () { return state.enabled; });
      }
      state.enabled = true;
      updateScene();
      notify();
      return applyIntent().then(function () { return state.enabled; });
    }
    if (!state.enabled) { notify(); return Promise.resolve(false); }
    state.enabled = false;
    updateScene();
    notify();
    return applyIntent().then(function () { return false; });
  }

  function toggle() {
    return setEnabled(!state.enabled);
  }

  function setPaused(v) {
    v = !!v;
    if (state.paused === v) return;
    state.paused = v;
    notify();
    applyIntent();
  }

  function setProgress(p, opts) {
    var v = +p;
    if (!isFinite(v)) return;
    state.progress = clamp01(v);
    var sceneChanged = false;
    if (opts && typeof opts === 'object' && ('scene' in opts)) {
      sceneChanged = applyScene(opts.scene, true);
    }
    var sc = effectiveScene();
    if (sc !== state.sceneIndex) { state.sceneIndex = sc; sceneChanged = true; }
    if (sceneChanged) notify();
    pushProgress(false);
  }

  function resolveSceneId(v) {
    if (v == null) return null;
    if (typeof v === 'number') {
      if (isFinite(v) && Math.floor(v) === v && v >= 0 && v <= 5) return v;
      if (v === -1) return null;
      return undefined;
    }
    if (typeof v === 'string') {
      var s = v.replace(/^\s+|\s+$/g, '').toLowerCase();
      if (Object.prototype.hasOwnProperty.call(SCENE_ALIASES, s)) {
        var idx = SCENE_ALIASES[s];
        return idx < 0 ? null : idx;
      }
    }
    return undefined;
  }

  // 返回 true 表示需要 notify
  function applyScene(v, deferNotify) {
    var idx = resolveSceneId(v);
    if (idx === undefined) return false;
    if (state.sceneOverride === idx) return false;
    state.sceneOverride = idx;
    var sc = effectiveScene();
    var changed = false;
    if (sc !== state.sceneIndex) { state.sceneIndex = sc; changed = true; }
    if (!deferNotify && changed) notify();
    return true;
  }

  function setScene(id) {
    var idx = resolveSceneId(id);
    if (idx !== undefined) {
      var changed = state.sceneOverride !== idx;
      if (changed) {
        state.sceneOverride = idx;
        var sc = effectiveScene();
        if (sc !== state.sceneIndex) { state.sceneIndex = sc; changed = true; }
        notify();
        pushProgress(true);
      }
    }
    return SCENES[effectiveScene()].id;
  }

  function setVolume(v) {
    var x = +v;
    if (!isFinite(x)) return;
    x = clamp01(x);
    if (x === state.volume) return;
    state.volume = x;
    if (engine && ctx && ctx.state === 'running' && audibleNow()) fadeMasterTo(masterTarget(), 0.25);
    notify();
  }

  // 确定性单次事件：sear / ash / ember。仅在声景“正在响”时生效；过快重复触发会被合并（返回 false）。
  function cue(name) {
    if (destroyed || !engine || !ctx || ctx.state !== 'running' || !audibleNow()) return false;
    try { return !!engine.cue(name, ctx.currentTime + 0.025); } catch (e) { return false; }
  }

  function reset() {
    state.progress = 0;
    state.sceneOverride = null;
    if (engine && ctx) {
      try {
        engine.resetEvents();
        engine.rewind(ctx.currentTime);
        // 立即以“序”的权重下发平滑目标：从当前声场直接淡回序，不穿过中间各幕
        engine.apply(ctx.currentTime, effectivePShape(), HORIZON);
        lastPushAt = ctx.currentTime;
      } catch (e) {}
    }
    updateScene();
    notify();
    pushProgress(true);
  }

  function getState() { return snapshot(); }

  function onStateChange(cb) {
    if (typeof cb !== 'function') return function () {};
    listeners.push(cb);
    return function () {
      var i = listeners.indexOf(cb);
      if (i >= 0) listeners.splice(i, 1);
    };
  }

  function destroy() {
    destroyed = true;
    applySeq++;
    stopTimer();
    cancelScheduledSuspend();
    unbindGlobals();
    var oldCtx = ctx, oldEngine = engine, oldMaster = master;
    ctx = null; engine = null; master = null;
    state.enabled = false; state.paused = false; state.progress = 0;
    state.sceneOverride = null; state.sceneIndex = 0; state.volume = 1;
    state.initialized = false;
    hasAuditioned = false; unlocked = false; lastPushAt = -1;
    notify();                 // 让外部 UI 先同步到“已释放”状态；监听器保留，便于 destroy 后重新 init/toggle
    function finish() {
      try { if (oldEngine) oldEngine.dispose(); } catch (e) {}
      try { if (oldCtx && oldCtx.state !== 'closed') { oldCtx.close(); contextsClosed++; } } catch (e) {}
      destroyed = false;
    }
    if (oldCtx && oldMaster && oldCtx.state === 'running') {
      try {
        var t = oldCtx.currentTime;
        var cur = oldMaster.gain.value;
        if (typeof cur !== 'number' || !isFinite(cur)) cur = 0;
        oldMaster.gain.cancelScheduledValues(t);
        oldMaster.gain.setValueAtTime(cur, t);
        oldMaster.gain.linearRampToValueAtTime(0, t + 0.12);
      } catch (e) {}
      return new Promise(function (resolve) {
        setTimeout(function () { finish(); resolve(true); }, 170);
      });
    }
    finish();
    return Promise.resolve(true);
  }

  /* ======================================================================
   * 6. 导出
   * ==================================================================== */

  var KuzhouAudio = {
    version: VERSION,
    init: init,
    toggle: toggle,
    setEnabled: setEnabled,
    setProgress: setProgress,
    setPaused: setPaused,
    setScene: setScene,
    setVolume: setVolume,
    reset: reset,
    cue: cue,
    getState: getState,
    onStateChange: onStateChange,
    destroy: destroy,
    // ---- 测试专用（非公开契约；见 docs/sound.md 与 prototype/audio/tools）----
    __test: {
      scenes: SCENES.map(function (s) { return { id: s.id, index: s.index, label: s.label, start: s.start, end: s.end }; }),
      cal: CAL,
      renderOffline: renderOffline,
      sceneAt: function (p) { return SCENES[sceneFromP(clamp01(p))].id; },
      sceneFromP: function (p) { return sceneFromP(clamp01(p)); },
      // 实时引擎统计（持久节点数 / 已创建瞬态节点数 / 当前活跃瞬态节点数 / 峰值）
      liveStats: function () {
        if (!engine) return null;
        return {
          persistent: engine.stats.persistent,
          voicesCreated: engine.stats.voicesCreated,
          voiceActive: engine.stats.voiceActive,
          voicePeak: engine.stats.voicePeak
        };
      },
      // 实时观测（测试用）：上下文状态、当前主增益、页面可见性、创建/关闭的上下文数
      runtime: function () {
        return {
          contextState: ctx ? ctx.state : 'none',
          currentTime: ctx ? ctx.currentTime : 0,
          masterGain: master ? master.gain.value : null,
          targetGain: masterTarget(),
          audible: !!(audibleNow() && ctx && ctx.state === 'running'),
          hidden: state.hidden,
          pageHidden: detectHidden(),
          visibility: (typeof document !== 'undefined') ? document.visibilityState : 'n/a',
          contextsCreated: contextsCreated,
          contextsClosed: contextsClosed,
          stats: engine ? {
            persistent: engine.stats.persistent,
            voicesCreated: engine.stats.voicesCreated,
            voiceActive: engine.stats.voiceActive,
            voicePeak: engine.stats.voicePeak
          } : null
        };
      }
    }
  };

  global.KuzhouAudio = KuzhouAudio;
  if (typeof module !== 'undefined' && module.exports) { try { module.exports = KuzhouAudio; } catch (e) {} }

})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
