/*!
 * KuzhouMega — 巨型「煎人寿」灼烙叠层模块（苦昼短 · 第三幕）
 * ---------------------------------------------------------------------------
 * 纯原生 WebGL2 + Canvas2D + DOM 回退，无依赖、无外部资源。
 *
 * 视觉：平涂苍白热金（#E7D3A7）的「烙字」——
 *   点燃（0.600 煎 / 0.628 人 / 0.655 寿，各 0.021 → 0.676 前寿完全可读）：先焦黑边/灼缝，再亮起热金字面；
 *   可读窗 0.675–0.715：三字完整、干净、平涂、窄焦边、无描边/无外发光；
 *   炭化（0.715–0.768，寿→人→煎，由右缘/上缘向内吃）：哑光炭黑 + 稀疏断续暗红灼缝；
 *   0.760–0.771：字身（含灬笔画）整体熄灭；
 *   0.754–0.790：四粒灬小余烬（Canvas2D；按连通域定位真实四点的质心，暗红芯+暗金边，约 10–18px，无 bloom），
 *               0.778–0.790 渐熄；0.775–0.790 画面近黑。
 *
 * 输出：透明叠加 canvas（默认固定全屏、pointer-events:none）；不画日/月/水/蜡像。
 * 叠加在 shader 场景 canvas 之上共用同一个全局进度 p 即可。
 *
 * API（window.KuzhouMega 单例）：
 *   KuzhouMega.init(canvasOrSelector, opts?) -> this        // 同步；返回后开始异步建 SDF
 *   KuzhouMega.setProgress(globalP)                          // 0..1 全局进度（与 lead 时间轴一致）
 *   KuzhouMega.setPaused(bool)                               // 暂停冻结（仍可在 setProgress 时重绘）
 *   KuzhouMega.resize()                                      // 也可自动监听 window resize
 *   KuzhouMega.setQuality('high'|'low')
 *   KuzhouMega.destroy()
 *   await KuzhouMega.whenReady()  // { mode:'webgl'|'dom', buildMs }
 * 只读：KuzhouMega.TIMELINE / KuzhouMega.getLayout() / KuzhouMega.state
 *
 * opts: { dom, quality:'high'|'low', fx:true, autoResize:true, hideDom:true,
 *         layoutDom:false, fontStack, onState(state), forceDom:false }
 *  - forceDom:true 跳过 WebGL，强制走 DOM 回退（测试/无 WebGL 环境；我页面用 ?dom=1 暴露）。
 *  - dom: 可读 DOM 回退节点（如 #mega，内含 [data-ch] 或 .mega__ch 子元素）。
 *  - layoutDom: 回退时由模块把 DOM 摆到与 WebGL 相同几何（我的原型页面用 true；
 *               lead 已有 DOM 布局时保持 false，只驱动每字样式）。
 *  - hideDom: WebGL 就绪后把 DOM 巨字隐藏（保留可读文本给读屏；销毁时恢复）。
 *
 * 几何（CSS px，与 art-director 定稿一致）：
 *  横屏：fs = min(0.20W, 0.26H)；字面中心 (0.50W, 0.79H)
 *        → 1440×900 时字面 bbox ≈ x 26–74%、y 67–91%
 *  竖屏：fs = min(0.23W, 0.13H)；字面中心 (0.50W, 0.82H)
 *        → 390×844 时字面 bbox ≈ x 16–84%、y 77–87%
 *  字面中心 = 三字共基线、并集墨迹框中心；alphabetic baseline 约在 0.88H（横屏）。
 *
 * 性能：每帧仅绘制 1 个 quad（~800×320 CSS px 区域）+ ≤~90 个 2D 粒子；
 *       SDF 仅初始化时生成一次（约 0.1–0.4s，桌面）。
 * 降级：无 WebGL2 / 建 SDF 失败 → mode='dom'，逐字驱动 DOM 颜色/透明度，保持可读。
 */
(function (global) {
  'use strict';

  // ---- timeline (global p) - 与 docs/type-system.md 第 4 节保持一致 ----
  var TL = {
    G_IN: [0.598, 0.604],            // 整层淡入
    IGNITE_T: [0.600, 0.628, 0.655], // 煎 / 人 / 寿（0.655 + 0.021 = 0.676，0.675 前寿完全可读）
    IGNITE_D: 0.021,
    CHAR_T: [0.742, 0.728, 0.715],   // 煎 / 人 / 寿（炭化：寿→人→煎）
    CHAR_D: [0.026, 0.028, 0.028],
    ASH: [0.756, 0.790],             // 灰化侵蚀
    FADE: [0.774, 0.790],            // 整层归烬（字身 0.760–0.771 已熄，之后只有小余烬）
    NON_DOTS: [0.760, 0.771],        // 字身整体熄灭（含灬笔画；灬改由 4 粒小余烬接续）
    AFTERGLOW: [0.754, 0.764, 0.778, 0.790], // 4 粒灬小余烬（Canvas2D，暗红芯+暗金边，无 bloom）
    ERODE: [0.756, 0.790],
    GLYPHS: '煎人寿',
    PAD_EM: 0.16
  };

  var FONT_STACK_DEFAULT = '"KZSerifHeavy","Source Han Serif SC Heavy","Source Han Serif SC","Noto Serif SC","Songti SC","STSong","SimSun",serif';
  var COLORS = {
    pale: '#E7D3A7', paleHot: '#FFF0CF',
    charLo: '#141110', charHi: '#2A1D14', ash: '#776858',
    seamLo: '#7c331b', seamHi: '#a8451f', ember: '#a8451f',
    dotCore: '#7e2a14', dotEdge: '#e0a35a'
  };

  // ---- math helpers (JS mirrors of the GLSL) ----
  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mixRgb(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function hexToRgb(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255]; }
  function rgbToCss(c, a) { return 'rgba(' + Math.round(clamp(c[0], 0, 1) * 255) + ',' + Math.round(clamp(c[1], 0, 1) * 255) + ',' + Math.round(clamp(c[2], 0, 1) * 255) + ',' + (a == null ? 1 : a) + ')'; }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- 1D / 2D squared Euclidean distance transform (Felzenszwalb & Huttenlocher) ----
  function edt1d(f, off, stride, n, d, v, z) {
    var k = 0, q, fq, s, vk;
    v[0] = 0; z[0] = -1e18; z[1] = 1e18;
    for (q = 1; q < n; q++) {
      fq = f[off + q * stride];
      for (;;) {
        vk = v[k];
        s = ((fq + q * q) - (f[off + vk * stride] + vk * vk)) / (2 * q - 2 * vk);
        if (s > z[k]) break;
        k--;
      }
      k++; v[k] = q; z[k] = s; z[k + 1] = 1e18;
    }
    k = 0;
    for (q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      vk = v[k];
      d[q] = (q - vk) * (q - vk) + f[off + vk * stride];
    }
    for (q = 0; q < n; q++) f[off + q * stride] = d[q];
  }
  function edt2d(solid, w, h, out) {
    var n = w * h, i, x, y;
    var f = new Float64Array(n);
    for (i = 0; i < n; i++) f[i] = solid[i] ? 0 : 1e12;
    var m = Math.max(w, h);
    var d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
    for (x = 0; x < w; x++) edt1d(f, x, w, h, d, v, z);
    for (y = 0; y < h; y++) edt1d(f, y * w, 1, w, d, v, z);
    for (i = 0; i < n; i++) out[i] = Math.sqrt(f[i]);
  }

  // ---- SDF texture builder (Canvas2D -> RG8: R=signed distance in em, G=灬 dots mask) ----
  function buildGlyphData(CELL, PAD, fontStack, weights) {
    var W = 3 * CELL + 2 * PAD, H = CELL + 2 * PAD;
    var SS = 2;
    var big = document.createElement('canvas');
    big.width = W * SS; big.height = H * SS;
    var bx = big.getContext('2d');
    bx.scale(SS, SS);
    bx.textAlign = 'center';
    bx.textBaseline = 'alphabetic';
    bx.fillStyle = '#fff';

    function fontAt(px, weight) { return (weight || 900) + ' ' + px + 'px ' + fontStack; }

    // 1) union ink box at full size -> one shared baseline for all three glyphs
    bx.font = fontAt(CELL, 900);
    var asc = 0, desc = 0, i, m;
    for (i = 0; i < 3; i++) {
      m = bx.measureText(TL.GLYPHS[i]);
      asc = Math.max(asc, m.actualBoundingBoxAscent || 0);
      desc = Math.max(desc, m.actualBoundingBoxDescent || 0);
    }
    if (!(asc > 0) || !(desc >= 0)) { asc = CELL * 0.8; desc = CELL * 0.1; }
    var baseline = (CELL - (asc + desc)) / 2 + asc; // px from top of cell
    // optical size correction: 人 (index 1) spans the full em and reads larger
    var oscale = [1.0, 0.965, 1.0];
    for (i = 0; i < 3; i++) {
      bx.font = fontAt(CELL * oscale[i], 900);
      bx.fillText(TL.GLYPHS[i], PAD + (i + 0.5) * CELL, PAD + baseline);
    }
    var small = document.createElement('canvas');
    small.width = W; small.height = H;
    var sx = small.getContext('2d', { willReadFrequently: true });
    sx.imageSmoothingEnabled = true;
    sx.imageSmoothingQuality = 'high';
    sx.drawImage(big, 0, 0, W, H);
    var img = sx.getImageData(0, 0, W, H).data;
    var mask = new Uint8Array(W * H);
    for (i = 0; i < W * H; i++) mask[i] = img[i * 4 + 3] >= 128 ? 1 : 0;

    // 2) exact signed distance (em), clamped to ±0.35
    var dOut = new Float32Array(W * H), dIn = new Float32Array(W * H);
    var notMask = new Uint8Array(W * H);
    for (i = 0; i < W * H; i++) notMask[i] = mask[i] ? 0 : 1;
    edt2d(notMask, W, H, dOut);  // for ink pixels: distance to background
    edt2d(mask, W, H, dIn);      // for background pixels: distance to ink

    // 3) find the four 灬 dots of 煎 (bottom connected components in cell 0)
    var dots = new Uint8Array(W * H);
    var comps = [];
    var seen = new Uint8Array(W * H);
    function inCell0(idx) { return (idx % W) >= PAD && (idx % W) < PAD + CELL; }
    var stack = new Int32Array(W * H);
    for (var y0 = 0; y0 < H; y0++) {
      for (var x0 = PAD; x0 < PAD + CELL; x0++) {
        var s0 = y0 * W + x0;
        if (!mask[s0] || seen[s0]) continue;
        var sp = 0, cnt = 0, sumY = 0, sumX = 0;
        stack[sp++] = s0; seen[s0] = 1;
        var pts = [];
        while (sp > 0) {
          var p = stack[--sp]; pts.push(p);
          var py = (p / W) | 0, px = p - py * W;
          cnt++; sumY += py; sumX += px;
          // neighbours (stay inside 煎 cell horizontally)
          var np;
          if (py > 0) { np = p - W; if (mask[np] && !seen[np]) { seen[np] = 1; stack[sp++] = np; } }
          if (py < H - 1) { np = p + W; if (mask[np] && !seen[np]) { seen[np] = 1; stack[sp++] = np; } }
          if (px > PAD) { np = p - 1; if (mask[np] && !seen[np]) { seen[np] = 1; stack[sp++] = np; } }
          if (px < PAD + CELL - 1) { np = p + 1; if (mask[np] && !seen[np]) { seen[np] = 1; stack[sp++] = np; } }
        }
        comps.push({ n: cnt, cx: (sumX / cnt - PAD) / CELL, cy: (sumY / cnt - PAD) / CELL, pts: pts });
      }
    }
    var low = comps.filter(function (c) { return c.cy > 0.80; }).sort(function (a, b) { return b.cy - a.cy; }).slice(0, 4);
    for (i = 0; i < low.length; i++) {
      var pp = low[i].pts;
      for (var j = 0; j < pp.length; j++) dots[pp[j]] = 1;
    }
    // dilate dots by 1px for filtering
    var dotsD = new Uint8Array(dots);
    for (var yy = 1; yy < H - 1; yy++) {
      for (var xx = PAD + 1; xx < PAD + CELL - 1; xx++) {
        var idx = yy * W + xx;
        if (dots[idx]) continue;
        if (dots[idx - 1] || dots[idx + 1] || dots[idx - W] || dots[idx + W]) dotsD[idx] = 1;
      }
    }

    // 4) pack RG8
    var data = new Uint8Array(W * H * 2);
    for (i = 0; i < W * H; i++) {
      var sdist = mask[i] ? dOut[i] : -dIn[i];
      sdist = clamp(sdist / CELL, -0.35, 0.35);
      data[i * 2] = Math.round((0.5 + sdist / (2 * 0.35)) * 255);
      data[i * 2 + 1] = dotsD[i] ? 255 : 0;
    }

    // 5) particle anchor pools (em coords)
    var edgeByCell = [[], [], []], inkByCell = [[], [], []], dotsEdge = [];
    var rnd = mulberry32(20251226);
    for (var y = 1; y < H - 1; y++) {
      for (var x = 1; x < W - 1; x++) {
        var q = y * W + x;
        if (!mask[q]) continue;
        var emx = (x + 0.5 - PAD) / CELL, emy = (y + 0.5 - PAD) / CELL;
        if (emx < 0 || emx >= 3 || emy < 0 || emy >= 1) continue;
        var ci = Math.min(2, Math.floor(emx));
        if (rnd() < 0.35) inkByCell[ci].push([emx, emy]);
        var isEdge = !mask[q - 1] || !mask[q + 1] || !mask[q - W] || !mask[q + W];
        if (isEdge) {
          if (rnd() < 0.55) edgeByCell[ci].push([emx, emy]);
          if (dotsD[q] && rnd() < 0.7) dotsEdge.push([emx, emy]);
        }
      }
    }
    // keep the pools bounded
    function cap(arr, n) { if (arr.length > n) { var out = []; var step = arr.length / n; for (var k = 0; k < n; k++) out.push(arr[Math.floor(k * step)]); return out; } return arr; }
    for (i = 0; i < 3; i++) { edgeByCell[i] = cap(edgeByCell[i], 1200); inkByCell[i] = cap(inkByCell[i], 700); }
    dotsEdge = cap(dotsEdge, 400);
    if (!dotsEdge.length) dotsEdge = edgeByCell[0];

    return {
      W: W, H: H, CELL: CELL, PAD: PAD, data: data,
      pools: { edge: edgeByCell, ink: inkByCell, dots: dotsEdge },
      dotsFound: low.length,
      dotCenters: low.slice().sort(function (a, b) { return a.cx - b.cx; }).map(function (c) { return { x: c.cx, y: c.cy }; })
    };
  }

  // ---- GLSL ----
  var VERT = [
    '#version 300 es',
    'precision highp float;',
    'layout(location=0) in vec2 a_pos;', // 0..1
    'uniform vec4 u_rect;',              // x,y(top-left),w,h in CSS px
    'uniform vec2 u_view;',              // viewport CSS size
    'out vec2 v_uv;',
    'void main(){',
    '  v_uv = a_pos;',
    '  vec2 p = u_rect.xy + a_pos * u_rect.zw;',
    '  vec2 clip = vec2(p.x / u_view.x * 2.0 - 1.0, 1.0 - p.y / u_view.y * 2.0);',
    '  gl_Position = vec4(clip, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FRAG = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 v_uv;',
    'out vec4 fragColor;',
    'uniform sampler2D u_tex;',
    'uniform vec3 u_ign;   // 煎 人 寿',
    'uniform vec3 u_char;  // 煎 人 寿',
    'uniform float u_p;',
    'uniform float u_time;',
    'uniform float u_galpha;',
    'uniform float u_padEm;',
    'uniform float u_quality;', // 1 = high, 0 = low
    '',
    'const float RANGE = 0.35;',
    '',
    'float sstep(float a, float b, float x){ float t = clamp((x-a)/(b-a), 0.0, 1.0); return t*t*(3.0-2.0*t); }',
    'float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }',
    'float vnoise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); vec2 u=f*f*(3.0-2.0*f);',
    '  return mix(mix(hash21(i), hash21(i+vec2(1.0,0.0)), u.x), mix(hash21(i+vec2(0.0,1.0)), hash21(i+vec2(1.0,1.0)), u.x), u.y); }',
    'float fbm4(vec2 p){ float s=0.0; float a=0.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.0+vec2(11.3,7.7); a*=0.5; } return s/0.9375; }',
    'float fbm3(vec2 p){ float s=0.0; float a=0.5; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=p*2.0+vec2(11.3,7.7); a*=0.5; } return s/0.875; }',
    'float fbm2(vec2 p){ float s=0.0; float a=0.5; for(int i=0;i<2;i++){ s+=a*vnoise(p); p=p*2.0+vec2(11.3,7.7); a*=0.5; } return s/0.75; }',
    '',
    'void main(){',
    '  vec4 tx = texture(u_tex, v_uv);',
    '  float sd = (tx.r - 0.5) * 2.0 * RANGE;',
    '  // G channel (the four 灬 dots of 煎) is read by the Canvas2D ember layer, not here.',
    '  vec2 em = vec2(v_uv.x * (3.0 + 2.0*u_padEm) - u_padEm, v_uv.y * (1.0 + 2.0*u_padEm) - u_padEm);',
    '  float gi = clamp(floor(em.x), 0.0, 2.0);',
    '  float lx = clamp(em.x - gi, 0.0, 1.0);',
    '  float gy = clamp(em.y, 0.0, 1.0);',
    '  float I = gi < 0.5 ? u_ign.x : (gi < 1.5 ? u_ign.y : u_ign.z);',
    '  float C = gi < 0.5 ? u_char.x : (gi < 1.5 ? u_char.y : u_char.z);',
    '  float drift = (0.5 + 0.5 * u_quality) * u_time;',
    '',
    '  float n1 = fbm4(em * 2.1 + vec2(1.7, 2.3) + vec2(0.010, -0.016) * drift);',
    '  float n2 = fbm4(em * 5.6 + vec2(-0.4, 0.8) + vec2(-0.020, 0.012) * drift);',
    '  float n3 = fbm3(em * 17.0 + vec2(0.3, 0.7));',
    '',
    '  float aa = max(0.0009, 0.68 * fwidth(sd));',
    '',
    '  // ---- charring field: eats from right / top edges; per-char order ----',
    '  // thin, irregular scorched edge (kept narrow so the readable face stays clean & flat)',
    '  float baseDepth = 0.010 + 0.020 * sstep(0.30, 0.76, n1);',
    '  float charDepth = baseDepth + C * (0.21 + 0.045 * lx + 0.02 * (1.0 - gy)) + (n2 - 0.5) * (0.014 + 0.028 * C);',
    '  float charred = 1.0 - sstep(-0.010, 0.010, sd - charDepth);',
    '  float charFront = exp(-pow((sd - charDepth) / 0.014, 2.0)) * sstep(0.05, 0.32, C) * (1.0 - sstep(0.86, 0.99, C));',
    '',
    '  // ---- notches / curled edges while charring + ash erosion late ----',
    '  float ero = 0.008 * sstep(0.55, 0.85, n3) * sstep(0.15, 0.6, C) * (0.4 + 0.6 * sstep(0.3, 0.7, n2));',
    '  float ashT = sstep(0.756, 0.790, u_p);',
    '  ero += ashT * (0.07 + 0.30 * sstep(0.30, 0.82, n2) + 0.06 * (1.0 - gy));',
    '  float sdE = sd - ero;',
    '  float inside = sstep(-aa, aa, sdE);',
    '',
    '  // ---- ignition: charred silhouette + seams first, then the pale face ignites ----',
    '  float charReveal = sstep(0.0, 0.26, I - 0.10 * (1.0 - gy) - 0.10 * (n1 - 0.5));',
    '  float paleReveal = sstep(0.25, 0.92, I - 0.10 * (n1 - 0.5) + 0.04 * (n2 - 0.5));',
    '  float galpha = u_galpha;',
    '  // the whole glyph body (dots included) extinguishes 0.760–0.771; four small embers take over',
    '  float lifeFade = 1.0 - sstep(0.760, 0.771, u_p);',
    '',
    '  // ---- flat pale hot face #E7D3A7 (same hue, <=8% lightness variation) ----',
    '  vec3 pale = vec3(0.906, 0.827, 0.655);',
    '  pale *= 0.965 + 0.045 * n3 + 0.018 * (n1 - 0.5);',
    '  float flash = sstep(0.30, 0.62, I) * (1.0 - sstep(0.68, 0.98, I)) * (1.0 - C);',
    '  pale = mix(pale, vec3(1.0, 0.941, 0.812), 0.42 * flash);',
    '',
    '  // ---- matte charcoal #141110–#2A1D14 with ash-grey dusting ----',
    '  vec3 charC = mix(vec3(0.078, 0.067, 0.063), vec3(0.145, 0.106, 0.078), clamp(0.28 + 0.44 * n3 + 0.26 * (n1 - 0.5), 0.0, 1.0));',
    '  float ashAmt = sstep(0.730, 0.776, u_p) * (0.34 + 0.38 * n2);',
    '  charC = mix(charC, vec3(0.435, 0.384, 0.330), clamp(ashAmt, 0.0, 1.0));',
    '',
    '  // ---- fine, broken dark-red seams (#A34A26) — sparse, matte, never lava ----',
    '  float sn = fbm4(vec2(em.x * 3.6 + 0.5 * n1, em.y * 3.6 - 0.4 * n2) + vec2(0.006, -0.010) * drift);',
    '  float ridge = 1.0 - abs(sn * 2.0 - 1.0);',
    '  float gap = sstep(0.54, 0.78, fbm3(em * 7.8 + vec2(3.0, 1.0)));',
    '  float seam = sstep(0.92, 0.99, ridge + 0.06 * (n3 - 0.5)) * gap;',
    '  float seamI = charred * (0.08 + 0.66 * sstep(0.06, 0.36, C)) * (0.22 + 0.78 * max(charFront, sstep(0.45, 0.85, C) * 0.32));',
    '  seam *= seamI * 0.68;',
    '  vec3 seamCol = mix(vec3(0.368, 0.157, 0.086), vec3(0.549, 0.231, 0.114), clamp(0.20 + 0.50 * charFront + 0.30 * sstep(0.6, 1.0, C), 0.0, 1.0));',
    '  float edgeBurn = exp(-pow((sd - charDepth) / 0.0040, 2.0)) * sstep(0.02, 0.22, C) * 0.30;',
    '',
    '  // ---- compose body ----',
    '  vec3 body = mix(pale, charC, charred);',
    '  body += seamCol * clamp(seam + edgeBurn * 0.50, 0.0, 1.0);',
    '',
    '  // ---- alpha masks ----',
    '  float charA = inside * charred * charReveal;',
    '  float paleA = inside * (1.0 - charred) * paleReveal * charReveal;',
    '  float bodyA = (charA + paleA) * galpha * lifeFade;',
    '  float seamA = inside * seam * sstep(0.0, 0.15, I) * galpha * lifeFade;',
    '',
    '  // ---- narrow contact shadow; faint ember light only while seams are burning ----',
    '  float outside = max(-sd, 0.0);',
    '  float sockA = exp(-outside / 0.016) * 0.10 * galpha * (0.35 + 0.65 * paleReveal) * lifeFade;',
    '  float emberA = exp(-outside / 0.020) * 0.10 * charFront * galpha * lifeFade;',
    '',
    '  vec3 prem = body * bodyA + seamCol * (seamA * 0.50) + vec3(0.549, 0.231, 0.114) * emberA;',
    '  float aTotal = clamp(bodyA + seamA * 0.34 + sockA + emberA, 0.0, 1.0);',
    '  // dithering against banding on near-black gradients',
    '  float dth = (hash21(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) / 255.0;',
    '  fragColor = vec4(max(prem + dth * aTotal, 0.0), aTotal);',
    '}'
  ].join('\n');

  // ---- singleton state ----
  var S = {
    inited: false, glCanvas: null, gl: null, prog: null, tex: null, vao: null, buffers: null,
    loc: null, fx: null, fxCtx: null,
    quality: 'high', paused: true, p: 0, time: 0, lastTs: 0, raf: 0,
    dpr: 1, viewW: 0, viewH: 0, layout: null, dirty: true,
    mode: 'pending', glyph: null, ready: false, readyResolve: null, readyPromise: null,
    opts: null, dom: null, domChars: [], domOrig: [], particles: null,
    fontsLoaded: false, hiddenDom: false, resizeHandler: null, visHandler: null,
    startTs: 0, buildMs: 0, frames: 0, reduced: false
  };

  function rafLoop(ts) {
    if (!S.inited) return;
    S.raf = global.requestAnimationFrame(rafLoop);
    if (!S.lastTs) S.lastTs = ts;
    var dt = Math.min(0.05, Math.max(0, (ts - S.lastTs) / 1000));
    S.lastTs = ts;
    var running = !S.paused;
    if (running) S.time += dt;
    if (!S.dirty && !running) return;
    // low quality: cap to ~30fps
    if (S.quality === 'low' && running) {
      S._acc = (S._acc || 0) + dt;
      if (S._acc < 0.030 && !S.dirty) return;
      S._acc = 0;
    }
    S.dirty = false;
    render();
  }

  function computeLayout() {
    var W = S.viewW, H = S.viewH;
    var portrait = H > W * 1.15;
    var fs, cx, cy;
    if (portrait) {
      fs = Math.min(0.23 * W, 0.13 * H);
      cx = 0.5 * W; cy = 0.82 * H;
    } else {
      fs = Math.min(0.20 * W, 0.26 * H);
      cx = 0.5 * W; cy = 0.79 * H;
    }
    var pad = TL.PAD_EM * fs;
    return { portrait: portrait, fs: fs, cx: cx, cy: cy, x: cx - 1.5 * fs - pad, y: cy - 0.5 * fs - pad, w: 3 * fs + 2 * pad, h: fs + 2 * pad };
  }

  function resize() {
    if (!S.inited) return;
    var W = global.innerWidth || 1, H = global.innerHeight || 1;
    S.viewW = W; S.viewH = H;
    var dpr = Math.min(global.devicePixelRatio || 1, S.quality === 'low' ? 1 : 2);
    S.dpr = dpr;
    S.layout = computeLayout();
    if (S.glCanvas) {
      var cw = Math.max(1, Math.round(W * dpr)), ch = Math.max(1, Math.round(H * dpr));
      if (S.glCanvas.width !== cw || S.glCanvas.height !== ch) { S.glCanvas.width = cw; S.glCanvas.height = ch; }
    }
    if (S.fx) {
      var fw = Math.max(1, Math.round(W * dpr)), fh = Math.max(1, Math.round(H * dpr));
      if (S.fx.width !== fw || S.fx.height !== fh) { S.fx.width = fw; S.fx.height = fh; }
    }
    if (S.gl) S.gl.viewport(0, 0, S.glCanvas.width, S.glCanvas.height);
    if (S.dom && S.opts && S.opts.layoutDom) layoutDom();
    S.dirty = true;
    if (S.paused) render();
  }

  // ---- DOM fallback / semantic text ----
  function collectDom() {
    S.dom = null; S.domChars = []; S.domOrig = [];
    var dom = S.opts && S.opts.dom;
    if (typeof dom === 'string') dom = document.querySelector(dom);
    if (!dom) return;
    S.dom = dom;
    var nodes = dom.querySelectorAll('[data-ch], .mega__ch');
    if (!nodes.length) nodes = dom.querySelectorAll('.mega__glyph');
    S.domChars = Array.prototype.slice.call(nodes, 0, 3);
    for (var i = 0; i < S.domChars.length; i++) S.domOrig.push(S.domChars[i].getAttribute('style') || '');
  }

  function layoutDom() {
    if (!S.dom || !S.layout) return;
    var L = S.layout;
    S.dom.style.position = 'fixed';
    S.dom.style.left = (L.cx - 1.5 * L.fs) + 'px';
    S.dom.style.top = (L.cy - 0.5 * L.fs) + 'px';
    S.dom.style.width = (3 * L.fs) + 'px';
    S.dom.style.height = L.fs + 'px';
    S.dom.style.fontSize = L.fs + 'px';
    S.dom.style.margin = '0';
    S.dom.style.zIndex = 'auto';
    for (var i = 0; i < S.domChars.length; i++) {
      var el = S.domChars[i];
      el.style.display = 'inline-block';
      el.style.width = '1em';
      el.style.height = '1em';
      el.style.lineHeight = '1';
      el.style.textAlign = 'center';
      el.style.fontSize = '1em';
    }
  }

  function hideDomForGl(hide) {
    if (!S.dom) return;
    if (hide) {
      if (S.domOrig[0] === '' || true) {
        S.dom.style.visibility = 'hidden';
        S.hiddenDom = true;
      }
    } else if (S.hiddenDom) {
      S.dom.style.visibility = '';
      S.hiddenDom = false;
    }
  }

  function applyDom(p, timeline) {
    if (!S.dom) return;
    var t = timeline || timelineAt(p);
    var ga = t.galpha;
    var face = hexToRgb(COLORS.pale), hot = hexToRgb(COLORS.paleHot), chLo = hexToRgb(COLORS.charLo), chHi = hexToRgb(COLORS.charHi);
    var ember = [0.74, 0.31, 0.13], dotC = [0.66, 0.24, 0.10];
    // root vars for lead CSS
    if (S.dom.style) {
      S.dom.style.setProperty('--mega-p', p.toFixed(4));
      S.dom.style.setProperty('--mega-ga', ga.toFixed(3));
    }
    for (var i = 0; i < S.domChars.length; i++) {
      var el = S.domChars[i];
      var I = t.ign[i], C = t.char[i];
      var cr = sstep(0.0, 0.26, I);
      var pr = sstep(0.25, 0.92, I);
      var op = ga * (I > 0 ? (0.0 + cr * (0.35 + 0.65 * pr)) : 0);
      // late: DOM fallback keeps 煎 faint a little longer (Canvas2D dot embers are not available here)
      var lateFade = 1 - sstep(TL.NON_DOTS[0], TL.NON_DOTS[1], p);
      if (i === 0) {
        op = Math.max(op, ga * (1 - sstep(0.776, 0.790, p)) * (p > 0.756 ? 0.85 : 0));
      } else {
        op *= lateFade;
      }
      if (p > 0.792) op = 0;
      el.style.opacity = clamp(op, 0, 1).toFixed(3);
      var col;
      if (i === 0 && p > 0.752) {
        var ag = sstep(TL.AFTERGLOW[0], TL.AFTERGLOW[1], p) * (1 - sstep(TL.AFTERGLOW[2], TL.AFTERGLOW[3], p));
        col = mixRgb(mixRgb(face, chLo, C), dotC, ag * 0.55);
      } else {
        col = mixRgb(face, C > 0.5 ? chHi : chLo, clamp(C * 1.15, 0, 1));
        if (I > 0 && cr > 0) col = mixRgb([0.16, 0.11, 0.09], col, clamp(pr * 1.05, 0, 1));
      }
      el.style.color = rgbToCss(col, 1);
      el.style.webkitTextStroke = '0';
      var glow = clamp(0.10 * C + 0.22 * t.charFront[i], 0, 0.5);
      el.style.textShadow = glow > 0.02 ? '0 0 ' + (0.10 * S.layout.fs).toFixed(1) + 'px rgba(168,69,31,' + glow.toFixed(2) + ')' : 'none';
      el.style.setProperty('--gi', I.toFixed(3));
      el.style.setProperty('--gc', C.toFixed(3));
    }
  }

  // ---- timeline -> uniforms ----
  function timelineAt(p) {
    var ign = [0, 0, 0], ch = [0, 0, 0], i;
    for (i = 0; i < 3; i++) {
      ign[i] = sstep(0, 1, clamp((p - TL.IGNITE_T[i]) / TL.IGNITE_D, 0, 1));
      ch[i] = sstep(0, 1, clamp((p - TL.CHAR_T[i]) / TL.CHAR_D[i], 0, 1));
    }
    var galpha = sstep(TL.G_IN[0], TL.G_IN[1], p) * (1 - sstep(TL.FADE[0], TL.FADE[1], p));
    var afterglow = sstep(TL.AFTERGLOW[0], TL.AFTERGLOW[1], p) * (1 - sstep(TL.AFTERGLOW[2], TL.AFTERGLOW[3], p));
    var ash = sstep(TL.ASH[0], TL.ASH[1], p);
    var front = [0, 0, 0];
    for (i = 0; i < 3; i++) front[i] = sstep(0.03, 0.28, ch[i]) * (1 - sstep(0.86, 0.99, ch[i]));
    return { ign: ign, char: ch, galpha: galpha, afterglow: afterglow, ash: ash, charFront: front };
  }

  // ---- particles (Canvas2D, deterministic in p) ----
  function buildParticles() {
    var rnd = mulberry32(91357);
    var high = S.quality !== 'low';
    var nEmber = high ? 84 : 44, nAsh = high ? 26 : 12;
    var i, b;
    var embers = [], ashes = [];
    for (i = 0; i < nEmber; i++) {
      b = 0.598 + 0.186 * Math.pow(rnd(), 0.95);
      embers.push({
        birth: b,
        life: 0.016 + 0.030 * rnd(),
        cell: b < 0.630 ? 0 : (b < 0.660 ? 1 : (b < 0.716 ? 2 : (b < 0.765 ? Math.floor(rnd() * 3) : 0))),
        late: b >= 0.760,
        r1: rnd(), r2: rnd(), r3: rnd(), r4: rnd(),
        vx: (rnd() - 0.5) * 34, vy: -(16 + 72 * rnd()),
        size: 1.0 + 1.8 * rnd(), phase: rnd() * 6.28
      });
    }
    for (i = 0; i < nAsh; i++) {
      b = 0.722 + 0.062 * rnd();
      ashes.push({
        birth: b, life: 0.026 + 0.026 * rnd(),
        cell: Math.floor(rnd() * 3), r1: rnd(), r2: rnd(),
        vx: (rnd() - 0.6) * 42, vy: (rnd() - 0.25) * 38,
        size: 1.6 + 2.6 * rnd(), phase: rnd() * 6.28, spin: (rnd() - 0.5) * 5
      });
    }
    S.particles = { embers: embers, ashes: ashes, pool: null };
  }

  function anchorFor(cell, late, r) {
    var pool = S.glyph && S.glyph.pools;
    if (!pool) return [1.5, 0.5];
    var arr;
    if (late && pool.dots.length) arr = pool.dots;
    else if (r < 0.72) arr = pool.edge[cell] && pool.edge[cell].length ? pool.edge[cell] : pool.edge[0];
    else arr = pool.ink[cell] && pool.ink[cell].length ? pool.ink[cell] : pool.ink[0];
    if (!arr || !arr.length) return [1.5, 0.5];
    return arr[Math.floor((r % 1) * arr.length) % arr.length];
  }

  function drawFx(p, t, time) {
    if (!S.fxCtx || !S.layout) return;
    var ctx = S.fxCtx, L = S.layout, dpr = S.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, S.fx.width, S.fx.height);
    if (p < 0.596 || p > 0.794 || !S.glyph) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var active = 0, i, q, age, r;
    var emberCols = [[242, 200, 138], [224, 163, 90], [201, 118, 47], [160, 74, 30]];
    // embers (additive)
    ctx.globalCompositeOperation = 'lighter';

    // ---- the four 灬 embers: 4 small coals (≈10–18px incl. soft rim), dark-red core + dark-gold rim,
    //      no bloom, no full-size glyph strokes; they fade before 0.790 ----
    if (p > 0.752 && S.glyph.dotCenters && S.glyph.dotCenters.length) {
      var dcLife = sstep(0.754, 0.766, p) * (1 - sstep(0.778, 0.790, p));
      if (dcLife > 0.002) {
        var dcScale = L.fs / 234;
        var dcTimes = [1.0, 0.74, 0.88, 0.6];
        var dcSway = [-1.0, 0.6, -0.4, 1.1];
        for (var d = 0; d < S.glyph.dotCenters.length; d++) {
          var dc = S.glyph.dotCenters[d];
          var bx = L.cx + (dc.x - 1.5) * L.fs;
          var by = L.cy + (dc.y - 0.5) * L.fs;
          var age = clamp((p - 0.760) / 0.030, 0, 1);
          var fx = bx + dcSway[d % 4] * 2.2 * age * dcScale + Math.sin(time * 1.1 + d * 1.9) * 1.4 * dcScale;
          var fy = by - age * (4.5 + d * 1.3) * dcScale + Math.sin(time * 2.3 + d * 2.7) * 1.0;
          var br = dcLife * dcTimes[d % 4] * (0.82 + 0.18 * Math.sin(time * 6.5 + d * 2.2));
          var R = (3.7 + (d % 2) * 0.8) * Math.max(0.55, dcScale);
          // soft dark-gold rim (small, low alpha — no bloom)
          ctx.fillStyle = 'rgba(196,130,64,' + (0.16 * br).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(fx, fy, R * 2.2, 0, 6.2832); ctx.fill();
          // dark-red coal body
          ctx.fillStyle = 'rgba(168,56,24,' + (0.62 * br).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(fx, fy, R * 1.18, 0, 6.2832); ctx.fill();
          // core
          ctx.fillStyle = 'rgba(206,92,42,' + (0.62 * br).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(fx - 0.4, fy - 0.4, R * 0.6, 0, 6.2832); ctx.fill();
        }
      }
    }

    var embers = S.particles.embers;
    for (i = 0; i < embers.length; i++) {
      q = embers[i];
      age = (p - q.birth) / q.life;
      if (age <= 0 || age >= 1) continue;
      var a = anchorFor(q.cell, q.late, q.r1);
      var sx = L.cx + (a[0] - 1.5) * L.fs;
      var sy = L.cy + (a[1] - 0.5) * L.fs;
      var rise = age * age * 0.55 + age * 0.45;
      var x = sx + q.vx * age * (L.fs / 234) + Math.sin(age * 7.0 + q.phase + time * 0.8) * 5 * age;
      var y = sy + q.vy * rise * (L.fs / 234);
      var fade = Math.pow(Math.sin(Math.PI * clamp(age, 0, 1)), 0.75);
      var sz = q.size * (0.6 + 0.4 * (1 - age)) * (0.6 + 0.4 * L.fs / 234);
      var ci = Math.min(3, Math.floor(q.r2 * 4 + age * 2.2));
      var col = emberCols[ci];
      var tw = 0.72 + 0.28 * Math.sin(time * 5.0 + q.r3 * 40.0);
      // soft halo
      ctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (0.10 * fade * tw).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x, y, sz * 3.2, 0, 6.2832); ctx.fill();
      // core
      ctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (0.72 * fade * tw).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x, y, sz, 0, 6.2832); ctx.fill();
      active++;
    }
    // ash flakes (normal)
    ctx.globalCompositeOperation = 'source-over';
    var ashes = S.particles.ashes;
    for (i = 0; i < ashes.length; i++) {
      q = ashes[i];
      age = (p - q.birth) / q.life;
      if (age <= 0 || age >= 1) continue;
      var a2 = anchorFor(q.cell, false, q.r1);
      var x2 = L.cx + (a2[0] - 1.5) * L.fs + q.vx * age * (L.fs / 234) + Math.sin(age * 5 + q.phase) * 3;
      var y2 = L.cy + (a2[1] - 0.5) * L.fs + q.vy * age * (L.fs / 234);
      var fade2 = Math.pow(Math.sin(Math.PI * clamp(age, 0, 1)), 0.6);
      var sz2 = q.size * (0.7 + 0.3 * (1 - age)) * (0.6 + 0.4 * L.fs / 234);
      ctx.save();
      ctx.translate(x2, y2); ctx.rotate(q.phase + q.spin * age);
      ctx.fillStyle = 'rgba(176,159,136,' + (0.42 * fade2).toFixed(3) + ')';
      ctx.fillRect(-sz2, -sz2 * 0.42, sz2 * 2, sz2 * 0.84);
      ctx.restore();
      active++;
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---- WebGL setup ----
  function initGL() {
    var canvas = S.glCanvas;
    var gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) return false;
    S.gl = gl;
    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        var log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error('shader compile: ' + log);
      }
      return sh;
    }
    var vs = compile(gl.VERTEX_SHADER, VERT);
    var fs = compile(gl.FRAGMENT_SHADER, FRAG);
    var prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('program link: ' + gl.getProgramInfoLog(prog));
    }
    gl.deleteShader(vs); gl.deleteShader(fs);
    S.prog = prog;
    S.loc = {
      u_tex: gl.getUniformLocation(prog, 'u_tex'),
      u_ign: gl.getUniformLocation(prog, 'u_ign'),
      u_char: gl.getUniformLocation(prog, 'u_char'),
      u_p: gl.getUniformLocation(prog, 'u_p'),
      u_time: gl.getUniformLocation(prog, 'u_time'),
      u_galpha: gl.getUniformLocation(prog, 'u_galpha'),
      u_padEm: gl.getUniformLocation(prog, 'u_padEm'),
      u_quality: gl.getUniformLocation(prog, 'u_quality'),
      u_rect: gl.getUniformLocation(prog, 'u_rect'),
      u_view: gl.getUniformLocation(prog, 'u_view')
    };
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    S.vao = vao; S.buffers = { quad: buf };
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    return true;
  }

  function uploadGlyph() {
    var gl = S.gl, g = S.glyph;
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, g.W, g.H, 0, gl.RG, gl.UNSIGNED_BYTE, g.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // LINEAR (no mipmaps): keeps the SDF silhouette crisp at the ~2.5x minification of the overlay quad;
    // edge AA is analytic via fwidth(sd) in the fragment shader.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    S.tex = tex;
  }

  function render() {
    if (!S.inited) return;
    var p = S.p;
    var t = timelineAt(p);
    if (S.gl && S.prog && S.tex && S.layout) {
      var gl = S.gl, L = S.layout;
      gl.viewport(0, 0, S.glCanvas.width, S.glCanvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (t.galpha > 0.0005 || p > 0.596) {
        gl.useProgram(S.prog);
        gl.bindVertexArray(S.vao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, S.tex);
        gl.uniform1i(S.loc.u_tex, 0);
        gl.uniform3f(S.loc.u_ign, t.ign[0], t.ign[1], t.ign[2]);
        gl.uniform3f(S.loc.u_char, t.char[0], t.char[1], t.char[2]);
        gl.uniform1f(S.loc.u_p, p);
        gl.uniform1f(S.loc.u_time, S.time);
        gl.uniform1f(S.loc.u_galpha, t.galpha);
        gl.uniform1f(S.loc.u_padEm, TL.PAD_EM);
        gl.uniform1f(S.loc.u_quality, S.quality === 'low' ? 0 : 1);
        gl.uniform4f(S.loc.u_rect, L.x, L.y, L.w, L.h);
        gl.uniform2f(S.loc.u_view, S.viewW, S.viewH);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    if (S.mode === 'dom') applyDom(p, t);
    if (S.fx && S.opts.fx !== false) drawFx(p, t, S.time);
    S.frames++;
  }

  // ---- DOM 2D fx canvas ----
  function ensureFx() {
    if (!S.opts || S.opts.fx === false) return;
    if (S.fx) return;
    var c = document.createElement('canvas');
    c.className = 'kuzhou-mega-fx';
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:inherit;';
    // place right after the gl canvas so it shares stacking context
    var parent = S.glCanvas.parentNode;
    if (parent && S.glCanvas.nextSibling) parent.insertBefore(c, S.glCanvas.nextSibling);
    else if (parent) parent.appendChild(c);
    else document.body.appendChild(c);
    // sit directly above the glyph canvas: inherit its computed stacking order (+1)
    try {
      var z = global.getComputedStyle(S.glCanvas).zIndex;
      var zn = parseInt(z, 10);
      c.style.zIndex = isNaN(zn) ? '10' : String(zn + 1);
    } catch (e) { c.style.zIndex = '10'; }
    S.fx = c;
    S.fxCtx = c.getContext('2d');
  }

  // ---- public API ----
  var API = {
    TIMELINE: TL,
    COLORS: COLORS,
    get state() {
      return {
        mode: S.mode, ready: S.ready, quality: S.quality, paused: S.paused, p: S.p,
        buildMs: Math.round(S.buildMs), frames: S.frames, dotsFound: S.glyph ? S.glyph.dotsFound : 0,
        layout: S.layout ? { fs: +S.layout.fs.toFixed(1), cx: +S.layout.cx.toFixed(1), cy: +S.layout.cy.toFixed(1), x: +S.layout.x.toFixed(1), y: +S.layout.y.toFixed(1), w: +S.layout.w.toFixed(1), h: +S.layout.h.toFixed(1), portrait: S.layout.portrait } : null
      };
    },
    getLayout: function () { return S.layout ? JSON.parse(JSON.stringify(S.layout)) : null; },
    init: function (canvasOrSelector, opts) {
      if (S.inited) API.destroy();
      opts = opts || {};
      var canvas = typeof canvasOrSelector === 'string' ? document.querySelector(canvasOrSelector) : canvasOrSelector;
      if (!canvas) throw new Error('KuzhouMega.init: canvas not found');
      S.inited = true;
      S.opts = opts;
      S.glCanvas = canvas;
      S.quality = opts.quality === 'low' ? 'low' : 'high';
      S.paused = opts.paused !== false;
      S.p = 0; S.time = 0; S.lastTs = 0; S.dirty = true; S.mode = 'pending'; S.ready = false;
      S.frames = 0; S.buildMs = 0;
      S.readyPromise = new Promise(function (res) { S.readyResolve = res; });
      try {
        var st = canvas.style;
        st.position = st.position || 'fixed';
        if (!st.inset) { st.top = '0'; st.left = '0'; st.width = '100%'; st.height = '100%'; }
        st.pointerEvents = 'none';
      } catch (e) {}
      document.documentElement.dataset.megaState = 'loading';
      collectDom();
      ensureFx();
      S.resizeHandler = function () { resize(); };
      S.visHandler = function () { S.lastTs = 0; };
      global.addEventListener('resize', S.resizeHandler, { passive: true });
      global.addEventListener('orientationchange', S.resizeHandler, { passive: true });
      document.addEventListener('visibilitychange', S.visHandler);
      var glOK = false;
      if (!opts.forceDom) {
        try { glOK = initGL(); } catch (e) { glOK = false; if (global.console) console.warn('[KuzhouMega] GL init failed, falling back to DOM:', e && e.message); }
      }
      resize();
      if (glOK) {
        S.mode = 'webgl';
        startGlyphBuild(); // async
      } else {
        S.mode = 'dom';
        if (S.opts.layoutDom) layoutDom();
        document.documentElement.dataset.mega = 'dom';
        document.documentElement.dataset.megaState = 'fallback';
        S.ready = true;
        if (S.dom) hideDomForGl(false);
        applyDom(S.p, timelineAt(S.p));
        if (S.readyResolve) S.readyResolve({ mode: 'dom', buildMs: 0 });
      }
      S.raf = global.requestAnimationFrame(rafLoop);
      return API;
    },
    setProgress: function (p) {
      p = clamp(+p || 0, 0, 1);
      if (p === S.p) return;
      S.p = p;
      S.dirty = true;
      if (S.paused) { render(); S.dirty = false; }
    },
    setPaused: function (v) {
      S.paused = !!v;
      S.lastTs = 0;
      if (S.paused) { render(); S.dirty = false; }
    },
    resize: function () { resize(); },
    setQuality: function (q) {
      q = q === 'low' ? 'low' : 'high';
      if (q === S.quality) return;
      S.quality = q;
      buildParticles();
      resize();
      if (S.paused) render();
    },
    destroy: function () {
      if (!S.inited) return;
      S.inited = false;
      if (S.raf) global.cancelAnimationFrame(S.raf);
      S.raf = 0;
      if (S.resizeHandler) { global.removeEventListener('resize', S.resizeHandler); global.removeEventListener('orientationchange', S.resizeHandler); }
      if (S.visHandler) document.removeEventListener('visibilitychange', S.visHandler);
      try {
        if (S.gl) {
          if (S.tex) S.gl.deleteTexture(S.tex);
          if (S.prog) S.gl.deleteProgram(S.prog);
          if (S.vao) S.gl.deleteVertexArray(S.vao);
          if (S.buffers && S.buffers.quad) S.gl.deleteBuffer(S.buffers.quad);
        }
      } catch (e) {}
      if (S.fx && S.fx.parentNode) S.fx.parentNode.removeChild(S.fx);
      if (S.dom) {
        if (S.opts && S.opts.layoutDom) {
          ['position', 'left', 'top', 'width', 'height', 'fontSize', 'margin', 'zIndex'].forEach(function (k) { S.dom.style[k] = ''; });
          for (var i = 0; i < S.domChars.length; i++) {
            ['display', 'width', 'height', 'lineHeight', 'textAlign', 'fontSize', 'opacity', 'color', 'webkitTextStroke', 'textShadow'].forEach(function (k) { S.domChars[i].style[k] = ''; });
          }
        }
        S.dom.style.visibility = '';
      }
      S.gl = null; S.glCanvas = null; S.fx = null; S.fxCtx = null; S.glyph = null; S.layout = null;
      S.dom = null; S.domChars = [];
      document.documentElement.dataset.megaState = 'destroyed';
      delete document.documentElement.dataset.mega;
    },
    whenReady: function () { return S.readyPromise || Promise.resolve({ mode: S.mode, buildMs: S.buildMs }); }
  };

  API.init = (function (orig) {
    return function (canvasOrSelector, opts) {
      var ret = orig.call(API, canvasOrSelector, opts);
      return ret;
    };
  })(API.init);

  function startGlyphBuild() {
    var t0 = (global.performance && performance.now) ? performance.now() : Date.now();
    var fontStack = (S.opts && S.opts.fontStack) || FONT_STACK_DEFAULT;
    var loadFonts = Promise.resolve();
    if (document.fonts && document.fonts.load) {
      try {
        loadFonts = Promise.all([
          document.fonts.load('900 600px "KZSerifHeavy"', TL.GLYPHS),
          document.fonts.load('900 600px "Source Han Serif SC Heavy"', TL.GLYPHS)
        ]).catch(function () { return []; });
      } catch (e) {}
    }
    Promise.resolve(document.fonts && document.fonts.ready ? document.fonts.ready : null).catch(function () {}).then(function () { return loadFonts; }).then(function () {
      return new Promise(function (res) { setTimeout(res, 0); });
    }).then(function () {
      if (!S.inited) return;
      var tBuild = (global.performance && performance.now) ? performance.now() : Date.now();
      var CELL = S.quality === 'low' ? 480 : 600;
      var PAD = Math.round(CELL * TL.PAD_EM);
      var glyph = buildGlyphData(CELL, PAD, fontStack, [900, 900, 900]);
      if (!S.inited) return;
      S.glyph = glyph;
      uploadGlyph();
      S.buildMs = ((global.performance && performance.now) ? performance.now() : Date.now()) - t0;
      S.mode = 'webgl';
      document.documentElement.dataset.mega = 'webgl';
      document.documentElement.dataset.megaState = 'ready';
      document.documentElement.dataset.megaDots = String(glyph.dotsFound);
      if (S.dom) hideDomForGl(true);
      buildParticles();
      S.ready = true;
      S.dirty = true;
      render(); S.dirty = false;
      if (S.readyResolve) S.readyResolve({ mode: 'webgl', buildMs: Math.round(S.buildMs), dots: glyph.dotsFound });
    }).catch(function (err) {
      if (global.console) console.warn('[KuzhouMega] glyph build failed, falling back to DOM:', err);
      if (!S.inited) return;
      S.mode = 'dom';
      if (S.opts.layoutDom) layoutDom();
      document.documentElement.dataset.mega = 'dom';
      document.documentElement.dataset.megaState = 'fallback';
      if (S.dom) hideDomForGl(false);
      S.ready = true;
      applyDom(S.p, timelineAt(S.p));
      if (S.readyResolve) S.readyResolve({ mode: 'dom', buildMs: 0, error: String(err) });
    });
  }

  global.KuzhouMega = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : this);
