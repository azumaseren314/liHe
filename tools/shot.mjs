#!/usr/bin/env node
// QA screenshot CLI for 《苦昼短》.
// Drives the shared headless Chrome over CDP (see qa/README.md).
//
// Single shot:
//   node tools/shot.mjs --url index.html --progress 0.42 --out qa/shots/t.png
//   node tools/shot.mjs --url index.html --progress 0.42 --viewport 390x844 --mobile --dpr 2 --out ...
// Batch (scenario file):
//   node tools/shot.mjs --scenario tools/scenarios/index.json [--only d-] [--dpr 1]
//   node tools/shot.mjs --scenario tools/scenarios/index.json --list
// Extras:
//   node tools/shot.mjs --ping
//
// Scenario JSON (see tools/scenarios/README or qa/README.md):
// {
//   "baseUrl": "http://127.0.0.1:4173/index.html",
//   "outDir": "qa/shots/index",
//   "prefix": "index",
//   "defaults": { "viewport": "1440x900", "dpr": 1, "wait": 900 },
//   "scenarios": [
//     { "tag": "d", "viewport": "1440x900", "progresses": [0, 0.03, 0.12] },
//     { "tag": "m", "viewport": "390x844", "mobile": true, "progresses": [0, 0.5] },
//     { "name": "paused", "tag": "d", "progress": 0.34, "actions": [ {"click": "#btn-pause"}, {"wait": 700}, {"shot": "paused-a.png"} ] }
//   ]
// }
// Actions: wait, progress, scrollTo, scrollBy, wheel, click, clickAt, hover, mouse,
//          key, keys, type, eval, shot, probe, reload, resize, mouseSweep, down, up.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, sleep, parseViewport } from './lib/cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

function flag(name) { return args.includes('--' + name); }
function opt(name, dflt = undefined) {
  const i = args.indexOf('--' + name);
  if (i >= 0) {
    if (i + 1 < args.length && !args[i + 1].startsWith('--')) return args[i + 1];
    return true;
  }
  const eq = args.find((a) => a.startsWith('--' + name + '='));
  if (eq) return eq.slice(name.length + 3);
  return dflt;
}
function optAll(name) {
  const out = [];
  for (let i = 0; i < args.length; i++) if (args[i] === '--' + name && i + 1 < args.length) out.push(args[i + 1]);
  return out;
}

const PORT = Number(opt('port', 9222));
const BASE = opt('base', 'http://127.0.0.1:4173/');
const DPR_OVERRIDE = opt('dpr');
const ONLY = opt('only');
const OUTDIR_OVERRIDE = opt('outdir');
const LIST = flag('list');
const STRICT = flag('strict');
const QUIET = flag('quiet');

function abs(p) { return path.isAbsolute(p) ? p : path.resolve(ROOT, p); }
function toUrl(u) {
  if (!u) return BASE;
  if (/^(https?|file|data|about):/.test(u)) return u;
  if (u.startsWith('/')) return BASE.replace(/\/[^/]*$/, '') + u;
  return BASE.replace(/\/?$/, '/') + u;
}
function ts() { const d = new Date(); const z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`; }
function pct(p) { return String(Number(p)).replace(/^0\./, '0.').replace(/(\.\d{2})0+$/, '$1'); }
// 0 → "0.00", 0.1 → "0.10", 0.65 → "0.65", 0.985 → "0.985", 1 → "1.00"
function pLabel(p) { const s = Number(p).toFixed(3); return s.endsWith('0') ? s.slice(0, -1) : s; }
function pngSize(buf) {
  if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
function log(...a) { if (!QUIET) console.log(...a); }

// ---------------------------------------------------------------------------
// Build jobs
// ---------------------------------------------------------------------------
function buildJobs() {
  const jobs = [];
  const manifestExtra = {};
  const scenarioFile = opt('scenario');
  if (scenarioFile) {
    let sc;
    try { sc = JSON.parse(fs.readFileSync(abs(scenarioFile), 'utf8')); }
    catch (e) { throw new Error(`cannot read scenario ${scenarioFile}: ${e.message}`); }
    const baseUrl = sc.baseUrl || BASE;
    const outDir = OUTDIR_OVERRIDE ? abs(OUTDIR_OVERRIDE) : abs(sc.outDir || 'qa/shots');
    const defaults = sc.defaults || {};
    const prefix = sc.prefix || 'shot';
    manifestExtra.scenarioFile = abs(scenarioFile);
    for (const entry of sc.scenarios || []) {
      const vp = entry.viewport || defaults.viewport || '1440x900';
      const dpr = Number(DPR_OVERRIDE ?? entry.dpr ?? defaults.dpr ?? 1);
      const mobile = entry.mobile ?? defaults.mobile ?? false;
      const base = {
        url: toUrl(entry.url || sc.url || baseUrl),
        params: { ...(sc.params || {}), ...(defaults.params || {}), ...(entry.params || {}) },
        viewport: vp, dpr, mobile,
        reducedMotion: entry.reducedMotion ?? defaults.reducedMotion ?? false,
        noWebGL: entry.noWebGL ?? defaults.noWebGL ?? false,
        wait: entry.wait ?? defaults.wait ?? 900,
        progressMode: entry.progressMode || defaults.progressMode || 'auto',
        viaUrl: entry.viaUrl ?? defaults.viaUrl ?? sc.viaUrl ?? false,
        prefix, outDir,
        fullPage: entry.fullPage ?? defaults.fullPage ?? false,
        actions: entry.actions || [],
        evals: entry.eval || defaults.eval || sc.eval || [],
        mobileUA: entry.mobileUA,
      };
      const tag = entry.tag || entry.name || 's';
      const name = entry.name || tag;
      const withP = (p) => {
        const u = new URL(base.url);
        for (const [k, v] of Object.entries(base.params || {})) u.searchParams.set(k, String(v));
        if (base.viaUrl) { u.searchParams.set('p', String(p)); u.searchParams.set('still', '1'); }
        return u.toString();
      };
      base.url = (() => {
        const u = new URL(base.url);
        for (const [k, v] of Object.entries(base.params || {})) u.searchParams.set(k, String(v));
        return u.toString();
      })();
      if (Array.isArray(entry.progresses)) {
        for (const p of entry.progresses) {
          jobs.push({ ...base, url: withP(p), name: `${name}-p${pLabel(p)}`, progress: p, file: `${prefix}-${tag}-p${pLabel(p)}.png` });
        }
      } else if (entry.progress !== undefined) {
        jobs.push({ ...base, url: withP(entry.progress), name: `${name}-p${pLabel(entry.progress)}`, progress: entry.progress, file: entry.out ? abs(entry.out) : `${prefix}-${tag}-p${pLabel(entry.progress)}.png` });
      } else {
        jobs.push({ ...base, name, progress: undefined, file: entry.out ? abs(entry.out) : `${prefix}-${tag}.png` });
      }
    }
    manifestExtra.outDir = outDir;
    manifestExtra.prefix = prefix;
    return { jobs, manifestExtra };
  }

  // Single-shot CLI mode
  const outDir = OUTDIR_OVERRIDE ? abs(OUTDIR_OVERRIDE) : abs('qa/shots');
  const url = toUrl(opt('url', 'index.html'));
  const vp = opt('viewport', '1440x900');
  const dpr = Number(opt('dpr', 1));
  const mobile = flag('mobile');
  const progress = opt('progress');
  const name = opt('name', 'shot');
  const out = opt('out', path.join(outDir, `${name}.png`));
  const actions = [];
  for (const c of optAll('click')) actions.push({ click: c });
  for (const k of optAll('key')) actions.push({ key: k });
  for (const e of optAll('eval')) actions.push({ eval: e });
  if (opt('wheel')) actions.push({ wheel: Number(opt('wheel')) });
  if (opt('scrollTo')) actions.push({ scrollTo: Number(opt('scrollTo')) });
  jobs.push({
    name, url, viewport: vp, dpr, mobile,
    reducedMotion: flag('reduced-motion'),
    noWebGL: flag('no-webgl'),
    wait: Number(opt('wait', 900)),
    progressMode: opt('progress-mode', 'auto'),
    progress: progress !== undefined ? Number(progress) : undefined,
    file: abs(out), outDir, prefix: name,
    fullPage: flag('full-page'),
    actions, evals: [],
  });
  return { jobs, manifestExtra: { outDir, prefix: name } };
}

// ---------------------------------------------------------------------------
// Execute one job
// ---------------------------------------------------------------------------
async function runJob(browser, job) {
  const started = Date.now();
  const result = {
    name: job.name, url: job.url, viewport: job.viewport, dpr: job.dpr, mobile: !!job.mobile,
    requestedProgress: job.progress ?? null, shots: [], evals: [], probes: [], error: null,
  };
  let page;
  try {
    page = await browser.newPage({ viewport: job.viewport, dpr: job.dpr, mobile: job.mobile, noWebGL: job.noWebGL, reducedMotion: job.reducedMotion });
    if (job.mobileUA) await page.send('Emulation.setUserAgentOverride', { userAgent: job.mobileUA });
    await page.navigate(job.url, { settle: job.wait });
    if (job.progress !== undefined && job.progress !== null) {
      // If the URL already carries ?p=&still=1 (viaUrl) the page should be at p;
      // only drive it via the debug hook / scroll when it is not.
      let cur = null;
      try { cur = await page.evaluate(`(() => { const k = window.__kuzhou || {}; const d = document.documentElement.dataset; const p = (k.p ?? k.progress ?? (d.progress !== undefined ? Number(d.progress) : null)); return p; })()`); } catch {}
      if (cur == null) {
        // Page exposes no progress state (e.g. a module prototype driven purely by ?p=).
        // With viaUrl the URL already carries p; without it, try the hook/scroll anyway.
        if (job.viaUrl) result.progressApplied = { via: 'url (no state hook)', progress: Number(job.progress) };
        else { try { result.progressApplied = await page.setProgress(job.progress, { mode: job.progressMode }); } catch (e) { result.progressApplied = { via: 'none', error: e.message }; } }
      } else if (Math.abs(Number(cur) - Number(job.progress)) > 0.03) {
        const r = await page.setProgress(job.progress, { mode: job.progressMode });
        result.progressApplied = r;
      } else {
        result.progressApplied = { via: job.viaUrl ? 'url' : 'already-at-p', progress: Number(cur) };
      }
    }
    // default screenshot target
    const outDir = job.outDir || abs('qa/shots');
    let primaryDone = false;
    async function takeShot(file, { fullPage = false } = {}) {
      const target = path.isAbsolute(file) ? file : path.join(outDir, file);
      const r = await page.screenshot(target, { fullPage });
      const buf = fs.readFileSync(r.path);
      const dim = pngSize(buf);
      const rec = { path: path.relative(ROOT, r.path).replace(/\\/g, '/'), bytes: r.bytes, pixels: dim };
      result.shots.push(rec);
      return rec;
    }

    if (!job.actions || job.actions.length === 0) {
      await takeShot(job.file, { fullPage: job.fullPage });
      primaryDone = true;
    }
    let shotCounter = 0;
    for (const a of job.actions || []) {
      if (a.wait !== undefined) await sleep(Number(a.wait));
      else if (a.sleep !== undefined) await sleep(Number(a.sleep));
      else if (a.progress !== undefined) { const r = await page.setProgress(a.progress, { mode: a.mode || job.progressMode, settle: a.settle ?? 700 }); result.actions = result.actions || []; result.actions.push({ progress: a.progress, applied: r }); }
      else if (a.scrollTo !== undefined) await page.scrollTo(Number(a.scrollTo));
      else if (a.scrollBy !== undefined) await page.scrollBy(Number(a.scrollBy));
      else if (a.wheel !== undefined) { await page.wheel(Number(a.wheel), { x: a.x, y: a.y }); await sleep(a.settle ?? 450); }
      else if (a.click !== undefined) { await page.click(a.click, { force: !!a.force }); await sleep(a.settle ?? 250); }
      else if (a.clickAt !== undefined) { await page.clickAt(a.clickAt[0], a.clickAt[1]); await sleep(a.settle ?? 250); }
      else if (a.hover !== undefined) { await page.hover(a.hover); await sleep(a.settle ?? 250); }
      else if (a.mouse !== undefined) { await page.mouseMove(a.mouse[0], a.mouse[1]); await sleep(a.settle ?? 200); }
      else if (a.mouseSweep !== undefined) {
        const [x1, y1, x2, y2, steps = 12] = a.mouseSweep;
        for (let i = 0; i <= steps; i++) { await page.mouseMove(x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps); await sleep(a.stepDelay ?? 20); }
        await sleep(a.settle ?? 250);
      }
      else if (a.key !== undefined) { await page.key(a.key); await sleep(a.settle ?? 120); }
      else if (a.keys !== undefined) { await page.pressKeySequence(a.keys, a.delay ?? 70); await sleep(a.settle ?? 150); }
      else if (a.type !== undefined) { await page.type(a.type); await sleep(a.settle ?? 150); }
      else if (a.eval !== undefined) {
        try { const v = await page.evaluate(a.eval); result.evals.push({ expr: String(a.eval).slice(0, 120), value: v }); }
        catch (e) { result.evals.push({ expr: String(a.eval).slice(0, 120), error: e.message }); }
      }
      else if (a.shot !== undefined) {
        const base = a.shot === true ? `${job.prefix || job.name}-${++shotCounter}.png` : a.shot;
        await takeShot(base, { fullPage: !!a.fullPage });
        if (!primaryDone) primaryDone = true;
      }
      else if (a.reload !== undefined) { await page.reload({ settle: a.settle ?? job.wait }); }
      else if (a.resize !== undefined) {
        const vp = parseViewport(a.resize);
        await page.setViewport({ viewport: a.resize, dpr: a.dpr ?? job.dpr, mobile: a.mobile ?? job.mobile });
        await sleep(a.settle ?? 500);
      }
      else if (a.probe !== undefined) { result.probes.push(await page.probe()); }
      else if (a.down !== undefined) { await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x ?? 720, y: a.y ?? 450, button: 'left', buttons: 1, clickCount: 1 }); await sleep(a.settle ?? 300); }
      else if (a.up !== undefined) { await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: a.x ?? 720, y: a.y ?? 450, button: 'left', buttons: 0, clickCount: 1 }); await sleep(a.settle ?? 300); }
      else if (a.touch !== undefined) {
        // touch tap at [x,y]
        const [tx, ty] = a.touch;
        await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty, id: 1 }] });
        await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(a.settle ?? 250);
      }
      else if (a.waitFor !== undefined) {
        try { await page.waitFor(a.waitFor, { timeoutMs: a.timeoutMs ?? 8000 }); } catch (e) { result.evals.push({ waitFor: a.waitFor, error: e.message }); }
      }
      else if (a.screenshot !== undefined) {
        const base = a.screenshot === true ? `${job.prefix || job.name}.png` : a.screenshot;
        await takeShot(base, { fullPage: !!a.fullPage });
        primaryDone = true;
      }
      else throw new Error('unknown action: ' + JSON.stringify(a));
    }
    if (!primaryDone) await takeShot(job.file, { fullPage: job.fullPage });
    for (const e of job.evals || []) {
      if (typeof e === 'object' && e.expr) {
        try { result.evals.push({ expr: e.expr, value: await page.evaluate(e.expr) }); } catch (err) { result.evals.push({ expr: e.expr, error: err.message }); }
      } else {
        try { result.evals.push({ expr: String(e), value: await page.evaluate(e) }); } catch (err) { result.evals.push({ expr: String(e), error: err.message }); }
      }
    }
    result.state = await page.probe().catch((e) => ({ probeError: e.message }));
    result.errors = page.errors();
    result.network = page.networkSummary();
    result.console = page.console.slice(0, 80);
    result.logs = page.logEntries.slice(0, 40);
    result.dialogs = page.dialogs;
  } catch (e) {
    result.error = e.stack || String(e);
    // still try to capture whatever the page reported before failing
    try { result.state = await page.probe(); } catch {}
    try { result.errors = page.errors(); result.network = page.networkSummary(); } catch {}
  } finally {
    if (page) { try { await page.close(); } catch {} }
  }
  result.ms = Date.now() - started;
  return result;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  if (flag('ping')) {
    const b = await Browser.connect(PORT);
    console.log('CDP OK:', b.version.Browser, '|', b.version['User-Agent']);
    console.log('WebSocket:', b.version.webSocketDebuggerUrl);
    b.disconnect(); // never Browser.close() here: the browser is shared
    return;
  }
  const { jobs, manifestExtra } = buildJobs();
  if (LIST) { for (const j of jobs) console.log(`${j.name}\t${j.viewport}@${j.dpr}\t${j.url}\t${j.progress ?? '-'}\t${j.file}`); return; }

  const onlyRe = ONLY ? new RegExp(ONLY) : null;
  const selected = onlyRe ? jobs.filter((j) => onlyRe.test(j.name) || onlyRe.test(j.file)) : jobs;
  if (selected.length === 0) { console.error('No jobs selected'); process.exit(2); }

  const browser = await Browser.connect(PORT);
  const manifest = { startedAt: new Date().toISOString(), port: PORT, ...manifestExtra, jobs: [] };
  let failures = 0, shotCount = 0, errJobs = 0;
  for (const job of selected) {
    const r = await runJob(browser, job);
    manifest.jobs.push(r);
    shotCount += r.shots.length;
    const errs = r.errors ? (r.errors.pageErrors?.length || 0) + (r.errors.exceptions?.length || 0) + (r.errors.logErrors?.length || 0) : 0;
    if (r.error) { failures++; errJobs++; }
    if (errs > 0) errJobs++;
    const st = r.state || {};
    const pVal = st.kuzhou?.p ?? st.kuzhou?.progress ?? st.htmlAttrs?.['data-progress'] ?? st.progressScroll;
    const act = st.kuzhou?.act ?? st.kuzhou?.actName ?? st.htmlAttrs?.['data-act'] ?? '';
    log(`[shot] ${job.name.padEnd(22)} ${job.viewport}@${job.dpr} -> ${r.shots.map((s) => s.path).join(', ') || '(none)'}  p=${pVal ?? '?'} act=${act} errors=${errs}${r.error ? ' JOB_ERROR' : ''}  (${r.ms}ms)`);
    if (r.error) console.error('   job error:', String(r.error).split('\n').slice(0, 4).join('\n   '));
    if (errs > 0) {
      for (const e of (r.errors.pageErrors || []).slice(0, 4)) console.error('   pageError:', e.kind, '-', String(e.message).slice(0, 200));
      for (const e of (r.errors.logErrors || []).slice(0, 4)) console.error('   logError:', e.source, '-', String(e.text).slice(0, 200));
    }
    if (r.network?.external?.length) console.error('   EXTERNAL requests:', r.network.external.slice(0, 5).join(' '));
    if (r.network?.failed?.length) console.error('   failed requests:', JSON.stringify(r.network.failed.slice(0, 4)));
    if (job.evals?.length || r.evals?.length) for (const e of r.evals) log('   eval:', e.expr, '=>', JSON.stringify(e.value ?? e.error).slice(0, 240));
  }
  manifest.finishedAt = new Date().toISOString();
  manifest.summary = { jobs: selected.length, shots: shotCount, jobsWithErrors: errJobs, jobFailures: failures };
  const manifestFile = opt('manifest', path.join(ROOT, 'qa', 'logs', `shots-${ts()}.json`));
  fs.mkdirSync(path.dirname(abs(manifestFile)), { recursive: true });
  fs.writeFileSync(abs(manifestFile), JSON.stringify(manifest, null, 1));
  console.log(`[shot] done: ${selected.length} jobs, ${shotCount} shots, ${errJobs} jobs with errors. manifest: ${path.relative(ROOT, abs(manifestFile))}`);
  try { browser.disconnect(); } catch {}
  if (STRICT && (failures || errJobs)) process.exit(1);
}
main().catch((e) => { console.error('[shot] FATAL:', e.stack || e.message); process.exit(1); });
