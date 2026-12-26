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
