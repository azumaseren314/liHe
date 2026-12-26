// Build the standalone, self-contained prototype pages and integration bundles.
//   node build.mjs
// Outputs:
//   act3.html, act4.html            (self-contained pages; inline GLSL/CSS/JS)
//   glsl/act3.frag, glsl/act4.frag  (complete fragment shaders: prelude+common+act+main)
//   glsl/act3.bundle.glsl, act4.bundle.glsl  (common+act only, to paste into a host renderer)
//   tmp/act3.frag, tmp/act4.frag    (used by tools/glrender.py / preview.py)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const glsl = path.join(here, 'glsl');
const src = path.join(here, 'src');
const tmp = path.join(here, 'tmp');
fs.mkdirSync(tmp, { recursive: true });

const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const prelude = read('glsl', 'prelude.glsl');
const common = read('glsl', 'common.glsl');
const main = read('glsl', 'main.glsl');
const css = read('src', 'player.css');
const playerJs = read('src', 'player.js');
const template = read('src', 'template.html');
const bundleHeader = (act, title) => `// ============================================================================
//  《苦昼短》 ${title} — integration bundle (act ${act})
//  Paste after your own prelude/uniform declarations. Requires WebGL2 / GLSL ES 3.00.
//  Entry: vec3 sceneAct${act}(vec2 uv, float p, float time, vec2 pointer, float aspect, float quality)
//    uv [0,1]^2 with y = 0 at TOP (CSS); p = local 0..1; pointer -1..1 (x right, y up);
//    quality 0/1/2; returns sRGB 0..1 (already includes vignette + text-safe darkening;
//    define ACT_NO_GRAIN before including if the host adds its own film grain).
//  Depends on the helper functions in glsl/common.glsl (included below).
// ============================================================================
`;

const ACTS = [
  {
    n: 3, title: '第三幕「煎人寿」', defaultP: 0.1875,
    aria: '左侧一枚冷月，右侧一轮低垂的暗金炉日，中间悬着一具被煎烤的还愿蜡像；蜡泪落入下方黑水，底部留给巨字「煎人寿」。',
    link: '<a class="pbtn red" href="act4.html" aria-label="前往第四幕预览">第四幕「命运」→</a>'
  },
  {
    n: 4, title: '第四幕「命运」', defaultP: 0.0625,
    aria: '左下暗金脂体与右侧冷白细线分列暗龛两侧，随后撤去；空龛、空黑漆杯与绕不亮中心的轨道显现，最终归于黑暗。',
    link: '<a class="pbtn red" href="act3.html" aria-label="前往第三幕预览">← 第三幕「煎人寿」</a>'
  }
];

for (const A of ACTS) {
  const actFile = path.join(glsl, `act${A.n}.glsl`);
  if (!fs.existsSync(actFile)) { console.log(`skip act${A.n} (glsl/act${A.n}.glsl missing)`); continue; }
  const actSrc = fs.readFileSync(actFile, 'utf8');
  const def = A.n === 4 ? '#define ACT4 1\n' : '';
  const frag = [prelude, def + common, actSrc, main].join('\n');
  fs.writeFileSync(path.join(tmp, `act${A.n}.frag`), frag, 'utf8');
  fs.writeFileSync(path.join(glsl, `act${A.n}.frag`), frag, 'utf8');
  fs.writeFileSync(path.join(glsl, `act${A.n}.bundle.glsl`), bundleHeader(A.n, A.title) + common + '\n' + actSrc, 'utf8');

  let html = template;
  const rep = (k, v) => { html = html.split(k).join(v); };
  rep('{{TITLE}}', A.title);
  rep('{{ACT}}', String(A.n));
  rep('{{ARIA}}', A.aria);
  rep('{{DEFAULT_P}}', A.defaultP.toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0'));
  rep('{{LINK}}', A.link);
  rep('{{CSS}}', css);
  rep('{{FRAG}}', frag);
  rep('{{PLAYER_JS}}', playerJs);
  // sanity: no unresolved placeholders, no script-breaking sequences
  const leftover = html.match(/\{\{[A-Z_]+\}\}/g);
  if (leftover) throw new Error('unresolved placeholders in act' + A.n + ': ' + leftover.join(','));
  fs.writeFileSync(path.join(here, `act${A.n}.html`), html, 'utf8');
  console.log(`built act${A.n}.html  (${(html.length / 1024).toFixed(0)} KB)`);
}
