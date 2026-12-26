#!/usr/bin/env node
// Batch keyframe screenshots for a deterministic (?p=&still=1) page, reusing
// ONE page per viewport group so shader compile / boot / font load are paid once.
// Needed because the full WebGL index can take 10-50s per frame under SwiftShader.
//
//   node tools/keyframes.mjs --scenario tools/scenarios/index.json --q low
//   node tools/keyframes.mjs --scenario tools/scenarios/index.json --only "tag:d" --q high --outdir qa/shots/index-high
//   node tools/keyframes.mjs --url index.html --view 1440x900 --ps 0.03,0.42,0.65,0.985 --q low
//
// Scenario format: same as shot.mjs (baseUrl/outDir/prefix/defaults/scenarios with
// tag/viewport/mobile/dpr/progresses). Frames are produced via
// window.__kuzhou.setProgress(p) on a page opened with ?still=1 (fallback: ?p=&still=1
// navigation when no setProgress hook exists).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, sleep, parseViewport } from './lib/cdp.mjs';
import { decodePng, imgStats } from './lib/png.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
function flag(n) { return argv.includes('--' + n); }
function opt(n, d) { const i = argv.indexOf('--' + n); if (i >= 0) { if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) return argv[i + 1]; return true; } const eq = argv.find((a) => a.startsWith('--' + n + '=')); if (eq) return eq.slice(n.length + 3); return d; }
const PORT = Number(opt('port', 9222));
const BASE = opt('base', 'http://127.0.0.1:4173/');
const Q = opt('q'); // low | med | high  (appended to URL)
const ONLY = opt('only'); // regex on tag/name
const OUTDIR = opt('outdir');
const PREFIX = opt('prefix');
const SETTLE = Number(opt('settle', 650));
const WAIT = Number(opt('wait', 900));
const MANIFEST = opt('manifest');
function abs(p) { return path.isAbsolute(p) ? p : path.resolve(ROOT, p); }
function rel(p) { return path.relative(ROOT, p).replace(/\\/g, '/'); }
function pLabel(p) { const s = Number(p).toFixed(3); return s.endsWith('0') ? s.slice(0, -1) : s; }
function toUrl(u) { if (/^(https?|file):/.test(u)) return u; return BASE.replace(/\/?$/, '/') + u.replace(/^\/+/, ''); }
function ts() { const d = new Date(); const z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`; }

function buildGroups() {
  const groups = [];
  const scenarioFile = opt('scenario');
  if (scenarioFile) {
    const sc = JSON.parse(fs.readFileSync(abs(scenarioFile), 'utf8'));
    const baseUrl = sc.baseUrl || 'index.html';
    const outDir = OUTDIR ? abs(OUTDIR) : abs(sc.outDir || 'qa/shots/index');
    const prefix = PREFIX || sc.prefix || 'kf';
    const defaults = sc.defaults || {};
    for (const entry of sc.scenarios || []) {
      if (!Array.isArray(entry.progresses)) continue;
      const tag = entry.tag || entry.name || 's';
      if (ONLY && !(new RegExp(ONLY).test(tag) || new RegExp(ONLY).test(entry.name || ''))) continue;
      groups.push({
        tag, name: entry.name || tag,
        url: toUrl(entry.url || sc.url || baseUrl),
        viewport: entry.viewport || defaults.viewport || '1440x900',
        dpr: Number(entry.dpr ?? defaults.dpr ?? 1),
        mobile: entry.mobile ?? defaults.mobile ?? false,
        reducedMotion: entry.reducedMotion ?? defaults.reducedMotion ?? false,
        noWebGL: entry.noWebGL ?? defaults.noWebGL ?? false,
        wait: entry.wait ?? defaults.wait ?? WAIT,
        settle: entry.settle ?? defaults.settle ?? SETTLE,
        progresses: entry.progresses,
        outDir, prefix,
      });
    }
  } else {
    const url = toUrl(opt('url', 'index.html'));
    const vp = opt('view', '1440x900');
    const ps = String(opt('ps', '0,0.42,0.65,1')).split(',').map(Number);
    const tag = opt('tag', 'd');
    const outDir = OUTDIR ? abs(OUTDIR) : abs('qa/shots/index');
    groups.push({ tag, name: tag, url, viewport: vp, dpr: Number(opt('dpr', 1)), mobile: flag('mobile'), waits: WAIT, wait: WAIT, settle: SETTLE, progresses: ps, outDir, prefix: PREFIX || opt('prefix', 'kf') });
  }
  return groups;
}

function withParams(url, params) {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, String(v));
  return u.toString();
}
async function readP(page) {
  return page.evaluate(`(() => { const k = window.__kuzhou || window.__type || {}; const st = (typeof k.getState === 'function') ? k.getState() : null; return st ? st.p : (k.p ?? k.progress ?? null); })()`).catch(() => null);
}
// progress hook: __kuzhou.setProgress (index) or __type.setProgress (type prototype)
const HOOK_CHECK = `!!((window.__kuzhou && typeof window.__kuzhou.setProgress === 'function') || (window.__type && typeof window.__type.setProgress === 'function'))`;
const HOOK_CALL = `(pp) => {
  const k = window.__kuzhou && typeof window.__kuzhou.setProgress === 'function' ? window.__kuzhou : (window.__type && typeof window.__type.setProgress === 'function' ? window.__type : null);
  if (!k) return 'none';
  k.setProgress(pp);
  return 'hook';
}`;
const STATE_GET = `(() => {
  const k = (window.__kuzhou && typeof window.__kuzhou.getState === 'function') ? window.__kuzhou : ((window.__type && typeof window.__type.getState === 'function') ? window.__type : null);
  if (!k) return null;
  try { return k.getState(); } catch (e) { return null; }
})()`;

async function runGroup(browser, g) {
  const out = { tag: g.tag, viewport: g.viewport, dpr: g.dpr, mobile: !!g.mobile, url: g.url, q: Q || null, frames: [], error: null, consoleErrors: [], pageErrors: [] };
  const page = await browser.newPage({ viewport: g.viewport, dpr: g.dpr, mobile: g.mobile, reducedMotion: g.reducedMotion, noWebGL: g.noWebGL });
  try {
    // open once in still mode at p=0 (or first frame p) and reuse
    const firstUrl = withParams(g.url, { still: 1, ...(Q ? { q: Q } : {}) });
    const tLoad = Date.now();
    await page.navigate(firstUrl, { settle: g.wait });
    out.loadMs = Date.now() - tLoad;
    const hasHook = await page.evaluate(HOOK_CHECK);
    out.viaHook = hasHook;
    if (hasHook) {
      // make sure STILL + immediate; setProgress is synchronous render in still mode
      try { await page.evaluateArgs(HOOK_CALL, [0]); await sleep(60); } catch {}
    }
    for (const p of g.progresses) {
      const t0 = Date.now();
      let applied;
      if (hasHook) {
        applied = await page.evaluateArgs(HOOK_CALL, [p]);
        // wait two rAF + settle for CSS transitions / glyph state to land
        await page.evaluate(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))`).catch(() => {});
        await sleep(g.settle);
      } else {
        await page.navigate(withParams(g.url, { p, still: 1, ...(Q ? { q: Q } : {}) }), { settle: g.wait });
        applied = 'url';
      }
      let state = null;
      try { state = await page.evaluate(STATE_GET); } catch {}
      const file = path.join(g.outDir, `${g.prefix}-${g.tag}-p${pLabel(p)}.png`);
      const tS = Date.now();
      await page.screenshot(file);
      const shotMs = Date.now() - tS;
      const png = decodePng(file);
      const stats = imgStats(png);
      const rec = { p, file: rel(file), shotMs, totalMs: Date.now() - t0, pixels: { w: png.width, h: png.height }, stateP: state ? state.p : null, applied, meanLuma: stats.meanLuma, p95: stats.p95, p99: stats.p99, darkPct: stats.darkPct, brightPct: stats.brightPct, meanChroma: stats.meanChroma };
      out.frames.push(rec);
      console.log(`[kf] ${g.tag} p=${pLabel(p)} -> ${rel(file)}  ${png.width}x${png.height}  mean=${stats.meanLuma} p95=${stats.p95} dark=${stats.darkPct}%  stateP=${state ? state.p : '?'}  shot=${shotMs}ms total=${rec.totalMs}ms`);
    }
    const errs = page.errors();
    out.consoleErrors = (errs.consoleErrors || []).map((e) => e.text).slice(0, 10);
    out.pageErrors = (errs.pageErrors || []).concat(errs.exceptions || []).map((e) => e.message || e.text || String(e)).slice(0, 10);
    out.logErrors = (errs.logErrors || []).slice(0, 10);
    out.network = (() => { const n = page.networkSummary(); return { requests: n.requestCount, external: n.external.slice(0, 10), failed: n.failed.slice(0, 10) }; })();
    out.errorsAfter = errs;
  } catch (e) {
    out.error = e.stack || String(e);
    try { const errs = page.errors(); out.consoleErrors = (errs.consoleErrors || []).map((e) => e.text).slice(0, 10); out.pageErrors = (errs.pageErrors || []).concat(errs.exceptions || []).map((e) => e.message || e.text || String(e)).slice(0, 10); } catch {}
  } finally {
    await page.close().catch(() => {});
  }
  return out;
}

async function main() {
  const groups = buildGroups();
  if (!groups.length) { console.error('[kf] no groups'); process.exit(2); }
  const browser = await Browser.connect(PORT);
  const started = new Date().toISOString();
  const manifest = { startedAt: started, urlGroups: groups.length, q: Q || null, groups: [] };
  for (const g of groups) {
    fs.mkdirSync(g.outDir, { recursive: true });
    console.log(`[kf] group tag=${g.tag} ${g.viewport}@${g.dpr}${g.mobile ? ' mobile' : ''} frames=${g.progresses.length} q=${Q || 'default'} url=${g.url}`);
    const r = await runGroup(browser, g);
    manifest.groups.push(r);
    if (r.error) console.error(`[kf] group ${g.tag} ERROR: ${String(r.error).split('\n').slice(0, 3).join(' | ')}`);
    if (r.pageErrors.length) console.error(`[kf] group ${g.tag} pageErrors: ${r.pageErrors.slice(0, 3).join(' | ').slice(0, 300)}`);
    if (r.consoleErrors.length) console.error(`[kf] group ${g.tag} consoleErrors: ${r.consoleErrors.slice(0, 3).join(' | ').slice(0, 300)}`);
    if (r.network && r.network.external.length) console.error(`[kf] group ${g.tag} EXTERNAL: ${r.network.external.join(' ')}`);
  }
  manifest.finishedAt = new Date().toISOString();
  // aggregate brightness per tag
  manifest.summary = {};
  for (const g of manifest.groups) manifest.summary[g.tag] = g.frames.map((f) => ({ p: f.p, mean: f.meanLuma, p95: f.p95, p99: f.p99, dark: f.darkPct, bright: f.brightPct }));
  const mf = MANIFEST ? abs(MANIFEST) : path.join(ROOT, 'qa', 'logs', `keyframes-${ts()}.json`);
  fs.mkdirSync(path.dirname(mf), { recursive: true });
  fs.writeFileSync(mf, JSON.stringify(manifest, null, 1));
  console.log(`[kf] done: ${manifest.groups.reduce((s, g) => s + g.frames.length, 0)} frames, manifest ${rel(mf)}`);
  browser.disconnect();
}
main().catch((e) => { console.error('[kf] FATAL:', e.stack || e.message); process.exit(1); });
