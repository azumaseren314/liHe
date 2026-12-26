// Full verification for the KuzhouAudio soundscape using the shared headless Chrome (CDP).
// - OfflineAudioContext renders per act (+ scroll sweep, fade-in, 44.1k check) -> WAVs in verify/wav/
// - Real-click lifecycle tests: enable/disable, pause/resume, visibility hide/show, scene pin,
//   volume, reset, high-frequency setProgress, rapid toggles, destroy/rebuild
// - Unsupported-browser fallback (AudioContext removed) in a second tab
// - Screenshots (desktop off/on, mobile) and full report.json
// Usage: node verify.mjs [--port 9222] [--out ../verify] [--url file:///...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openPage, clickSelector, sleep } from './cdp.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function arg(name, def) { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; }
const port = Number(arg('port', 9222));
const outDir = path.resolve(arg('out', path.join(__dirname, '..', 'verify')));
const wavDir = path.join(outDir, 'wav');
fs.mkdirSync(wavDir, { recursive: true });
const pageUrl = arg('url', pathToFileURL(path.join(__dirname, '..', 'index.html')).href);
const inpage = fs.readFileSync(path.join(__dirname, 'inpage-verify.js'), 'utf8');

const report = {
  startedAt: new Date().toISOString(),
  tool: 'prototype/audio/tools/verify.mjs',
  node: process.version,
  chrome: null,
  url: pageUrl,
  offline: [],
  lifecycle: [],
  unsupported: null,
  screenshots: [],
  consoleErrors: [],
  pageErrors: [],
  issues: []
};
const T0 = Date.now();

async function getChromeVersion() {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/json/version`);
    const j = await r.json();
    return j.Browser || null;
  } catch (e) { return null; }
}

function issue(msg) { report.issues.push(msg); console.log('  !! ISSUE: ' + msg); }

// Poll a JS predicate inside the page until it is truthy (robust against shared-Chrome CPU contention).
async function waitFor(page, predicateJs, timeoutMs = 5000, intervalMs = 100) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    let ok = false;
    try {
      ok = await page.evaluate(`(function(){ try { return !!(${predicateJs}); } catch (e) { return false; } })()`);
    } catch (e) { ok = false; }
    if (ok) return true;
    await sleep(intervalMs);
  }
  return false;
}
const PRED_ENABLE_DONE = `(function(){ var s = KuzhouAudio.getState(), r = KuzhouAudio.__test.runtime(); return s.enabled && s.audible && s.contextState === 'running' && r.masterGain >= r.targetGain * 0.97; })()`;
const PRED_SUSPENDED = `KuzhouAudio.getState().contextState === 'suspended'`;
const PRED_RESUMED = PRED_ENABLE_DONE;

const OFFLINE = [
  { name: '01_prologue', seconds: 6, progress: 0.035, sr: 48000, seed: 101, wav: true },
  { name: '02_act1', seconds: 8, progress: 0.16, sr: 48000, seed: 102, wav: true },
  { name: '03_act2', seconds: 8, progress: 0.36, sr: 48000, seed: 103, wav: true },
  { name: '04_act3_early', seconds: 6, progress: 0.56, sr: 48000, seed: 104, wav: true },
  { name: '05_act3_climax', seconds: 10, progress: 0.70, sr: 48000, seed: 105, wav: true },
  { name: '06_act3_to_act4', seconds: 12, from: 0.72, to: 0.86, sr: 48000, seed: 106, wav: true },
  { name: '07_act4', seconds: 10, progress: 0.86, sr: 48000, seed: 107, wav: true },
  { name: '08_act4_fade', seconds: 10, from: 0.87, to: 0.955, sr: 48000, seed: 108, wav: true },
  { name: '09_epilogue', seconds: 8, from: 0.96, to: 1.0, rampSeconds: 3.5, sr: 48000, seed: 109, wav: true },
  { name: '10_scroll_sweep', seconds: 20, from: 0.0, to: 1.0, sr: 44100, seed: 110, wav: true },
  { name: '11_fadein', seconds: 6, progress: 0.16, fadeIn: 2.0, sr: 48000, seed: 111, wav: true },
  { name: '12_act2_44k_check', seconds: 5, progress: 0.36, sr: 44100, seed: 112, wav: false },
  // 突跳测试：模拟滚动跳幕 / 重历（p 瞬间从 0.10 跳到 0.75；以及 0.92 → 0）
  { name: '13_progress_jump', seconds: 8, stepAt: 4.0, before: 0.10, after: 0.75, sr: 48000, seed: 113, wav: true },
  { name: '14_replay_jump', seconds: 8, stepAt: 4.0, before: 0.92, after: 0.0, sr: 48000, seed: 114, wav: true },
  // 确定性单次事件：在近乎无声的序（p=0.035）中单独触发，便于量出 sear / ash / ember 的真实电平；
  // 4.03s 的第二次 sear（与 4.0s 仅隔 0.03s，应被防抖合并）与 7.0s 的未知名字按设计被忽略。
  { name: '15_cues', seconds: 9, progress: 0.035, sr: 48000, seed: 115, wav: true,
    cues: [ { t: 1.0, name: 'sear' }, { t: 2.0, name: 'ash' }, { t: 3.0, name: 'ember' }, { t: 4.0, name: 'sear' }, { t: 4.03, name: 'sear' }, { t: 5.0, name: 'ash' }, { t: 6.0, name: 'ember' }, { t: 7.0, name: 'bogus' } ] }
];

const SNAP_HELPER = `window.__snap = function(){
  var A = window.KuzhouAudio, rt = null;
  try { rt = A.__test.runtime(); } catch (e) {}
  var q = function(sel){ return document.querySelector(sel); };
  var cell = q('.scene-labels .cell.is-current');
  return {
    state: A.getState(),
    rt: rt,
    ui: {
      soundLabel: q('#sound-toggle') ? q('#sound-toggle').textContent : null,
      soundPressed: q('#sound-toggle') ? q('#sound-toggle').getAttribute('aria-pressed') : null,
      pauseLabel: q('#pause-toggle') ? q('#pause-toggle').textContent : null,
      pausePressed: q('#pause-toggle') ? q('#pause-toggle').getAttribute('aria-pressed') : null,
      status: q('#status-text') ? q('#status-text').textContent : null,
      progress: q('#progress') ? q('#progress').value : null,
      progressReadout: q('#progress-readout') ? q('#progress-readout').textContent : null,
      volume: q('#volume') ? q('#volume').value : null,
      sceneSelect: q('#scene-select') ? q('#scene-select').value : null,
      currentCell: cell ? cell.textContent.trim() : null,
      pulseClass: q('#pulse') ? q('#pulse').className : null,
      docHidden: !!document.hidden,
      vis: document.visibilityState
    }
  };
};`;

async function snap(page, label, extra) {
  const s = await page.evaluate(`window.__snap()`);
  const entry = Object.assign({ label, atMs: Date.now() - T0 }, s);
  if (extra) Object.assign(entry, extra);
  report.lifecycle.push(entry);
  const st = s.state, rt = s.rt || {};
  console.log(`  [${label}] enabled=${st.enabled} paused=${st.paused} audible=${st.audible} ctx=${st.contextState} hidden=${st.hidden} scene=${st.scene}${st.sceneOverride ? '*' : ''} p=${st.progress} master=${rt.masterGain != null ? rt.masterGain.toFixed(4) : 'n/a'} target=${rt.targetGain != null ? rt.targetGain.toFixed(4) : 'n/a'} ui="${s.ui.status}"`);
  return entry;
}

// Evaluate with a timeout + one retry; the shared Chrome is used by other agents too, and a tab that
// gets backgrounded by another automation can stall OfflineAudioContext suspend() callbacks.
async function evalWithRetry(page, expression, label) {
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await page.send('Page.bringToFront').catch(() => {});
      return await page.evaluate(expression, { awaitPromise: true, timeoutMs: 90000 });
    } catch (e) {
      lastErr = e;
      console.log(`  (retry ${attempt} for ${label}: ${String(e.message).slice(0, 160)})`);
      await sleep(900);
    }
  }
  throw lastErr;
}

function retirePage(page) {
  if (!page) return;
  try { report.consoleErrors.push(...page.consoleErrors); } catch (e) {}
  try { report.pageErrors.push(...page.pageErrors); } catch (e) {}
}
async function closePage(page) {
  if (!page) return;
  retirePage(page);
  try { await page.close(); } catch (e) {}
}

// 每个标签页只跑少量离线渲染就换新页：OfflineAudioContext 与缓冲的释放依赖 GC，
// 共享 Chrome 内存紧张时旧标签可能被回收；换页 + 重试让验证更稳。
async function newAudioPage() {
  const p = await openPage(pageUrl, { port });
  try { await p.evaluate(inpage); await p.evaluate(SNAP_HELPER); } catch (e) {}
  return p;
}

async function renderOneConfig(page, cfg) {
  await page.send('Page.bringToFront').catch(() => {});
  const r = await page.evaluate(`window.__verify.renderAndStore(${JSON.stringify(cfg)})`, { awaitPromise: true, timeoutMs: 90000 });
  let wavBytes = 0;
  if (cfg.wav) {
    const CHUNK = 500000;
    let b64 = '';
    for (let off = 0; off < r.b64Length; off += CHUNK) {
      const piece = await page.evaluate(`window.__verify.getChunk(${JSON.stringify(cfg.name)}, ${off}, ${CHUNK})`);
      if (piece == null) throw new Error('missing WAV chunk');
      b64 += piece;
    }
    const buf = Buffer.from(b64, 'base64');
    fs.writeFileSync(path.join(wavDir, cfg.name + '.wav'), buf);
    wavBytes = buf.length;
    await page.evaluate(`window.__verify.drop(${JSON.stringify(cfg.name)})`);
  }
  return { r, wavBytes };
}

async function renderOfflineAll(state) {
  console.log('\n== OfflineAudioContext renders ==');
  let page = state.page;
  let sinceOpen = 0;
  const BATCH = 4;
  for (const cfg of OFFLINE) {
    if (sinceOpen >= BATCH) {
      await closePage(page);
      page = await newAudioPage();
      state.page = page;
      sinceOpen = 0;
      await sleep(300);
    }
    let done = false, lastErr = null;
    for (let attempt = 1; attempt <= 3 && !done; attempt++) {
      try {
        const { r, wavBytes } = await renderOneConfig(page, cfg);
        const m = r.jsMetrics;
        const entry = {
          name: r.name, sr: r.sr, seconds: r.seconds, renderMs: r.renderMs, wavBytes,
          errors: r.errors, stats: r.stats, cal: r.cal, jsMetrics: m,
          cfg: { progress: cfg.progress, from: cfg.from, to: cfg.to, fadeIn: cfg.fadeIn || 0, stepAt: cfg.stepAt, before: cfg.before, after: cfg.after, seed: cfg.seed, cues: cfg.cues || null }
        };
        report.offline.push(entry);
        console.log(`  ${r.name.padEnd(20)} ${r.seconds}s @${r.sr}  peak ${m.peakDb.toFixed(2)} dBFS  rms ${m.rmsDb.toFixed(2)} dBFS  clipped=${m.clipped}  maxΔ=${m.maxDelta.toFixed(4)}  render=${r.renderMs}ms  voices=${r.stats.voicesCreated} (peak ${r.stats.voicePeak})  wav=${wavBytes}B  errors=${JSON.stringify(r.errors)}`);
        if (r.errors && r.errors.length) issue(`${cfg.name}: render errors ${JSON.stringify(r.errors)}`);
        if (m.nans > 0) issue(`${cfg.name}: NaN samples ${m.nans}`);
        if (m.clipped > 0) issue(`${cfg.name}: clipped samples ${m.clipped}`);
        done = true;
        sinceOpen++;
      } catch (e) {
        lastErr = e;
        console.log(`  (render ${cfg.name} attempt ${attempt} failed: ${String(e.message).slice(0, 150)}; opening a fresh tab)`);
        await closePage(page);
        try { page = await newAudioPage(); state.page = page; } catch (e2) { console.log('  (reopen tab failed: ' + String(e2.message).slice(0, 120) + ')'); }
        sinceOpen = 0;
        await sleep(700);
      }
    }
    if (!done) {
      issue(`offline render ${cfg.name} failed after retries: ${lastErr && lastErr.message}`);
      report.offline.push({ name: cfg.name, error: String(lastErr && lastErr.message) });
    }
  }
  state.page = page;
}

async function lifecycleTests(page) {
  console.log('\n== Live lifecycle tests (real clicks where possible) ==');
  // fresh tab → reset derived fields so a retried attempt leaves no stale entries
  report.lifecycle = [];
  report.screenshots = [];
  for (const k of ['liveStats', 'sceneChecks', 'volumeChecks', 'highFrequencyProgress', 'rapidToggle', 'destroyRebuild', 'resetCheck', 'cueChecks', 'cueWhileSilent', 'cal']) delete report[k];
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(250);
  await page.evaluate(SNAP_HELPER);
  await page.evaluate(`window.__visSim = function(hidden){
    if (hidden) {
      Object.defineProperty(document, 'hidden', { configurable: true, get: function(){ return true; } });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: function(){ return 'hidden'; } });
    } else {
      try { delete document.hidden; } catch (e) {}
      try { delete document.visibilityState; } catch (e) {}
    }
    document.dispatchEvent(new Event('visibilitychange'));
  };`);

  // --- initial (default muted) ---
  const initial = await snap(page, 'initial');
  if (initial.state.enabled !== false) issue('initial enabled should be false');
  if (initial.state.contextState !== 'none') issue('initial contextState should be none (no AudioContext before gesture)');
  if (initial.rt && initial.rt.contextsCreated !== 0) issue('no AudioContext should be constructed before first enable');
  const preCue = await page.evaluate(`KuzhouAudio.cue('sear')`);
  report.cueWhileSilent = preCue;
  if (preCue !== false) issue('cue() before enabling should return false');

  // --- pre-enable progress movement (slider) ---
  await page.evaluate(`window.__audioPage.setProgress(0.70)`);
  await sleep(250);
  const offAt70 = await snap(page, 'off @ p=0.70');
  if (offAt70.state.enabled !== false) issue('should stay disabled while moving progress');
  if (offAt70.state.scene !== 'act3') issue('scene should derive as act3 at p=0.70');
  report.screenshots.push({ name: 'desktop_off_p070.png', bytes: await page.screenshot(path.join(outDir, 'desktop_off_p070.png')) });

  // --- enable via REAL mouse click ---
  const tClick = Date.now();
  await clickSelector(page, '#sound-toggle', { delayMs: 130 });
  const en1 = await snap(page, 'enable +0.13s + eval');
  const el1 = Date.now() - tClick;
  if (en1.state.enabled !== true) issue('enable click did not set enabled');
  if (en1.state.contextState !== 'running') issue('AudioContext should be running after gesture click, got ' + en1.state.contextState);
  // 仅在观测本身足够及时时断言淡入中间态（共享 Chrome 高负载时快照可能被推迟）
  if (el1 < 900 && !(en1.rt && en1.rt.masterGain > 0 && en1.rt.masterGain < en1.rt.targetGain * 0.6)) issue('fade-in should be partial at ~+0.13s, master=' + (en1.rt && en1.rt.masterGain) + ' elapsed=' + el1 + 'ms');
  await sleep(750);
  const en2 = await snap(page, 'enable +0.88s + eval');
  const el2 = Date.now() - tClick;
  if (el2 < 1700 && !(en2.rt && en2.rt.masterGain < en2.rt.targetGain * 0.9)) issue('fade-in should still be ramping at ~+0.9s, master=' + (en2.rt && en2.rt.masterGain) + ' elapsed=' + el2 + 'ms');
  const enableSettled = await waitFor(page, PRED_ENABLE_DONE, 5000);
  const en3 = await snap(page, 'enable settled');
  if (!enableSettled) issue('master gain should reach target after 2s fade-in, master=' + (en3.rt && en3.rt.masterGain));
  await sleep(700);
  report.screenshots.push({ name: 'desktop_on_p070.png', bytes: await page.screenshot(path.join(outDir, 'desktop_on_p070.png')) });
  await snap(page, 'screenshot-on');

  // --- progress & scene movement while on ---
  await page.evaluate(`window.__audioPage.setProgress(0.36)`);
  await sleep(700);
  await snap(page, 'on @ p=0.36');
  await page.evaluate(`window.__audioPage.setProgress(0.70)`);
  await sleep(1400);
  await snap(page, 'on @ p=0.70 (+1.4s)');
  const liveBefore = await page.evaluate(`KuzhouAudio.__test.liveStats()`);
  await sleep(2800);
  const liveAfter = await page.evaluate(`KuzhouAudio.__test.liveStats()`);
  console.log('  live stats @ act3 climax:', JSON.stringify(liveAfter));
  Object.assign(report, { liveStats: { before: liveBefore, after: liveAfter } });
  if (liveAfter && liveAfter.persistent > 40) issue('persistent node count > 40: ' + liveAfter.persistent);

  // --- deterministic cues: sear / ash / ember + debounce + unknown name ---
  await page.evaluate(`window.__audioPage.setProgress(0.66)`);
  await sleep(550);
  const cueRes = await page.evaluate(`(async function(){
    var A = KuzhouAudio, s0 = A.__test.liveStats();
    var returns = { sear: A.cue('sear'), ash: A.cue('ash'), ember: A.cue('ember'), searTooSoon: A.cue('sear'), unknown: A.cue('does-not-exist') };
    await new Promise(function(r){ setTimeout(r, 900); });
    var s1 = A.__test.liveStats();
    return { returns: returns, before: s0, after: s1, newVoices: s1.voicesCreated - s0.voicesCreated, state: A.getState() };
  })()`);
  report.cueChecks = cueRes;
  console.log('  cue checks:', JSON.stringify({ returns: cueRes.returns, newVoices: cueRes.newVoices, ctx: cueRes.state.contextState }));
  if (!(cueRes.returns.sear === true && cueRes.returns.ash === true && cueRes.returns.ember === true)) issue('cue(sear/ash/ember) should return true while audible: ' + JSON.stringify(cueRes.returns));
  if (cueRes.returns.searTooSoon !== false) issue('cue debounce should reject sear fired twice in a row');
  if (cueRes.returns.unknown !== false) issue('unknown cue should return false');
  if (!(cueRes.newVoices >= 10)) issue('cues should create transient voices, got newVoices=' + cueRes.newVoices);

  // --- scene pin / opts.scene / invalid scene ---
  const sceneRes = await page.evaluate(`(async function(){
    var A = KuzhouAudio, out = {};
    A.setScene('act4'); out.setAct4 = A.getState();
    A.setScene('act3'); out.setAct33 = A.getState();
    A.setScene('auto'); out.auto = A.getState();
    A.setScene('2'); out.numeric = A.getState();
    A.setScene('auto');
    A.setProgress(0.5, { scene: 'act3' }); out.optsScene = A.getState();
    out.invalidReturn = A.setScene('not-a-scene');
    out.afterInvalid = A.getState();
    A.setScene('auto'); out.auto2 = A.getState();
    out.invalidFromAutoReturn = A.setScene('not-a-scene');
    out.afterInvalidAuto = A.getState();
    return out;
  })()`);
  report.sceneChecks = sceneRes;
  console.log('  scene checks:', JSON.stringify({ setAct4: [sceneRes.setAct4.scene, sceneRes.setAct4.sceneOverride, sceneRes.setAct4.effectiveProgress], auto: [sceneRes.auto.scene, sceneRes.auto.sceneOverride], numeric: [sceneRes.numeric.scene, sceneRes.numeric.sceneOverride], optsScene: [sceneRes.optsScene.scene, sceneRes.optsScene.sceneOverride], invalidReturn: sceneRes.invalidReturn, afterInvalid: [sceneRes.afterInvalid.scene, sceneRes.afterInvalid.sceneOverride], auto2: [sceneRes.auto2.scene, sceneRes.auto2.sceneOverride], invalidFromAuto: [sceneRes.invalidFromAutoReturn, sceneRes.afterInvalidAuto.scene, sceneRes.afterInvalidAuto.sceneOverride] }));
  if (!(sceneRes.setAct4.scene === 'act4' && sceneRes.setAct4.sceneOverride === 'act4')) issue('setScene(act4) failed');
  if (!(sceneRes.auto.scene === 'act3' && sceneRes.auto.sceneOverride === null)) issue('setScene(auto) failed');
  if (!(sceneRes.numeric.scene === 'act2')) issue('setScene("2") failed');
  if (!(sceneRes.optsScene.scene === 'act3' && sceneRes.optsScene.sceneOverride === 'act3')) issue('setProgress opts.scene failed');
  if (!(sceneRes.invalidReturn === 'act3' && sceneRes.afterInvalid.sceneOverride === 'act3')) issue('invalid setScene should be ignored (override stays act3)');
  if (!(sceneRes.invalidFromAutoReturn === 'act3' && sceneRes.afterInvalidAuto.sceneOverride === null)) issue('invalid setScene from auto should leave auto state');

  // --- volume ---
  const volRes = await page.evaluate(`(async function(){
    var A = KuzhouAudio, out = {};
    A.setVolume(0.5); await new Promise(function(r){ setTimeout(r, 500); });
    out.half = { state: A.getState(), rt: A.__test.runtime() };
    A.setVolume(1); await new Promise(function(r){ setTimeout(r, 500); });
    out.full = { state: A.getState(), rt: A.__test.runtime() };
    return out;
  })()`);
  report.volumeChecks = volRes;
  const cal = await page.evaluate(`KuzhouAudio.__test.cal`);
  report.cal = cal;
  console.log('  volume: half target=', volRes.half.rt.targetGain, 'master=', volRes.half.rt.masterGain, '; full target=', volRes.full.rt.targetGain, 'master=', volRes.full.rt.masterGain, '; cal=', cal);
  if (Math.abs(volRes.half.rt.targetGain - 0.5 * cal) > 0.002) issue('setVolume(0.5) target gain wrong: ' + volRes.half.rt.targetGain + ' expected ' + (0.5 * cal));
  if (Math.abs(volRes.full.rt.targetGain - cal) > 0.002) issue('setVolume(1) target gain wrong: ' + volRes.full.rt.targetGain);

  // --- pause / resume via real clicks ---
  await clickSelector(page, '#pause-toggle', { delayMs: 140 });
  const pa1 = await snap(page, 'pause +0.14s');
  if (!pa1.state.paused) issue('pause click did not set paused');
  const pauseSettled = await waitFor(page, PRED_SUSPENDED, 5000);
  await sleep(80);
  const pa2 = await snap(page, 'pause settled');
  if (!pauseSettled) issue('context should be suspended after pause fade, got ' + pa2.state.contextState);
  if (!(pa2.rt && pa2.rt.masterGain < 0.001)) issue('master gain should be ~0 after pause fade, got ' + (pa2.rt && pa2.rt.masterGain));
  await clickSelector(page, '#pause-toggle', { delayMs: 150 });
  const re1 = await snap(page, 'resume +0.15s');
  if (re1.state.paused) issue('resume click did not clear paused');
  const resumeSettled = await waitFor(page, PRED_RESUMED, 6000);
  await sleep(80);
  const re2 = await snap(page, 'resume settled');
  if (!(re2.state.contextState === 'running' && re2.state.audible)) issue('context should be running after resume, got ' + re2.state.contextState);
  if (!resumeSettled || !(re2.rt && Math.abs(re2.rt.masterGain - re2.rt.targetGain) < re2.rt.targetGain * 0.06)) issue('master gain should return to target after resume, got ' + (re2.rt && re2.rt.masterGain));

  // --- visibility hidden / visible (simulated; real document.hidden is overridden) ---
  const visBefore = await page.evaluate(`({ hidden: !!document.hidden, vis: document.visibilityState })`);
  console.log('  real visibility before sim:', JSON.stringify(visBefore));
  if (visBefore.hidden) issue('page was already hidden before visibility simulation (tab backgrounded by another script?)');
  await page.evaluate(`window.__visSim(true)`);
  await sleep(160);
  const hi1 = await snap(page, 'hidden +0.16s');
  if (!hi1.state.hidden) issue('hidden state not registered');
  const hideSettled = await waitFor(page, PRED_SUSPENDED, 5000);
  await sleep(80);
  const hi2 = await snap(page, 'hidden settled');
  if (!hideSettled) issue('context should be suspended when hidden, got ' + hi2.state.contextState);
  await page.evaluate(`window.__visSim(false)`);
  const showSettled = await waitFor(page, `(function(){ var s = KuzhouAudio.getState(), r = KuzhouAudio.__test.runtime(); return !s.hidden && s.audible && s.contextState === 'running' && r.masterGain >= r.targetGain * 0.94; })()`, 6000);
  await sleep(80);
  const hi3 = await snap(page, 'visible settled');
  if (hi3.state.hidden) issue('hidden should clear when visible');
  if (hi3.state.contextState !== 'running') issue('context should resume when visible, got ' + hi3.state.contextState);
  if (!showSettled || !(hi3.rt && Math.abs(hi3.rt.masterGain - hi3.rt.targetGain) < hi3.rt.targetGain * 0.06)) issue('master gain should return to target after visible, got ' + (hi3.rt && hi3.rt.masterGain));

  // --- reset (重历): smooth rewind to prologue, no cross-act ghost events ---
  await page.evaluate(`window.__audioPage.setProgress(0.90)`);
  await sleep(350);
  const preResetStats = await page.evaluate(`KuzhouAudio.__test.liveStats()`);
  await page.evaluate(`KuzhouAudio.reset()`);
  await sleep(1400);
  const rs = await snap(page, 'reset from p=0.90 (+1.4s)');
  const postResetStats = await page.evaluate(`KuzhouAudio.__test.liveStats()`);
  report.resetCheck = { preResetStats, postResetStats, newVoicesDuringRewind: postResetStats.voicesCreated - preResetStats.voicesCreated };
  console.log('  reset check:', JSON.stringify(report.resetCheck));
  if (!(rs.state.progress === 0 && rs.state.scene === 'prologue' && rs.state.sceneOverride === null)) issue('reset did not return to prologue: ' + JSON.stringify([rs.state.progress, rs.state.scene, rs.state.sceneOverride]));
  if (!rs.state.enabled || rs.state.contextState !== 'running') issue('reset should keep sound enabled & running');
  if (!(rs.rt && Math.abs(rs.rt.masterGain - rs.rt.targetGain) < 0.02)) issue('reset should not dip/alter master gain, got ' + (rs.rt && rs.rt.masterGain));
  if (report.resetCheck.newVoicesDuringRewind > 6) issue('reset spawned cross-act ghost voices: ' + report.resetCheck.newVoicesDuringRewind);

  // --- high-frequency setProgress (scroll simulation) ---
  const hf = await page.evaluate(`(async function(){
    var A = KuzhouAudio, errs = [], n = 90;
    for (var i = 0; i < n; i++) {
      try { A.setProgress(0.10 + 0.75 * (i / (n - 1))); } catch (e) { errs.push(String(e)); }
      await new Promise(function(r){ setTimeout(r, 12); });
    }
    await new Promise(function(r){ setTimeout(r, 450); });
    return { errs: errs, state: A.getState(), rt: A.__test.runtime() };
  })()`);
  report.highFrequencyProgress = hf;
  console.log('  high-freq progress: errs=', JSON.stringify(hf.errs), 'final p=', hf.state.progress, 'scene=', hf.state.scene, 'ctx=', hf.state.contextState);
  if (hf.errs.length) issue('setProgress threw during high-frequency calls');
  if (hf.state.contextState !== 'running') issue('context not running after high-frequency progress');
  if (Math.abs(hf.state.progress - 0.85) > 1e-6) issue('final progress mismatch after high-frequency calls: ' + hf.state.progress);

  // --- rapid toggles ---
  const stress = await page.evaluate(`(async function(){
    var A = KuzhouAudio, out = [];
    function st(tag){ out.push({ tag: tag, state: A.getState(), rt: A.__test.runtime() }); }
    A.setEnabled(false); A.setEnabled(true);
    await new Promise(function(r){ setTimeout(r, 1600); }); st('sync off->on +1.6s');
    A.setEnabled(false); A.setEnabled(true); A.setEnabled(false);
    await new Promise(function(r){ setTimeout(r, 1600); }); st('sync on->off->on->off +1.6s');
    A.setEnabled(true);
    await new Promise(function(r){ setTimeout(r, 1500); }); st('re-enable +1.5s');
    var r1 = A.toggle(); var r2 = A.toggle();
    var vals = await Promise.all([r1, r2]);
    await new Promise(function(r){ setTimeout(r, 1400); }); st('toggle x2 resolved=' + JSON.stringify(vals) + ' +1.4s');
    var r3 = await A.toggle(); var r4 = await A.toggle();
    await new Promise(function(r){ setTimeout(r, 1300); }); st('await toggle->' + r3 + ', toggle->' + r4 + ' +1.3s');
    return out;
  })()`);
  report.rapidToggle = stress;
  for (const s of stress) console.log(`  [${s.tag}] enabled=${s.state.enabled} ctx=${s.state.contextState} audible=${s.state.audible} master=${s.rt.masterGain != null ? s.rt.masterGain.toFixed(3) : 'n/a'} target=${s.rt.targetGain}`);
  const lastStress = stress[stress.length - 1];
  if (!(lastStress.state.enabled === true && lastStress.state.contextState === 'running')) issue('rapid toggle stress ended in wrong state: ' + JSON.stringify([lastStress.state.enabled, lastStress.state.contextState]));
  if (!(lastStress.rt && Math.abs(lastStress.rt.masterGain - lastStress.rt.targetGain) < lastStress.rt.targetGain * 0.06)) issue('rapid toggle stress: master gain not at target: ' + (lastStress.rt && lastStress.rt.masterGain));
  const midStress = stress[1];
  if (!(midStress.state.enabled === false && midStress.state.contextState === 'suspended')) issue('rapid toggle off->on->off should end disabled+suspended, got ' + JSON.stringify([midStress.state.enabled, midStress.state.contextState]));

  // --- mobile screenshot while on ---
  await page.evaluate(`window.__audioPage.setProgress(0.85)`);
  await sleep(500);
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(500);
  report.screenshots.push({ name: 'mobile_on_p085.png', bytes: await page.screenshot(path.join(outDir, 'mobile_on_p085.png')) });
  await page.send('Emulation.clearDeviceMetricsOverride');
  await sleep(400);

  // --- destroy / rebuild ---
  const destroyRes = await page.evaluate(`(async function(){
    var A = KuzhouAudio, out = {};
    A.setEnabled(true);
    await new Promise(function(r){ setTimeout(r, 700); });
    out.before = { state: A.getState(), rt: A.__test.runtime() };
    var t0 = performance.now();
    var resolved = await A.destroy();
    out.destroyMs = Math.round(performance.now() - t0);
    out.resolved = resolved;
    out.afterDestroy = { state: A.getState(), rt: A.__test.runtime() };
    out.initAgain = await A.init();
    out.toggleAgain = await A.toggle();
    await new Promise(function(r){ setTimeout(r, 1500); });
    out.rebuilt = { state: A.getState(), rt: A.__test.runtime() };
    A.toggle();
    await new Promise(function(r){ setTimeout(r, 1500); });
    out.disabledAfter = { state: A.getState(), rt: A.__test.runtime() };
    return out;
  })()`);
  report.destroyRebuild = destroyRes;
  console.log('  destroy: resolved=', destroyRes.resolved, 'ms=', destroyRes.destroyMs, 'after:', JSON.stringify({ enabled: destroyRes.afterDestroy.state.enabled, init: destroyRes.afterDestroy.state.initialized, ctx: destroyRes.afterDestroy.state.contextState, created: destroyRes.afterDestroy.rt.contextsCreated, closed: destroyRes.afterDestroy.rt.contextsClosed }));
  console.log('  rebuild: init=', destroyRes.initAgain, 'toggle=', destroyRes.toggleAgain, 'rebuilt:', JSON.stringify({ enabled: destroyRes.rebuilt.state.enabled, ctx: destroyRes.rebuilt.state.contextState, created: destroyRes.rebuilt.rt.contextsCreated, closed: destroyRes.rebuilt.rt.contextsClosed }), 'disabledAfter ctx=', destroyRes.disabledAfter.state.contextState);
  if (!(destroyRes.afterDestroy.state.enabled === false && destroyRes.afterDestroy.state.initialized === false && destroyRes.afterDestroy.state.contextState === 'none')) issue('destroy did not fully reset state');
  if (!(destroyRes.afterDestroy.rt.contextsClosed === destroyRes.afterDestroy.rt.contextsCreated)) issue('destroy should close every created AudioContext');
  if (!(destroyRes.rebuilt.state.enabled === true && destroyRes.rebuilt.state.contextState === 'running')) issue('rebuild after destroy failed');
  if (!(destroyRes.disabledAfter.state.enabled === false && destroyRes.disabledAfter.state.contextState === 'suspended')) issue('disable after rebuild should suspend context, got ' + destroyRes.disabledAfter.state.contextState);

  await page.evaluate(SNAP_HELPER);
  await snap(page, 'final');
}

async function unsupportedTest() {
  console.log('\n== Unsupported environment (AudioContext removed) ==');
  const page = await openPage(null, { port });
  try {
    await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source: "try { Object.defineProperty(window, 'AudioContext', { value: undefined, configurable: true }); Object.defineProperty(window, 'webkitAudioContext', { value: undefined, configurable: true }); } catch (e) {}"
    });
    await page.navigate(pageUrl);
    await sleep(500);
    const info = await page.evaluate(`(async function(){
      var A = window.KuzhouAudio;
      if (!A) return { error: 'no KuzhouAudio' };
      var initRes = await A.init();
      var toggleRes = await A.toggle();
      var setRes = await A.setEnabled(true);
      A.setProgress(0.6);
      var q = function(s){ return document.querySelector(s); };
      return {
        initRes: initRes, toggleRes: toggleRes, setRes: setRes,
        state: A.getState(),
        soundDisabled: q('#sound-toggle') ? q('#sound-toggle').disabled : null,
        soundLabel: q('#sound-toggle') ? q('#sound-toggle').textContent : null,
        status: q('#status-text') ? q('#status-text').textContent : null,
        bodyClass: document.body.className,
        ctx: A.__test.runtime().contextState
      };
    })()`);
    report.unsupported = info;
    console.log('  unsupported:', JSON.stringify(info));
    if (info.initRes !== false || info.toggleRes !== false || info.setRes !== false) issue('unsupported environment should resolve false');
    if (info.state.supported !== false || info.state.enabled !== false) issue('unsupported state wrong');
    if (info.soundDisabled !== true) issue('sound button should be disabled when unsupported');
    if (!/不支持/.test(info.status || '')) issue('unsupported status message missing');
  } catch (e) {
    issue('unsupported test failed: ' + e.message);
  } finally {
    report.consoleErrors.push(...page.consoleErrors.map((t) => '[unsupported] ' + t));
    report.pageErrors.push(...page.pageErrors.map((t) => '[unsupported] ' + t));
    await page.close();
  }
}

// ============================== main ==============================
const state = { page: null };
try {
  report.chrome = await getChromeVersion();
  console.log(`Chrome: ${report.chrome}  CDP :${port}  URL: ${pageUrl}`);
  state.page = await newAudioPage();
  await renderOfflineAll(state);
  await closePage(state.page);
  state.page = null;

  // 实时生命周期在全新标签页里跑；若共享 Chrome 的标签被其它自动化关闭则自动重试一次
  let lifecycleOk = false, lastLifecycleErr = null;
  for (let attempt = 1; attempt <= 2 && !lifecycleOk; attempt++) {
    const p = await newAudioPage();
    try {
      await lifecycleTests(p);
      lifecycleOk = true;
    } catch (e) {
      lastLifecycleErr = e;
      console.log(`  (lifecycle attempt ${attempt} aborted: ${String(e.message).slice(0, 160)})`);
    } finally {
      await closePage(p);
    }
  }
  if (!lifecycleOk) issue('lifecycle tests failed: ' + (lastLifecycleErr && lastLifecycleErr.message));
  await unsupportedTest();
} catch (e) {
  issue('fatal: ' + (e && e.stack || e));
  if (state.page) { await closePage(state.page); state.page = null; }
}
report.finishedAt = new Date().toISOString();
report.durationMs = Date.now() - T0;
report.consoleErrors = [...new Set(report.consoleErrors)];
report.pageErrors = [...new Set(report.pageErrors)];
if (report.consoleErrors.length) issue('console errors: ' + JSON.stringify(report.consoleErrors));
if (report.pageErrors.length) issue('page errors: ' + JSON.stringify(report.pageErrors));
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
console.log(`\nReport: ${path.join(outDir, 'report.json')}  (${report.durationMs} ms; issues=${report.issues.length}; consoleErrors=${report.consoleErrors.length}; pageErrors=${report.pageErrors.length})`);
if (report.issues.length) {
  console.log('ISSUES:');
  for (const i of report.issues) console.log(' - ' + i);
  process.exitCode = 2;
}
