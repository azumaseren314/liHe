#!/usr/bin/env node
// Performance probe for 《苦昼短》 (relative measurements under headless SwiftShader).
//   node tools/perf.mjs [--url index.html] [--only desktop] [--duration 3000] [--port 9222]
// Outputs qa/perf.json and qa/perf.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, sleep } from './lib/cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
function flag(n) { return argv.includes('--' + n); }
function opt(n, d) {
  const i = argv.indexOf('--' + n);
  if (i >= 0) { if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) return argv[i + 1]; return true; }
  const eq = argv.find((a) => a.startsWith('--' + n + '='));
  if (eq) return eq.slice(n.length + 3);
  return d;
}
const PORT = Number(opt('port', 9222));
const BASE = opt('base', 'http://127.0.0.1:4173/');
const URL_ARG = String(opt('url', 'index.html'));
const DURATION = Number(opt('duration', 3000));
const ONLY = opt('only');
const targetUrl = /^(https?|file):/.test(URL_ARG) ? URL_ARG : BASE.replace(/\/?$/, '/') + URL_ARG.replace(/^\/+/, '');
function rel(p) { return path.relative(ROOT, p).replace(/\\/g, '/'); }
function short(s, n = 200) { s = typeof s === 'string' ? s : JSON.stringify(s); return s.length > n ? s.slice(0, n) + '…' : s; }

const CONFIGS = [
  { name: 'desktop-1440x900-dpr1-p0.42', viewport: '1440x900', dpr: 1, p: 0.42 },
  { name: 'desktop-1440x900-dpr1-p0.65', viewport: '1440x900', dpr: 1, p: 0.65 },
  { name: 'desktop-1440x900-dpr1-p0.70', viewport: '1440x900', dpr: 1, p: 0.70 },
  { name: 'desktop-1440x900-dpr1-p0.86', viewport: '1440x900', dpr: 1, p: 0.86 },
  { name: 'wide-1920x1080-dpr1-p0.65', viewport: '1920x1080', dpr: 1, p: 0.65 },
  { name: 'desktop-1440x900-dpr2-p0.65', viewport: '1440x900', dpr: 2, p: 0.65 },
  { name: 'desktop-1440x900-dpr2-p0.70', viewport: '1440x900', dpr: 2, p: 0.70 },
  { name: 'mobile-390x844-dpr1-p0.65', viewport: '390x844', dpr: 1, mobile: true, p: 0.65 },
  { name: 'mobile-390x844-dpr2-p0.65', viewport: '390x844', dpr: 2, mobile: true, p: 0.65 },
  { name: 'mobile-390x844-dpr2-p0.70', viewport: '390x844', dpr: 2, mobile: true, p: 0.70 },
  { name: 'mobile-390x844-dpr3-p0.65', viewport: '390x844', dpr: 3, mobile: true, p: 0.65 },
  { name: 'desktop-1440x900-dpr1-p0.65-PAUSED', viewport: '1440x900', dpr: 1, p: 0.65, pause: true, sampleMs: 1500 },
];

async function readP(page) {
  return page.evaluate(`(() => { const k = window.__kuzhou || {}; const d = document.documentElement.dataset; const max = Math.max(0, document.documentElement.scrollHeight - innerHeight); const out = { p: (k.p ?? k.progress ?? (d.progress !== undefined ? Number(d.progress) : (max > 0 ? scrollY / max : null))), paused: (k.paused ?? (d.paused === 'true')), hidden: document.hidden, max }; try { out.state = typeof k.getState === 'function' ? k.getState() : null; } catch (e) {} return out; })()`);
}
async function gotoP(page, p) {
  try { await page.setProgress(p, { mode: 'auto', settle: 700 }); } catch {}
  let s = await readP(page);
  if (s.p == null || Math.abs(s.p - p) > 0.03) {
    // wheel fallback
    let ratio = null, zero = 0, cur = s;
    for (let i = 0; i < 45; i++) {
      if (Math.abs(p - (cur.p ?? 0)) <= 0.012) break;
      const diff = p - (cur.p ?? 0);
      let delta = ratio ? Math.round(Math.max(-1100, Math.min(1100, diff / ratio))) : Math.sign(diff) * 900;
      if (Math.abs(delta) < 45) delta = Math.sign(diff) * 45;
      await page.wheel(delta); await sleep(220);
      const nxt = await readP(page);
      const dp = (nxt.p ?? cur.p) - (cur.p ?? 0);
      if (Math.abs(delta) >= 60 && Math.abs(dp) > 0.0008) ratio = dp / delta;
      zero = dp === 0 ? zero + 1 : 0;
      cur = nxt;
      if (zero >= 4) break;
    }
    await sleep(400);
    s = await readP(page);
  }
  return s;
}

async function sample(page, ms, { jiggle = true } = {}) {
  await page.mouseMove(1, 1);
  await sleep(250);
  const q0 = await page.evaluate(`({ raf: window.__qa.raf, t: performance.now(), draws: window.__qa.gl.draws, ltN: window.__qa.longtasks.length, rafN: window.__qa.rafTimes.length })`);
  const m0 = await page.send('Performance.getMetrics').catch(() => null);
  // Keep the pointer "active" during sampling: the page intentionally throttles painting
  // on software renderers (SwiftShader) after ~0.6s without input. Jiggling the mouse keeps
  // the renderer at full rate so relative comparisons (DPR / viewport / act) stay meaningful.
  let jig = null, jigN = 0;
  if (jiggle) {
    jig = setInterval(() => {
      jigN++;
      const x = 200 + (jigN % 7) * 60, y = 220 + (jigN % 5) * 50;
      page.mouseMove(x, y).catch(() => {});
    }, 170);
  }
  await sleep(ms);
  if (jig) clearInterval(jig);
  const q1 = await page.evaluate(`(() => ({
    raf: window.__qa.raf, t: performance.now(), draws: window.__qa.gl.draws, gl: window.__qa.gl,
    rafTimes: window.__qa.rafTimes.slice(-3000), longtasks: window.__qa.longtasks.slice(-400),
    hidden: document.hidden, vis: document.visibilityState,
    canvases: [...document.querySelectorAll('canvas')].map((c) => ({ id: c.id, w: c.width, h: c.height })),
    ctx: (window.__qa.ctx || []).map((c) => ({ type: c.type, ok: c.ok, renderer: c.renderer })).slice(0, 5),
    heap: performance.memory ? { used: performance.memory.usedJSHeapSize, total: performance.memory.totalJSHeapSize, limit: performance.memory.jsHeapSizeLimit } : null,
    errors: (window.__qa.errors || []).slice(-5), audio: window.__qa.audioObjs ? window.__qa.audioObjs.map((c) => c.state) : []
  }))()`);
  const m1 = await page.send('Performance.getMetrics').catch(() => null);
  const dtSec = (q1.t - q0.t) / 1000;
  const times = [...new Set((q1.rafTimes || []).filter((t) => t > q0.t && t <= q1.t + 1).map((t) => Math.round(t)))].sort((a, b) => a - b);
  const gaps = [];
  for (let i = 1; i < times.length; i++) gaps.push(times[i] - times[i - 1]);
  const pct = (arr, q) => { if (!arr.length) return null; const a = arr.slice().sort((x, y) => x - y); return +a[Math.min(a.length - 1, Math.floor(q * a.length))].toFixed(2); };
  const frames = times.length;
  const fps = dtSec > 0 ? +(frames / dtSec).toFixed(1) : null;
  const ltNew = (q1.longtasks || []).filter((e) => e.start >= q0.t - 100);
  const hiddenDuring = await page.evaluate(`document.hidden`);
  const metrics = {};
  if (m0 && m1) {
    const map0 = Object.fromEntries((m0.metrics || []).map((m) => [m.name, m.value]));
    const map1 = Object.fromEntries((m1.metrics || []).map((m) => [m.name, m.value]));
    for (const k of ['JSHeapUsedSize', 'Nodes', 'Documents', 'TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration', 'LayoutCount', 'RecalcStyleCount']) {
      if (map0[k] !== undefined && map1[k] !== undefined) metrics[k] = +(map1[k] - map0[k]).toFixed(4);
      else if (map1[k] !== undefined) metrics[k] = +map1[k].toFixed(4);
    }
    metrics.jsHeapMB = +(map1.JSHeapUsedSize / 1048576).toFixed(1);
    metrics.taskCpuPct = dtSec > 0 && metrics.TaskDuration != null ? +((metrics.TaskDuration / dtSec) * 100).toFixed(1) : null;
  }
  const canvasPixels = (q1.canvases || []).reduce((s, c) => s + c.w * c.h, 0);
  const vp = await page.evaluate(`({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio })`);
  const vpPixels = vp.w * vp.h * vp.dpr * vp.dpr;
  const draws = q1.draws - q0.draws;
  const rafCalls = q1.raf - q0.raf;
  return {
    sampleSec: +dtSec.toFixed(2),
    frames, fps,
    frameGapMs: { p50: pct(gaps, 0.5), p95: pct(gaps, 0.95), p99: pct(gaps, 0.99), max: gaps.length ? Math.max(...gaps) : null },
    droppedFrames: { over25ms: gaps.filter((g) => g > 25).length, over50ms: gaps.filter((g) => g > 50).length, pct: gaps.length ? +((gaps.filter((g) => g > 25).length / gaps.length) * 100).toFixed(1) : null },
    rafCallbacks: rafCalls,
    draws, drawsPerSec: dtSec > 0 ? +(draws / dtSec).toFixed(1) : null, drawsPerFrame: frames ? +(draws / frames).toFixed(2) : null,
    gl: q1.gl, longtasks: { count: ltNew.length, maxMs: ltNew.length ? Math.max(...ltNew.map((e) => e.dur)) : 0, totalMs: ltNew.reduce((s, e) => s + e.dur, 0) },
    canvas: { count: (q1.canvases || []).length, pixels: canvasPixels, viewportPixels: vpPixels, overdraw: vpPixels ? +(canvasPixels / vpPixels).toFixed(2) : null, list: q1.canvases, viewport: vp },
    webgl: q1.ctx, heap: q1.heap, hidden: hiddenDuring || q0.hidden, visibility: q1.vis, metrics, errors: q1.errors,
  };
}

async function runConfig(browser, cfg) {
  const started = Date.now();
  const page = await browser.newPage({ viewport: cfg.viewport, dpr: cfg.dpr, mobile: !!cfg.mobile });
  const out = { name: cfg.name, viewport: cfg.viewport, dpr: cfg.dpr, mobile: !!cfg.mobile, targetP: cfg.p, pause: !!cfg.pause, error: null };
  try {
    await page.send('Performance.enable').catch(() => {});
    await page.navigate(targetUrl, { settle: 1400 });
    const s0 = await readP(page);
    out.initialP = s0.p;
    const sP = await gotoP(page, cfg.p);
    out.state = sP.state ? { p: sP.state.p, act: sP.state.act, paused: sP.state.paused, webgl: sP.state.webgl, quality: sP.state.quality } : null;
    out.actualP = sP.p;
    if (cfg.pause) {
      const ctl = await page.evaluate(`(() => { const el = document.querySelector('#btn-pause') || [...document.querySelectorAll('button')].find((b) => /暂停|pause/i.test((b.getAttribute('aria-label') || '') + b.textContent)); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, text: el.textContent.trim() }; })()`);
      if (ctl) { await page.clickAt(ctl.x, ctl.y); await sleep(900); out.pauseClicked = ctl.text; out.pausedAfterClick = (await readP(page)).paused; }
      else out.pauseError = 'pause control not found';
    }
    await page.mouseMove(720, 450);
    await sleep(900); // warm-up
    out.sample = await sample(page, cfg.sampleMs || DURATION, { jiggle: !cfg.pause });
    out.errorsAfter = await page.evaluate(`(window.__qa.errors || []).slice(-6)`);
    const pe = page.errors();
    out.pageErrors = (pe.pageErrors || []).slice(0, 5).map((e) => e.message || e.text);
    out.consoleErrors = (pe.consoleErrors || []).slice(0, 5).map((e) => e.text);
  } catch (e) {
    out.error = e.stack || String(e);
  } finally {
    out.ms = Date.now() - started;
    await page.close().catch(() => {});
  }
  return out;
}

function guidance(results) {
  const notes = [];
  const get = (n) => results.find((r) => r.name === n && r.sample);
  const d1 = get('desktop-1440x900-dpr1-p0.65'), d2 = get('desktop-1440x900-dpr2-p0.65');
  const m1 = get('mobile-390x844-dpr1-p0.65'), m2 = get('mobile-390x844-dpr2-p0.65'), m3 = get('mobile-390x844-dpr3-p0.65');
  const w = get('wide-1920x1080-dpr1-p0.65');
  const fmt = (r) => r ? `fps=${r.sample.fps}, p95帧间隔=${r.sample.frameGapMs.p95}ms, draws/s=${r.sample.drawsPerSec}, canvas=${r.sample.canvas.pixels}px(overdraw ${r.sample.canvas.overdraw}×), 主线程任务占比=${r.sample.metrics.taskCpuPct}%` : 'n/a';
  if (d1 && d2) {
    const ratio = d2.sample.fps && d1.sample.fps ? +(d2.sample.fps / d1.sample.fps).toFixed(2) : null;
    notes.push(`DPR1→DPR2（1440×900, p0.65）: ${fmt(d1)} → ${fmt(d2)}；fps 比=${ratio}`);
    if (ratio != null && ratio < 0.7) notes.push('DPR=2 时帧率明显下降：建议默认在 DPR>1 设备上把内部渲染分辨率限制为 DPR≤1.5 或按画质档降采样（画布 CSS 仍可 2× 锐利，但像素预算减半以上）。');
  }
  if (m1 && m2 && m3) {
    notes.push(`手机 390×844（p0.65）: DPR1 ${fmt(m1)}；DPR2 ${fmt(m2)}；DPR3 ${fmt(m3)}`);
    const r32 = m3.sample.fps && m2.sample.fps ? +(m3.sample.fps / m2.sample.fps).toFixed(2) : null;
    const capInfo = m3.sample.canvas.pixels === m2.sample.canvas.pixels ? '（页面内部渲染像素 DPR3 与 DPR2 相同，已封顶 DPR2）' : '';
    notes.push(`手机 DPR2→DPR3 fps 比=${r32}${capInfo}。若 DPR3 无收益且 canvas 像素上升，建议内部像素上限 DPR=2。`);
  }
  if (w && d1) notes.push(`1920×1080 vs 1440×900（DPR1, p0.65）: ${fmt(w)} vs ${fmt(d1)}。宽屏像素数约为 1.6×，若帧率下降明显建议对 1920+ 视口启用 0.8–0.9 分辨率缩放或低画质档。`);
  const heavy = results.filter((r) => r.sample && !r.pause).sort((a, b) => (a.sample.fps || 999) - (b.sample.fps || 999)).slice(0, 3);
  if (heavy.length) notes.push(`最低帧率配置: ${heavy.map((r) => `${r.name} (fps=${r.sample.fps}, p95=${r.sample.frameGapMs.p95}ms, overdraw=${r.sample.canvas.overdraw}×)`).join('; ')}`);
  const paused = get('desktop-1440x900-dpr1-p0.65-PAUSED');
  if (paused) notes.push(`暂停空闲: draws/s=${paused.sample.drawsPerSec}, draws/frame=${paused.sample.drawsPerFrame}, rAF 回调=${paused.sample.rafCallbacks}/${paused.sample.sampleSec}s, 主线程任务占比=${paused.sample.metrics.taskCpuPct}%。`);
  notes.push('所有数据来自 headless Chrome + SwiftShader（CPU 软件光栅）。真实 GPU 上帧率通常显著更高；请用相对关系（DPR/视口/幕/暂停前后）作决策，并在实机复核。');
  return notes;
}

async function main() {
  if (flag('ping')) { const b = await Browser.connect(PORT); console.log('CDP OK', b.version.Browser); b.disconnect(); return; }
  const browser = await Browser.connect(PORT);
  const started = new Date().toISOString();
  const configs = ONLY ? CONFIGS.filter((c) => c.name.includes(ONLY)) : CONFIGS;
  console.log(`[perf] target=${targetUrl} configs=${configs.length} duration=${DURATION}ms`);
  const results = [];
  for (const cfg of configs) {
    const r = await runConfig(browser, cfg);
    results.push(r);
    if (r.error) console.log(`[perf] ${cfg.name}: ERROR ${short(r.error, 160)}`);
    else {
      const s = r.sample;
      console.log(`[perf] ${cfg.name.padEnd(40)} fps=${String(s.fps).padStart(6)} gap p50/p95/p99=${s.frameGapMs.p50}/${s.frameGapMs.p95}/${s.frameGapMs.p99}ms drop>25ms=${s.droppedFrames.pct}% draws/s=${s.drawsPerSec} canvas=${s.canvas.pixels}px(${s.canvas.overdraw}×) taskCPU=${s.metrics.taskCpuPct}% longtask=${s.longtasks.count}/${s.longtasks.maxMs}ms hidden=${s.hidden} (${r.ms}ms)`);
    }
  }
  const out = { target: targetUrl, startedAt: started, finishedAt: new Date().toISOString(), engine: 'headless Chrome 159 / SwiftShader (CPU)', durationMs: DURATION, results, notes: guidance(results) };
  fs.mkdirSync(path.join(ROOT, 'qa'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'qa', 'perf.json'), JSON.stringify(out, null, 1));
  // markdown
  let md = `# 性能采集（相对参考）\n\n- Target: \`${targetUrl}\`\n- 时间: ${out.startedAt} → ${out.finishedAt}\n- 环境: ${out.engine}；\`--headless=new --use-angle=swiftshader --enable-unsafe-swiftshader\`；采样 ${DURATION}ms/配置（暂停配置 1500ms）\n- ⚠️ 软件光栅帧率不代表真实 GPU；仅用于相对比较。\n\n| 配置 | fps | 帧间隔 p50/p95/p99 (ms) | 掉帧>25ms | draw/s | draw/帧 | canvas px（过绘） | 主线程任务占比 | 长任务(max) |\n|---|---|---|---|---|---|---|---|---|\n`;
  for (const r of results) {
    if (r.error) { md += `| ${r.name} | ERROR | — | — | — | — | — | — | — |\n`; continue; }
    const s = r.sample;
    md += `| ${r.name}${r.pause ? ' (暂停)' : ''} | ${s.fps} | ${s.frameGapMs.p50}/${s.frameGapMs.p95}/${s.frameGapMs.p99} | ${s.droppedFrames.over25ms}/${s.frames} (${s.droppedFrames.pct}%) | ${s.drawsPerSec} | ${s.drawsPerFrame} | ${s.canvas.pixels}（${s.canvas.overdraw}×） | ${s.metrics.taskCpuPct ?? '—'}% | ${s.longtasks.count} (${s.longtasks.maxMs}ms) |\n`;
  }
  md += `\n## 自动建议 / 观察\n\n`;
  for (const n of out.notes) md += `- ${n}\n`;
  md += `\n## 各配置细节\n\n`;
  for (const r of results) {
    if (r.error) { md += `### ${r.name}\n\nERROR: ${short(r.error, 500)}\n\n`; continue; }
    const s = r.sample;
    md += `### ${r.name}\n\n- requested p=${r.targetP}, actual p=${r.actualP}; state=${JSON.stringify(r.state)}; pausedAfterClick=${r.pausedAfterClick ?? '—'}\n- sampleSec=${s.sampleSec}; frames=${s.frames}; fps=${s.fps}; rafCallbacks=${s.rafCallbacks}; draws=${s.draws}; frame gaps p50/p95/p99/max=${s.frameGapMs.p50}/${s.frameGapMs.p95}/${s.frameGapMs.p99}/${s.frameGapMs.max}ms; dropped>25ms=${s.droppedFrames.over25ms}, >50ms=${s.droppedFrames.over50ms}\n- canvas: ${s.canvas.count} 个, ${s.canvas.pixels}px vs 视口 ${s.canvas.viewportPixels}px, overdraw=${s.canvas.overdraw}×; list=${JSON.stringify(s.canvas.list)}\n- gl: draws=${s.gl.draws}, drawArrays=${s.gl.drawArrays}, drawElements=${s.gl.drawElements}, instanced=${s.gl.instanced}, texUploads=${s.gl.texUploads}, clear=${s.gl.clear}\n- metrics: ${JSON.stringify(s.metrics)}\n- longtasks: ${JSON.stringify(s.longtasks)}; hidden=${s.hidden}; webgl=${short(JSON.stringify(s.webgl), 200)}; errors=${short(JSON.stringify(s.errors), 200)}; pageErrors=${short(JSON.stringify(r.pageErrors || []), 200)}\n\n`;
  }
  fs.writeFileSync(path.join(ROOT, 'qa', 'perf.md'), md);
  browser.disconnect();
  console.log(`[perf] written qa/perf.json, qa/perf.md`);
  for (const n of out.notes) console.log('[perf] note:', n);
}
main().catch((e) => { console.error('[perf] FATAL:', e.stack || e.message); process.exit(1); });
