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
//  《苦昼短》 第三幕「煎人寿」 — sceneAct3
//  ----------------------------------------------------------------------------
//  Final art direction:  moon left (a dull old silver coin) / sun right (a low
//  dark-amber furnace mouth intruding from the edge, swelling 12vh -> 42vh,
//  then cracking and cooling into dark embers) / between them a votive wax
//  effigy hung by a thin cord under the shoulders, bare feet above black
//  water, a dark-red life-thread tied at the waist falling into the water.
//  A warm front sweeps right-to-left; the sun side oils, blisters, caramels
//  and chars while the moon side stays cold and pale.  Around g 0.70 the chest
//  cracks open: a soot-black hollow with only a charred wick.  It collapses
//  into the water; the cord swings empty; wax tears fall into black water
//  (ripples, thin steam); the giant 「煎人寿」 sits over the dark lower band
//  with dim amber / charcoal reflections and a few embers on the pool.
//
//  Entry:  vec3 sceneAct3(vec2 uv, float p, float time, vec2 pointer,
//                         float aspect, float quality)
//    uv      : [0,1]^2, y = 0 at TOP (CSS-like; flip gl_FragCoord.y)
//    p       : 0..1 local act progress  (Lead: local = clamp((g-0.47)/0.32))
//    time    : seconds (slow; frozen for stills)
//    pointer : -1..1, x right, y up (smoothed); the viewer's cold lantern
//    aspect  : width / height
//    quality : 0 low / 1 medium / 2 high (particle counts only)
//  No global uniforms. Output: sRGB 0..1, no HDR.
//
//  Local pacing (g = 0.47 + 0.32 p):
//    0.000  dark; moon left emerges; sun enters from the right edge
//    0.0625 g0.49  moon (20%,22%) r~5.2vh; sun sliver; effigy revealed
//    0.27–0.41 g0.555–0.600  warm front sweeps right -> left
//    0.42+  sun-side wax tears form, stretch, fall; pool reflections grow
//    0.625 g0.67  legs gone, torso melting; sun ~26vh; cracks begin at 0.655
//    0.69–0.76 g0.69–0.71  chest cracks open — hollow + charred wick
//    0.78–0.88  effigy collapses into the water; cord hangs empty
//    0.93–0.955 g0.768–0.775  a few embers left on the pool
//    0.955–1.0  everything fades to pure black
// ============================================================================

// ---------------------------------------------------------------- palette --
const vec3 SUN_CRUST  = vec3(0.045, 0.024, 0.020);
const vec3 SUN_MAROON = vec3(0.150, 0.060, 0.040);
const vec3 SUN_RED    = vec3(0.400, 0.160, 0.105); // ~#7A3020
const vec3 SUN_AMBER  = vec3(0.500, 0.320, 0.140); // ~#8A5A26
const vec3 SUN_GOLD   = vec3(0.740, 0.520, 0.260); // ~#C98C45
const vec3 MOON_LIT   = vec3(0.640, 0.640, 0.625); // old silver, neutral and dull
const vec3 MOON_DARK  = vec3(0.070, 0.073, 0.075);
const vec3 MOON_HALO  = vec3(0.470, 0.480, 0.490);
const vec3 WAX_HI     = vec3(0.880, 0.840, 0.750); // ~#E6DDC9 lit
const vec3 WAX_MID    = vec3(0.760, 0.710, 0.610); // ~#C9BDA3
const vec3 WAX_SH     = vec3(0.560, 0.510, 0.410); // ~#9A8C71
const vec3 CLOTH_A    = vec3(0.480, 0.445, 0.385);
const vec3 CLOTH_B    = vec3(0.690, 0.640, 0.550);
const vec3 CARAMEL    = vec3(0.520, 0.320, 0.150);
const vec3 CHAR       = vec3(0.068, 0.054, 0.045);
const vec3 EMBER      = vec3(0.800, 0.540, 0.280);
const vec3 EMBER_HOT  = vec3(0.940, 0.760, 0.480);
const vec3 RED_THREAD = vec3(0.478, 0.180, 0.133); // #7A2E22 — the only saturated hue
const vec3 VOID       = vec3(0.006, 0.006, 0.007);

struct Act3Layout {
    vec2 moonUv0; vec2 moonUv1;
    vec2 sunUv0;  vec2 sunUv1;
    float sunR0;  float sunR1;
    float moonR;
    vec2 figUv;   float figH;
    float waterUvY;
    float safe0;  float safe1;
    float portrait;
    float aspect;
};

// Desktop: moon left (20%,22%) -> (33%,29%), sun right edge -> (86%,42%),
// effigy x=53% y 8–55%, waterline y=80%, text safe band from y=0.58/0.65.
// Portrait 390x844: moon (20%,15%) -> (28.5%,19.5%) ~15vw; sun right edge
// -> (88%,29%) max 25vh = 54% of screen width; effigy x=50% y 14–60%;
// waterline y=80%; safe band 0.655–0.72.
Act3Layout layout3(float aspect) {
    float k = 1.0 - smoothstep(0.76, 1.16, aspect); // 1 = portrait, 0 = desktop
    Act3Layout L;
    L.aspect = aspect;
    L.portrait = k;
    L.moonUv0 = mix(vec2(0.200, 0.220), vec2(0.200, 0.150), k);
    L.moonUv1 = mix(vec2(0.330, 0.290), vec2(0.285, 0.195), k);
    L.sunUv0  = mix(vec2(0.980, 0.420), vec2(1.020, 0.290), k);
    L.sunUv1  = mix(vec2(0.860, 0.420), vec2(0.880, 0.290), k);
    L.sunR0   = mix(0.060, 0.065, k);
    L.sunR1   = mix(0.210, 0.125, k);
    L.moonR   = mix(0.052, 0.0345, k);
    L.figUv   = mix(vec2(0.530, 0.315), vec2(0.500, 0.370), k);
    L.figH    = mix(0.470, 0.460, k);
    L.waterUvY = 0.800;
    L.safe0   = mix(0.580, 0.655, k);
    L.safe1   = mix(0.650, 0.720, k);
    return L;
}

// ---- pacing curves (single source of truth) -------------------------------
float heatAmt(float p)    { return smoothstep(0.14, 0.56, p) * (1.0 - 0.55 * smoothstep(0.66, 0.92, p)); }
float decayAmt(float p)   { return smoothstep(0.655, 0.86, p); }
float meltAmt(float p)    { return smoothstep(0.40, 0.94, p); }
float meltSag(float p)    { return 0.085 * smoothstep(0.48, 0.88, p); }
float heatFrontX(float p) { return mix(0.30, -0.36, smoothstep(0.265, 0.41, p)); }
// sun diameter (art direction): 12vh until g0.555 (local 0.27), then swells
// 12 -> 38-42vh across g 0.555-0.675 (local 0.27-0.64); 42vh around g 0.72.
// local: 0.27 -> 12vh, 0.406 -> ~23vh, 0.50 -> ~30vh, 0.625 -> ~39vh, 0.78 -> 42vh
float sunGrow(float p) {
    return clamp(0.37 * smoothstep(0.27, 0.41, p)
               + 0.26 * smoothstep(0.41, 0.51, p)
               + 0.27 * smoothstep(0.51, 0.63, p)
               + 0.10 * smoothstep(0.63, 0.78, p), 0.0, 1.0);
}
float frontBase(float p) {
    return -0.84
         + 0.70 * smoothstep(0.42, 0.72, p)
         + 0.16 * smoothstep(0.72, 0.84, p)
         + 0.56 * smoothstep(0.84, 0.95, p);
}

// ============================================================== SUN ========
vec3 sunRamp(float e) {
    vec3 c = mix(SUN_CRUST, SUN_MAROON, smoothstep(0.00, 0.34, e));
    c = mix(c, SUN_RED,   smoothstep(0.26, 0.58, e));
    c = mix(c, SUN_AMBER, smoothstep(0.52, 0.84, e));
    c = mix(c, SUN_GOLD,  smoothstep(0.84, 1.00, e));
    return c;
}

// Sun: a low, dark-amber furnace mouth. Ragged boiling limb, maroon crust,
// dark-gold seam glow, two spots, a tight dark-red corona. After p~0.66 the
// surface cracks, cools and crusts over — visibly dying, not merely fading.
void sunLayer(vec2 sp, vec2 sc, float R, float t, float p, vec2 focusDir, float px, float soft,
              out vec3 discCol, out float discMask, out vec3 coronaCol) {
    vec2 d = sp - sc;
    float r = length(d);
    vec2 ca = d / max(r, 1e-4);

    float heat = heatAmt(p);
    float decay = decayAmt(p);
    float intro = mix(0.45, 1.0, smoothstep(0.0, 0.10, p));

    // ragged, boiling silhouette (tears further as it dies)
    float Rr = R * (1.0 + 0.025 * p + 0.006 * sin(t * 0.13) + 0.0035 * sin(t * 0.23 + 1.3));
    float limbN  = fbm3(ca * 2.3 + vec2(3.0, t * 0.022)) - 0.5;
    float limbN2 = fbm2(ca * 7.0 + vec2(-t * 0.03, 1.0)) - 0.5;
    float limbN3 = vnoise(ca * 19.0 + vec2(t * 0.06, 2.0)) - 0.5;
    float Rl = Rr * (1.0 + (0.050 + 0.040 * decay) * limbN + (0.026 + 0.018 * decay) * limbN2 + 0.012 * limbN3);
    float rr = r / Rl;

    // ---------------- surface ----------------
    vec2 s = d / Rl;
    float z = sqrt(max(0.0, 1.0 - dot(s, s)));
    float spin = t * 0.012 + 0.20 * p;
    vec2 sr = rot(spin) * s;

    float wA = fbm3(sr * 2.0 + vec2(0.0, t * 0.030));
    float wB = fbm3(sr * 2.0 + vec2(4.7, 1.9 - t * 0.028));
    vec2 wv = vec2(wA, wB) - 0.5;

    float nBig  = fbm4(sr * 2.5 + wv * 1.25 + vec2(1.7, -t * 0.018));
    float nMid  = fbm3(sr * 5.8 + wv * 1.8 + vec2(-t * 0.026, 2.2));
    float nFine = fbm2(sr * 13.0 + wv * 1.1 + vec2(t * 0.03, 0.0));
    float gran  = fbm2(sr * 29.0 + vec2(-t * 0.02, t * 0.04));
    nFine = mix(0.5, nFine, 1.0 - 0.55 * soft);
    gran  = mix(0.5, gran, 1.0 - 0.75 * soft);

    // spots
    float umbra = 0.0, pen = 0.0;
    {
        vec2 c1 = vec2(-0.27, 0.22); float dd = length(sr - c1) / 0.15;
        dd *= 1.0 + 0.24 * (vnoise(sr * 9.0 + 1.0) - 0.5);
        umbra = max(umbra, smoothstep(1.0, 0.55, dd));
        pen = max(pen, smoothstep(1.8, 0.95, dd));
        vec2 c2 = vec2(0.25, -0.29); dd = length(sr - c2) / 0.095;
        dd *= 1.0 + 0.24 * (vnoise(sr * 9.0 + 7.0) - 0.5);
        umbra = max(umbra, smoothstep(1.0, 0.55, dd));
        pen = max(pen, smoothstep(1.8, 0.95, dd));
        vec2 c3 = vec2(0.04, 0.45); dd = length(sr - c3) / 0.075;
        dd *= 1.0 + 0.24 * (vnoise(sr * 9.0 + 13.0) - 0.5);
        umbra = max(umbra, smoothstep(1.0, 0.55, dd));
        pen = max(pen, smoothstep(1.8, 0.95, dd));
    }

    // dark-gold seams between crust plates
    float ridge  = 1.0 - abs(2.0 * nBig - 1.0);
    float veins  = pow(clamp(ridge, 0.0, 1.0), 6.0);
    float ridge2 = 1.0 - abs(2.0 * nMid - 1.0);
    float veins2 = pow(clamp(ridge2, 0.0, 1.0), 8.0);

    // cooling cracks after g 0.68
    float cfield = 1.0 - abs(2.0 * fbm3(sr * 3.4 + wv * 0.8 + vec2(3.0, -t * 0.02)) - 1.0);
    float cracks = pow(clamp(cfield, 0.0, 1.0), 12.0);

    float conv = nBig * 0.42 + nMid * 0.42 + nFine * 0.16;
    float e = smoothstep(0.38, 0.90, conv) * 0.52;
    e += veins * 0.20 + veins2 * 0.08;
    e += (gran - 0.5) * 0.08;
    e *= 0.48 + 0.42 * heat;
    e -= umbra * 0.66 + pen * 0.24;
    e *= 1.0 - 0.68 * cracks * decay;
    e *= 1.0 - 0.36 * decay;                                 // cooling darkens the whole disc
    e = clamp(e, 0.0, 1.0);

    vec3 col = sunRamp(e);
    col *= 0.74 + 0.34 * smoothstep(0.30, 0.72, nMid);      // crust mottling
    col *= mix(0.70, 1.0, smoothstep(0.28, 0.70, nBig));    // broad dark plates
    col *= 0.90 + 0.18 * gran;
    col += SUN_GOLD * (veins * 0.09 + veins2 * 0.035) * (0.22 + 0.72 * heat) * (1.0 - 0.70 * decay);
    col = mix(col, vec3(0.024, 0.012, 0.010), umbra * 0.88);
    col = mix(col, col * vec3(0.66, 0.46, 0.38), pen * 0.50);

    // limb: falls into dark red; a boiling dark-gold rim toward the effigy
    float limb = pow(z, 0.62);
    col *= mix(0.36, 1.0, limb);
    float rim = smoothstep(0.86, 1.0, rr);
    float rimDir = 0.34 + 0.66 * max(dot(ca, focusDir), 0.0) + 0.22 * max(ca.y, 0.0);
    float rimN = 0.45 + 0.55 * fbm2(ca * 4.5 + vec2(t * 0.045, 0.0));
    col += SUN_GOLD * rim * rimDir * rimN * (0.06 + 0.16 * heat) * (1.0 - 0.62 * decay);

    // cooling: crust over, embers retreat into the cracks
    col = mix(col, col * vec3(0.52, 0.42, 0.38), decay * 0.70);
    col *= 1.0 - 0.45 * decay * smoothstep(0.32, 0.72, nMid);
    col = mix(col, vec3(0.018, 0.010, 0.008), cracks * decay * 0.88);
    col += vec3(0.38, 0.12, 0.055) * cracks * decay * (0.14 + 0.12 * heat);
    col *= intro;

    discCol = col;
    float aa = (1.6 + 2.6 * soft) * px / max(Rl, 1e-3);
    discMask = smoothstep(0.0, aa, Rl - r);

    // ---------------- tight dark-red corona (no flare, no petals) ----------
    vec3 corona = vec3(0.0);
    float outR = r - Rl;
    if (outR > -0.02) {
        float ro = max(outR, 0.0) / Rl;
        float ang1 = fbm3(ca * 2.6 + vec2(1.3, t * 0.018));
        float ang2 = fbm3(ca * 7.0 + vec2(-t * 0.025, 4.7));
        float streamer = ang1 * 0.58 + ang2 * 0.42;
        float rays = fbm3(ca * (5.0 + 7.0 * min(ro, 1.6)) + vec2(t * 0.012, 2.0));
        rays = smoothstep(0.44, 0.88, rays);
        float fall = exp(-ro * 6.2);
        float fallFar = exp(-ro * 2.3);
        float toward = 0.48 + 0.52 * max(dot(ca, focusDir), 0.0) + 0.12 * max(ca.y, 0.0);
        float power = 0.34 + 0.82 * heat;
        vec3 hotC = mix(vec3(0.19, 0.055, 0.033), vec3(0.40, 0.20, 0.105), sat(streamer * 1.05 + 0.18 * heat));
        corona += hotC * fall * (0.20 + 0.66 * streamer) * toward * power * 0.52;
        corona += hotC * rays * exp(-ro * 4.6) * toward * power * 0.22;
        corona += vec3(0.11, 0.034, 0.022) * fallFar * (0.04 + 0.04 * heat);
        corona *= 1.0 - 0.76 * decay;
        corona *= intro;
    }
    coronaCol = corona;
}

// ============================================================== MOON =======
// Small, dull, cold — an old silver coin. Always watching; does not react.
void moonLayer(vec2 sp, vec2 mc, float R, float t, float px, float soft,
               out vec3 discCol, out float discMask, out vec3 haloCol) {
    vec2 d = sp - mc;
    float r = length(d);
    vec2 m = d / R;
    float z = sqrt(max(0.0, 1.0 - dot(m, m)));
    vec3 n = vec3(m, z);

    float aa = (1.8 + 2.5 * soft) * px / R;
    discMask = smoothstep(0.0, aa, 1.0 - r / R);

    vec2 drift = vec2(0.02 * sin(t * 0.04), 0.015 * sin(t * 0.03 + 1.0));
    // worn silver: soft maria + tarnish
    float mar = fbm3(m * 1.9 + vec2(2.3, 1.1) + drift);
    mar = smoothstep(0.46, 0.62, mar);
    float tarnish = fbm2(m * 3.4 + vec2(5.0, 2.0));
    float fine = fbm2(m * 8.0 + vec2(4.0, 0.0));
    fine = mix(0.5, fine, 1.0 - 0.7 * soft);

    // a few soft, worn craters (irregular, never bright rings)
    vec2 mw = m + 0.035 * (vec2(fbm2(m * 4.0 + 9.0), fbm2(m * 4.0 + 23.0)) - 0.5);
    float crater = 0.0;
    {
        vec2 c = mw - vec2(-0.26, 0.27); float d1 = length(c) - 0.21;
        crater += -smoothstep(0.06, -0.20, d1) * 0.07 + exp(-sq((d1 - 0.03) / 0.085)) * 0.045;
        c = mw - vec2(0.33, 0.02); d1 = length(c) - 0.16;
        crater += -smoothstep(0.05, -0.14, d1) * 0.055 + exp(-sq((d1 - 0.02) / 0.070)) * 0.038;
        c = mw - vec2(-0.10, -0.43); d1 = length(c) - 0.13;
        crater += -smoothstep(0.04, -0.11, d1) * 0.045 + exp(-sq((d1 - 0.02) / 0.055)) * 0.032;
        c = mw - vec2(0.43, -0.40); d1 = length(c) - 0.095;
        crater += -smoothstep(0.04, -0.08, d1) * 0.04;
    }
    crater *= 1.0 - 0.35 * soft;

    float alb = mix(0.84, 0.48, mar);
    alb -= tarnish * 0.10;
    alb += crater * (0.70 + 0.30 * z);
    alb += (fine - 0.5) * 0.07;
    alb = clamp(alb, 0.22, 0.97);

    // lit from upper-right (toward the sun); dull, neutral silver
    vec3 L = normalize(vec3(0.40, 0.34, 0.85));
    float ndl = dot(n, L);
    float diff = smoothstep(-0.22, 0.78, ndl);
    float earth = 0.10 + 0.04 * fbm2(m * 3.0 + vec2(1.0, 2.0));
    vec3 litC = MOON_LIT * (0.84 + 0.16 * z);
    vec3 surf = mix(MOON_DARK * (1.0 + 5.0 * earth), litC, diff) * alb;
    // tarnished rim
    surf *= 0.86 + 0.14 * z;
    surf += MOON_HALO * smoothstep(0.88, 1.0, 1.0 - z) * 0.05;
    discCol = surf;

    // thin, quiet halo (barely there)
    float outR = max(r - R, 0.0);
    float halo = exp(-outR / (R * 0.085 + 0.003)) * 0.15 + exp(-outR / (R * 0.55 + 0.02)) * 0.030;
    haloCol = MOON_HALO * halo;
}

// ============================================================== FIGURE =====
float swayAngle(float p, float t) {
    float a = 0.030 * sin(t * 0.33) + 0.014 * sin(t * 0.21 + 0.9);
    a += 0.050 * smoothstep(0.82, 0.90, p) * sin(t * 0.85 + 0.4);
    return a;
}
// body-local coords -> drawn local coords (inverse of the shading xform)
vec2 bodyToDrawn(vec2 w, float p, float t) {
    vec2 pivot = vec2(0.0, 0.30);
    float ang = swayAngle(p, t);
    vec2 off = vec2(0.010 * smoothstep(0.45, 0.80, p), -meltSag(p));
    return rot(-ang) * (w - pivot - off) + pivot;
}
// samples the body as if drawn at u
vec2 bodyXform(vec2 u, float p, float t) {
    vec2 pivot = vec2(0.0, 0.30);
    float ang = swayAngle(p, t);
    vec2 off = vec2(0.010 * smoothstep(0.45, 0.80, p), -meltSag(p));
    return rot(ang) * (u - pivot) + pivot + off;
}

float cutLine(float x, float p, float t) {
    float hs = smoothstep(heatFrontX(p) - 0.06, heatFrontX(p) + 0.06, x);
    float fb = frontBase(p) + 0.13 * hs;
    return fb
         + 0.050 * (vnoise(vec2(x * 3.4 + 5.0, 0.7)) - 0.5)
         + 0.016 * sin(x * 24.0 + t * 0.30);
}

// raw pose, body-local coords: origin at figure centre, y up, height ~0.95
float figureBody(vec2 u, float p, float t) {
    float bow = 0.10 + 0.10 * smoothstep(0.42, 0.82, p);
    vec2 hc = vec2(-0.008 - 0.022 * bow, 0.374 - 0.042 * bow);
    vec2 hu = rot(0.14 + 0.9 * bow) * (u - hc);
    float d = sdEllipse(hu, vec2(0.064, 0.084)) - 0.010;              // bowed head, no face

    d = smin(d, sdTaper(u, vec2(-0.002, 0.292), vec2(hc.x, hc.y - 0.025), 0.034, 0.028), 0.024); // neck

    // hunched shoulders + torso
    float torso = sdEllipse(u - vec2(0.0, 0.200), vec2(0.092, 0.128));
    torso = smin(torso, sdEllipse(u - vec2(0.002, 0.075), vec2(0.072, 0.105)), 0.055);
    torso = smin(torso, sdEllipse(u - vec2(0.0, -0.018), vec2(0.082, 0.078)), 0.045);
    torso = smin(torso, sdTaper(u, vec2(-0.078, 0.277), vec2(0.076, 0.277), 0.036, 0.036), 0.035);
    torso = smin(torso, sdEllipse(u - vec2(0.0, 0.294), vec2(0.060, 0.031)), 0.035); // hunch
    d = smin(d, torso, 0.045);

    // dangling arms, hands slack
    float armL = smin(sdTaper(u, vec2(-0.090, 0.262), vec2(-0.121, 0.100), 0.031, 0.026),
                      sdTaper(u, vec2(-0.121, 0.100), vec2(-0.106, -0.006), 0.026, 0.021), 0.025);
    armL = smin(armL, sdEllipse(rot(0.14) * (u - vec2(-0.104, -0.046)), vec2(0.022, 0.042)), 0.020);
    float droopR = smoothstep(0.32, 0.62, p); // sun-side arm softens and sags first
    float armR = smin(sdTaper(u, vec2(0.082, 0.262), vec2(0.113 + 0.006 * droopR, 0.102 - 0.032 * droopR), 0.031, 0.026),
                      sdTaper(u, vec2(0.113 + 0.006 * droopR, 0.102 - 0.032 * droopR), vec2(0.099, -0.004 - 0.040 * droopR), 0.026, 0.021), 0.025);
    armR = smin(armR, sdEllipse(rot(-0.14) * (u - vec2(0.096, -0.044 - 0.045 * droopR)), vec2(0.022, 0.042)), 0.020);
    d = smin(d, smin(armL, armR, 0.02), 0.022);

    // limp legs, toes pointing down (bare feet)
    float legL = smin(sdTaper(u, vec2(-0.036, -0.070), vec2(-0.047, -0.255), 0.046, 0.035),
                      sdTaper(u, vec2(-0.047, -0.255), vec2(-0.038, -0.414), 0.035, 0.026), 0.025);
    legL = smin(legL, sdEllipse(rot(0.22) * (u - vec2(-0.035, -0.452)), vec2(0.025, 0.038)), 0.018);
    float legR = smin(sdTaper(u, vec2(0.036, -0.070), vec2(0.049, -0.255), 0.046, 0.035),
                      sdTaper(u, vec2(0.049, -0.255), vec2(0.040, -0.414), 0.035, 0.026), 0.025);
    legR = smin(legR, sdEllipse(rot(-0.20) * (u - vec2(0.037, -0.452)), vec2(0.025, 0.038)), 0.018);
    d = smin(d, smin(legL, legR, 0.02), 0.030);
    return d;
}

// coarse cloth wound around the waist (wrapped band + two hanging flaps)
float clothSDF(vec2 q, float p, float t) {
    float d = sdEllipse(q - vec2(0.0, 0.020), vec2(0.099, 0.060));
    d = smin(d, sdTaper(q, vec2(-0.078, 0.020), vec2(-0.100, -0.140), 0.034, 0.016), 0.030);
    d = smin(d, sdTaper(q, vec2(0.060, -0.010), vec2(0.048, -0.090), 0.026, 0.011), 0.028);
    float hem = smoothstep(0.0, -0.11, q.y);
    d += (0.010 * sin(q.x * 40.0 + 0.7) + 0.006 * sin(q.x * 73.0 + 2.1)) * hem;
    return d;
}

float sdDrip(vec2 u, vec2 a, float len, float w, float t, float seed) {
    len = max(len, 0.002);
    float sway = 0.012 * sin(t * 0.16 + seed * 3.1) + 0.008 * sin(t * 0.11 + seed * 1.7);
    vec2 b = a + vec2(sway, -len);
    float d = sdTaper(u, a, b, w, w * 0.58);
    d = smin(d, length(u - b - vec2(0.0, -w * 0.30)) - w * 0.95, 0.012);
    return d;
}

float figureSDF(vec2 u, float p, float t) {
    vec2 q = bodyXform(u, p, t);
    float body = figureBody(q, p, t);
    body = smin(body, clothSDF(q, p, t), 0.022);

    // old wax tears (surface relief, present from the start)
    float old = 1e3;
    old = smin(old, sdDrip(q, vec2(-0.050, 0.268), 0.10, 0.012, t * 0.25, 11.3), 0.030);
    old = smin(old, sdDrip(q, vec2(0.060, 0.265), 0.13, 0.013, t * 0.25, 12.7), 0.030);
    old = smin(old, sdDrip(q, vec2(0.072, 0.175), 0.07, 0.010, t * 0.25, 13.1), 0.030);
    body = smin(body, old, 0.022);

    // melt cut (drawn space; slanted: sun side goes first)
    float cut = (cutLine(u.x, p, t) - u.y) * 0.9;
    body = smax(body, cut, 0.035);

    // thick wax runs hanging from the melt line
    float drips = 1e3;
    float lenBase = mix(0.04, 0.22, smoothstep(0.42, 0.92, p));
    for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float x = -0.060 + fi * 0.040;
        float cl = cutLine(x, p, t);
        float gate = smoothstep(-0.60, -0.46, cl);       // no runs until the melt line enters the body
        gate *= 1.0 - smoothstep(0.36, 0.50, cl);        // ...and none hanging from empty air above the shoulders
        float ay = cl + 0.036;
        float len = lenBase * (0.50 + 0.60 * hash11(fi * 7.13 + 2.0));
        len = min(len, max(0.0, ay + 0.94));
        float dd = sdDrip(u, vec2(x, ay), len, 0.016 + 0.009 * hash11(fi + 3.0), t, fi + 0.7);
        drips = smin(drips, mix(2.0, dd, gate), 0.020);
    }
    // right hand runs once the sun side softens — only while the hand still exists
    float hr = smoothstep(0.36, 0.62, p);
    float handGate = 1.0 - smoothstep(-0.18, -0.06, cutLine(0.095, p, t));
    float hdd = sdDrip(u, vec2(0.095, -0.058 - 0.045 * smoothstep(0.32, 0.62, p)), 0.13 * hr, 0.012, t, 2.7);
    drips = smin(drips, mix(2.0, hdd, hr * handGate), 0.020);

    return smin(body, drips, 0.020);
}

// ============================================================== SCENE ======
vec3 sceneAct3(vec2 uv, float p, float time, vec2 pointer, float aspect, float quality) {
    p = clamp(p, 0.0, 1.0);
    float t = time;
    Act3Layout L = layout3(aspect);
    vec2 sp = toStage(uv, aspect);
    float px = max(fwidth(uv.y), 1e-5);
    vec2 ptr = clamp(pointer, -1.0, 1.0);
    float qlt = quality;

    float heat = heatAmt(p);
    float melt = meltAmt(p);
    float decay = decayAmt(p);
    float intro = smoothstep(0.0, 0.08, p);
    float figVis = smoothstep(0.0, 0.07, p);
    float detach = smoothstep(0.84, 0.90, p);
    float fade = 1.0 - smoothstep(0.955, 1.0, p);

    // ---------------- positions + parallax ----------------
    // moon stays at (20%,22%) until g0.555 (local 0.266), then glides to (33%,29%) by g0.78
    float mprog = smoothstep(0.266, 0.969, p);
    vec2 moonUv = mix(L.moonUv0, L.moonUv1, mprog);
    moonUv += vec2(0.004 * sin(t * 0.043 + 0.5), 0.003 * sin(t * 0.037));
    vec2 moonC = toStage(moonUv, aspect) + vec2(-0.012, 0.006) * ptr;

    float sunIn = smoothstep(0.0, 0.14, p);
    float sunDrift = smoothstep(0.14, 0.65, p);
    vec2 sunUv;
    sunUv.x = mix(mix(L.sunUv0.x, mix(0.92, 0.88, L.portrait), sunIn), L.sunUv1.x, sunDrift);
    sunUv.y = L.sunUv0.y;
    sunUv += vec2(0.004 * sin(t * 0.071), 0.004 * sin(t * 0.053 + 1.0));
    vec2 sunC = toStage(sunUv, aspect) + vec2(0.010, -0.006) * ptr;
    float sunR = mix(L.sunR0, L.sunR1, sunGrow(p)) * (1.0 + 0.006 * sin(t * 0.15)) * (1.0 - 0.12 * smoothstep(0.82, 1.0, p));

    vec2 figC = toStage(L.figUv, aspect) + vec2(0.008, 0.010) * ptr + vec2(0.003 * sin(t * 0.041), 0.004 * sin(t * 0.047 + 1.2));
    float figH = L.figH;
    float waterY = 0.5 - L.waterUvY + (figC.y - toStage(L.figUv, aspect).y);
    vec2 focusDir = normalize(figC - sunC);

    // depth-of-field: pointer shifts focus slightly between sun and moon
    float focusK = clamp(ptr.x * 0.5 + 0.5, 0.0, 1.0);
    float sunSoft  = mix(0.75, 0.25, focusK);
    float moonSoft = mix(0.25, 0.75, focusK);

    // viewer's cold lantern (pointer); idle pointer = no lantern
    vec2 ptrPos = vec2(ptr.x * aspect * 0.5, ptr.y * 0.5) + vec2(0.0, -0.02);
    float lamp = smoothstep(0.10, 0.55, length(ptr));

    // ---------------- background: black, a little warm breath by the sun --
    vec3 col = VOID;
    col += vec3(0.085, 0.036, 0.019) * exp(-length((sp - sunC) * vec2(0.95, 1.15)) * 3.0) * (0.30 + 0.42 * heat) * intro;
    col += vec3(0.018, 0.020, 0.023) * exp(-length(sp - moonC) * 3.2) * intro;
    {
        vec2 sq = sp * vec2(1.0, 1.45);
        float w = fbm2(sq * 1.4 + vec2(t * 0.012, 0.0));
        float s1 = fbm3(sq * 1.5 + vec2(w * 1.4, -t * 0.020) + vec2(3.0, 1.0));
        float s2 = fbm2(sq * 3.1 + vec2(-t * 0.020, w * 1.6) + vec2(8.0, 2.0));
        float dens = smoothstep(0.44, 0.88, s1 * 0.72 + s2 * 0.28);
        float warmW = exp(-length((sp - sunC) * vec2(0.95, 1.1)) * 2.6);
        float coolW = exp(-length(sp - moonC) * 3.0);
        vec3 tint = vec3(0.014, 0.012, 0.012)
                  + vec3(0.070, 0.027, 0.013) * warmW
                  + vec3(0.012, 0.014, 0.016) * coolW;
        col += tint * dens * 0.55 * mix(0.3, 1.0, intro);
    }

    // lantern spill on the air (cold, soft, local)
    col += vec3(0.075, 0.086, 0.102) * exp(-sq(length(sp - ptrPos) / 0.17)) * lamp * 0.34;

    // ---------------- sun and moon ----------------
    vec3 sunDisc, sunCorona; float sunMask;
    sunLayer(sp, sunC, sunR, t, p, focusDir, px, sunSoft, sunDisc, sunMask, sunCorona);
    col = mix(col, sunDisc, sunMask);
    col += sunCorona;
    // ash veil peeling off the dying sun (after g ~0.70)
    if (decay > 0.01) {
        vec2 sqd = (sp - sunC) / max(sunR, 1e-3);
        float srad = length(sqd);
        float sn = fbm3(sqd * 1.7 + vec2(t * 0.045, -t * 0.030));
        float veil = smoothstep(0.44, 0.84, sn) * smoothstep(0.82, 1.02, srad) * (1.0 - smoothstep(1.6, 2.5, srad));
        col += vec3(0.070, 0.052, 0.040) * veil * decay * (0.35 + 0.45 * smoothstep(0.70, 0.95, p));
    }

    vec3 moonDisc, moonHalo; float moonMask;
    moonLayer(sp, moonC, L.moonR, t, px, moonSoft, moonDisc, moonMask, moonHalo);
    col = mix(col, moonDisc, moonMask);
    col += moonHalo;

    // ---------------- warm front sweeping right -> left (g .555-.600) ------
    {
        float sweep = clamp((p - 0.255) / 0.19, 0.0, 1.0);
        float bandLocal = mix(0.28, -0.34, sweep);
        float bandX = figC.x + bandLocal * figH;
        float bandEnv = sin(PI * clamp((p - 0.245) / 0.21, 0.0, 1.0));
        float band = exp(-sq((sp.x - bandX) / (figH * 0.070)));
        float vfall = exp(-sq((sp.y - (figC.y + figH * 0.06)) / (figH * 0.50)));
        col += vec3(0.34, 0.19, 0.09) * band * vfall * bandEnv * 0.42;
        col += vec3(0.24, 0.13, 0.06) * exp(-sq((sp.x - bandX) / (figH * 0.28))) * vfall * bandEnv * 0.10;
        // a thin warm seam where the front bites into the wax
        float seam = exp(-sq((sp.x - figC.x - bandLocal * figH * 0.55) / (figH * 0.030))) * vfall;
        col += vec3(0.50, 0.28, 0.12) * seam * bandEnv * 0.14;
    }

    // ---------------- cord, effigy, thread anchors -------------------------
    vec2 cordAnchor = figC + bodyToDrawn(vec2(0.004, 0.305), p, t) * figH;
    vec2 waistLocalD = bodyToDrawn(vec2(-0.092, 0.050), p, t);
    float waistAlive = 1.0 - smoothstep(0.82, 0.87, p);
    float threadSlip = smoothstep(0.82, 0.88, p);            // life-thread slips off and falls to the water
    float threadRem = smoothstep(0.86, 0.895, p) * (1.0 - smoothstep(0.925, 0.965, p)); // floats, then sinks
    vec2 threadAttach = figC + waistLocalD * figH;
    vec2 threadTop = vec2(threadAttach.x, mix(threadAttach.y, waterY + 0.004, threadSlip));
    float threadWaterX = threadAttach.x + 0.010 * sin(t * 0.5 + 1.3) + 0.006 * sin(5.0 + t * 0.6);

    // tiny cord from above; end swings empty once the effigy lets go
    {
        float swayX = 0.006 * sin((sp.y - waterY) * 3.2 + 0.5 + t * 0.22) + 0.003 * sin((sp.y - waterY) * 7.0 + t * 0.4);
        float endY = cordAnchor.y + mix(0.0, -figH * 0.040, detach);
        if (sp.y > endY - 0.012) {
            float cx = cordAnchor.x + swayX * smoothstep(endY, endY + figH * 0.9, sp.y)
                     + 0.004 * sin(t * 0.31 + 0.3) * smoothstep(endY, endY + figH * 0.6, sp.y);
            float halfW = 1.0 * px + 0.0005;
            float dch = abs(sp.x - cx) - halfW;
            float topFade = smoothstep(-0.02, 0.10, sp.y);
            float cordM = smoothstep(1.2 * px, 0.2 * px, dch) * topFade;
            float twist = 0.72 + 0.28 * sin(sp.y * 700.0 + sp.x * 90.0);
            vec3 cch = vec3(0.150, 0.130, 0.105) * twist;
            cch += vec3(0.46, 0.28, 0.13) * exp(-sq((sp.x - cx - 0.0011) / 0.0012)) * 0.42 * (0.35 + 0.65 * heat);
            cch += vec3(0.30, 0.33, 0.36) * exp(-sq((sp.x - cx + 0.0011) / 0.0012)) * 0.36;
            col = mix(col, cch, cordM);
            vec2 kd = sp - vec2(cx, endY + 0.002);
            float knot = smoothstep(1.2 * px, 0.2 * px, abs(length(kd) - 0.0065) - 0.0012);
            float hook = smoothstep(1.2 * px, 0.2 * px, abs(length(kd - vec2(0.0, -0.013)) - 0.010) - 0.0012) * detach;
            col = mix(col, cch * 0.95, max(knot * 0.85, hook * 0.8) * topFade);
        }
    }

    // ---------------- effigy: wax, cloth, oil, caramel, char, hollow -------
    {
        vec2 u = (sp - figC) / figH;
        bool region = (u.y < 0.60 && u.y > -0.80 && abs(u.x) < 0.32);
        if (region && figVis > 0.001) {
            float d = figureSDF(u, p, t) * figH;
            float aa = 1.6 * px;
            // faint backlit tallow aura (very restrained)
            float aura = exp(-max(d, 0.0) / (figH * 0.032)) * 0.055;
            col += vec3(0.55, 0.44, 0.32) * aura * (0.30 + 0.70 * heat) * figVis;

            float bodyMask = smoothstep(aa, -aa, d);
            if (bodyMask > 0.001) {
                vec2 q = bodyXform(u, p, t);
                // SDF gradient (3 taps) + surface relief
                vec2 e = vec2(0.0032, 0.0);
                float dx = figureSDF(u + e.xy, p, t) - figureSDF(u - e.xy, p, t);
                float dy = figureSDF(u + e.yx, p, t) - figureSDF(u - e.yx, p, t);
                vec2 g = vec2(dx, dy);
                g /= max(length(g), 1e-5);

                // heat: sun side (right) cooks first, moon side stays cold & pale
                float side = smoothstep(-0.08, 0.10, q.x);
                float shield = lamp * exp(-sq(length(sp - ptrPos) / (figH * 0.40)));
                float cookAmt = smoothstep(mix(0.76, 0.34, side), mix(0.93, 0.56, side), p) * (1.0 - 0.40 * shield);
                float oilAmt  = smoothstep(mix(0.46, 0.27, side), mix(0.62, 0.42, side), p) * (1.0 - 0.30 * shield);

                // surface relief: running ridges + oily blisters on the hot side
                float rn = vnoise(q * vec2(24.0, 8.0) + vec2(0.0, t * 0.05));
                vec2 rnG = vec2(vnoise(q * vec2(24.0, 8.0) + vec2(1.7, 0.0) + vec2(0.0, t * 0.05)),
                                vnoise(q * vec2(24.0, 8.0) + vec2(0.0, 1.2) + vec2(0.0, t * 0.05))) - rn;
                float blister = 0.0;
                if (oilAmt > 0.02) {
                    float bn = vnoise(q * vec2(42.0, 36.0) + vec2(t * 0.04, 0.0));
                    vec2 bnG = vec2(vnoise(q * vec2(42.0, 36.0) + vec2(0.9, 0.0) + vec2(t * 0.04, 0.0)),
                                    vnoise(q * vec2(42.0, 36.0) + vec2(0.0, 0.9) + vec2(t * 0.04, 0.0))) - bn;
                    rnG += bnG * 0.9 * oilAmt;
                    blister = smoothstep(0.58, 0.82, bn) * oilAmt;
                }
                // cloth folds (wrapped bands, no strong normal break-up)
                float cloth = clothSDF(q, p, t);
                float clothM = smoothstep(0.012, -0.012, cloth);
                float fold = sin(q.y * 62.0 + 1.8 * sin(q.x * 15.0) + 0.5);

                vec3 N = normalize(vec3(g + rnG * 0.30, 0.82));

                // lights: cold moon (upper-left), warm sun (lower-right), lantern
                vec3 Ls = normalize(vec3(normalize(sunC - figC), 0.62));
                vec3 Lm = normalize(vec3(normalize(moonC - figC), 0.64));
                vec3 Lp = normalize(vec3(normalize(ptrPos - sp), 0.58));
                float ds = max(dot(N, Ls), 0.0);
                float dm = max(dot(N, Lm), 0.0);
                float dp = max(dot(N, Lp), 0.0);
                float ws = max(dot(N, Ls) * 0.5 + 0.5, 0.0);
                float wm = max(dot(N, Lm) * 0.5 + 0.5, 0.0);

                // soot & char: creeps up from the melt front, mostly on the hot side
                float front = frontBase(p);
                float lower = smoothstep(front + 0.30, front - 0.04, q.y);
                float sootN = fbm2(q * vec2(5.6, 3.6) + vec2(2.0, t * 0.03));
                float soot = smoothstep(0.50, 0.84, sootN + 0.40 * lower + 0.05) * cookAmt;
                float flake = smoothstep(0.60, 0.74, fbm2(q * vec2(13.0, 9.0) + 7.0));
                soot = clamp(soot + flake * 0.22 * cookAmt * smoothstep(0.55, 0.85, cookAmt), 0.0, 1.0);
                float caram = smoothstep(0.05, 0.85, cookAmt) * (1.0 - 0.35 * oilAmt);

                // ---------------- albedo ----------------
                vec3 alb = mix(WAX_MID, WAX_HI, 0.55 + 0.30 * wm);
                alb = mix(alb, CARAMEL, caram * 0.80);
                alb = mix(alb, CHAR, soot * 0.90);
                // wax-soaked coarse cloth: pale grey-brown, matte, low saturation
                float weave = 0.5 + 0.16 * sin(q.x * 150.0 + 1.2 * sin(q.y * 120.0)) + 0.16 * sin(q.y * 112.0 + 2.0 * sin(q.x * 50.0)) + 0.10 * (fbm2(q * 13.0) - 0.5);
                vec3 clothAlb = mix(CLOTH_A, CLOTH_B, clamp(weave, 0.0, 1.0));
                clothAlb *= 0.86 + 0.14 * fold;
                clothAlb = mix(clothAlb, CARAMEL * 0.85, caram * 0.60);
                clothAlb = mix(clothAlb, CHAR, soot * 0.86);
                alb = mix(alb, clothAlb, clothM);

                // ---------------- lighting ----------------
                vec3 litWarm = vec3(1.00, 0.86, 0.68) * (0.54 + 0.36 * heat) * (0.78 + 0.22 * intro);
                vec3 litCool = vec3(0.82, 0.84, 0.86) * 0.80;
                vec3 litLamp = vec3(0.80, 0.86, 0.94) * lamp * 0.8;
                vec3 amb = vec3(0.070, 0.066, 0.062);
                vec3 body = alb * (amb + litWarm * (ds * 0.72 + ws * 0.22) + litCool * (dm * 0.72 + wm * 0.20) + litLamp * dp * 0.5);
                body *= 0.88; // keep tallow highlights below clipping; the moon & cup rim own the brightest pixels

                // tallow translucency — raw wax on the warm side only
                float thin = smoothstep(0.0, 0.055, -d / figH);
                vec3 sss = vec3(1.00, 0.58, 0.30) * (1.0 - thin) * (0.06 * (1.0 - caram) + 0.22 * oilAmt * (1.0 - soot));
                body += sss * (0.30 + 0.70 * ws) * (1.0 - 0.9 * clothM);

                // specular: matte tallow -> oil sheen on the hot side
                vec3 V = vec3(0.0, 0.0, 1.0);
                float specPow = mix(36.0, 20.0, oilAmt);
                float specAmt = (0.07 + 0.38 * oilAmt) * (1.0 - 0.62 * soot) * (1.0 - 0.90 * clothM);
                float ss = pow(max(dot(N, normalize(Ls + V)), 0.0), specPow);
                float sm = pow(max(dot(N, normalize(Lm + V)), 0.0), 48.0);
                body += litWarm * (ss * specAmt + blister * 0.20 * ws);
                body += litCool * sm * 0.18 * (1.0 - 0.6 * clothM);

                // rims: cold, hard edge on the moon side; warm on the sun side
                float rimS = pow(1.0 - max(N.z, 0.0), 2.3) * max(dot(N, normalize(vec3(0.85, -0.18, 0.0))) * 0.5 + 0.5, 0.0);
                float rimM = pow(1.0 - max(N.z, 0.0), 2.3) * max(dot(N, normalize(vec3(-0.86, 0.22, 0.0))) * 0.5 + 0.5, 0.0);
                // the warm front catches the sun-side rim as it passes
                float bandNow = sin(PI * clamp((p - 0.245) / 0.21, 0.0, 1.0));
                float bandLocalNow = mix(0.28, -0.34, clamp((p - 0.255) / 0.19, 0.0, 1.0));
                float bandHit = exp(-sq((q.x - bandLocalNow) / 0.115));
                body += vec3(1.0, 0.74, 0.48) * rimS * (0.10 + 0.14 * oilAmt + 0.68 * bandNow * bandHit) * (1.0 - 0.5 * clothM);
                body += vec3(1.0, 0.80, 0.56) * bandNow * bandHit * (0.10 + 0.16 * oilAmt) * (1.0 - 0.6 * clothM);
                body += vec3(0.78, 0.82, 0.87) * rimM * 0.38 * (1.0 - 0.35 * clothM);

                // lantern cool fill (local, soft)
                body += alb * vec3(0.55, 0.62, 0.72) * lamp * exp(-sq(length(sp - ptrPos) / (figH * 0.38))) * 0.60;

                // old hairline cracks in the cool tallow (subtle)
                float hcr = 1.0 - abs(2.0 * fbm2(q * vec2(7.0, 5.0) + vec2(0.0, t * 0.02) + 4.0) - 1.0);
                float hair = pow(sat(hcr), 22.0);
                body *= 1.0 - 0.16 * hair * (1.0 - 0.7 * caram);

                // ---------------- hollow chest (opens g ~0.69-0.71) ------------
                float cov = smoothstep(0.685, 0.745, p);
                if (cov > 0.001) {
                    vec2 cc = vec2(0.012, 0.212);
                    vec2 cd = (q - cc) / vec2(0.066, 0.090);
                    float cang = atan(cd.y, cd.x);
                    float crough = 1.0 + 0.16 * sin(cang * 3.0 + 0.6) + 0.10 * sin(cang * 5.0 - 1.1)
                                 + 0.14 * (vnoise(q * vec2(20.0, 16.0) + 4.0) - 0.5);
                    float cr = length(cd) / max(cov * crough, 1e-4);
                    float hole = 1.0 - smoothstep(0.82, 1.0, cr);
                    float rimH = (1.0 - smoothstep(1.0, 1.55, cr)) * (1.0 - hole);
                    float fa = abs(fract(cang / TAU * 7.0 + 0.18) - 0.5);
                    float rad = (1.0 - smoothstep(0.02, 0.075, fa)) * (1.0 - smoothstep(1.05, 2.2, cr)) * (1.0 - hole);
                    float wall = smoothstep(1.0, 0.5, cr);
                    vec3 inner = vec3(0.011, 0.010, 0.010)
                               + (vec3(0.20, 0.13, 0.075) * ds + vec3(0.075, 0.085, 0.095) * dm) * (0.14 + 0.50 * wall);
                    // charred wick: a stub and a bent tip, a dying ember at its end
                    float wick = sdTaper(q, vec2(0.004, 0.160), vec2(0.014, 0.224), 0.0048, 0.0032);
                    wick = min(wick, sdTaper(q, vec2(0.014, 0.224), vec2(0.026, 0.240), 0.0032, 0.0010));
                    float wm2 = 1.0 - smoothstep(0.0008, 0.0042, wick);
                    vec3 wcol = vec3(0.046, 0.036, 0.028) + EMBER * exp(-sq(length((q - vec2(0.022, 0.232)) / 0.014))) * 0.45;
                    inner = mix(inner, wcol, wm2);
                    body = mix(body, inner, hole);
                    body *= 1.0 - 0.55 * rad * (1.0 - smoothstep(1.0, 1.3, cr));
                    body = mix(body, body * 0.36, rimH * 0.72);
                    body += EMBER * exp(-sq((cr - 1.0) / 0.085)) * 0.07 * cov * (1.0 - 0.4 * soot);
                }

                col = mix(col, body, bodyMask * figVis);
            }
        }
    }

    // ---------------- thin grey smoke: melt haze + wisp from the hollow ----
    {
        vec2 u = (sp - figC) / figH;
        vec2 sq = u;
        float sw = fbm2(sq * vec2(3.4, 2.2) + vec2(0.0, -t * 0.055));
        float sm = fbm3(vec2(sq.x * 4.6 + sw * 1.3, sq.y * 1.6 - t * 0.070) + vec2(2.0, 0.0));
        float wisps = smoothstep(0.48, 0.84, sm) * smoothstep(0.46, 0.20, abs(sq.x)) * smoothstep(0.58, 0.34, sq.y) * smoothstep(-0.10, 0.08, sq.y);
        col += vec3(0.15, 0.135, 0.12) * wisps * (0.04 + 0.10 * mprog) * smoothstep(0.34, 0.72, p);
        float cov = smoothstep(0.69, 0.76, p);
        if (cov > 0.001 && u.y > 0.05 && u.y < 0.85) {
            vec2 cs = vec2((u.x - 0.02) * 9.0 + 1.2 * sin(t * 0.5 + u.y * 7.0), (u.y - 0.24) * 2.6 - t * 0.165);
            float cn = fbm3(cs + vec2(0.0, 3.0));
            float cm = smoothstep(0.48, 0.82, cn) * smoothstep(0.10, 0.22, u.y) * smoothstep(0.78, 0.36, u.y) * smoothstep(0.15, 0.02, abs(u.x - 0.02 - 0.06 * (u.y - 0.2)));
            col += vec3(0.19, 0.175, 0.16) * cm * cov * (1.0 - smoothstep(0.86, 0.94, p)) * 0.32;
        }
    }

    // ---------------- slow dust motes, lit only by moon / sun / lantern ---
    {
        float dust = 0.0;
        for (int i = 0; i < 7; i++) {
            float fi = float(i);
            vec2 dp = vec2((hash11(fi * 3.3 + 1.0) - 0.5) * 1.05 + 0.012 * sin(t * 0.045 + fi),
                           0.27 + (hash11(fi * 7.7 + 2.0) - 0.5) * 0.56 + 0.010 * sin(t * 0.037 + fi * 2.0));
            vec2 dd = (sp - dp) / px;
            float m = exp(-dot(dd, dd) / (2.0 + 3.5 * hash11(fi + 5.0)));
            float lit = 0.30 + 0.90 * exp(-length(dp - moonC) * 2.4) + 0.60 * exp(-length(dp - sunC) * 2.0)
                      + 1.60 * lamp * exp(-length(dp - ptrPos) * 5.0);
            dust += m * lit;
        }
        col += mix(vec3(0.46, 0.48, 0.50), vec3(0.60, 0.46, 0.28), 0.35) * dust * 0.075 * intro;
    }

    // ---------------- lower band: darken air, reserve for 「煎人寿」 ------
    float safe = smoothstep(L.safe0, L.safe1, uv.y);
    col *= mix(1.0, 0.14, safe);

    // ---------------- wax tears: bead -> stretch -> fall -> ripple --------
    vec3 dropsCol = vec3(0.0);
    float ripples = 0.0;
    float splash = 0.0;
    float frontNow = frontBase(p);
    {
        int ND = qlt < 0.5 ? 7 : 10;
        for (int i = 0; i < 10; i++) {
            if (i >= ND) break;
            float fi = float(i);
            float T = 5.4 + 4.8 * hash11(fi * 3.1 + 1.0);
            float off = hash11(fi * 5.7 + 2.2);
            float ph = fract(t / T + off);
            float w = 0.0080 + 0.0080 * hash11(fi * 8.3 + 4.0);
            float xl = (hash11(fi * 6.1 + 7.0) - 0.5) * 0.24;
            float x = figC.x + xl * figH;
            float yCut = cutLine(xl, p, t);
            float actv = smoothstep(0.40 + 0.085 * fi, 0.52 + 0.085 * fi, p)
                       * smoothstep(-0.52, -0.44, yCut)
                       * (1.0 - smoothstep(0.875, 0.925, p));
            if (actv < 0.002) continue;
            float yTop = figC.y + max(yCut - 0.055, -0.49) * figH;
            yTop = clamp(yTop, waterY + 0.06, figC.y + 0.40 * figH);

            float grow = smoothstep(0.0, 0.16, ph);
            float uf = clamp((ph - 0.18) / 0.62, 0.0, 1.0);
            float yy = mix(yTop, waterY, pow(uf, 1.65));
            float xx = x + 0.005 * sin(uf * 7.0 + fi * 1.7);

            float beadM = 0.0;
            if (ph < 0.24) {
                float yP = yTop - 0.008 - 0.032 * grow;
                vec2 dqb = (sp - vec2(x, yP)) / vec2(w * (0.60 + 0.40 * grow), w * (1.0 + 0.8 * grow));
                beadM = smoothstep(1.0, 0.45, length(dqb)) * smoothstep(0.0, 0.09, ph) * (1.0 - smoothstep(0.17, 0.24, ph));
                beadM += smoothstep(w * 0.55, 0.0, sdSegment(sp, vec2(x, yP + w), vec2(x, yTop))) * 0.65 * smoothstep(0.0, 0.08, ph) * (1.0 - smoothstep(0.17, 0.24, ph));
            }
            float fallM = 0.0;
            if (ph >= 0.18 && ph < 0.84) {
                float stretch = 1.55 + 0.95 * uf;
                vec2 dq = (sp - vec2(xx, yy)) / vec2(w, w * stretch);
                float m = smoothstep(1.0, 0.45, length(dq));
                float tailLen = w * (0.9 + 2.4 * uf);
                float tail = smoothstep(w * 0.75, 0.0, sdSegment(sp, vec2(xx, yy + w * 1.1), vec2(xx, yy + tailLen))) * 0.42;
                fallM = (m + tail) * smoothstep(0.18, 0.24, ph) * (1.0 - smoothstep(0.80, 0.84, ph));
            }
            vec3 dc = mix(vec3(0.32, 0.27, 0.20), vec3(0.66, 0.56, 0.41), 0.40 + 0.60 * smoothstep(0.0, 0.8, uf));
            dropsCol += dc * (beadM + fallM) * actv * 0.92;
            if (ph >= 0.18 && ph < 0.84) {
                dropsCol += vec3(0.64, 0.50, 0.31) * exp(-sq(length(sp - vec2(xx, yy)) / (w * 2.0))) * 0.07 * actv;
            }
            // impact ripple + wisp
            if (ph > 0.80) {
                float rp = clamp((ph - 0.80) / 0.20, 0.0, 1.0);
                float rr = rp * (0.055 + 0.055 * hash11(fi + 3.0));
                float ring = abs(length((sp - vec2(x, waterY)) * vec2(1.0, 4.2)) - rr);
                float fd = 1.0 - rp;
                ripples += smoothstep(0.0050, 0.0, ring) * fd * fd * 0.62 * actv;
                ripples += smoothstep(0.020, 0.0, ring) * fd * 0.10 * actv;
                splash += exp(-sq(length((sp - vec2(x, waterY - 0.030)) / (0.012 + 0.030 * rp)))) * fd * 0.18 * actv;
            }
        }
        // the effigy lets go: a heavy wax lump drops into the water (p .845-.885)
        float bp = clamp((p - 0.845) / 0.040, 0.0, 1.0);
        float bshow = smoothstep(0.838, 0.848, p) * (1.0 - smoothstep(0.884, 0.892, p));
        if (bshow > 0.001) {
            float by = mix(figC.y - figH * 0.24, waterY, pow(bp, 1.8));
            vec2 bdq = (sp - vec2(figC.x + 0.010 * smoothstep(0.6, 0.82, p) + 0.004 * sin(bp * 9.0), by)) / vec2(0.020, 0.046);
            float bm = smoothstep(1.0, 0.5, length(bdq)) * bshow;
            float btail = smoothstep(0.010, 0.0, sdSegment(sp, vec2(figC.x + 0.010, by + 0.030), vec2(figC.x + 0.010, by + 0.115))) * 0.5 * bshow;
            dropsCol += mix(vec3(0.30, 0.24, 0.17), vec3(0.62, 0.47, 0.29), 0.45 + 0.5 * bp) * (bm + btail) * 0.92;
            dropsCol += vec3(0.64, 0.48, 0.28) * exp(-sq(length(bdq) * 1.3)) * 0.08 * bshow;
        }
        // big dark ripple after it sinks (p .885 -> .95)
        float rp2 = clamp((p - 0.885) / 0.062, 0.0, 1.0);
        if (p > 0.885 && rp2 < 1.0) {
            float rr = rp2 * 0.21;
            float ring = abs(length((sp - vec2(figC.x, waterY)) * vec2(1.0, 4.4)) - rr);
            float fd = 1.0 - rp2; fd *= fd;
            ripples += smoothstep(0.0065, 0.0, ring) * fd * 1.0;
            ripples += smoothstep(0.032, 0.0, ring) * fd * 0.14;
            splash += exp(-sq(length((sp - vec2(figC.x, waterY - 0.035)) / (0.05 + 0.08 * rp2)))) * (1.0 - rp2) * 0.26;
        }
    }

    // ---------------- black water: horizon glints, reflections, ripples ----
    {
        float depth = waterY - sp.y;

        if (depth > -0.03) {
            float wmask = smoothstep(-0.004, 0.012, depth);
            float wav = 0.014 * sin(depth * 70.0 + t * 0.8) + 0.007 * sin(depth * 150.0 - t * 1.1 + 1.7);
            float wx = sp.x + wav;
            float streakN = 0.45 + 0.55 * vnoise(vec2(wx * 52.0, depth * 26.0 - t * 0.35));

            vec3 wc = vec3(0.0060, 0.0070, 0.0085) * (0.55 + 0.45 * exp(-depth * 4.0));
            // faint liquid sheen
            wc += vec3(0.018, 0.018, 0.019) * smoothstep(0.58, 0.92, vnoise(vec2(wx * 38.0, depth * 130.0 - t * 0.25))) * exp(-depth * 6.0);

            // horizon: a broken thin line of glints, strongest under effigy / moon / sun
            float hmod = 0.30 + 0.70 * vnoise(vec2(wx * 60.0 + t * 0.05, 2.0));
            float hline = exp(-sq(depth / (1.5 * px + 0.0011)));
            float hx = exp(-sq((sp.x - figC.x) / (figH * 0.55)));
            float hm = exp(-sq((sp.x - moonC.x) / (figH * 0.32))) + 0.8 * exp(-sq((sp.x - sunC.x) / (figH * 0.5)));
            wc += vec3(0.34, 0.33, 0.31) * hline * hmod * (0.09 + 0.15 * hx + 0.11 * hm) * (0.55 + 0.45 * mprog);
            wc += vec3(0.22, 0.22, 0.22) * exp(-abs(depth) / 0.010) * (0.05 + 0.08 * hx) * mprog;

            // effigy reflection: pale broken column under the figure
            float colX = figC.x + 0.022 * sin(depth * 58.0 + t * 0.85) + 0.010 * sin(depth * 140.0 - t * 1.2 + 1.0) - 0.02 * (1.0 - mprog);
            float wcol = figH * 0.20 + depth * 0.34;
            float refF = exp(-sq((sp.x - colX) / wcol)) * exp(-depth / 0.085);
            float figPres = 1.0 - 0.75 * smoothstep(0.86, 0.94, p);
            vec3 refl = vec3(0.50, 0.43, 0.33) * refF * streakN * figPres * (0.16 + 0.22 * melt);
            // moon: soft cold band + reflected column (neutral silver)
            float moonRef = exp(-sq((sp.x - moonC.x - 0.012 * sin(depth * 60.0 + t * 0.6)) / (0.055 + depth * 0.55))) * exp(-depth / 0.065);
            refl += vec3(0.62, 0.63, 0.64) * moonRef * (0.13 + 0.12 * streakN);
            wc += vec3(0.20, 0.22, 0.24) * exp(-sq((sp.x - moonC.x) / (figH * 0.42))) * exp(-depth / 0.16) * 0.16;
            // sun: amber reflection at the right edge, shrinking as it dies
            float sunRef = exp(-sq((sp.x - sunC.x - 0.02 * sin(depth * 60.0 + t * 0.7)) / (0.10 + depth * 0.8))) * exp(-depth / 0.10);
            refl += SUN_GOLD * sunRef * (0.10 + 0.15 * heat) * (0.45 + 0.55 * streakN) * (1.0 - 0.55 * decay);
            // red thread reflection
            float thRef = exp(-sq((sp.x - threadWaterX - 0.004 * sin(depth * 90.0 + t * 1.2)) / (0.0045 + depth * 0.10))) * exp(-depth / 0.06);
            refl += vec3(0.40, 0.14, 0.10) * thRef * (0.26 + 0.20 * streakN) * (1.0 - 0.85 * threadSlip);
            // the floating red remnant's short reflection on the waterline
            float remRefl = exp(-sq((sp.x - threadWaterX) / (0.040 + depth * 0.5))) * exp(-depth / 0.020);
            refl += vec3(0.40, 0.14, 0.10) * remRefl * 0.16 * threadRem;
            wc += refl;

            // ripples + grey splash mist (dim)
            wc += mix(vec3(0.40, 0.38, 0.34), vec3(0.48, 0.40, 0.28), 0.35) * ripples * 0.44;
            wc += vec3(0.24, 0.23, 0.22) * splash * 0.30;

            // embers floating on the pool (late)
            float embW = 0.0;
            for (int i = 0; i < 6; i++) {
                float fi = float(i);
                float ex = figC.x + (hash11(fi * 4.7 + 2.0) - 0.5) * figH * 0.95;
                float ey = waterY - 0.004 - 0.024 * hash11(fi * 7.1 + 5.0);
                float tw = 0.55 + 0.45 * sin(t * (0.45 + 0.45 * hash11(fi + 3.0)) + fi * 2.1);
                float rad = 0.0045 + 0.0055 * hash11(fi * 9.0 + 1.0);
                embW += exp(-sq(length((sp - vec2(ex, ey)) * vec2(1.0, 1.7)) / rad)) * (0.55 + 0.45 * tw);
            }
            float embGate = smoothstep(0.70, 0.86, p);
            wc += mix(EMBER_HOT, vec3(0.86, 0.48, 0.24), 0.45) * embW * 0.23 * embGate;
            wc += EMBER * exp(-sq(length((sp - vec2(figC.x, waterY - 0.02)) * vec2(1.0, 2.2)) / (figH * 0.30))) * 0.06 * embGate;
            // warm glow under the waterline from the sinking wax (charring stage)
            wc += vec3(0.22, 0.13, 0.07) * exp(-sq((sp.x - figC.x) / (figH * 0.45))) * exp(-depth / 0.06) * 0.19 * smoothstep(0.78, 0.90, p);

            col = mix(col, wc, wmask);
        }
    }

    // ---------------- red life-thread, hanging into the black water -------
    {
        float yT = threadTop.y;
        float span = max(yT - waterY, 1e-3);
        if (sp.y < yT + 0.01 && sp.y > waterY - 0.004) {
            float ty = clamp((yT - sp.y) / span, 0.0, 1.0);
            float xt = threadTop.x + 0.010 * sin(ty * 5.2 + t * 0.55) * ty + 0.012 * sin(t * 0.47 + 1.3) * ty + 0.005 * sin(ty * 12.0 - t * 0.8);
            float halfW = 0.80 * px + 0.00030;
            float dth = abs(sp.x - xt) - halfW;
            float mth = smoothstep(1.2 * px, 0.2 * px, dth) * smoothstep(0.0, 0.012, ty);
            float sheen = 0.72 + 0.28 * sin(ty * 26.0 - t * 0.6);
            vec3 tc = RED_THREAD * (0.74 + 0.30 * sheen);
            tc += vec3(0.26, 0.09, 0.06) * exp(-sq((sp.x - xt - 0.0010) / 0.0010)) * 0.42;
            col = mix(col, tc, mth * 0.94 * (1.0 - 0.5 * smoothstep(0.86, 0.90, p)));
            col += RED_THREAD * exp(-sq((sp.x - xt) / 0.0050)) * 0.07 * (1.0 - ty * 0.4) * (1.0 - 0.85 * threadSlip);
        }
        // knot at the waist end (only while attached)
        vec2 kw = figC + waistLocalD * figH;
        float kd = length((sp - kw) / px);
        float knot = exp(-kd * kd / 7.0) * waistAlive;
        col = mix(col, RED_THREAD * 0.90, smoothstep(0.15, 0.55, knot) * 0.85);

        // after the fall: the red thread floats on the black water for a breath,
        // catches one cold glance from the moon, then sinks
        if (threadRem > 0.001 && sp.y < waterY + 0.02) {
            float xr = threadWaterX + 0.015 * sin((sp.x - threadWaterX) * 95.0 + t * 0.9) + 0.004 * sin(t * 0.7);
            float yr = waterY - 0.006 + 0.0025 * sin((sp.x - threadWaterX) * 70.0 + t * 1.1);
            float seg = abs(sp.x - threadWaterX) - 0.036 * (0.6 + 0.4 * threadRem);
            float dash = smoothstep(1.3 * px, 0.3 * px, abs(sp.y - yr)) * smoothstep(0.014, 0.004, seg) * threadRem;
            vec3 rc = RED_THREAD * (0.68 + 0.24 * sin(sp.x * 120.0 + t * 1.4));
            col = mix(col, rc, dash * 0.86);
            col += RED_THREAD * exp(-sq((sp.y - yr) / 0.008)) * smoothstep(0.06, 0.0, abs(sp.x - threadWaterX)) * 0.07 * threadRem;
            float glance = sin(PI * clamp((p - 0.878) / 0.042, 0.0, 1.0));
            col += vec3(0.64, 0.68, 0.72) * exp(-sq(length((sp - vec2(threadWaterX + 0.014, waterY - 0.006)) * vec2(1.0, 3.4)) / 0.0060)) * 0.55 * glance;
        }
    }

    // ---------------- falling drops in front of water / dark band ---------
    col += dropsCol;

    // ---------------- a few slow embers rising from the melt --------------
    {
        vec2 ec = vec2(figC.x, waterY);
        if (length((sp - ec) * vec2(1.0, 1.1)) < figH * 1.7 && figVis > 0.001) {
            float emb = 0.0;
            for (int i = 0; i < 5; i++) {
                float fi = float(i);
                float period = 7.0 + 5.0 * hash11(fi * 2.7 + 1.0);
                float ph = fract(t / period + hash11(fi * 4.3 + 0.5));
                float x = figC.x + (hash11(fi * 6.1 + 2.0) - 0.5) * figH * 0.8 + sin(ph * 5.0 + fi * 1.7) * 0.03;
                float y = figC.y - figH * 0.30 - ph * figH * 0.40 + 0.01 * sin(ph * 9.0 + fi);
                float sz = 0.9 + 1.0 * hash11(fi * 8.8 + 4.0);
                vec2 q = (sp - vec2(x, y)) / (px * sz);
                float m = exp(-dot(q, q) / 2.0);
                float fadeE = smoothstep(0.0, 0.18, ph) * (1.0 - smoothstep(0.6, 1.0, ph));
                emb += m * fadeE * smoothstep(0.60, 0.88, p) * (1.0 - 0.6 * smoothstep(0.86, 0.92, p));
            }
            col += EMBER_HOT * emb * 0.38;
            col += EMBER * emb * 0.28;
        }
    }

    // ---------------- finish: grain, vignette (bottom handled above) -------
    vec3 outc = finish(uv, col, time, 0.030, 0.66, 0.0);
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
