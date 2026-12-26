#!/usr/bin/env node
// Pixel sampling for terminal-card / black-frame verification.
//   node tools/pixelcheck.mjs qa/shots/index/index-d-p0.985.png qa/shots/index/index-d-p1.00.png ...
// Prints overall luma stats + region stats (center card, card background, edges, corners)
// so "ending truly black" claims are backed by numbers.
// (For raw region thresholds the regions below assume a 1440x900-style landscape card; for
//  portrait phone frames the 'center' region still covers the card area.)
import { decodePng, imgStats, regionLuma } from './lib/png.mjs';

const files = process.argv.slice(2);
if (!files.length) {
  console.log('usage: node tools/pixelcheck.mjs <png> [png...]');
  process.exit(0);
}
const REGIONS = [
  ['center 25-75% x 30-70%', { x: 0.25, y: 0.30, w: 0.5, h: 0.4 }],
  ['card 33-67% x 33-52%', { x: 0.33, y: 0.33, w: 0.34, h: 0.19 }],
  ['card bg gap 34-66% x 55-62%', { x: 0.34, y: 0.55, w: 0.32, h: 0.07 }],
  ['top-left 0-12% x 0-15%', { x: 0, y: 0, w: 0.12, h: 0.15 }],
  ['bottom-right 88-100% x 85-100%', { x: 0.88, y: 0.85, w: 0.12, h: 0.15 }],
  ['top edge 20-80% x 0-8%', { x: 0.2, y: 0, w: 0.6, h: 0.08 }],
  ['bottom edge 20-80% x 92-100%', { x: 0.2, y: 0.92, w: 0.6, h: 0.08 }],
];
for (const f of files) {
  let img;
  try { img = decodePng(f); } catch (e) { console.log(f, 'ERR', e.message); continue; }
  const w = imgStats(img);
  console.log(`\n== ${f} ${img.width}x${img.height}  mean=${w.meanLuma} p50=${w.p50} p95=${w.p95} p99=${w.p99} dark(<32)=${w.darkPct}% bright(>=200)=${w.brightPct}% nearBlack(maxRGB<=4)=${w.nearBlackPct}%`);
  for (const [name, r] of REGIONS) {
    const st = regionLuma(img, { x: r.x * img.width, y: r.y * img.height, w: r.w * img.width, h: r.h * img.height });
    console.log(`   ${name.padEnd(32)} mean=${st.mean} p20=${st.p20} p50=${st.p50} p80=${st.p80} max=${st.max} meanRGB=${JSON.stringify(st.meanRGB)}`);
  }
}
