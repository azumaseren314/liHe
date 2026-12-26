#version 300 es
// ---------------------------------------------------------------------------
//  Player prelude — used by the standalone prototypes (act3.html / act4.html)
//  and by tools/glrender.py. For Lead's integrated renderer only the entry
//  functions (sceneAct3 / sceneAct4) and common.glsl are needed.
// ---------------------------------------------------------------------------
precision highp float;
precision highp int;

uniform vec2  uResolution; // drawing buffer size in px
uniform float uProgress;   // 0..1 local act progress
uniform float uTime;       // seconds
uniform vec2  uPointer;    // -1..1, x right, y up
uniform float uQuality;    // 0 low / 1 medium / 2 high

out vec4 outColor;

#define ACT4 1
// ============================================================================
//  《苦昼短》 — shader common helpers  (WebGL2 / GLSL ES 3.00)
//  Shared by Act III "煎人寿" and Act IV "命运".
//  No uniforms are declared here; helpers are pure. Scenes read uQuality and
//  uResolution only for LOD / antialiasing (declared in prelude).
// ============================================================================

#define PI  3.141592653589793
#define TAU 6.283185307179586

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// uv (y = 0 at top) -> isotropic stage coords (y up, height = 1.0, x = ±aspect/2)
vec2 toStage(vec2 uv, float aspect) { return vec2((uv.x - 0.5) * aspect, 0.5 - uv.y); }
float sat(float x) { return clamp(x, 0.0, 1.0); }
float sq(float x) { return x * x; }
float pulse(float a, float b, float x) { return smoothstep(a, b, x) * (1.0 - smoothstep(b, 1.0, x)); }

// ---------------------------------------------------------------- hashing --
float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
}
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

// ------------------------------------------------------------ value noise --
float vnoise(vec2 x) {
    vec2 i = floor(x), f = fract(x);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 M2 = mat2(0.80, 0.60, -0.60, 0.80);

// fbm with fixed iteration counts (no dynamic loops). Normalised to ~[0,1].
float fbm2(vec2 p) {
    float s = 0.5 * vnoise(p);
    p = M2 * p * 2.03 + vec2(17.31, 9.17);
    s += 0.25 * vnoise(p);
    return s / 0.75;
}
float fbm3(vec2 p) {
    float s = 0.5 * vnoise(p);
    p = M2 * p * 2.03 + vec2(17.31, 9.17);
    s += 0.25 * vnoise(p);
    p = M2 * p * 2.01 + vec2(-5.37, 21.53);
    s += 0.125 * vnoise(p);
    return s / 0.875;
}
float fbm4(vec2 p) {
    float s = 0.5 * vnoise(p);
    p = M2 * p * 2.03 + vec2(17.31, 9.17);
    s += 0.25 * vnoise(p);
    p = M2 * p * 2.01 + vec2(-5.37, 21.53);
    s += 0.125 * vnoise(p);
    p = M2 * p * 2.02 + vec2(11.11, -7.77);
    s += 0.0625 * vnoise(p);
    return s / 0.9375;
}

// ------------------------------------------------------------- SDF helpers --
float sdSegment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}
// tapered capsule (radius ra at a, rb at b)
float sdTaper(vec2 p, vec2 a, vec2 b, float ra, float rb) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h) - mix(ra, rb, h);
}
// iq's cheap ellipse distance (good approximation near the boundary)
float sdEllipse(vec2 p, vec2 r) {
    float k0 = length(p / r);
    float k1 = length(p / (r * r));
    return k0 * (k0 - 1.0) / max(k1, 1e-5);
}
float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
}
float smax(float a, float b, float k) { return -smin(-a, -b, k); }

// soft anti-aliased coverage for a signed distance (px = one pixel in the same units)
float aaFill(float d, float aa) { return smoothstep(aa, -aa, d); }

// ----------------------------------------------------------- shared grades --
// Film finish shared by both acts: gentle shoulder, vignette, grain, text-safe
// darkening, and display gamma. `safe` is 0..1 text-safe weight, passed by scene.
vec3 finish(vec2 uv, vec3 col, float time, float grainAmt, float vigAmt, float safe) {
    // filmic-ish shoulder (keeps the darks, rolls off highlight)
    col = col / (1.0 + col * 0.22);
    col *= 1.08;

    // vignette (slightly oval, heavier on the lower corners)
    vec2 vq = uv - vec2(0.5, 0.46);
    float vig = 1.0 - smoothstep(0.28, 0.86, length(vq * vec2(1.02, 1.18)));
    col *= mix(1.0 - vigAmt, 1.0, vig);

    // text-safe darkening: bottom band reserved for the giant characters
    col *= mix(1.0, 0.26, safe);

    // film grain: slow, low-amplitude, slightly stronger in the shadows.
    // Define ACT_NO_GRAIN before including if the host page adds its own grain.
#ifndef ACT_NO_GRAIN
    float gseed = floor(time * 9.0);
    float gr = hash21(gl_FragCoord.xy + vec2(gseed * 17.13, gseed * 7.71)) - 0.5;
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col += gr * grainAmt * (0.55 + 0.45 * smoothstep(0.0, 0.25, lum));
#endif

    // subtle 8-bit dither to prevent banding in the void
    col += (hash21(gl_FragCoord.xy * 1.37 + 5.1) - 0.5) * (1.0 / 255.0);
    return clamp(col, 0.0, 1.0);
}

// ============================================================================
//  《苦昼短》 第四幕「命运」 — sceneAct4
//  ----------------------------------------------------------------------------
//  Two unequal offerings, then no god:
//    p 0.00–0.44  a wide, heavy, oil-gold fat mass rises out of the lower-left
//                 dark (x 0.02–0.44, y 0.68–1.0), slow heave, bubbles, low
//                 oily highlights; on the right a single trembling cold-white
//                 thread (x≈0.90, y 0.10–0.80) — the "life-thread" left from
//                 Act III.  No animals, no bodies.
//    p 0.44–0.60  fat congeals / dulls / sinks; the thread thins and withdraws.
//    p 0.48–0.60  an empty niche (x=50%, y 26–74%) is revealed by a 10–18%
//                 cold-grey edge light; on its ledge stands an empty black
//                 lacquer cup (dark-red inner wall, cold rim).  Two hair-thin
//                 cold-grey orbits (outer 0.30W×0.075H, inner 0.17W×0.045H,
//                 counter-rotating) circle a centre that never lights — it
//                 only "almost" glimmers once (p≈0.50–0.60) and fails.
//    p 0.594+     「神君何在？／太一安有？」 DOM rows are left dark above
//                 (y≈0.19) and below (y≈0.82) the niche.
//    p 0.72–0.90  the orbits slow to a stop (g 0.905–0.935).
//    p 0.885–1.00 cup rim, niche edge, orbits and faint dust all go out to #000.
//
//  Entry:  vec3 sceneAct4(vec2 uv, float p, float time, vec2 pointer,
//                         float aspect, float quality)
//    uv [0,1]^2 y=0 at TOP (CSS) · p local 0..1 (Lead: local = (g-0.79)/0.16)
//    pointer = viewer's cold lantern (softly lights the empty niche).
//  No global uniforms. Output sRGB 0..1, no HDR.
// ============================================================================

const vec3 A4_VOID    = vec3(0.009, 0.009, 0.011);
const vec3 A4_NICHE   = vec3(0.0195, 0.0195, 0.0205); // #050505 interior
const vec3 A4_COLD    = vec3(0.56, 0.58, 0.60);
const vec3 A4_COLD_HI = vec3(0.81, 0.80, 0.76);       // #CFCBC2
const vec3 A4_FAT_D   = vec3(0.120, 0.090, 0.048);
const vec3 A4_FAT_M   = vec3(0.530, 0.405, 0.195);    // ~#8C6B35
const vec3 A4_FAT_HI  = vec3(0.840, 0.690, 0.420);    // ~#C9A25C
const vec3 A4_RED     = vec3(0.353, 0.122, 0.094);    // #5A1F18

struct Act4Layout {
    float aspect, k;
    float nicheTop, nicheBot, nicheHalfW, springY;
    vec2  orbC; float orbR1x, orbR1y, orbR2x, orbR2y;
    vec2  fatC; float fatRx, fatRy;
    vec2  thinC; float thinHalfH;
    vec2  cupC; float cupS;
    float qTopUv, qBotUv;
};

Act4Layout layout4(float aspect) {
    float k = 1.0 - smoothstep(0.76, 1.16, aspect);
    Act4Layout L;
    L.aspect = aspect; L.k = k;
    float topUv = mix(0.26, 0.25, k);
    float botUv = mix(0.74, 0.66, k);
    L.nicheTop = 0.5 - topUv;
    L.nicheBot = 0.5 - botUv;
    L.nicheHalfW = mix(0.095, 0.150, k) * aspect;     // 19%W desktop / 30%W mobile
    L.springY = L.nicheTop - L.nicheHalfW;
    L.orbC  = toStage(vec2(0.50, mix(0.52, 0.46, k)), aspect);
    L.orbR1x = mix(0.30, 0.36, k) * aspect; L.orbR1y = mix(0.075, 0.055, k);
    L.orbR2x = mix(0.17, 0.21, k) * aspect; L.orbR2y = mix(0.045, 0.035, k);
    L.fatC  = toStage(vec2(mix(0.23, 0.24, k), mix(0.845, 0.860, k)), aspect);
    L.fatRx = mix(0.21, 0.22, k) * aspect;
    L.fatRy = mix(0.160, 0.140, k);
    L.thinC = toStage(vec2(mix(0.90, 0.88, k), 0.45), aspect);
    L.thinHalfH = 0.35;
    L.cupS  = mix(0.068, 0.050, k);
    L.cupC  = toStage(vec2(0.50, mix(0.6754, 0.611, k)), aspect);
    L.qTopUv = mix(0.19, 0.16, k);
    L.qBotUv = mix(0.82, 0.80, k);
    return L;
}

// ============================================================ niche / cup ==
float nicheSDF(vec2 sp, Act4Layout L) {
    vec2 q = vec2(sp.x, sp.y); // niche centred on stage x = 0 (uv 0.50)
    float boxCy = 0.5 * (L.springY + L.nicheBot);
    float boxHy = 0.5 * (L.springY - L.nicheBot);
    vec2 bq = q - vec2(0.0, boxCy);
    float dBox = max(abs(bq.x) - L.nicheHalfW, abs(bq.y) - boxHy);
    float dArc = length(q - vec2(0.0, L.springY)) - L.nicheHalfW;
    return min(dBox, dArc);
}

// cup in normalised units: rim half-width = 1.0; y up; total height ~1.2
float cupSDF(vec2 cq) {
    float dBowl = sdEllipse(cq - vec2(0.0, -0.30), vec2(0.95, 0.42));
    float dStem = sdTaper(cq, vec2(0.0, -0.68), vec2(0.0, -0.80), 0.14, 0.12);
    float dFoot = sdEllipse(cq - vec2(0.0, -0.83), vec2(0.50, 0.09));
    return min(dBowl, min(dStem, dFoot));
}
float cupRimO(vec2 cq) { return sdEllipse(cq - vec2(0.0, 0.020), vec2(1.00, 0.250)); }
float cupRimI(vec2 cq) { return sdEllipse(cq - vec2(0.0, 0.025), vec2(0.84, 0.180)); }

// ================================================================== fat ====
// wide, heavy oil-gold bank in normalised coords s (unit = half extents)
float fatBase(vec2 s) {
    float d = length(s * vec2(0.98, 1.02)) - 1.0;
    d = smin(d, length((s - vec2(-0.46, 0.02)) / vec2(0.56, 0.62)) - 1.0, 0.40);
    d = smin(d, length((s - vec2(0.40, -0.12)) / vec2(0.56, 0.58)) - 1.0, 0.40);
    d = smin(d, length((s - vec2(0.58, 0.34)) / vec2(0.27, 0.35)) - 1.0, 0.32);  // sagging right shoulder
    d = smin(d, length((s - vec2(-0.74, 0.20)) / vec2(0.24, 0.32)) - 1.0, 0.30); // sagging left shoulder
    d = smin(d, length((s - vec2(-0.04, -0.36)) / vec2(0.74, 0.56)) - 1.0, 0.38);
    return d;
}
float fatSDF(vec2 s, float t) {
    float d = fatBase(s);
    // slow heavy surge across the surface; the top edge breathes
    d += 0.040 * sin(s.x * 4.2 + t * 0.28) * smoothstep(0.60, -0.20, s.y);
    d += 0.020 * sin(s.x * 8.6 - t * 0.22);
    d += 0.022 * sin(t * 0.23 + 1.0) * smoothstep(0.25, 0.85, s.y);
    // two thick drops of grease welling at the lower edge (mostly off-frame)
    d = smin(d, sdTaper(s, vec2(-0.56, -0.72), vec2(-0.58, -1.02), 0.085, 0.050), 0.10);
    d = smin(d, length(s - vec2(-0.58, -1.07)) - 0.095, 0.06);
    d = smin(d, sdTaper(s, vec2(0.44, -0.74), vec2(0.46, -0.98), 0.070, 0.042), 0.10);
    d = smin(d, length(s - vec2(0.46, -1.02)) - 0.080, 0.06);
    return d;
}

// ================================================================= SCENE ===
vec3 sceneAct4(vec2 uv, float p, float time, vec2 pointer, float aspect, float quality) {
    p = clamp(p, 0.0, 1.0);
    float t = time;
    Act4Layout L = layout4(aspect);
    vec2 sp = toStage(uv, aspect);
    float px = max(fwidth(uv.y), 1e-5);
    vec2 ptr = clamp(pointer, -1.0, 1.0);
    // (quality is reserved for future particle/tier tuning; Act IV is cheap)

    // ---- pacing (local p; global g = 0.79 + 0.16 p) -----------------------
    float intro     = smoothstep(0.0, 0.05, p);
    float fatVis    = intro * (1.0 - smoothstep(0.44, 0.60, p));
    float thinVis   = intro * (1.0 - smoothstep(0.44, 0.60, p));
    float nicheVis  = smoothstep(0.48, 0.585, p);   // edge light emerges g 0.867-0.884
    float cupVis    = smoothstep(0.50, 0.61, p);
    float orbitVis  = smoothstep(0.47, 0.60, p);
    float rotEnv    = 1.0 - smoothstep(0.72, 0.90, p); // orbits slow to stop g 0.905-0.934
    float fade      = 1.0 - smoothstep(0.86, 0.975, p); // g 0.928-0.946 -> black

    vec2 ptrPos = vec2(ptr.x * aspect * 0.5, ptr.y * 0.5) + vec2(0.0, -0.02);
    float lamp = smoothstep(0.10, 0.55, length(ptr));

    // ---- background: black; the faintest cold breath from above the niche --
    vec3 col = A4_VOID;
    {
        float shaft = exp(-sq(sp.x / (L.nicheHalfW * 1.45))) * exp(-max(sp.y - L.nicheTop, 0.0) / 0.20);
        col += vec3(0.020, 0.024, 0.030) * shaft * nicheVis * smoothstep(L.nicheBot - 0.1, L.nicheBot + 0.2, sp.y);
        col += vec3(0.004, 0.0045, 0.005) * exp(-length((sp - L.orbC) * vec2(1.0, 1.7)) * 2.8) * orbitVis;
    }

    // ---- two hair-thin cold-grey orbits; they pass BEHIND the empty niche ---
    if (orbitVis > 0.001) {
        vec2 oc = sp - L.orbC;
        // slow precession: the ellipses rock gently (opposite phases) so both rings
        // stay readable beside the niche; they slow to a stop with rotEnv
        float ang1 = 0.80 * (p - 0.45) + t * 0.16 * rotEnv;
        float ang2 = -0.95 * (p - 0.45) - t * 0.13 * rotEnv;
        float tilt1 = 0.10 + 0.20 * sin(ang1);
        float tilt2 = -0.12 - 0.19 * sin(ang2 + 0.7);
        // outer orbit: 1px, ~12-16%
        vec2 q1 = rot(-tilt1) * oc;
        float e1 = length(q1 / vec2(L.orbR1x, L.orbR1y));
        float d1 = abs(e1 - 1.0) * L.orbR1y;
        float r1 = exp(-sq(d1 / (0.85 * px)));
        float a1 = atan(q1.y / L.orbR1y, q1.x / L.orbR1x);
        float b1 = 0.60 + 0.40 * cos(a1 - (0.6 + t * 0.34 * rotEnv + (p - 0.42) * 1.8));
        col += vec3(0.54, 0.57, 0.60) * r1 * b1 * 0.255 * orbitVis;
        // inner orbit: 1px, ~8-12%, opposite direction & tilt
        vec2 q2 = rot(-tilt2) * oc;
        float e2 = length(q2 / vec2(L.orbR2x, L.orbR2y));
        float d2 = abs(e2 - 1.0) * L.orbR2y;
        float r2 = exp(-sq(d2 / (0.80 * px)));
        float a2 = atan(q2.y / L.orbR2y, q2.x / L.orbR2x);
        float b2 = 0.56 + 0.44 * cos(a2 + (1.4 + t * 0.30 * rotEnv + (p - 0.42) * 1.5));
        col += vec3(0.54, 0.57, 0.60) * r2 * b2 * 0.245 * orbitVis;
    }

    // ---- empty niche: pure black interior + broken cold edge on left/bottom -
    if (nicheVis > 0.001) {
        float d = nicheSDF(sp, L);
        float aa = 1.4 * px;
        float inside = 1.0 - smoothstep(-aa, aa, d);
        if (d < 0.05) {
            vec2 e = vec2(0.004, 0.0);
            vec2 g = vec2(nicheSDF(sp + e.xy, L) - nicheSDF(sp - e.xy, L),
                          nicheSDF(sp + e.yx, L) - nicheSDF(sp - e.yx, L));
            g /= max(length(g), 1e-5);
            // light only the left edge and the lower lip; right & top melt into black
            float dirL = max(dot(g, normalize(vec2(-0.84, -0.54))), 0.0);
            float lit = 0.14 + 0.86 * pow(dirL, 1.3);
            // break the edge light along the contour so it is not a glowing door frame
            float brk = 0.42 + 0.58 * smoothstep(0.32, 0.64, vnoise(vec2(sp.x * 21.0 + sp.y * 6.0, sp.y * 23.0 - t * 0.05) + 7.0));
            float rim = exp(-sq(d / (1.35 * px + 0.0006)));
            vec3 rimCol = vec3(0.64, 0.67, 0.70) * rim * (0.030 + 0.260 * lit * brk) * nicheVis; // left ~12-17%, bottom ~8-11%
            vec3 lipCol = vec3(0.34, 0.38, 0.42) * exp(min(d, 0.0) / 0.009) * inside * 0.036 * (0.22 + 0.78 * lit * brk) * nicheVis;
            float lampEdge = lamp * exp(-sq(length(sp - ptrPos) / 0.19));
            if (inside > 0.001) col = mix(col, A4_NICHE, inside * nicheVis);
            col += rimCol * (1.0 + 1.2 * lampEdge);
            col += lipCol * (1.0 + 1.5 * lampEdge);
            col += vec3(0.014, 0.019, 0.025) * inside * lampEdge * 0.55 * nicheVis;
        }
    }

    // ---- empty centre: one failed, "almost" glimmer (g ~0.925, p 0.80-0.90) -
    float glim = 0.0;
    {
        float q = clamp((p - 0.80) / 0.10, 0.0, 1.0);
        glim = sin(PI * q); glim *= glim;
        if (glim > 0.001) {
            vec2 gc = sp - vec2(0.0, L.orbC.y - 0.012);
            float gd = length(gc * vec2(1.0, 1.25));
            col += A4_COLD_HI * (exp(-sq(gd / 0.050)) * 0.055 + exp(-sq(gd / 0.016)) * 0.075) * glim * nicheVis;
        }
    }

    // ---- empty black lacquer cup on the niche ledge ------------------------
    if (cupVis > 0.001) {
        vec2 cq = (sp - L.cupC) / L.cupS;
        float aa = 1.25 * px / L.cupS;
        float rimO = cupRimO(cq);
        float rimI = cupRimI(cq);
        float dCup = cupSDF(cq);
        if (min(dCup, rimO) < 0.25) {
            float inO = 1.0 - smoothstep(-aa, aa, rimO);
            float inI = 1.0 - smoothstep(-aa, aa, rimI);
            float inCup = 1.0 - smoothstep(-aa, aa, dCup);
            vec2 e = vec2(0.035, 0.0);
            vec2 gc = vec2(cupSDF(cq + e.xy) - cupSDF(cq - e.xy), cupSDF(cq + e.yx) - cupSDF(cq - e.yx));
            gc /= max(length(gc), 1e-5);
            float litL = max(dot(gc, normalize(vec2(-0.62, 0.78))), 0.0);
            float litR = max(dot(gc, normalize(vec2(0.70, 0.70))), 0.0);
            // lacquer body: near-black with a cold edge light from the upper left
            vec3 bodyC = vec3(0.013, 0.013, 0.017)
                       + vec3(0.50, 0.53, 0.57) * (pow(litL, 2.0) * 0.42 + 0.06)
                       + vec3(0.22, 0.24, 0.27) * pow(litR, 2.0) * 0.16;
            // lacquer sheen down the left flank of the bowl
            bodyC += vec3(0.56, 0.59, 0.63) * exp(-sq((cq.x + 0.80 - 0.22 * (cq.y + 0.30)) / 0.13)) * smoothstep(-0.64, -0.04, cq.y) * 0.36;
            // opening: empty — dark-red inner wall on the far side, black below
            float back = smoothstep(0.010, 0.150, cq.y);
            vec3 innerC = vec3(0.005, 0.005, 0.006);
            innerC = mix(innerC, A4_RED * (0.44 + 0.62 * smoothstep(0.02, 0.16, cq.y)), back);
            innerC += vec3(0.44, 0.47, 0.51) * exp(-sq((cq.x + 0.42) / 0.20)) * back * 0.24;
            innerC += vec3(0.30, 0.33, 0.36) * exp(-sq((cq.x - 0.52) / 0.18)) * back * 0.09;
            // rim top: black lacquer, cold highlight on the upper-left arc
            vec2 eo = vec2(0.035, 0.0);
            vec2 go = vec2(cupRimO(cq + eo.xy) - cupRimO(cq - eo.xy), cupRimO(cq + eo.yx) - cupRimO(cq - eo.yx));
            go /= max(length(go), 1e-5);
            float litO = max(dot(go, normalize(vec2(-0.50, 0.86))), 0.0);
            float rimGlow = 1.0 + 0.10 * glim; // the failed glimmer only catches the rim faintly
            vec3 rimC = vec3(0.030, 0.030, 0.035) + A4_COLD_HI * (0.09 + 0.46 * pow(litO, 1.6)) * rimGlow;
            // cold glint along the outer lip (front-left)
            rimC += A4_COLD_HI * exp(-sq(rimO / (2.0 * aa + 0.020))) * smoothstep(0.20, -0.30, cq.x + 0.9 * (cq.y - 0.02)) * 0.36 * rimGlow;
            vec3 cc = bodyC;
            cc = mix(cc, rimC, inO * (1.0 - inI));
            cc = mix(cc, innerC, inI);
            float cupMask = max(inCup * (1.0 - inO), inO) * cupVis;
            col = mix(col, cc, cupMask);
            // faint cold spill on the niche ledge around the foot
            col += vec3(0.20, 0.22, 0.24) * exp(-abs(cupSDF(cq)) / 0.20) * 0.050 * cupVis * step(-0.72, cq.y);
            col += vec3(0.34, 0.36, 0.38) * exp(-abs(rimO) / 0.22) * 0.036 * cupVis;
        }
    }

    // ---- the fat: wide oil-gold mass rising out of the lower-left dark -----
    if (fatVis > 0.001) {
        float rise = smoothstep(0.0, 0.22, p);
        float dull = smoothstep(0.34, 0.56, p);          // congeal / dull / sink
        vec2 s = (sp - L.fatC) / vec2(L.fatRx, L.fatRy);
        s.y += (1.0 - rise) * 0.78 + 0.10 * dull;        // rises, then sags
        s.x += 0.035 * sin(t * 0.28 + s.y * 1.6);
        s.y += 0.022 * sin(t * 0.34 + s.x * 2.0);
        float aa = 1.5 * px / min(L.fatRx, L.fatRy);
        if (abs(s.x) < 1.45 && s.y > -1.6 && s.y < 1.35) {
            float d = fatSDF(s, t);
            float mask = smoothstep(aa, -aa, d) * fatVis;
            if (mask > 0.001) {
                vec2 e = vec2(0.035, 0.0);
                vec2 g = vec2(fatSDF(s + e.xy, t) - fatSDF(s - e.xy, t),
                              fatSDF(s + e.yx, t) - fatSDF(s - e.yx, t));
                g /= max(length(g), 1e-5);
                // slow oily ripples on the surface
                float r1 = vnoise(s * 4.6 + vec2(0.0, -t * 0.07));
                float r2 = vnoise(s * 4.6 + vec2(0.9, 0.0) + vec2(0.0, -t * 0.07));
                float r3 = vnoise(s * 4.6 + vec2(0.0, 0.9) + vec2(0.0, -t * 0.07));
                g += vec2(r2 - r1, r3 - r1) * 0.34;
                vec3 N = normalize(vec3(g * vec2(1.0, 1.35), 0.60));

                vec3 Ltop = normalize(vec3(-0.38, 0.74, 0.55));
                float dl = max(dot(N, Ltop), 0.0);
                float wrap = max(dot(N, Ltop) * 0.5 + 0.5, 0.0);
                float sw  = fbm2(s * vec2(1.6, 2.4) + vec2(0.0, -t * 0.045) + 4.0);
                float sw2 = fbm2(s * vec2(4.0, 5.5) + vec2(1.0, t * 0.03));
                vec3 alb = mix(A4_FAT_D, A4_FAT_M, smoothstep(0.22, 0.82, sw)) * (0.76 + 0.36 * sw2);
                alb = mix(alb, vec3(0.20, 0.155, 0.085), dull * 0.55); // congealed, duller
                vec3 emis = vec3(0.38, 0.225, 0.075) * (0.25 + 0.50 * sw) * (0.40 + 0.60 * wrap);
                emis *= (1.0 - 0.65 * dull);
                vec3 colF = alb * (vec3(0.115, 0.12, 0.13) + vec3(0.72, 0.74, 0.77) * dl * 1.06) + emis * 0.62;
                // oily sheen streaks following the slow flow
                float sheen = smoothstep(0.58, 0.88, sw) * (0.45 + 0.55 * dl);
                colF += A4_FAT_HI * sheen * 0.115 * (1.0 - 0.6 * dull);
                // low-brightness oily speculars (sharp + broad)
                vec3 V = vec3(0.0, 0.0, 1.0);
                float sp1 = pow(max(dot(N, normalize(Ltop + V)), 0.0), 46.0);
                float sp2 = pow(max(dot(N, normalize(Ltop + V)), 0.0), 9.0);
                float specDull = 1.0 - 0.72 * dull;
                colF += A4_FAT_HI * (sp1 * 0.64 + sp2 * 0.105) * (0.50 + 0.50 * sw) * specDull;
                // slow small blisters rising through the oil, swelling and popping
                for (int i = 0; i < 4; i++) {
                    float fi = float(i);
                    float ph = fract(t * (0.052 + 0.018 * hash11(fi + 1.0)) + hash11(fi * 3.0 + 2.0) + p * 0.28);
                    float br = 0.095 * smoothstep(0.0, 0.22, ph) * (1.0 - smoothstep(0.78, 1.0, ph)) * rise;
                    if (br > 0.005) {
                        vec2 bc = vec2(0.66 * sin(fi * 2.1 + 1.0), mix(-0.30, 0.74, ph));
                        vec2 bd = (s - bc) / vec2(br * 1.35, br);
                        float bl = length(bd);
                        float bub = smoothstep(1.0, 0.72, bl);
                        float bubHi = exp(-sq(length(bd - vec2(-0.32, 0.36)) / 0.26));
                        colF += A4_FAT_HI * bubHi * 0.52 * (0.40 + 0.60 * dl) * specDull;
                        colF *= 1.0 - 0.10 * bub;
                        colF += A4_FAT_HI * smoothstep(0.16, 0.02, abs(bl - 0.90)) * 0.055 * specDull;
                    }
                }
                // cold top rim; warm underglow low down
                float rimF = pow(1.0 - max(N.z, 0.0), 2.0);
                colF += vec3(0.38, 0.43, 0.48) * rimF * 0.18 * (1.0 - 0.4 * dull);
                colF += vec3(0.42, 0.22, 0.08) * smoothstep(-0.05, -0.95, s.y) * 0.12 * (1.0 - 0.6 * dull);
                colF *= 0.96;
                col = mix(col, colF, mask);
            }
        }
    }

    // ---- the thin: one trembling cold-white thread (right, y 0.10-0.80) ----
    if (thinVis > 0.001) {
        float y = sp.y - L.thinC.y;
        float yn = y / L.thinHalfH;
        if (abs(yn) < 1.04) {
            float env = smoothstep(1.0, 0.72, abs(yn));
            float widthN = mix(1.0, 0.55, smoothstep(0.06, 0.52, p));
            float trem = 0.0060 * sin(y * 13.0 + t * 1.50) + 0.0032 * sin(y * 31.0 - t * 2.3)
                       + 0.0085 * sin(t * 0.50) * smoothstep(0.15, 0.9, yn);
            float xL = L.thinC.x + trem + 0.004 * yn * yn * sin(t * 0.4 + 0.7);
            float halfW = 0.00090 * widthN + 0.55 * px;
            float pulse = 0.82 + 0.18 * sin(y * 26.0 - t * 1.6);
            // faint cold breath around the thread (it must not become a beam)
            col += A4_COLD_HI * exp(-sq((sp.x - xL) / 0.0045)) * 0.050 * env * thinVis;
            float dL = abs(sp.x - xL) - halfW;
            float lineM = smoothstep(1.1 * px, 0.2 * px, dL) * env * thinVis;
            vec3 lc = A4_COLD_HI * (0.44 + 0.16 * pulse);   // ~35-55% of #CFCBC2
            col = mix(col, lc, lineM);
            // a second hair-fine filament fraying off near the middle
            float xL2 = xL + 0.0055 + 0.0035 * sin(y * 17.0 + t * 1.9);
            float dL2 = abs(sp.x - xL2) - (0.00050 * widthN + 0.5 * px);
            col = mix(col, A4_COLD_HI * 0.40, smoothstep(1.0 * px, 0.2 * px, dL2) * env * thinVis * 0.42 * smoothstep(0.15, 0.65, 1.0 - abs(yn)));
        }
    }

    // ---- a few slow dust motes, only where the niche light reaches ---------
    if (nicheVis > 0.001) {
        float dust = 0.0;
        for (int i = 0; i < 5; i++) {
            float fi = float(i);
            vec2 dp = vec2((hash11(fi * 3.3 + 1.0) - 0.5) * L.nicheHalfW * 3.0 + 0.010 * sin(t * 0.05 + fi),
                           L.nicheTop + 0.02 + (hash11(fi * 7.7 + 2.0) - 0.3) * 0.34 + 0.008 * sin(t * 0.04 + fi * 2.0));
            vec2 dd = (sp - dp) / px;
            float m = exp(-dot(dd, dd) / (1.8 + 3.0 * hash11(fi + 5.0)));
            float lit = exp(-sq(dp.x / (L.nicheHalfW * 1.8)));
            dust += m * lit;
        }
        col += vec3(0.52, 0.55, 0.58) * dust * 0.075 * nicheVis;
    }

    // ---- finish: vignette + grain (define ACT_NO_GRAIN if host adds grain) --
    vec3 outc = finish(uv, col, time, 0.030, 0.70, 0.0);
    return outc * fade;
}

// ---------------------------------------------------------------------------
//  Prototype entry. Build defines ACT4 for the fourth-act page.
// ---------------------------------------------------------------------------
void main() {
    vec2 uv = gl_FragCoord.xy / uResolution;
    uv.y = 1.0 - uv.y;                       // CSS-like: y = 0 at the top
    float aspect = uResolution.x / uResolution.y;
    vec2 ptr = clamp(uPointer, -1.0, 1.0);
#ifdef ACT4
    vec3 col = sceneAct4(uv, clamp(uProgress, 0.0, 1.0), uTime, ptr, aspect, uQuality);
#else
    vec3 col = sceneAct3(uv, clamp(uProgress, 0.0, 1.0), uTime, ptr, aspect, uQuality);
#endif
    outColor = vec4(col, 1.0);
}
