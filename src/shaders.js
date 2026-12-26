/* ==========================================================================
   苦昼短 — shaders
   All scenes are procedural; no textures, images or video.
   Coordinate conventions:
     - cosmos: uv 0..1 with y up (WebGL), sp = (uv-.5)*(aspect,1), height units.
     - act3 / act4 (from shader-artist): uv 0..1 with y down (CSS-aligned),
       wrapped by the renderer and passed to their self-contained scene
       functions as vec3 sceneActN(vec2 uv, float p, float time, vec2 pointer,
       float aspect, float quality). The wrapper lives in app.js and the raw
       GLSL lives in src/act3.glsl.js / src/act4.glsl.js so the artist's code
       stays untouched and auditable.
     - post: display-referred sRGB, grain, vignette, fine dither.
   ========================================================================== */
window.KZ_SHADERS = {};

/* --------------------------------------------------------------------------
   COSMOS — prologue, Act I (flying light), Act II (heaven & earth)
   -------------------------------------------------------------------------- */
KZ_SHADERS.cosmos = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uP;
uniform vec2 uPointer;
uniform float uMotion;
uniform float uWeight;
out vec4 fragColor;

#define PI 3.14159265359
#define TAU 6.28318530718
const float H = -0.185;   // horizon: 68.5% from top

float hash11(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453123); }
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm3(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = p * 2.07 + vec2(13.1, 7.7); a *= 0.5; }
  return v;
}
float fbm4(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(5.3, 9.1); a *= 0.5; }
  return v;
}

/* sparse, non-twinkling far points — deliberately not a star wallpaper */
vec3 starField(vec2 q) {
  vec3 c = vec3(0.0);
  {
    vec2 g = q * 35.0 + vec2(1.7, 9.2);
    vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    vec2 rnd = hash22(id + 3.0);
    float m = step(1.0 - 0.013, hash21(id + 11.0));
    float d = length(f - (rnd - 0.5) * 0.62);
    float s = smoothstep(0.054, 0.0, d);
    vec3 tint = mix(vec3(0.55, 0.64, 0.76), vec3(0.93, 0.83, 0.67), step(0.55, rnd.x));
    c += tint * s * s * m * 0.85;
  }
  {
    vec2 g = q * 78.0 + vec2(8.0, 2.0);
    vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    vec2 rnd = hash22(id + 7.0);
    float m = step(1.0 - 0.009, hash21(id + 5.0));
    float d = length(f - (rnd - 0.5) * 0.7);
    float s = smoothstep(0.060, 0.0, d);
    c += vec3(0.58, 0.67, 0.78) * s * s * m * 0.42;
  }
  {
    vec2 g = q * 14.0 + vec2(4.0, 6.0);
    vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    vec2 rnd = hash22(id + 21.0);
    float m = step(1.0 - 0.020, hash21(id + 3.0));
    float d = length(f - (rnd - 0.5) * 0.55);
    float s = smoothstep(0.034, 0.0, d);
    c += mix(vec3(0.72, 0.78, 0.84), vec3(1.0, 0.88, 0.70), rnd.y) * s * s * m * 1.2;
  }
  return c;
}

float sdSeg(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

/* the lantern-bearer: a tiny cloaked figure, feet at q = 0, height ~0.075 */
float figSDF(vec2 q) {
  float d = 1e5;
  vec2 cq = q - vec2(0.0, 0.026);
  d = min(d, (length(cq / vec2(0.0150, 0.0262)) - 1.0) * 0.0150);
  vec2 tq = q - vec2(0.0, 0.049);
  d = min(d, (length(tq / vec2(0.0118, 0.0172)) - 1.0) * 0.0118);
  d = min(d, sdSeg(q, vec2(-0.0100, 0.0540), vec2(-0.0142, 0.0320), 0.0034));
  d = min(d, sdSeg(q, vec2(0.0100, 0.0540), vec2(0.0162, 0.0305), 0.0034));
  d = min(d, sdSeg(q, vec2(0.0, 0.0600), vec2(-0.0008, 0.0635), 0.0032));
  d = min(d, length(q - vec2(-0.0014, 0.0678)) - 0.0077);
  return d;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  vec2 sp = (uv - 0.5) * vec2(aspect, 1.0);
  float t = uTime * mix(0.55, 1.0, uMotion);
  float p = uP;

  vec2 cam = uPointer * vec2(0.008, 0.005) * mix(0.55, 1.0, uMotion);
  sp += cam;
  vec2 psp = uPointer * vec2(0.5 * aspect, 0.5);

  float cupRx = min(0.13, 0.19 * aspect);
  vec2 cupC = vec2(-0.10 * aspect, -0.26);
  float tableY = -0.22;

  /* ================= ACT I : two flying lights & a black lacquer cup ======= */
  vec3 act1 = vec3(0.0028, 0.0030, 0.0038);

  // almost-nothing deep dust
  {
    vec2 dq = sp * 1.7 + vec2(t * 0.005, 0.0) + uPointer * 0.01;
    float dn = fbm4(dq + 2.0);
    float dn2 = fbm3(dq * 2.1 - vec2(4.0, 1.0) + dn * 1.4);
    float dust = smoothstep(0.42, 0.92, dn * 0.62 + dn2 * 0.46);
    act1 += mix(vec3(0.030, 0.034, 0.038), vec3(0.055, 0.039, 0.024), smoothstep(0.35, 0.70, dn2)) * dust * 0.45;
  }

  // a dim table ledge, cold and quiet: the cup needs a world to stand in
  {
    float tableA = smoothstep(0.010, 0.060, p);
    float belowT = smoothstep(tableY + 0.004, tableY - 0.006, sp.y);
    float tNoise = fbm3(vec2(sp.x * 2.6 + 3.0, sp.y * 11.0 - t * 0.008));
    vec3 tableCol = vec3(0.017, 0.019, 0.021) + vec3(0.018, 0.015, 0.012) * tNoise;
    tableCol *= 0.65 + 0.35 * exp(-abs(sp.x) * 1.1);
    float edge = smoothstep(0.0022, 0.0, abs(sp.y - tableY));
    float edgeBrk = 0.30 + 0.70 * smoothstep(0.22, 0.68, vnoise(vec2(sp.x * 6.5 + 2.0, 4.0)));
    act1 = mix(act1, tableCol, belowT * 0.88 * tableA);
    act1 += vec3(0.40, 0.42, 0.41) * edge * edgeBrk * 0.060 * tableA;
    float sh = exp(-pow((sp.x - cupC.x) / (cupRx * 1.05), 2.0) - pow((sp.y - (cupC.y - 0.052)) / 0.028, 2.0));
    act1 *= 1.0 - 0.50 * sh * smoothstep(0.02, 0.09, p);
  }

  // far light — the first "飞光" (a small warm seed, not a star flare)
  vec2 farPos = vec2(0.22 * aspect, 0.240) + uPointer * vec2(0.006, 0.004)
              + vec2(sin(t * 0.21) * 0.004, cos(t * 0.17) * 0.003);
  float farI = 0.44 * (1.0 - smoothstep(0.225, 0.29, p));
  {
    float fd = length(sp - farPos);
    float fcore = exp(-fd * fd * 62000.0);
    float fglow = exp(-fd * 58.0);
    float fhalo = 1.0 / (1.0 + fd * fd * 6200.0);
    float fflare = exp(-abs(sp.y - farPos.y) * 190.0) * exp(-abs(sp.x - farPos.x) * 30.0);
    act1 += vec3(1.0, 0.84, 0.62) * (fcore * 0.90 + fglow * 0.14 + fhalo * 0.09) * farI;
    act1 += vec3(0.80, 0.62, 0.40) * fflare * 0.022 * farI;
  }

  // near light — the second "飞光", falling toward the cup
  float appr = smoothstep(0.035, 0.212, p);
  float contact = smoothstep(0.205, 0.243, p);
  vec2 nStart = vec2(0.28 * aspect, 0.090);
  vec2 nPath = mix(nStart, cupC + vec2(0.0, 0.045), appr);
  nPath.x += 0.060 * aspect * sin(appr * PI);
  nPath.y += 0.015 * sin(appr * PI);
  vec2 nearPos = mix(nPath, cupC, contact);
  nearPos += uPointer * vec2(0.020, 0.012) * (1.0 - 0.35 * contact);
  nearPos += vec2(sin(t * 0.55 + appr * 5.0), cos(t * 0.43 + appr * 4.0)) * 0.0045 * ((1.0 - appr) * 0.6 + 0.15);
  float nearI = mix(0.50, 0.92, appr) * (1.0 - smoothstep(0.226, 0.272, p)) * (1.0 - 0.32 * contact);
  {
    float nd = length(sp - nearPos);
    float nR = mix(0.0032, 0.0095, appr);
    float nCore = exp(-nd * nd / (nR * nR));
    float nGlow = exp(-nd * mix(46.0, 18.0, appr));
    float nHalo = 1.0 / (1.0 + nd * nd * mix(6800.0, 1100.0, appr));
    float nStreak = exp(-abs(sp.y - nearPos.y) * mix(190.0, 95.0, appr))
                  * exp(-abs(sp.x - nearPos.x) * mix(36.0, 15.0, appr));
    vec2 tdir = normalize(nStart - cupC + vec2(0.02, 0.12));
    float proj = dot(sp - nearPos, tdir);
    float lat = abs(dot(sp - nearPos, vec2(-tdir.y, tdir.x)));
    float tailW = 0.0030 + max(proj, 0.0) * 0.10;
    float tail = step(0.0, proj) * exp(-proj * mix(27.0, 17.0, appr)) * exp(-lat * lat / (tailW * tailW))
               * (0.60 + 0.40 * vnoise(vec2(proj * 80.0 - t * 1.1, lat * 120.0)));
    tail *= smoothstep(0.0, 0.012, proj) * 0.65;
    act1 += vec3(1.0, 0.86, 0.64) * (nCore * 0.95 + nGlow * 0.17 + nHalo * 0.11 + nStreak * 0.18) * nearI;
    act1 += vec3(0.82, 0.60, 0.35) * tail * 0.55 * nearI;
    // a soft reflection on the table edge beneath the flying light
    float tRefl = exp(-abs(sp.y - (tableY - 0.030)) * 72.0) * exp(-abs(sp.x - nearPos.x) * 11.0);
    act1 += vec3(0.88, 0.64, 0.38) * tRefl * 0.13 * nearI * smoothstep(0.02, 0.07, p);
  }

  // black lacquer cup, dark red heart, a foot, a shadow — sitting on the ledge
  float cupA = smoothstep(0.085, 0.17, p) * (1.0 - smoothstep(0.243, 0.292, p));
  if (cupA > 0.001) {
    vec2 rel = (sp - cupC) / vec2(cupRx, 0.038);
    float r = length(rel);
    float front = smoothstep(0.30, -0.30, rel.y);
    float inside = smoothstep(1.015, 0.945, r);
    float rimMask = smoothstep(0.07, 0.0, abs(r - 1.0));
    float ang = atan(rel.y, rel.x);
    float rimBreak = 0.35 + 0.65 * smoothstep(0.28, 0.72, vnoise(vec2(ang * 2.7 + 4.0, 1.7)));

    // bowl body below the rim
    float belowRim = smoothstep(cupC.y + 0.002, cupC.y - 0.008, sp.y);
    float bodyD = length(vec2((sp.x - cupC.x) / (cupRx * 0.95), (sp.y - (cupC.y - 0.026)) / 0.050));
    float body = smoothstep(1.02, 0.92, bodyD) * belowRim;
    vec3 bodyCol = vec3(0.009, 0.008, 0.008)
                 + vec3(0.070, 0.050, 0.030) * exp(-pow((sp.x - cupC.x + cupRx * 0.28) / (cupRx * 0.62), 2.0))
                 * smoothstep(cupC.y - 0.062, cupC.y - 0.008, sp.y) * 0.45;
    float footD = length(vec2((sp.x - cupC.x) / (cupRx * 0.30), (sp.y - (cupC.y - 0.062)) / 0.010));
    float foot = smoothstep(1.05, 0.82, footD);
    bodyCol = mix(bodyCol, vec3(0.026, 0.022, 0.019), foot * 0.85);
    bodyCol += vec3(0.16, 0.125, 0.085) * exp(-abs(sp.y - (cupC.y - 0.060)) * 170.0)
             * smoothstep(1.0, 0.55, abs(sp.x - cupC.x) / (cupRx * 0.5)) * 0.30;
    act1 = mix(act1, bodyCol, clamp(body + foot * 0.85, 0.0, 1.0) * cupA);

    // interior: near-black lacquer, wine-dark only at the heart
    vec3 lacquer = vec3(0.021, 0.018, 0.016);
    vec3 wine = vec3(0.080, 0.023, 0.014);
    float coreR = smoothstep(1.0, 0.12, r);
    vec3 cupFill = mix(lacquer, wine, inside * (0.22 + 0.78 * coreR));
    float rgl = exp(-pow((sp.x - nearPos.x) / (0.10 + 0.05 * contact), 2.0)
                    - pow((sp.y - (cupC.y + 0.008)) / 0.024, 2.0));
    cupFill += vec3(1.0, 0.66, 0.30) * rgl * inside * (0.10 + 0.46 * contact);
    vec3 rimCol = mix(vec3(0.23, 0.20, 0.15), vec3(0.82, 0.70, 0.50), 0.20 + 0.80 * front);
    float rip = 0.0;
    for (int i = 0; i < 3; i++) {
      float ph = fract(t * 0.15 + float(i) * 0.33 + contact * 0.35);
      float rr = 0.14 + ph * 0.88;
      rip += smoothstep(0.065, 0.0, abs(r - rr)) * (1.0 - ph);
    }
    cupFill += vec3(0.90, 0.58, 0.30) * rip * inside * contact * (0.07 + 0.08 * front);
    act1 = mix(act1, cupFill, inside * cupA);
    act1 += rimCol * rimMask * rimBreak * cupA * (0.20 + 0.20 * front);
    act1 += vec3(0.42, 0.32, 0.20) * exp(-abs(r - 1.0) * 11.0) * cupA * 0.022 * rimBreak;
  }

  /* ================= ACT II : black mirror sea, ochre earth, lantern-bearer = */
  vec3 sky = vec3(0.0032, 0.0038, 0.0052);
  vec2 sq = sp + uPointer * vec2(0.0035, 0.002) + vec2(t * 0.0012, 0.0);
  float haze = exp(-(sp.y - H) * 10.0) * smoothstep(H - 0.01, H + 0.07, sp.y);
  sky += starField(sq) * smoothstep(H + 0.01, H + 0.13, sp.y) * 0.84;
  float veil = smoothstep(0.56, 0.92, fbm3(sq * 1.35 + vec2(3.1, 7.0) + vec2(t * 0.002, 0.0)));
  sky += vec3(0.028, 0.033, 0.040) * veil * 0.36;
  sky += vec3(0.040, 0.033, 0.024) * haze;

  float d = max(H - sp.y, 0.0);
  float wav = fbm3(vec2(sp.x * 4.0 + 2.0, d * 24.0 - t * 0.035));
  float ripX = 0.013 * sin(d * 100.0 + t * 0.55 + sp.x * 5.0) + 0.012 * (wav - 0.5);
  vec3 water = vec3(0.0030, 0.0037, 0.0048);
  {
    vec3 refl = starField(vec2(sp.x + ripX * 1.4, 2.0 * H - sp.y + 0.003 * sin(sp.x * 9.0 + t * 0.3)) + uPointer * vec2(0.0035, 0.002));
    float reflFade = exp(-d * 20.0);
    water += refl * reflFade * 0.34;
    float hx = exp(-sp.x * sp.x * 6.5);
    water += vec3(0.40, 0.33, 0.24) * exp(-d * 11.0) * hx * 0.085;
    float glintN = fbm3(vec2(sp.x * 15.0 + t * 0.02, d * 62.0 - t * 0.07));
    float glint = smoothstep(0.70, 0.93, glintN) * exp(-d * 14.0) * (0.30 + 0.70 * hx);
    water += vec3(0.68, 0.53, 0.36) * glint * 0.26;
    water += vec3(0.20, 0.18, 0.15) * smoothstep(0.86, 1.0, sin(d * 120.0 + wav * 10.0 + sp.x * 4.0) * 0.5 + 0.5) * exp(-d * 20.0) * 0.065;
  }

  // dark ochre earth section beneath the water
  vec3 earth = vec3(0.0);
  {
    float ew = fbm3(vec2(sp.x * 2.2, d * 10.0 + sp.x * 0.5) + vec2(0.0, t * 0.012));
    float strata = 0.5 + 0.5 * sin(d * 58.0 + ew * 4.2 + sp.x * 1.6 - t * 0.02);
    float sed = fbm3(vec2(sp.x * 6.0 + 2.0, d * 24.0 + ew * 2.0));
    earth = mix(vec3(0.010, 0.0075, 0.0055), vec3(0.070, 0.049, 0.026), smoothstep(0.20, 0.85, sed * 0.68 + strata * 0.36));
    earth *= 0.56 + 0.44 * strata;
    earth += vec3(0.15, 0.10, 0.050) * smoothstep(0.93, 0.995, strata) * smoothstep(0.30, 0.70, sed) * 0.34;
    float crev = smoothstep(0.72, 0.93, fbm3(vec2(sp.x * 8.0 + 5.0, d * 8.0 + ew * 2.2)));
    earth *= 1.0 - 0.52 * crev;
    float fiss = abs(fbm3(vec2(sp.x * 12.0 + 3.0, d * 3.5 + ew * 3.0)) - 0.5);
    earth += vec3(0.10, 0.070, 0.034) * smoothstep(0.034, 0.0, fiss) * 0.28;
    earth *= 1.0 - smoothstep(0.24, 0.34, d);
    water *= 1.0 - smoothstep(0.13, 0.30, d);
  }
  float earthK = smoothstep(0.030, 0.155, d);
  vec3 ground = mix(water, earth, earthK);

  // your cold lamp on the ground
  vec2 dpl = (sp - psp) / vec2(0.11, 0.08);
  float pl = exp(-dot(dpl, dpl) * 1.4);
  float lampEnv = smoothstep(0.30, 0.37, p) * (1.0 - smoothstep(0.450, 0.478, p));
  ground += vec3(0.24, 0.31, 0.38) * pl * 0.10 * lampEnv;

  float above = smoothstep(-0.0012, 0.0012, sp.y - H);
  vec3 scene2 = mix(ground, sky, above);

  // horizon : thin, cold, broken; only under the lantern does it turn warm
  {
    float hline = smoothstep(0.0015, 0.0, abs(sp.y - H));
    float hglow = exp(-abs(sp.y - H) * 30.0);
    float hcx = exp(-sp.x * sp.x * 9.0);
    float nearFig = exp(-sp.x * sp.x * 85.0);
    float brk = 0.40 + 0.60 * smoothstep(0.28, 0.66, vnoise(vec2(sp.x * 8.0 + 1.7, 6.0)));
    vec3 hcol = mix(vec3(0.31, 0.33, 0.33), vec3(0.82, 0.68, 0.46), nearFig);
    scene2 += hcol * (hline * (0.14 + 0.30 * nearFig) * brk + hglow * (0.010 + 0.016 * nearFig) * hcx);
  }

  // plumb line : hangs from the unmeasurable height, breaks around the human, fails above the deep
  {
    float relY = sp.y - H;
    float lx = abs(sp.x);
    float topFade = (1.0 - smoothstep(0.30, 0.44, relY)) * smoothstep(0.085, 0.13, relY);
    float botFade = (1.0 - smoothstep(0.19, 0.29, -relY)) * smoothstep(0.085, 0.13, -relY);
    float ext = topFade + botFade;
    float brk = smoothstep(0.28, 0.58, vnoise(vec2(relY * 7.5 + 3.0, 2.0 + t * 0.02)));
    float pline = smoothstep(0.0011, 0.0, lx) * ext * brk;
    float tickPhase = abs(fract(relY / 0.065 + 0.5) - 0.5) * 0.065;
    float tick = smoothstep(0.0012, 0.0, tickPhase) * (1.0 - step(0.013 + 0.005 * step(0.55, hash11(floor(relY / 0.065) + 2.0)), abs(sp.x))) * ext * brk;
    vec3 pc = vec3(0.55, 0.53, 0.46);
    scene2 += pc * pline * 0.30 + pc * tick * 0.20;
    // a second, shorter plumb off to the left
    float lx2 = abs(sp.x + 0.47);
    float ext2 = (1.0 - smoothstep(0.16, 0.27, relY)) * smoothstep(0.095, 0.14, relY);
    float brk2 = smoothstep(0.34, 0.6, vnoise(vec2(relY * 9.0 + 11.0, 5.0)));
    scene2 += pc * smoothstep(0.0010, 0.0, lx2) * ext2 * brk2 * 0.22;
  }

  // the lantern-bearer and his reflection
  float figA = smoothstep(0.258, 0.300, p) * (1.0 - smoothstep(0.448, 0.476, p));
  if (figA > 0.001) {
    vec2 q = vec2(sp.x, sp.y - H);
    q.x -= 0.0016 * sin(t * 0.5) * smoothstep(0.0, 0.07, q.y);
    float fd = figSDF(q);
    float body = smoothstep(0.0016, -0.0004, fd);
    float rim = smoothstep(0.0032, 0.0008, abs(fd + 0.0005));
    float side = smoothstep(-0.012, 0.018, q.x);
    vec3 rimCol = mix(vec3(0.34, 0.42, 0.48), vec3(1.0, 0.70, 0.38), side);
    vec3 figCol = vec3(0.0055, 0.0055, 0.0070)
                + rimCol * rim * (0.50 + 0.65 * side)
                + vec3(0.18, 0.11, 0.055) * exp(-length(q - vec2(0.0165, 0.030)) * 45.0) * 0.35;
    scene2 = mix(scene2, figCol, body * figA);

    // reflection in the black water
    vec2 qr = vec2(sp.x + 0.010 * (wav - 0.5), H - sp.y);
    qr.x -= 0.0016 * sin(t * 0.5) * smoothstep(0.0, 0.07, qr.y);
    float rfd = figSDF(qr);
    float rbody = smoothstep(0.0018, -0.0004, rfd);
    float rAlpha = rbody * 0.26 * exp(-d * 10.0) * step(sp.y, H);
    scene2 = mix(scene2, vec3(0.0045, 0.0045, 0.0055) + vec3(0.18, 0.11, 0.055) * exp(-length(qr - vec2(0.0165, 0.030)) * 45.0), rAlpha * figA);

    // lantern
    vec2 lpos = vec2(0.0162, H + 0.030);
    float ld = length(sp - lpos);
    float flick = 0.90 + 0.10 * sin(t * 2.7 + 1.3) * (0.6 + 0.4 * sin(t * 1.1));
    scene2 += (vec3(1.0, 0.80, 0.50) * exp(-ld * ld * 9500.0) * 1.25
             + vec3(0.85, 0.50, 0.22) * exp(-ld * 75.0) * 0.30
             + vec3(0.50, 0.30, 0.14) * exp(-ld * 22.0) * 0.05) * figA * flick;
    // lantern reflection
    if (sp.y < H) {
      float lxr = lpos.x + 0.006 * sin((H - sp.y) * 80.0 + t * 0.7);
      float lry = 2.0 * H - lpos.y;
      float rld = length(vec2((sp.x - lxr) * 1.8, (sp.y - lry) * 0.8));
      scene2 += vec3(0.90, 0.60, 0.30) * exp(-rld * rld * 1400.0) * 0.22 * exp(-(H - sp.y) * 7.0) * figA;
    }
  }

  // cold lamp hint on the sky side
  scene2 += vec3(0.18, 0.24, 0.30) * exp(-dot(dpl, dpl) * 1.2) * 0.05 * lampEnv;

  /* ================= compose =============================================== */
  float a2 = smoothstep(0.242, 0.325, p);
  vec3 col = mix(act1, scene2, a2);

  // the reflection in the cup becomes the lantern: a spark crossing the seam
  float sparkT = smoothstep(0.242, 0.315, p);
  vec2 sparkPos = mix(cupC, vec2(0.0162, H + 0.030), sparkT);
  sparkPos.y += 0.035 * sin(sparkT * PI);
  float sparkI = smoothstep(0.238, 0.255, p) * (1.0 - smoothstep(0.315, 0.365, p));
  float spd = length(sp - sparkPos);
  col += vec3(1.0, 0.82, 0.54) * (exp(-spd * spd * 9000.0) * 1.05 + exp(-spd * 65.0) * 0.22) * sparkI;

  col = clamp(col, 0.0, 1.0);
  fragColor = vec4(col * uWeight, uWeight);
}
`;

/* --------------------------------------------------------------------------
   ACT III / ACT IV (temporary stand-ins — replaced by shader-artist bundle)
   The raw artist code lives in src/act3.glsl.js / src/act4.glsl.js.
   -------------------------------------------------------------------------- */
KZ_SHADERS.solar = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uP;
uniform vec2 uPointer;
uniform float uMotion;
uniform float uWeight;
uniform float uQuality;
out vec4 fragColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  vec3 col = vec3(0.006, 0.005, 0.006);
  // placeholder: moon upper left, sun upper right; replaced by artist's shader
  vec2 moon = vec2(-0.32 * aspect, 0.26);
  float md = length(p - moon);
  col += vec3(0.62, 0.66, 0.64) * smoothstep(0.085, 0.075, md) * (0.6 + 0.15 * uP);
  col += vec3(0.16, 0.19, 0.22) * exp(-md * 10.0) * 0.25;
  vec2 sun = vec2(0.36 * aspect, -0.14) + vec2(sin(uTime * 0.2), 0.0) * 0.004;
  float sd = length(p - sun);
  float sr = mix(0.12, 0.22, uP);
  col += vec3(0.55, 0.20, 0.07) * smoothstep(sr, sr * 0.35, sd) * (0.7 + 0.3 * uP);
  col += vec3(0.35, 0.12, 0.04) * exp(-sd * 7.0) * 0.35;
  col *= 1.0 - 0.35 * smoothstep(0.05, -0.35, p.y);
  fragColor = vec4(clamp(col, 0.0, 1.0) * uWeight, uWeight);
}
`;

KZ_SHADERS.fate = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uP;
uniform vec2 uPointer;
uniform float uMotion;
uniform float uWeight;
uniform float uQuality;
out vec4 fragColor;

#define PI 3.14159265359
float hash11(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453123); }
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm3(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = p * 2.07 + vec2(13.1, 7.7); a *= 0.5; }
  return v;
}
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
float sdSeg(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
float sdArch(vec2 p, float w, float h) {
  // tombstone arch: semicircle on top, flat base at y = -h, top at +h
  float yc = h - w;
  float d = length(vec2(p.x, max(p.y - yc, 0.0))) - w;
  return max(d, -p.y - h);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  vec2 sp = (uv - 0.5) * vec2(aspect, 1.0);
  vec2 psp = uPointer * vec2(0.5 * aspect, 0.5);
  float t = uTime * mix(0.55, 1.0, uMotion);
  float p = clamp(uP, 0.0, 1.0);

  vec3 col = vec3(0.0032, 0.0032, 0.0040);

  // faint drifting dust in the dark nave
  float dust = fbm3(sp * 2.1 + vec2(t * 0.006, 0.0) + 4.0);
  col += vec3(0.022, 0.021, 0.019) * smoothstep(0.52, 0.92, dust) * 0.42;

  float offer = smoothstep(0.004, 0.060, p) * (1.0 - smoothstep(0.450, 0.585, p));
  float nicheOn = smoothstep(0.575, 0.705, p);
  float orbitOn = smoothstep(0.630, 0.790, p) * (1.0 - smoothstep(0.885, 0.968, p));

  /* ================= 肥 : a heavy amber fat-body, low left, sinking ======== */
  {
    float swell = 1.0 + 0.13 * smoothstep(0.0, 0.40, p);
    float sink = smoothstep(0.32, 0.58, p);
    vec2 cF = vec2(-0.280 * aspect, -0.345 - 0.020 * sink + 0.008 * sin(t * 0.21));
    float breath = 1.0 + 0.020 * sin(t * 0.27);
    vec2 fq = sp - cF;
    fq.y -= 0.014 * sin(fq.x * 16.0 + t * 0.28);
    float ang = atan(fq.y, fq.x);
    float wob = 0.020 * sin(ang * 3.0 + t * 0.22) + 0.010 * sin(fq.x * 25.0 + t * 0.4);
    float rx = 0.205 * aspect * swell;
    float d1 = (length(fq / vec2(rx, 0.145 * swell)) - 1.0 + wob) * 0.115;
    float d2 = (length((fq - vec2(-0.045 * aspect, -0.075)) / vec2(rx * 0.70, 0.085)) - 1.0) * 0.080;
    float d3 = (length((fq - vec2(0.060 * aspect, -0.058)) / vec2(rx * 0.52, 0.078)) - 1.0) * 0.070;
    float fd = smin(smin(d1, d2, 0.045), d3, 0.036);
    float fatMask = smoothstep(0.0028, -0.0022, fd);

    float n = fbm3(sp * 11.0 + vec2(0.0, t * 0.04) + 2.0);
    float hi = exp(-pow((sp.x - cF.x + 0.085) / 0.13, 2.0) - pow((sp.y - cF.y - 0.070) / 0.075, 2.0));
    float sheen = pow(clamp(hi, 0.0, 1.0), 2.0);
    vec3 fatCol = vec3(0.092, 0.062, 0.028) + vec3(0.042, 0.028, 0.011) * n;
    fatCol += vec3(0.44, 0.31, 0.14) * sheen * 0.68;
    fatCol += vec3(0.16, 0.10, 0.042) * exp(-max(fd, 0.0) * 36.0) * 0.28;
    fatCol *= 0.66 + 0.34 * smoothstep(0.95, 0.20, length(fq / vec2(rx * 1.25, 0.20)));
    fatCol *= 1.0 - 0.24 * sink;
    col = mix(col, fatCol, fatMask * offer);

    // slumping fat drips spilling off the lower edge
    float dripD = 1e5;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float x0 = cF.x - 0.10 * aspect + fi * 0.052 * aspect;
      float len = 0.050 + 0.075 * hash11(fi * 3.1 + 1.0) + 0.020 * sin(t * (0.34 + fi * 0.11) + fi * 1.7);
      float top = cF.y - 0.095;
      vec2 a = vec2(x0, top);
      vec2 b = vec2(x0 + 0.005 * sin(t * 0.44 + fi), top - len);
      dripD = min(dripD, sdSeg(sp, a, b, 0.0050 + 0.0030 * hash11(fi + 5.0)));
      float beadY = top - len - 0.016 - 0.012 * fract(t * 0.16 + fi * 0.31);
      dripD = min(dripD, length(sp - vec2(b.x, beadY)) - 0.0075);
    }
    float dripOn = smoothstep(0.10, 0.26, p);
    float dripMask = smoothstep(0.0024, -0.0020, dripD);
    vec3 dripCol = vec3(0.21, 0.135, 0.052) + vec3(0.40, 0.29, 0.13) * exp(-abs(sp.x - cF.x) * 22.0) * 0.32;
    dripCol *= 1.0 - 0.28 * sink;
    col = mix(col, dripCol, dripMask * offer * dripOn * 0.9);
  }

  /* ================= 瘦 : one cold pale thread, right, rising ============= */
  {
    float yy = sp.y + 0.030 * smoothstep(0.05, 0.45, p);
    float lineX = 0.400 * aspect + 0.012 * sin(yy * 10.5 + t * 0.36) + 0.005 * sin(yy * 26.0 - t * 0.24);
    float lineY = smoothstep(0.420, 0.360, sp.y) * smoothstep(-0.320, -0.265, sp.y);
    float thin = 1.0 - 0.45 * smoothstep(0.25, 0.58, p);
    float tl = abs(sp.x - lineX);
    float core = smoothstep(0.0015, 0.0, tl);
    float halo = exp(-tl * 210.0);
    float beads = 0.62 + 0.38 * sin(sp.y * 88.0 + t * 0.85) * (0.6 + 0.4 * sin(sp.y * 31.0 - t * 0.4));
    float threadOn = smoothstep(0.006, 0.06, p) * (1.0 - smoothstep(0.450, 0.585, p));
    col += vec3(0.72, 0.77, 0.75) * (core * 0.58 + halo * 0.22) * lineY * max(beads, 0.0) * threadOn * thin;
    // cold beads along the thread, and one loose knot
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float by = 0.30 - fi * 0.14 + 0.03 * sin(t * 0.4 + fi);
      float bx = 0.400 * aspect + 0.012 * sin((by + 0.030 * smoothstep(0.05, 0.45, p)) * 10.5 + t * 0.36);
      float bd = length(sp - vec2(bx, by));
      col += vec3(0.74, 0.79, 0.77) * exp(-bd * bd * 26000.0) * 0.55 * threadOn * thin;
    }
  }

  /* ================= empty niche, empty lacquer cup, unlit orbits ========= */
  {
    float w = 0.150, h = 0.240;
    float nd = sdArch(sp, w, h);
    float inside = smoothstep(0.0030, -0.0030, nd) * nicheOn;
    float rim = smoothstep(0.0024, 0.0, abs(nd)) * nicheOn;
    float rimB = 0.40 + 0.60 * smoothstep(0.30, 0.70, vnoise(vec2(sp.x * 13.0, sp.y * 7.0 + 5.0)));
    vec3 nicheCol = vec3(0.0060, 0.0062, 0.0072) + vec3(0.010, 0.011, 0.012) * smoothstep(-0.24, 0.22, sp.y);
    col = mix(col, nicheCol, inside * 0.96);
    col += vec3(0.50, 0.52, 0.52) * rim * rimB * (0.10 + 0.08 * smoothstep(0.58, 0.72, p));

    // altar plinth, barely caught by cold light
    float pl = smoothstep(0.0022, 0.0, abs(sp.y + 0.242)) * smoothstep(0.205, 0.155, abs(sp.x));
    col += vec3(0.27, 0.28, 0.27) * pl * 0.30 * nicheOn;

    // empty black lacquer cup at the foot of the niche
    float cupOn = smoothstep(0.600, 0.720, p) * (1.0 - smoothstep(0.885, 0.956, p));
    vec2 cC = vec2(0.0, -0.215);
    vec2 cr = (sp - cC) / vec2(0.060, 0.0140);
    float crad = length(cr);
    float cIn = smoothstep(1.02, 0.93, crad);
    float cRim = smoothstep(0.075, 0.0, abs(crad - 1.0));
    float cFront = smoothstep(0.30, -0.30, cr.y);
    float cBreak = 0.32 + 0.68 * smoothstep(0.28, 0.70, vnoise(vec2(atan(cr.y, cr.x) * 2.6 + 3.0, 8.0)));
    vec3 cupFill = mix(vec3(0.010, 0.010, 0.010), vec3(0.043, 0.017, 0.013), cIn * smoothstep(1.0, 0.2, crad));
    col = mix(col, cupFill, cIn * cupOn);
    col += mix(vec3(0.20, 0.20, 0.20), vec3(0.58, 0.56, 0.51), cFront * 0.65) * cRim * cBreak * cupOn * 0.36;
    float foot = smoothstep(1.12, 0.82, length((sp - vec2(cC.x, cC.y - 0.028)) / vec2(0.023, 0.008)));
    col = mix(col, vec3(0.007, 0.007, 0.008), foot * cupOn);
    float csh = exp(-pow((sp.x - cC.x) / 0.085, 2.0) - pow((sp.y - (cC.y - 0.036)) / 0.016, 2.0));
    col *= 1.0 - 0.36 * csh * cupOn;

    // two orbits around an unlit centre; counter-rotating, slowing, stopping
    float slow = 1.0 - 0.80 * smoothstep(0.66, 0.90, p);
    float orb = 0.0;
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      vec2 q = sp - vec2(0.0, -0.020);
      float dir = (i == 0) ? 1.0 : -1.0;
      float tilt = (i == 0 ? -0.05 : 0.10) + 0.045 * sin(t * 0.10 * slow * dir + fi * 1.3);
      float ca = cos(tilt), sa = sin(tilt);
      q = mat2(ca, -sa, sa, ca) * q;
      float rx = (i == 0 ? 0.300 : 0.170) * aspect;
      float ry = (i == 0 ? 0.075 : 0.045);
      float e = length(q / vec2(rx, ry));
      float dist = abs(e - 1.0) * ry;
      float theta = atan(q.y / ry, q.x / rx) + dir * t * 0.06 * slow;
      float gap = smoothstep(0.32, 0.66, vnoise(vec2(theta * 2.6 + fi * 4.1, fi * 2.0 + 1.0)));
      orb += smoothstep(0.0016, 0.0, dist) * gap * (0.58 - 0.12 * fi);
    }
    col += vec3(0.48, 0.44, 0.34) * orb * orbitOn * 0.36;

    // the centre almost answers once (global ~0.925), then dies
    float pulse = smoothstep(0.820, 0.842, p) * (1.0 - smoothstep(0.852, 0.874, p));
    vec2 cq = (sp - vec2(0.0, -0.020)) / vec2(0.022, 0.014);
    col += vec3(0.30, 0.32, 0.33) * exp(-dot(cq, cq) * 2.2) * pulse * 0.55;

    // your cold lamp on the empty niche
    vec2 dpl = (sp - psp) / vec2(0.105, 0.085);
    float lamp = exp(-dot(dpl, dpl) * 1.5);
    col += vec3(0.22, 0.28, 0.34) * lamp * (0.030 + 0.070 * nicheOn + 0.020 * orbitOn);
  }

  float outFade = 1.0 - smoothstep(0.875, 0.945, p);
  col *= outFade;
  col = clamp(col, 0.0, 1.0);
  fragColor = vec4(col * uWeight, uWeight);
}
`;

/* --------------------------------------------------------------------------
   POST — shared film finish : chromatic fringe, soft bloom, vignette, grain
   -------------------------------------------------------------------------- */
KZ_SHADERS.post = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uTime;
uniform float uMotion;
uniform float uMaster;
out vec4 fragColor;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 c = uv - 0.5;
  vec2 px = 1.0 / uRes;

  // a breath of chromatic fringe at the edges
  vec2 ca = c * dot(c, c) * 0.0030;
  vec3 col;
  col.r = texture(uTex, uv + ca).r;
  col.g = texture(uTex, uv).g;
  col.b = texture(uTex, uv - ca).b;

  // soft analytic bloom from 8 taps, highlights only
  vec3 bl = vec3(0.0);
  bl += texture(uTex, uv + vec2( 3.0,  0.0) * px).rgb;
  bl += texture(uTex, uv + vec2(-3.0,  0.0) * px).rgb;
  bl += texture(uTex, uv + vec2( 0.0,  3.0) * px).rgb;
  bl += texture(uTex, uv + vec2( 0.0, -3.0) * px).rgb;
  bl += texture(uTex, uv + vec2( 2.4,  2.4) * px).rgb;
  bl += texture(uTex, uv + vec2(-2.4,  2.4) * px).rgb;
  bl += texture(uTex, uv + vec2( 2.4, -2.4) * px).rgb;
  bl += texture(uTex, uv + vec2(-2.4, -2.4) * px).rgb;
  bl *= 0.125;
  col += max(bl - 0.20, 0.0) * 0.42;

  // filmic shoulder, slight lift
  col = col * 1.05;
  col = col / (1.0 + col * 0.18);

  // split tone: cold shadows, warm lights
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col += vec3(-0.006, -0.003, 0.007) * (1.0 - smoothstep(0.0, 0.22, lum));
  col += vec3(0.012, 0.006, -0.004) * smoothstep(0.32, 0.95, lum);

  // lens vignette (the edge of the world)
  float v = length(c * vec2(1.04, 1.0));
  float vig = smoothstep(0.86, 0.26, v);
  col *= mix(0.52, 1.0, vig);

  // 24 fps grain, stronger in the shadows
  vec2 gp = gl_FragCoord.xy * 0.71 + vec2(floor(uTime * 24.0) * 17.3, floor(uTime * 24.0) * 3.1);
  float gr = hash21(gp) - 0.5;
  col += gr * (0.022 + 0.026 * (1.0 - lum)) * mix(0.5, 1.0, uMotion);

  // dither against banding in the black gradients
  col += (hash21(gl_FragCoord.xy + 7.0) - 0.5) / 255.0;

  col *= uMaster;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
