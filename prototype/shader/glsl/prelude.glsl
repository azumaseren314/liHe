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
