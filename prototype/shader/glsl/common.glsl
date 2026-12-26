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
