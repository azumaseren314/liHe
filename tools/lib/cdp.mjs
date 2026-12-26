// Zero-dependency Chrome DevTools Protocol client for the 《苦昼短》 QA toolchain.
// Requires Node >= 22 (global WebSocket/fetch). Drives a Chrome instance that is
// already listening on 127.0.0.1:<port>/json/version (see tools/chrome-start.ps1).
//
//   import { Browser } from './lib/cdp.mjs';
//   const browser = await Browser.connect(9222);
//   const page = await browser.newPage({ viewport: '1440x900' });
//   await page.navigate('http://127.0.0.1:4173/index.html');
//   const state = await page.probe();
//   await page.screenshot('qa/shots/foo.png');
//   await page.close();
//
// Nothing here depends on npm packages. All page instrumentation is injected
// before page scripts run via Page.addScriptToEvaluateOnNewDocument.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// QA instrumentation injected into every page (window.__qa)
// Records WebGL context creation, rAF counts, draw calls, input & scroll events,
// long tasks and uncaught errors *without* modifying page behaviour.
// ---------------------------------------------------------------------------
export const QA_INJECT = String.raw`
(() => {
  if (window.__qa_installed) return;
  window.__qa_installed = true;
  const qa = window.__qa = {
    installedAt: performance.now(), ctx: [], raf: 0, rafTimes: [], input: {
      mousemove: 0, pointermove: 0, wheel: 0, click: 0, keydown: 0, touchstart: 0, pointerdown: 0, scroll: 0, lastPointer: null, lastKey: null, lastClick: null
    }, errors: [], longtasks: [], audio: { contexts: 0, states: [] }, gl: { draws: 0, drawArrays: 0, drawElements: 0, instanced: 0, texUploads: 0, clear: 0 }, scrollLog: [], ctxObjs: [], audioObjs: []
  };
  try {
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      const rec = { type: String(type), at: Math.round(performance.now()), canvas: { w: this.width, h: this.height } };
      qa.ctx.push(rec);
      let ctx;
      try { ctx = origGetContext.apply(this, arguments); } catch (e) { rec.ok = false; rec.err = String(e); throw e; }
      rec.ok = !!ctx;
      if (!ctx) return ctx;
      const isGL = type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl';
      if (isGL) {
        try { qa.ctxObjs.push(ctx); } catch (e) {}
        try {
          const ext = ctx.getExtension('WEBGL_debug_renderer_info');
          rec.renderer = ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER);
          rec.vendor = ext ? ctx.getParameter(ext.UNMASKED_VENDOR_WEBGL) : ctx.getParameter(ctx.VENDOR);
          rec.version = ctx.getParameter(ctx.VERSION);
          rec.slVersion = ctx.getParameter(ctx.SHADING_LANGUAGE_VERSION);
          rec.maxTex = ctx.getParameter(ctx.MAX_TEXTURE_SIZE);
          rec.drawBuffers = !!ctx.getParameter(ctx.MAX_DRAW_BUFFERS);
          const wrap = (name, bucket) => {
            const orig = ctx[name];
            if (typeof orig !== 'function') return;
            ctx[name] = function () {
              if (bucket) qa.gl[bucket]++;
              qa.gl.draws++;
              return orig.apply(this, arguments);
            };
          };
          wrap('drawArrays', 'drawArrays'); wrap('drawElements', 'drawElements');
          wrap('drawArraysInstanced', 'instanced'); wrap('drawElementsInstanced', 'instanced');
          wrap('clear', 'clear');
          const ow = ctx.texImage2D; if (ow) ctx.texImage2D = function () { qa.gl.texUploads++; return ow.apply(this, arguments); };
          this.addEventListener('webglcontextlost', (e) => { qa.errors.push({ type: 'webglcontextlost', at: Math.round(performance.now()) }); }, false);
          this.addEventListener('webglcontextrestored', () => { qa.errors.push({ type: 'webglcontextrestored', at: Math.round(performance.now()) }); }, false);
        } catch (e) { rec.instrumentErr = String(e); }
      }
      return ctx;
    };
  } catch (e) { qa.errors.push({ type: 'instrument-getContext', message: String(e) }); }

  window.addEventListener('error', (e) => {
    qa.errors.push({ type: 'error', message: String(e.message || ''), source: String(e.filename || ''), line: e.lineno, col: e.colno, at: Math.round(performance.now()) });
  }, true);
  window.addEventListener('unhandledrejection', (e) => {
    let m = ''; try { m = String(e.reason && (e.reason.stack || e.reason.message || e.reason)); } catch (_) { m = 'unknown'; }
    qa.errors.push({ type: 'unhandledrejection', message: m, at: Math.round(performance.now()) });
  });
  // rAF instrumentation (count + timestamps for FPS estimation)
  if (window.requestAnimationFrame) {
    const origRAF = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = function (cb) {
      qa.raf++;
      return origRAF(function (t) {
        if (qa.rafTimes.length < 6000) qa.rafTimes.push(t);
        return cb(t);
      });
    };
  }
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) qa.longtasks.push({ start: Math.round(e.startTime), dur: Math.round(e.duration) });
    }).observe({ entryTypes: ['longtask'] });
  } catch (e) {}
  // input / scroll counters
  ['mousemove', 'pointermove', 'wheel', 'click', 'keydown', 'touchstart', 'pointerdown'].forEach((t) => {
    window.addEventListener(t, (e) => {
      qa.input[t]++;
      if (t === 'pointermove' || t === 'mousemove') qa.input.lastPointer = { x: e.clientX, y: e.clientY, at: Math.round(performance.now()) };
      if (t === 'keydown') qa.input.lastKey = { key: e.key, at: Math.round(performance.now()) };
      if (t === 'click') qa.input.lastClick = { x: e.clientX, y: e.clientY, target: e.target && (e.target.id || e.target.tagName), at: Math.round(performance.now()) };
    }, { capture: true, passive: true });
  });
  const onScroll = (e) => {
    qa.input.scroll++;
    if (qa.scrollLog.length < 200) qa.scrollLog.push({ y: Math.round(window.scrollY), at: Math.round(performance.now()) });
  };
  window.addEventListener('scroll', onScroll, { capture: true, passive: true });
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      const Wrapped = function () {
        const c = new AC(...arguments);
        qa.audio.contexts++;
        qa.audio.states.push(c.state);
        try { qa.audioObjs.push(c); } catch (e) {}
        try { const oResume = c.resume.bind(c); c.resume = function () { qa.audio.states.push('resume()'); return oResume(); }; } catch (e) {}
        return c;
      };
      Wrapped.prototype = AC.prototype;
      window.AudioContext = Wrapped;
      if (window.webkitAudioContext) window.webkitAudioContext = Wrapped;
    }
  } catch (e) {}
})();
`;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
export function parseViewport(v, fallback = { width: 1440, height: 900 }) {
  if (!v) return { ...fallback };
  if (typeof v === 'object') return { width: v.width || fallback.width, height: v.height || fallback.height };
  const m = String(v).match(/^(\d+)\s*[x×]\s*(\d+)$/);
  if (!m) throw new Error(`bad viewport "${v}" (expected WxH)`);
  return { width: Number(m[1]), height: Number(m[2]) };
}

export const KEYMAP = {
  Tab: { key: 'Tab', code: 'Tab', vk: 9 },
  Enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  ' ': { key: ' ', code: 'Space', vk: 32, text: ' ' },
  Space: { key: ' ', code: 'Space', vk: 32, text: ' ' },
  Escape: { key: 'Escape', code: 'Escape', vk: 27 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  Home: { key: 'Home', code: 'Home', vk: 36 },
  End: { key: 'End', code: 'End', vk: 35 },
  PageDown: { key: 'PageDown', code: 'PageDown', vk: 34 },
  PageUp: { key: 'PageUp', code: 'PageUp', vk: 33 },
  Backspace: { key: 'Backspace', code: 'Backspace', vk: 8 },
};

// Page-side probe: returns a serialisable snapshot of app state + QA telemetry.
export const PROBE_SOURCE = String.raw`
(() => {
  const safe = (fn, d = null) => { try { return fn(); } catch (e) { return d === null ? { __err: String(e) } : d; } };
  const attrs = (el) => { const r = {}; if (!el) return r; for (const a of el.attributes) { if (a.name.startsWith('data-') || a.name === 'class' || a.name === 'aria-busy' || a.name === 'lang') r[a.name] = a.value; } return r; };
  const out = {};
  out.url = location.href; out.title = document.title; out.readyState = document.readyState;
  out.viewport = { w: innerWidth, h: innerHeight, dpr: devicePixelRatio, vv: visualViewport ? { w: Math.round(visualViewport.width), h: Math.round(visualViewport.height), scale: visualViewport.scale } : null };
  out.scroll = { y: Math.round(scrollY), x: Math.round(scrollX), max: Math.max(0, document.documentElement.scrollHeight - innerHeight), docH: document.documentElement.scrollHeight, bodyH: document.body ? document.body.scrollHeight : null };
  out.progressScroll = out.scroll.max > 0 ? +(out.scroll.y / out.scroll.max).toFixed(4) : null;
  out.htmlAttrs = attrs(document.documentElement); out.bodyAttrs = attrs(document.body);
  out.kuzhou = safe(() => {
    const k = window.__kuzhou; if (!k) return null;
    let st = null;
    if (typeof k.getState === 'function') st = k.getState();
    else if (typeof k.state === 'function') st = k.state();
    else if (k.state && typeof k.state === 'object') st = k.state;
    else if (typeof k.getState === 'object') st = k.getState;
    return st == null ? null : JSON.parse(JSON.stringify(st));
  });
  out.kuzhouKeys = safe(() => window.__kuzhou ? Object.keys(window.__kuzhou) : null);
  out.qa = safe(() => {
    const q = window.__qa; if (!q) return null;
    const lt = q.longtasks || [];
    return {
      ctx: q.ctx, raf: q.raf, input: q.input, errors: (q.errors || []).slice(-12), longtaskCount: lt.length,
      longtaskMax: lt.reduce((m, e) => Math.max(m, e.dur), 0), longtaskTotal: lt.reduce((s, e) => s + e.dur, 0),
      audio: q.audio, gl: q.gl, rafTimesTail: (q.rafTimes || []).slice(-20)
    };
  });
  out.canvases = safe(() => [...document.querySelectorAll('canvas')].map((c) => {
    const r = c.getBoundingClientRect(); const s = getComputedStyle(c);
    return { id: c.id, cls: String(c.className).slice(0, 60), w: c.width, h: c.height, css: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, vis: s.visibility, op: s.opacity, display: s.display, z: s.zIndex };
  }));
  out.controls = safe(() => [...document.querySelectorAll('button,[role=button],a[href],[tabindex],input,select,textarea')].map((el) => {
    const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    const text = (el.getAttribute('aria-label') || el.textContent || el.value || '').trim().replace(/\s+/g, ' ');
    return { tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 60), name: text.slice(0, 60), ariaLabel: el.getAttribute('aria-label'), role: el.getAttribute('role'), pressed: el.getAttribute('aria-pressed'), expanded: el.getAttribute('aria-expanded'), controls: el.getAttribute('aria-controls'), keyshortcuts: el.getAttribute('aria-keyshortcuts'), disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true', tabindex: el.getAttribute('tabindex'), visible: r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.01, rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } };
  }));
  out.activeElement = safe(() => { const a = document.activeElement; if (!a) return null; return { tag: a.tagName, id: a.id, cls: String(a.className || '').slice(0, 60), name: (a.getAttribute && a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) }; });
  out.fonts = safe(() => ({ status: document.fonts.status, faces: [...document.fonts].map((f) => ({ family: f.family, weight: f.weight, status: f.status })) }));
  out.media = safe(() => ({ reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches, coarse: matchMedia('(pointer: coarse)').matches, hover: matchMedia('(hover: hover)').matches, dark: matchMedia('(prefers-color-scheme: dark)').matches }));
  out.visibility = document.visibilityState;
  out.textLen = document.body ? document.body.innerText.length : 0;
  out.bodyText = safe(() => document.body ? document.body.innerText.replace(/\s+/g, ' ').slice(0, 600) : '');
  out.liveRegions = safe(() => [...document.querySelectorAll('[aria-live],[role=status],[role=alert]')].map((el) => ({ tag: el.tagName, id: el.id, live: el.getAttribute('aria-live'), role: el.getAttribute('role'), text: (el.textContent || '').trim().slice(0, 100) })));
  out.landmarks = safe(() => [...document.querySelectorAll('header,main,nav,footer,aside,section,[role=main],[role=banner],[role=contentinfo],[role=navigation],[role=dialog]')].map((el) => ({ tag: el.tagName, id: el.id, role: el.getAttribute('role'), label: el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || '', hidden: el.getAttribute('aria-hidden'), text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) })));
  return out;
})()
`;

// ---------------------------------------------------------------------------
// Browser
// ---------------------------------------------------------------------------
export class Browser {
  constructor(wsUrl, port, host) {
    this.wsUrl = wsUrl; this.port = port; this.host = host;
    this.nextId = 1; this.pending = new Map(); this.pages = new Map();
    this.closed = false;
  }

  static async connect(port = 9222, host = '127.0.0.1', timeoutMs = 5000) {
    const url = `http://${host}:${port}/json/version`;
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    let info;
    try {
      const r = await fetch(url, { signal: ac.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      info = await r.json();
    } catch (e) {
      throw new Error(`Cannot reach Chrome CDP at ${url}: ${e.cause?.code || e.message}. Is the shared headless Chrome running? (lead: tools/chrome-start.ps1 with danger-full-access)`);
    } finally { clearTimeout(t); }
    const browser = new Browser(info.webSocketDebuggerUrl, port, host);
    browser.version = info;
    await browser._open();
    return browser;
  }

  _open() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const to = setTimeout(() => reject(new Error('CDP WebSocket open timeout')), 8000);
      ws.addEventListener('open', () => { clearTimeout(to); resolve(); });
      ws.addEventListener('error', (e) => { clearTimeout(to); reject(new Error('CDP WebSocket error: ' + (e.message || 'unknown'))); });
      ws.addEventListener('close', () => {
        this.closed = true;
        for (const { reject: rj, method } of this.pending.values()) { try { rj(new Error(`CDP closed while waiting for ${method}`)); } catch {} }
        this.pending.clear();
      });
      ws.addEventListener('message', (ev) => this._onMessage(ev.data));
    });
  }

  _onMessage(raw) {
    let msg; try { msg = JSON.parse(typeof raw === 'string' ? raw : String(raw)); } catch { return; }
    if (msg.id && this.pending.has(msg.id)) {
      const { resolve, reject, method } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(`CDP ${method}: ${msg.error.message} (${msg.error.code})`));
      else resolve(msg.result);
      return;
    }
    if (msg.method) {
      if (msg.sessionId && this.pages.has(msg.sessionId)) this.pages.get(msg.sessionId)._onEvent(msg.method, msg.params || {});
    }
  }

  send(method, params = {}, sessionId = undefined) {
    if (this.closed) return Promise.reject(new Error('CDP connection closed'));
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(`CDP timeout: ${method} (${(params.url || '').slice(0, 80)})`)); }
      }, 150000); // generous: SwiftShader high-quality index frames can take 30-60s per capture
      this.pending.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); }, method });
      try { this.ws.send(JSON.stringify(payload)); } catch (e) { clearTimeout(timer); this.pending.delete(id); reject(e); }
    });
  }

  async newPage(opts = {}) {
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this, targetId, sessionId);
    this.pages.set(sessionId, page);
    try { await page.init(opts); } catch (e) { try { await page.close(); } catch {} throw e; }
    return page;
  }

  async listTargets() {
    const { targetInfos } = await this.send('Target.getTargets');
    return targetInfos;
  }

  async closeTarget(targetId) { try { await this.send('Target.closeTarget', { targetId }); } catch {} }

  // Disconnect this client only. The shared headless Chrome keeps running.
  disconnect() {
    try { this.ws.close(); } catch {}
    this.closed = true;
  }

  // Shut the whole browser down. Only tools/chrome-stop.mjs should call this.
  async close() {
    try { await this.send('Browser.close'); } catch {}
    try { this.ws.close(); } catch {}
    this.closed = true;
  }
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export class Page {
  constructor(browser, targetId, sessionId) {
    this.browser = browser; this.targetId = targetId; this.sessionId = sessionId;
    this.console = []; this.exceptions = []; this.logEntries = [];
    this.requests = []; this.requestFailures = []; this.responses = [];
    this.pageErrors = []; this.dialogs = [];
    this._listeners = new Map();
    this._loadWaiters = [];
    this.domContentLoaded = false; this.loaded = false;
    this.bytesReceived = 0;
  }

  send(method, params = {}) { return this.browser.send(method, params, this.sessionId); }

  _onEvent(method, params) {
    switch (method) {
      case 'Runtime.consoleAPICalled': {
        const type = params.type || 'log';
        const text = (params.args || []).map((a) => {
          if (a.value !== undefined) return typeof a.value === 'string' ? a.value : safeJson(a.value);
          if (a.unserializableValue) return String(a.unserializableValue);
          if (a.description) return a.description;
          return a.type || '?';
        }).join(' ');
        const rec = { type, text, at: Date.now(), url: params.stackTrace?.callFrames?.[0]?.url || '', line: params.stackTrace?.callFrames?.[0]?.lineNumber };
        this.console.push(rec);
        if (type === 'error' || type === 'assert') this.pageErrors.push({ kind: 'console.' + type, message: text, at: rec.at });
        break;
      }
      case 'Runtime.exceptionThrown': {
        const d = params.exceptionDetails || {};
        const desc = d.exception?.description || d.text || 'exception';
        const rec = { message: desc, url: d.url, line: d.lineNumber, col: d.columnNumber, at: Date.now() };
        this.exceptions.push(rec);
        this.pageErrors.push({ kind: 'exception', message: desc, url: d.url, line: d.lineNumber, at: rec.at });
        break;
      }
      case 'Log.entryAdded': {
        const e = params.entry || {};
        const rec = { level: e.level, source: e.source, text: e.text, url: e.url, line: e.lineNumber, at: Date.now() };
        this.logEntries.push(rec);
        if (e.level === 'error') this.pageErrors.push({ kind: 'log.' + (e.source || 'other'), message: e.text, url: e.url, at: rec.at });
        break;
      }
      case 'Network.requestWillBeSent': {
        this.requests.push({ url: params.request?.url, method: params.request?.method, type: params.type, at: Date.now(), initiator: params.initiator?.type, documentURL: params.documentURL });
        break;
      }
      case 'Network.responseReceived': {
        const r = params.response || {};
        this.responses.push({ url: r.url, status: r.status, mime: r.mimeType, type: params.type, fromDisk: r.fromDiskCache, fromServiceWorker: r.fromServiceWorker, protocol: r.protocol });
        break;
      }
      case 'Network.loadingFailed': {
        this.requestFailures.push({ url: params.requestId, error: params.errorText, type: params.type, blocked: params.blockedReason, canceled: params.canceled, at: Date.now() });
        break;
      }
      case 'Network.loadingFinished': {
        if (params.encodedDataLength > 0) this.bytesReceived += params.encodedDataLength;
        break;
      }
      case 'Page.javascriptDialogOpening': {
        this.dialogs.push({ message: params.message, type: params.type });
        this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
        break;
      }
      case 'Inspector.targetCrashed': this.pageErrors.push({ kind: 'targetCrashed', message: 'renderer target crashed', at: Date.now() }); break;
    }
    const set = this._listeners.get(method);
    if (set) for (const fn of [...set]) { try { fn(params); } catch {} }
  }

  on(method, fn) {
    if (!this._listeners.has(method)) this._listeners.set(method, new Set());
    this._listeners.get(method).add(fn);
    return () => this._listeners.get(method)?.delete(fn);
  }

  waitEvent(method, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      let off;
      const to = setTimeout(() => { try { off && off(); } catch {} reject(new Error(`timeout waiting for ${method}`)); }, timeoutMs);
      off = this.on(method, (p) => { clearTimeout(to); try { off && off(); } catch {} resolve(p); });
    });
  }

  waitFor(expr, { timeoutMs = 10000, intervalMs = 100, label = '' } = {}) {
    const src = typeof expr === 'function' ? `(${expr})()` : expr;
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const tick = async () => {
        try {
          const r = await this.evaluate(src);
          if (r) return resolve(r);
        } catch {}
        if (Date.now() - start > timeoutMs) return reject(new Error(`waitFor timeout (${timeoutMs}ms) ${label || src.slice(0, 100)}`));
        setTimeout(tick, intervalMs);
      };
      tick();
    });
  }

  async init(opts = {}) {
    const { viewport = '1440x900', dpr = 1, mobile = false, noWebGL = false, inject = true, reducedMotion = false, userAgent = null, extraInitScripts = [] } = opts;
    this.console = []; // console from about:blank discarded
    await this.send('Page.enable');
    await this.send('Page.bringToFront').catch(() => {});
    await this.send('Runtime.enable');
    await this.send('Log.enable');
    await this.send('Network.enable', { maxTotalBufferSize: 50_000_000, maxResourceBufferSize: 5_000_000 });
    await this.send('Page.setLifecycleEventsEnabled', { enabled: true }).catch(() => {});
    this.on('Page.domContentEventFired', () => { this.domContentLoaded = true; });
    this.on('Page.loadEventFired', () => { this.loaded = true; });
    if (noWebGL) {
      // Simulates a browser without WebGL: getContext('webgl*') returns null.
      // (The QA instrument wrapper from QA_INJECT still records the attempt.)
      await this.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t) { if (/webgl/i.test(String(t))) return null; return o.apply(this, arguments); }; })();` });
    }
    if (inject) await this.send('Page.addScriptToEvaluateOnNewDocument', { source: QA_INJECT });
    for (const s of extraInitScripts) await this.send('Page.addScriptToEvaluateOnNewDocument', { source: s });
    await this.setViewport({ viewport, dpr, mobile, userAgent });
    if (reducedMotion) await this.setReducedMotion(true);
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  }

  async setViewport({ viewport, dpr = 1, mobile = false, userAgent = null } = {}) {
    const { width, height } = typeof viewport === 'string' || !viewport ? parseViewport(viewport) : viewport;
    this.viewport = { width, height, dpr, mobile };
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: !!mobile, screenWidth: width, screenHeight: height, positionX: 0, positionY: 0, dontSetVisibleSize: false });
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
    // NOTE: do NOT enable Emulation.setEmitTouchEventsForMouse here. Combined with
    // Input.dispatchMouseEvent it hangs the browser in headless (45s CDP timeout)
    // even on trivial pages. Touch tests send Input.dispatchTouchEvent explicitly.
    if (userAgent) await this.send('Emulation.setUserAgentOverride', { userAgent });
    else if (mobile) await this.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' }).catch(() => {});
    else await this.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36' }).catch(() => {});
  }

  async setReducedMotion(on) {
    await this.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: on ? 'reduce' : 'no-preference' }] });
  }

  async navigate(url, { timeoutMs = 30000, settle = 300, waitReady = true } = {}) {
    this.loaded = false; this.domContentLoaded = false;
    const loadedP = this.waitEvent('Page.loadEventFired', timeoutMs).catch(() => null);
    const res = await this.send('Page.navigate', { url });
    if (res.errorText) throw new Error(`Page.navigate failed: ${res.errorText} (${url})`);
    await loadedP;
    if (!this.loaded) {
      // SPA / no load event: wait for readyState complete
      await this.waitFor(`document.readyState === 'complete'`, { timeoutMs: 8000 }).catch(() => {});
    }
    if (waitReady) await this.waitReady({ settle });
  }

  async reload({ settle = 300 } = {}) {
    const loadedP = this.waitEvent('Page.loadEventFired', 30000).catch(() => null);
    await this.send('Page.reload', { ignoreCache: true });
    await loadedP;
    await this.waitReady({ settle });
  }

  async waitReady({ settle = 300, timeoutMs = 20000 } = {}) {
    const src = `(async () => {
      const t = (p, ms) => Promise.race([Promise.resolve(p).catch(() => {}), new Promise((r) => setTimeout(r, ms))]);
      if (document.readyState !== 'complete') await t(new Promise((r) => { if (document.readyState === 'complete') r(); else window.addEventListener('load', r, { once: true }); }), 8000);
      if (document.fonts && document.fonts.ready) await t(document.fonts.ready, 5000);
      if (window.__ready && typeof window.__ready.then === 'function') await t(window.__ready, 8000);
      if (window.__kuzhou && window.__kuzhou.ready && typeof window.__kuzhou.ready.then === 'function') await t(window.__kuzhou.ready, 8000);
      return true;
    })()`;
    try { await this.evaluate(src, { timeoutMs }); } catch {}
    await this.evaluate(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))`).catch(() => {});
    if (settle) await sleep(settle);
  }

  async evaluate(expr, { awaitPromise = true, returnByValue = true, timeoutMs = 20000, userGesture = false } = {}) {
    const src = typeof expr === 'function' ? `(${expr.toString()})()` : String(expr);
    const r = await this.send('Runtime.evaluate', { expression: src, awaitPromise, returnByValue, userGesture, generatePreview: false });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      const msg = d.exception?.description || d.text || 'evaluation error';
      const err = new Error(msg);
      err.cdp = d;
      throw err;
    }
    return r.result?.value;
  }

  async evaluateArgs(fn, args = [], opts = {}) {
    const src = `(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(',')})`;
    return this.evaluate(src, opts);
  }

  async probe() { return this.evaluate(PROBE_SOURCE); }

  async screenshot(filePath, { fullPage = false, format = 'png', quality } = {}) {
    const params = { format, fromSurface: true, captureBeyondViewport: !!fullPage };
    if (format === 'jpeg') params.quality = quality ?? 88;
    if (fullPage) {
      const m = await this.send('Page.getLayoutMetrics');
      const cs = m.cssContentSize || m.contentSize;
      params.clip = { x: 0, y: 0, width: Math.ceil(cs.width), height: Math.ceil(cs.height), scale: 1 };
      params.captureBeyondViewport = true;
      // fullPage screenshots should not include fixed overlays beyond the first viewport; caller decides
    }
    const { data } = await this.send('Page.captureScreenshot', params);
    if (filePath) {
      const abs = path.resolve(filePath);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, Buffer.from(data, 'base64'));
      return { path: abs, bytes: Buffer.from(data, 'base64').length };
    }
    return Buffer.from(data, 'base64');
  }

  // ---- input helpers ------------------------------------------------------
  async mouseMove(x, y, { steps = 1, delay = 16 } = {}) {
    const p = await this.evaluate(`({ x: ${Number(x)}, y: ${Number(y)} })`).catch(() => null);
    for (let i = 1; i <= steps; i++) {
      await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + (i - 1) * 0.01, y: y + (i - 1) * 0.01, button: 'none', buttons: 0, pointerType: 'mouse' });
      if (steps > 1) await sleep(delay);
    }
    return { x, y };
  }

  async clickAt(x, y, { button = 'left', clickCount = 1 } = {}) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0, pointerType: 'mouse' });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons: 1, clickCount, pointerType: 'mouse' });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount, pointerType: 'mouse' });
    return { x, y };
  }

  async centerOf(selector) {
    const r = await this.evaluateArgs((sel) => {
      const el = document.querySelector(sel);
      if (!el) return { error: 'not found: ' + sel };
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      const b = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, visible: b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none', text: (el.textContent || '').trim().slice(0, 40), disabled: !!el.disabled };
    }, [selector]);
    if (r.error) throw new Error(r.error);
    if (!r.visible) throw new Error(`element not visible: ${selector}`);
    return r;
  }

  async click(selector, { force = false } = {}) {
    if (!force) await this.waitFor(`!!document.querySelector(${JSON.stringify(selector)})`, { timeoutMs: 5000, label: selector }).catch(() => {});
    const c = await this.centerOf(selector);
    await sleep(80);
    await this.clickAt(c.x, c.y);
    return c;
  }

  async hover(selector) {
    const c = await this.centerOf(selector);
    await this.mouseMove(c.x, c.y);
    return c;
  }

  async wheel(deltaY, { x = null, y = null, deltaX = 0 } = {}) {
    const vp = this.viewport || { width: 1440, height: 900 };
    const px = x ?? vp.width / 2, py = y ?? vp.height / 2;
    await this.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: px, y: py, deltaX, deltaY: Number(deltaY), button: 'none', buttons: 0, pointerType: 'mouse' });
  }

  async key(name, { text = undefined, modifiers = 0 } = {}) {
    const k = KEYMAP[name] || (name.length === 1 ? { key: name, code: 'Key' + name.toUpperCase(), vk: name.toUpperCase().charCodeAt(0), text: name } : null);
    if (!k) throw new Error('unknown key: ' + name);
    const base = { key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk, modifiers };
    const txt = text ?? k.text;
    await this.send('Input.dispatchKeyEvent', { type: txt ? 'keyDown' : 'rawKeyDown', ...base, ...(txt ? { text: txt, unmodifiedText: txt } : {}) });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    return k.key;
  }

  async type(text) {
    await this.send('Input.insertText', { text });
  }

  async pressKeySequence(keys, delay = 60) {
    for (const k of keys) { await this.key(k); await sleep(delay); }
  }

  async scrollTo(y, { settle = 500 } = {}) {
    const res = await this.evaluateArgs((yy) => {
      window.scrollTo(0, yy);
      // also nudge virtual-scroll implementations that read scrollTop
      return { y: window.scrollY, max: Math.max(0, document.documentElement.scrollHeight - innerHeight) };
    }, [y]);
    await sleep(settle);
    return res;
  }

  async scrollBy(dy, { settle = 400 } = {}) {
    const res = await this.evaluateArgs((d) => { window.scrollBy(0, d); return { y: window.scrollY }; }, [dy]);
    await sleep(settle);
    return res;
  }

  // Seek to global progress p (0..1). Prefers the page's debug hook
  // (window.__kuzhou.setProgress/seek), falls back to scroll position, then to
  // wheel-driven virtual scrolling. Returns {via, progress}.
  async setProgress(p, { mode = 'auto', settle = 700, steps = 8 } = {}) {
    const target = Math.max(0, Math.min(1, Number(p)));
    if (mode === 'auto' || mode === 'hook') {
      const viaHook = await this.evaluateArgs((pp) => {
        const k = window.__kuzhou;
        if (!k) return false;
        for (const fn of ['setProgress', 'seek', 'setP', 'goTo']) {
          if (typeof k[fn] === 'function') { k[fn](pp); return fn; }
        }
        return false;
      }, [target]).catch(() => false);
      if (viaHook) {
        if (viaHook !== 'scroll') { await sleep(settle); return { via: 'hook:' + viaHook, progress: target }; }
      }
      if (mode === 'hook') return { via: 'none', progress: null };
    }
    if (mode === 'auto' || mode === 'scroll') {
      const info = await this.evaluateArgs((pp) => {
        const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
        window.scrollTo(0, Math.round(pp * max));
        return { y: window.scrollY, max };
      }, [target]);
      await sleep(settle);
      if (info.max > 0) return { via: 'scroll', progress: +(info.y / info.max).toFixed(4) };
    }
    if (mode === 'wheel') {
      // Brake for virtual-scroll pages: wheel down/up until progress reaches target.
      const getP = async () => {
        const s = await this.probe();
        const kp = s.kuzhou && (s.kuzhou.p ?? s.kuzhou.progress ?? s.kuzhou.globalProgress);
        if (typeof kp === 'number') return { p: kp, src: 'kuzhou' };
        const dp = s.htmlAttrs && s.htmlAttrs['data-progress'];
        if (dp != null && dp !== '') return { p: Number(dp), src: 'data' };
        return { p: s.progressScroll, src: 'scroll' };
      };
      for (let i = 0; i < 120; i++) {
        const cur = await getP();
        if (cur.p == null) break;
        const diff = target - cur.p;
        if (Math.abs(diff) < 0.002) break;
        const delta = Math.max(-1200, Math.min(1200, diff * 1400));
        await this.wheel(delta);
        await sleep(90);
      }
      await sleep(settle);
      const fin = await getP();
      return { via: 'wheel', progress: fin.p };
    }
    if (mode === 'auto') return { via: 'none', progress: null };
    throw new Error('bad progress mode: ' + mode);
  }

  async clearStorage() {
    try {
      await this.evaluate(`(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} return true; })()`);
    } catch {}
  }

  // Network summary for offline/external-resource checks.
  networkSummary() {
    const external = [];
    const failed = [];
    for (const r of this.requests) {
      try {
        const u = new URL(r.url);
        if (!['127.0.0.1', 'localhost', '::1'].includes(u.hostname) && u.protocol !== 'data:' && u.protocol !== 'blob:' && u.protocol !== 'file:') external.push(r.url);
      } catch {}
    }
    for (const r of this.responses) if (r.status >= 400) failed.push({ url: r.url, status: r.status });
    for (const f of this.requestFailures) if (!f.canceled) failed.push({ error: f.error, type: f.type, blocked: f.blocked });
    return {
      requestCount: this.requests.length,
      responseCount: this.responses.length,
      external,
      failed,
      bytes: this.bytesReceived,
      requests: this.requests.map((r) => r.url),
    };
  }

  errors() {
    return {
      pageErrors: this.pageErrors.slice(),
      exceptions: this.exceptions.slice(),
      consoleErrors: this.console.filter((c) => ['error', 'assert'].includes(c.type)).map((c) => ({ text: c.text, type: c.type })),
      logErrors: this.logEntries.filter((l) => l.level === 'error').map((l) => ({ text: l.text, source: l.source, url: l.url })),
    };
  }

  async close() {
    this.browser.pages.delete(this.sessionId);
    await this.browser.closeTarget(this.targetId);
  }
}

function safeJson(v) {
  try { return JSON.stringify(v); } catch { return String(v); }
}

export function findProjectRoot() {
  // tools/lib/cdp.mjs -> project root is two levels up
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
}
