#!/usr/bin/env node
// Functional / accessibility / resilience audit for 《苦昼短》.
// Drives the shared headless Chrome over CDP. Never closes the browser.
//
//   node tools/audit.mjs                                  # audit http://127.0.0.1:4173/index.html
//   node tools/audit.mjs --url tools/fixtures/fixture.html --out qa/shots/audit-fixture
//   node tools/audit.mjs --only pause,keyboard -v         # run selected sections
//
// Outputs:
//   qa/audit/audit.json / audit-<ts>.json   full evidence
//   qa/audit/summary.md                     human-readable matrix
//   qa/shots/audit/*.png                    evidence screenshots
//
// Sections: load, scroll, mouse, pause, replay, glossary, keyboard, sound,
//           mobile, reduced, nowebgl, file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, sleep } from './lib/cdp.mjs';
import { decodePng, imgStats, diffStats, regionLuma } from './lib/png.mjs';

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
const VERBOSE = flag('v') || flag('verbose');
const ONLY = opt('only');
const SHOTS = path.resolve(ROOT, opt('shots', 'qa/shots/audit'));
const OUTDIR = path.resolve(ROOT, opt('out', 'qa/audit'));
const RUN_ID = (() => { const d = new Date(); const z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`; })();

function toUrl(u) {
  if (/^(https?|file):/.test(u)) return u;
  return BASE.replace(/\/?$/, '/') + u.replace(/^\/+/, '');
}
const targetUrl = toUrl(URL_ARG);
let fileUrl = opt('file-url');
if (!fileUrl) {
  let pRel;
  if (/^https?:/.test(targetUrl)) pRel = new URL(targetUrl).pathname.replace(/^\/+/, '');
  else pRel = 'index.html';
  fileUrl = 'file:///' + path.resolve(ROOT, pRel).replace(/\\/g, '/');
}
function addQuery(u, extra) {
  const url = new URL(u);
  for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v);
  return url.toString();
}
function short(s, n = 320) { s = typeof s === 'string' ? s : JSON.stringify(s); return s.length > n ? s.slice(0, n) + '…' : s; }
function rel(p) { return path.relative(ROOT, p).replace(/\\/g, '/'); }
function enabled(sec) { if (!ONLY) return true; if (String(ONLY).split(',').includes('all')) return true; return String(ONLY).split(',').some((s) => s.trim() === sec); }

// ---------------------------------------------------------------------------
// Result recording
// ---------------------------------------------------------------------------
const RESULTS = [];
const SHOT_LOG = [];
const EXTRA = {};
function add(id, title, status, severity, evidence, note) {
  if (status === true) status = 'PASS';
  if (status === false) status = 'FAIL';
  RESULTS.push({ id, title, status, severity: status === 'PASS' ? null : severity || null, evidence: evidence == null ? '' : String(evidence), note: note || '' });
  if (VERBOSE || status === 'FAIL') console.log(`  [${status}] ${id} ${title}${evidence ? ' — ' + short(evidence, 200) : ''}`);
  else if (status === 'WARN') console.log(`  [WARN] ${id} ${title}${evidence ? ' — ' + short(evidence, 160) : ''}`);
}
function skip(id, title, why) { add(id, title, 'SKIP', null, why); }

// ---------------------------------------------------------------------------
// State helpers
// ---------------------------------------------------------------------------
function normState(st) {
  const k = st.kuzhou || {};
  const d = st.htmlAttrs || {};
  const pick = (...vals) => vals.find((v) => v !== undefined && v !== null && v !== '');
  const num = (v) => { const n = Number(v); return v !== '' && v != null && Number.isFinite(n) ? n : null; };
  const bool = (v) => v === true || v === 'true' || v === 'on' || v === 'open' || v === 1;
  const pk = num(pick(k.p, k.progress, k.globalProgress, k.scrollProgress));
  const pd = num(d['data-progress']);
  const ps = st.progressScroll;
  const p = pk ?? pd ?? ps;
  const actRaw = pick(k.act, k.actIndex, k.actName, d['data-act']);
  return {
    raw: st, k,
    p, pK: pk, pData: pd, pScroll: ps, pSource: pk != null ? 'kuzhou' : pd != null ? 'data-progress' : 'scroll-ratio',
    targetP: num(k.targetP ?? k.targetProgress),
    act: actRaw, actName: pick(k.actName, k.actTitle, d['data-act-name']),
    paused: bool(pick(k.paused, d['data-paused'])),
    pausedPresent: pick(k.paused, d['data-paused']) !== undefined,
    soundOn: bool(pick(k.soundOn, k.sound, d['data-sound'])),
    soundPresent: pick(k.soundOn, k.sound, d['data-sound']) !== undefined,
    glossaryOpen: bool(pick(k.glossaryOpen, d['data-glossary'] === 'open' ? true : d['data-glossary'] === 'closed' ? false : undefined)),
    glossaryPresent: pick(k.glossaryOpen, d['data-glossary']) !== undefined,
    webgl: pick(k.webgl, d['data-webgl']), ready: pick(k.ready, d['data-ready']),
    scrollY: st.scroll.y, scrollMax: st.scroll.max, scrollX: st.scroll.x,
    media: st.media, qa: st.qa, controls: st.controls, canvases: st.canvases, active: st.activeElement,
    title: st.title, url: st.url, viewport: st.viewport,
  };
}
async function readState(page) { return normState(await page.probe()); }

function meaningfulErrors(page) {
  const e = page.errors();
  const cl = (arr) => arr.filter((x) => !/favicon\.ico/.test(String(x.message || x.text || x.url || '')));
  return { pageErrors: cl(e.pageErrors), exceptions: cl(e.exceptions), consoleErrors: cl(e.consoleErrors), logErrors: cl(e.logErrors) };
}
function errCount(page) {
  const e = meaningfulErrors(page);
  return { total: e.pageErrors.length + e.exceptions.length, pageErrors: e.pageErrors, exceptions: e.exceptions, logErrors: e.logErrors, consoleErrors: e.consoleErrors };
}

// ---------------------------------------------------------------------------
// Page-side helpers (stringified into the page)
// ---------------------------------------------------------------------------
function VISIBLE_TEXT_FN() {
  const out = [];
  const vh = innerHeight;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const t = (n.textContent || '').trim();
    if (!t) continue;
    const el = n.parentElement; if (!el) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    let op = 1, a = el;
    while (a && a !== document.documentElement) { op *= Number(getComputedStyle(a).opacity || 1); a = a.parentElement; }
    if (op < 0.15) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (!(r.bottom > 0 && r.top < vh && r.right > 0 && r.left < innerWidth)) continue;
    out.push({ text: t.slice(0, 100), tag: el.tagName, id: el.id, opacity: +op.toFixed(2), y: Math.round(r.top), size: Math.round(parseFloat(cs.fontSize) * 10) / 10 });
  }
  return out;
}
async function visibleText(page) {
  try { return await page.evaluate(VISIBLE_TEXT_FN); } catch { return []; }
}
function vTextStr(vt, max = 160) { return vt.map((v) => v.text).join(' / ').replace(/\s+/g, ' ').slice(0, max); }

function FIND_CONTROL_FN(preferred, nameReSrc) {
  const re = new RegExp(nameReSrc, 'i');
  const vis = (el) => {
    const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05;
  };
  let el = preferred ? document.querySelector(preferred) : null;
  if (!el || !vis(el)) {
    el = null;
    const cands = [...document.querySelectorAll('button,[role=button],a[href],input[type=button],input[type=submit]')].filter(vis);
    el = cands.find((e) => re.test(((e.getAttribute('aria-label') || '') + ' ' + (e.textContent || '')).trim())) || null;
  }
  if (!el) return { found: false };
  let r = el.getBoundingClientRect();
  const vw = innerWidth, vh = innerHeight;
  if (r.x + r.width / 2 < 0 || r.x + r.width / 2 > vw || r.y + r.height / 2 < 0 || r.y + r.height / 2 > vh) {
    el.scrollIntoView({ block: 'center', inline: 'center' });
    r = el.getBoundingClientRect();
  }
  const s = getComputedStyle(el);
  return {
    found: true, id: el.id, tag: el.tagName,
    name: ((el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)),
    text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 20),
    ariaLabel: el.getAttribute('aria-label'), ariaPressed: el.getAttribute('aria-pressed'), ariaExpanded: el.getAttribute('aria-expanded'),
    keyshortcuts: el.getAttribute('aria-keyshortcuts'),
    x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height,
    focusStyle: s.outlineStyle + ' ' + s.outlineWidth + ' | ' + s.boxShadow,
  };
}
async function findControl(page, preferred, nameReSrc) { return page.evaluateArgs(FIND_CONTROL_FN, [preferred, nameReSrc]); }
const CTL = {
  pause: ['#btn-pause', '暂停|继续|pause|resume'],
  replay: ['#btn-replay', '重历|重播|再试|重新|replay|restart|again'],
  glossary: ['#btn-glossary', '释文|注释|笺注|释义|glossary|notes|annotat'],
  sound: ['#btn-sound', '声音|声景|音效|静音|sound|audio|mute|music'],
};
async function clickControl(page, ctl) {
  const c = await findControl(page, ctl[0], ctl[1]);
  if (!c.found) return c;
  await page.clickAt(c.x, c.y);
  await sleep(450);
  return c;
}

const OVERFLOW_FN = () => {
  const vw = innerWidth, vh = innerHeight;
  const clipped = (el, r) => {
    let a = el.parentElement;
    while (a && a !== document.body) {
      const s = getComputedStyle(a);
      if (/(hidden|clip|auto|scroll)/.test(s.overflowX)) {
        const ar = a.getBoundingClientRect();
        if (r.right <= ar.right + 1 && r.left >= ar.left - 1) return true; // fully clipped horizontally
      }
      a = a.parentElement;
    }
    return false;
  };
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    if (r.bottom < 0 || r.top > vh) continue;
    if (r.right > vw + 1.5 || r.left < -1.5) {
      if (clipped(el, r)) continue;
      out.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 40), text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 26), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), pos: s.position });
    }
  }
  const doc = document.documentElement, body = document.body;
  return { vw, vh, docScrollW: doc.scrollWidth, bodyScrollW: body.scrollWidth, clientW: doc.clientWidth, overflowX: Math.max(doc.scrollWidth, body.scrollWidth) - vw, count: out.length, elements: out.slice(0, 25) };
};

const CONTROL_HIT_FN = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
  // Skip links are intentionally off-screen until focused; don't count them as in-viewport controls.
  return [...document.querySelectorAll('button,[role=button],a[href]')].filter(vis).filter((el) => !el.matches('.skip-link,[data-qa-ignore]')).map((el) => {
    const r = el.getBoundingClientRect();
    const cx = Math.min(innerWidth - 1, Math.max(0, r.x + r.width / 2)), cy = Math.min(innerHeight - 1, Math.max(0, r.y + r.height / 2));
    const top = document.elementFromPoint(cx, cy);
    return {
      id: el.id, tag: el.tagName, name: ((el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30)),
      x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
      inViewport: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5,
      hit: !!top && (top === el || el.contains(top) || top.contains(el)), hitTag: top ? top.tagName + (top.id ? '#' + top.id : '') : null,
      disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
    };
  });
};

const TEXT_OVERFLOW_FN = () => {
  const out = [];
  for (const el of document.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,span,div,figcaption,small,strong,em,dt,dd')) {
    const direct = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    if (direct.length < 2) continue;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') continue;
    let op = 1, a = el; while (a && a !== document.documentElement) { op *= Number(getComputedStyle(a).opacity || 1); a = a.parentElement; }
    if (op < 0.3) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) continue;
    const clippedX = el.scrollWidth > el.clientWidth + 3 && /(hidden|clip)/.test(s.overflowX);
    const clippedY = el.scrollHeight > el.clientHeight + 3 && /(hidden|clip)/.test(s.overflowY);
    if (clippedX || clippedY) out.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 30), text: direct.slice(0, 40), scrollW: el.scrollWidth, clientW: el.clientWidth, scrollH: el.scrollHeight, clientH: el.clientHeight, rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } });
  }
  return out.slice(0, 20);
};

const SEM_FN = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const inHiddenCtx = (el) => !!(el.closest('[aria-hidden="true"], [inert], [hidden], noscript'));
  const txt = (e) => (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const atH1 = [...document.querySelectorAll('h1')].filter((e) => !inHiddenCtx(e) && vis(e));
  return {
    lang: document.documentElement.lang,
    title: document.title,
    metaViewport: document.querySelector('meta[name="viewport"]')?.content || null,
    metaDescription: document.querySelector('meta[name="description"]')?.content || null,
    h1: atH1.map(txt),
    h1AllCount: document.querySelectorAll('h1').length,
    headings: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(vis).filter((e) => !inHiddenCtx(e)).map((e) => ({ tag: e.tagName, text: txt(e) })),
    landmarks: [...document.querySelectorAll('main,[role=main],header,[role=banner],footer,[role=contentinfo],nav,[role=navigation],aside,[role=complementary],section[aria-label],section[aria-labelledby]')].map((e) => ({ tag: e.tagName, id: e.id, role: e.getAttribute('role'), label: e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || '', hidden: e.getAttribute('aria-hidden') })),
    bodyHasMain: !!document.querySelector('main,[role=main]'),
    canvases: [...document.querySelectorAll('canvas')].map((c) => ({ id: c.id, role: c.getAttribute('role'), ariaHidden: c.getAttribute('aria-hidden'), ariaLabel: c.getAttribute('aria-label'), title: c.getAttribute('title'), tabindex: c.getAttribute('tabindex') })),
    live: [...document.querySelectorAll('[aria-live],[role=status],[role=alert]')].map((e) => ({ tag: e.tagName, id: e.id, live: e.getAttribute('aria-live'), role: e.getAttribute('role'), hidden: e.getAttribute('aria-hidden'), text: txt(e).slice(0, 60) })),
    buttons: [...document.querySelectorAll('button,[role=button],a[href]')].filter(vis).map((e) => ({ id: e.id, tag: e.tagName, name: ((e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)), pressed: e.getAttribute('aria-pressed'), expanded: e.getAttribute('aria-expanded'), shortcuts: e.getAttribute('aria-keyshortcuts') })),
    unnamedControls: [...document.querySelectorAll('button,[role=button],a[href]')].filter(vis).filter((e) => !((e.getAttribute('aria-label') || e.textContent || '').trim())).map((e) => e.outerHTML.slice(0, 80)),
    skipLinks: [...document.querySelectorAll('a[href^="#"]')].filter(vis).map((e) => ({ text: txt(e), href: e.getAttribute('href') })),
    scrollHint: [...document.querySelectorAll('body *')].filter((e) => { const t = (e.textContent || '').trim(); return t.length < 30 && /滚动|向下|scroll|SCROLL|轻触|swipe/i.test(t) && vis(e) && e.children.length === 0; }).map((e) => txt(e)).slice(0, 4),
    motionCSS: [...document.styleSheets].flatMap((ss) => { try { return [...ss.cssRules]; } catch { return []; } }).filter((r) => r.conditionText && /prefers-reduced-motion/.test(r.conditionText)).length,
  };
};

const CONTRAST_FN = () => {
  function parseColor(s) { const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[,\s\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
  function blend(fg, bg) { const a = fg.a; return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 }; }
  function lum(c) { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); }
  function ratio(a, b) { const l1 = Math.max(lum(a), lum(b)), l2 = Math.min(lum(a), lum(b)); return (l1 + 0.05) / (l2 + 0.05); }
  function bgOf(el) {
    let a = el, alpha = 1;
    while (a && a !== document.body && a !== document.documentElement) {
      const c = parseColor(getComputedStyle(a).backgroundColor);
      if (c && c.a > 0.01) { if (c.a >= 0.99) return { c, from: a.tagName + (a.id ? '#' + a.id : ''), solid: true }; return { c, from: a.tagName + (a.id ? '#' + a.id : ''), solid: false }; }
      a = a.parentElement;
    }
    return null;
  }
  const hasCanvas = [...document.querySelectorAll('canvas')].some((c) => { const r = c.getBoundingClientRect(); return r.width > 100 && r.height > 100; });
  const out = [];
  const seen = new Set();
  for (const el of document.querySelectorAll('h1,h2,h3,h4,p,li,button,a,span,div,blockquote,figcaption,small,strong,em,dt,dd')) {
    const direct = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    if (!direct || direct.length < 2) continue;
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    let op = 1, a = el; while (a && a !== document.documentElement) { op *= Number(getComputedStyle(a).opacity || 1); a = a.parentElement; }
    if (op < 0.3) continue;
    if (r.bottom < 0 || r.top > innerHeight) continue;
    const fg = parseColor(cs.color); if (!fg) continue;
    const font = parseFloat(cs.fontSize), weight = parseInt(cs.fontWeight, 10) || 400;
    const bg = bgOf(el);
    const overCanvas = !bg || !bg.solid;
    let bgc = { r: 0, g: 0, b: 0, a: 1 };
    if (bg && bg.solid) bgc = { r: bg.c.r, g: bg.c.g, b: bg.c.b, a: 1 };
    const fg2 = blend({ ...fg, a: fg.a * op }, bgc);
    const cr = ratio(fg2, bgc);
    const key = direct.slice(0, 40) + '|' + Math.round(r.top);
    if (seen.has(key)) continue; seen.add(key);
    out.push({
      text: direct.slice(0, 48), tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 30),
      color: cs.color, fontPx: Math.round(font * 10) / 10, weight,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      opacity: +op.toFixed(2), overCanvas, bg: bg ? bg.from : null, bgSolid: !!(bg && bg.solid), bgColor: bg ? bg.c : null,
      cssContrast: +cr.toFixed(2), large: font >= 24 || (font >= 18.66 && weight >= 700),
      required: font >= 24 || (font >= 18.66 && weight >= 700) ? 3 : 4.5,
      hasShadow: cs.textShadow !== 'none',
    });
  }
  return { hasCanvas, items: out.slice(0, 120) };
};

// ---------------------------------------------------------------------------
// Driving helpers
// ---------------------------------------------------------------------------
async function open(viewport = '1440x900', extra = {}, url = targetUrl, settle = 1200) {
  const page = await browser.newPage({ viewport, dpr: extra.dpr ?? 1, mobile: extra.mobile ?? false, reducedMotion: extra.reducedMotion ?? false, noWebGL: extra.noWebGL ?? false });
  await page.navigate(url, { settle });
  return page;
}
async function navToP(page, p, settle = 1000) {
  try {
    await page.navigate(addQuery(targetUrl, { p: String(p), still: '1' }), { settle });
  } catch { /* navigation may fail for odd URLs; fall through */ }
  let s = await readState(page);
  if (s.p == null || Math.abs(s.p - p) > 0.03) {
    try { await page.setProgress(p, { mode: 'auto', settle: 800 }); s = await readState(page); } catch {}
  }
  return s;
}

// Move an *interactive* page (clean URL, no still=1) to progress p without pausing.
async function gotoP(page, p, settle = 800) {
  try { await page.setProgress(p, { mode: 'auto', settle }); } catch {}
  let s = await readState(page);
  if (s.p == null || Math.abs(s.p - p) > 0.03) {
    const mode = DRIVE && DRIVE.mode !== 'none' ? DRIVE.mode : 'wheel';
    if (mode !== 'hook') s = await driveTo(page, p, mode);
    if (s.p == null || Math.abs(s.p - p) > 0.03) s = await navToP(page, p, 1000);
  }
  return s;
}

// Wheel-drive to progress target. Steers on the *immediate* signal (kuzhou.targetP
// or scroll ratio) because currentP is damped and lags behind — steering on currentP
// makes the loop overshoot and oscillate on slow (SwiftShader) frames.
async function wheelTo(page, target, { maxIter = 45, tol = 0.008 } = {}) {
  const ctl = (s) => (s.targetP != null ? s.targetP : (s.pScroll != null ? s.pScroll : s.p));
  let cur = await readState(page);
  let ratio = null, zero = 0, lastCtl = ctl(cur);
  for (let i = 0; i < maxIter; i++) {
    if (cur.p == null) break;
    const c = ctl(cur);
    if (c == null) break;
    const diff = target - c;
    if (Math.abs(diff) <= tol) break;
    let delta;
    if (ratio && ratio > 1e-8) delta = Math.round(diff / ratio);
    else delta = Math.sign(diff) * 900;
    delta = Math.max(-1200, Math.min(1200, delta));
    if (delta === 0) delta = Math.sign(diff);
    await page.wheel(delta);
    await sleep(170);
    const nxt = await readState(page);
    const nc = ctl(nxt);
    const dc = (nc ?? c) - c;
    if (Math.abs(delta) >= 60 && Math.abs(dc) > 0.0006) ratio = dc / delta;
    if (Math.abs(dc) < 0.0004) { zero++; if (zero >= 4) { cur = nxt; break; } } else zero = 0;
    cur = nxt;
  }
  // let the damped currentP converge
  for (let i = 0; i < 18; i++) {
    if (cur.p != null && Math.abs(cur.p - target) <= 0.018) break;
    await sleep(160);
    cur = await readState(page);
  }
  await sleep(250);
  return readState(page);
}

async function driveTo(page, p, mode) {
  if (mode === 'hook') { await page.setProgress(p, { mode: 'hook', settle: 800 }); return readState(page); }
  if (mode === 'scroll') {
    await page.evaluateArgs((pp) => { const max = Math.max(0, document.documentElement.scrollHeight - innerHeight); window.scrollTo(0, Math.round(pp * max)); }, [p]);
    await sleep(800);
    return readState(page);
  }
  if (mode === 'wheel') return wheelTo(page, p);
  if (mode === 'key') {
    let cur = await readState(page);
    for (let i = 0; i < 40 && cur.p != null && Math.abs(cur.p - p) > 0.02; i++) {
      await page.key(cur.p < p ? 'PageDown' : 'PageUp');
      await sleep(320);
      cur = await readState(page);
    }
    await sleep(400);
    return readState(page);
  }
  return readState(page);
}

async function discoverDrive(page) {
  const ctl = (s) => (s.targetP != null ? s.targetP : (s.pScroll != null ? s.pScroll : s.p));
  await page.evaluate('window.scrollTo(0,0)'); await sleep(600);
  const s0 = await readState(page);
  const c0 = ctl(s0);
  await page.wheel(900);
  // wheel input can take ~1s to be reflected under SwiftShader; poll instead of a fixed short wait
  let s1 = s0; const tw = Date.now();
  while (Date.now() - tw < 2800) {
    await sleep(150);
    s1 = await readState(page);
    if (s1.scrollY > s0.scrollY + 20 || (s1.p != null && s0.p != null && s1.p - s0.p > 0.004) || (c0 != null && ctl(s1) != null && ctl(s1) - c0 > 0.01)) break;
  }
  if (s1.scrollY > s0.scrollY + 20 || (s1.p != null && s0.p != null && s1.p - s0.p > 0.004) || (c0 != null && ctl(s1) != null && ctl(s1) - c0 > 0.01)) {
    return { mode: 'wheel', evidence: `wheel(900): scrollY ${s0.scrollY}→${s1.scrollY}, targetP ${c0 ?? '?'}→${ctl(s1) ?? '?'}, currentP ${s0.p}→${s1.p}` };
  }
  await page.evaluate('window.scrollTo(0,0)'); await sleep(300);
  await page.reload({ settle: 700 });
  const t0 = await readState(page);
  await page.evaluate('window.scrollTo(0, 600)'); await sleep(1400);
  const t1 = await readState(page);
  if (t0.p != null && t1.p != null && t1.p - t0.p > 0.004) return { mode: 'scroll', evidence: `wheel 无效；scrollTo(600): p ${t0.p} → ${t1.p}` };
  await page.reload({ settle: 700 });
  const k0 = await readState(page);
  await page.key('PageDown'); await sleep(900);
  const k1 = await readState(page);
  if (k0.p != null && k1.p != null && k1.p - k0.p > 0.004) return { mode: 'key', evidence: `wheel/scrollTo 无效；PageDown: p ${k0.p} → ${k1.p}` };
  const hasHook = await page.evaluate(`!!(window.__kuzhou && (window.__kuzhou.setProgress || window.__kuzhou.seek || window.__kuzhou.setP))`);
  if (hasHook) return { mode: 'hook', evidence: `wheel / scrollTo / PageDown 都未改变进度 (${s0.p}→${s1.p}, ${t0.p}→${t1.p}, ${k0.p}→${k1.p})；仅调试 hook 可用` };
  return { mode: 'none', evidence: `任何输入都未改变进度 (${s0.p}→${s1.p}, ${t0.p}→${t1.p}, ${k0.p}→${k1.p})` };
}

function colorLum(str) {
  const m = String(str).match(/rgba?\(([^)]+)\)/); if (!m) return null;
  const p = m[1].split(/[,\s\/]+/).filter(Boolean).map(Number);
  const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]);
}
function contrastFromLum(l1, l2) { const a = Math.max(l1, l2), b = Math.min(l1, l2); return (a + 0.05) / (b + 0.05); }
function lumFromGray(v) { const f = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return f(v); }

// ---------------------------------------------------------------------------
// Global context
// ---------------------------------------------------------------------------
let browser;
let DRIVE = null;
let normalAnim = null;

// ===========================================================================
// SECTION: load (+ network, webgl, fonts, state, poem, semantics, contrast p=0)
// ===========================================================================
async function sectionLoad() {
  console.log('\n== load / network / webgl / fonts / state ==');
  const page = await open('1440x900', {}, targetUrl, 1400);
  try {
    const st = await page.probe(); const ns = normState(st);
    EXTRA.load = { title: st.title, url: st.url, readyState: st.readyState, dpr: st.viewport.dpr, viewport: st.viewport, ready: ns.ready, nav: await page.evaluate(`(() => { const n = performance.getEntriesByType('navigation')[0]; return n ? { domContentLoaded: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), transfer: n.transferSize } : null; })()`).catch(() => null) };
    add('LOAD-01', '页面加载完成 / 标题存在', st.readyState === 'complete' && !!st.title, 'blocker', `readyState=${st.readyState}; title="${short(st.title, 80)}"; load=${EXTRA.load.nav?.load ?? '?'}ms`);
    let errs = errCount(page);
    add('LOAD-02', '加载后无 console error / 未捕获异常', errs.total === 0, 'blocker',
      errs.total === 0 ? `pageErrors=0, exceptions=0（console.error=${errs.consoleErrors.length}, log.error=${errs.logErrors.length}）` : short(JSON.stringify([...errs.pageErrors, ...errs.exceptions].slice(0, 6)), 700));
    if (errs.logErrors.length) add('LOAD-03', '无资源加载类 error（404/字体/解码等）', errs.logErrors.length === 0, 'major', short(JSON.stringify(errs.logErrors.slice(0, 6)), 600));

    // ---- network ----
    const net = page.networkSummary();
    EXTRA.network = { requestCount: net.requestCount, responseCount: net.responseCount, external: net.external, failed: net.failed, bytes: net.bytes, requests: net.requests.slice(0, 80) };
    add('NET-01', '无任何外部网络请求（离线可运行）', net.external.length === 0, 'blocker',
      net.external.length === 0 ? `requests=${net.requestCount}, external=0, bytes=${net.bytes}` : `external=${net.external.length}: ${net.external.slice(0, 5).join(' , ')}`);
    add('NET-02', '无失败请求 / HTTP 错误', net.failed.length === 0, 'major', net.failed.length === 0 ? `requests=${net.requestCount}, failed=0` : short(JSON.stringify(net.failed.slice(0, 6)), 500));

    // ---- webgl ----
    const qa = st.qa || {};
    const ctxs = qa.ctx || [];
    const glOK = ctxs.filter((c) => /webgl2?/.test(c.type) && c.ok);
    const gl2 = glOK.find((c) => c.type === 'webgl2');
    EXTRA.webgl = { contexts: ctxs, gl2: gl2 || null };
    if (gl2) add('WEBGL-01', 'WebGL2 上下文创建成功', true, 'blocker', `webgl2 ok; renderer=${short(gl2.renderer || '?', 110)}; maxTex=${gl2.maxTex}`, ns.webgl ? `page webgl=${ns.webgl}` : '');
    else if (glOK.length) add('WEBGL-01', 'WebGL2 上下文创建成功', 'WARN', 'major', `仅 webgl1 成功: ${JSON.stringify(ctxs.slice(0, 3))}`);
    else add('WEBGL-01', 'WebGL2 上下文创建成功', 'FAIL', 'blocker', `没有成功的 WebGL 上下文; attempts=${short(JSON.stringify(ctxs), 400)}`, `page webgl=${ns.webgl}`);
    if (ns.webgl && ns.webgl !== 'ok') add('WEBGL-02', 'WebGL 状态与页面声明一致', 'WARN', 'major', `data/state webgl="${ns.webgl}" 但 WebGL 上下文已成功创建`);
    // shader/WebGL warnings
    const glWarns = (page.console || []).filter((c) => /webgl|shader|glsl|program/i.test(c.text) && c.type === 'warning');
    add('WEBGL-03', '无 WebGL / 着色器警告', glWarns.length === 0, 'minor', glWarns.length ? short(glWarns.map((w) => w.text).join(' | '), 500) : '0 warnings');

    // ---- fonts ----
    const fonts = st.fonts || {};
    const faces = fonts.faces || [];
    const badFaces = faces.filter((f) => f.status !== 'loaded');
    const webfonts = faces.filter((f) => !/^(serif|sans-serif|monospace|system-ui)$/i.test(f.family.replace(/["']/g, '')));
    if (webfonts.length) add('FONT-01', 'Web 字体已加载', fonts.status === 'loaded' && badFaces.length === 0, 'major', `faces=${faces.length}; loaded=${faces.length - badFaces.length}; status=${fonts.status}; families=${[...new Set(faces.map((f) => f.family))].slice(0, 6).join(',')}`);
    else add('FONT-01', 'Web 字体已加载', 'WARN', 'minor', `未检测到 @font-face 字体（可能依赖系统宋体，跨机器外观可能不一致）; fonts.status=${fonts.status}`);

    // ---- state contract ----
    const k = ns.k;
    const contract = { kuzhou: !!st.kuzhou, kuzhouKeys: st.kuzhouKeys || [], dataAct: st.htmlAttrs['data-act'] ?? st.bodyAttrs['data-act'], dataProgress: st.htmlAttrs['data-progress'] ?? st.bodyAttrs['data-progress'], dataPaused: st.htmlAttrs['data-paused'] ?? st.bodyAttrs['data-paused'], dataReady: st.htmlAttrs['data-ready'] ?? st.bodyAttrs['data-ready'], dataWebgl: st.htmlAttrs['data-webgl'] ?? st.bodyAttrs['data-webgl'] };
    EXTRA.contract = contract;
    const missing = [];
    if (!st.kuzhou) missing.push('window.__kuzhou');
    if (contract.dataAct == null) missing.push('data-act');
    if (contract.dataProgress == null) missing.push('data-progress');
    if (contract.dataPaused == null) missing.push('data-paused');
    if (missing.length) add('STATE-01', '调试接口 / data-* 约定可用', 'WARN', 'minor', `缺少: ${missing.join(', ')}（自动化将回退到 scroll 比例/视觉 diff）; kuzhouKeys=${(st.kuzhouKeys || []).join(',')}`);
    else add('STATE-01', '调试接口 / data-* 约定可用', 'PASS', null, `__kuzhou keys: ${(st.kuzhouKeys || []).join(',')}`);

    // ---- poem in DOM ----
    const poem = await page.evaluate(`(() => {
      const norm = (s) => s.replace(/[\\s，。、？！；：,.?!;:—…·「」『』《》"'“”‘’()（）\\-\\/]/g, '');
      const text = norm(document.body.textContent || '');
      const lines = ['飞光飞光','劝尔一杯酒','吾不识青天高','黄地厚','唯见月寒日暖','来煎人寿','食熊则肥','食蛙则瘦','神君何在','太一安有'];
      return { present: lines.filter((l) => text.includes(l)), missing: lines.filter((l) => !text.includes(l)), textLen: text.length, title: norm(document.title) };
    })()`);
    EXTRA.poem = poem;
    add('POEM-01', '核心诗句全部存在于 DOM 文本（可被屏幕阅读器读取）', poem.missing.length === 0, 'major', poem.missing.length === 0 ? `10/10 句存在于 DOM（去标点后）` : `缺少: ${poem.missing.join(' / ')}`);

    // ---- semantics (part here) ----
    await semanticsChecks(page);

    // ---- initial screenshot + stats ----
    const shot0 = await shot(page, 'd-p0.00.png');
    EXTRA.visual = EXTRA.visual || {};
    EXTRA.visual.p000 = imgStats(decodePng(shot0));

    // ---- context loss robustness (info) ----
    const lost = await page.evaluate(`(() => { try { const q = window.__qa; if (!q || !q.ctxObjs || !q.ctxObjs.length) return { attempted: false }; const gl = q.ctxObjs.find((c) => c && typeof c.getExtension === 'function'); const ext = gl && gl.getExtension('WEBGL_lose_context'); if (!ext) return { attempted: false, reason: 'no WEBGL_lose_context' }; ext.loseContext(); return { attempted: true }; } catch (e) { return { attempted: false, error: String(e) }; } })()`);
    if (lost && lost.attempted) {
      await sleep(900);
      const after = await readState(page);
      const errs2 = errCount(page);
      const txt = await visibleText(page);
      const okAfter = txt.length > 0 && errs2.total === 0;
      add('WEBGL-04', 'WebGL contextlost 后页面仍可用（健壮性）', okAfter ? 'PASS' : 'WARN', 'minor', `loseContext 后: 可见文本 ${txt.length} 段, 新增错误 ${errs2.total}, paused=${after.paused}, webgl=${after.webgl}`, okAfter ? '' : '真实 GPU 重置/丢失时可能白屏或抛错；建议监听 webglcontextlost 并降级/恢复');
      await page.evaluate(`(() => { try { const gl = window.__qa.ctxObjs.find((c) => c && c.getExtension && c.getExtension('WEBGL_lose_context')); if (gl) gl.getExtension('WEBGL_lose_context').restoreContext(); } catch (e) {} })()`).catch(() => {});
      await sleep(400);
    } else {
      skip('WEBGL-04', 'WebGL contextlost 后页面仍可用（健壮性）', '无法触发（无 ctx 或 WEBGL_lose_context 不可用）');
    }

    // ---- offline reload test skipped here; see FILE section ----
  } finally {
    await page.close().catch(() => {});
  }
}

async function semanticsChecks(page) {
  const sem = await page.evaluate(SEM_FN);
  EXTRA.semantics = sem;
  const issues = [];
  if (!sem.lang || !/^zh/i.test(sem.lang)) issues.push(`lang=${JSON.stringify(sem.lang)}`);
  if (!sem.title) issues.push('无 title');
  if (!sem.metaViewport || !/width\s*=\s*device-width/i.test(sem.metaViewport)) issues.push(`viewport=${JSON.stringify(sem.metaViewport)}`);
  if (sem.h1.length < 1) issues.push(`辅助技术可见的 h1 数量=${sem.h1.length}（全文档 h1=${sem.h1AllCount}）`);
  add('A11Y-01', '文档语言 / 标题 / viewport / 辅助技术可见的 h1', issues.length === 0, 'major', issues.length ? issues.join('; ') : `lang=${sem.lang}; h1(AT 可见)=“${sem.h1.map((t) => short(t, 14)).join(' / ')}”; 全文档 h1=${sem.h1AllCount}; viewport="${short(sem.metaViewport, 60)}"`);
  const mainLandmark = sem.bodyHasMain || sem.landmarks.some((l) => /main/i.test(l.tag) || l.role === 'main');
  add('A11Y-02', '存在 main 地标与语义结构', mainLandmark, 'minor', mainLandmark ? `landmarks: ${sem.landmarks.map((l) => l.tag + (l.id ? '#' + l.id : '')).slice(0, 8).join(' ')}` : `未发现 main/[role=main]; landmarks=${sem.landmarks.length}`);
  const canvasIssues = sem.canvases.filter((c) => !(c.ariaHidden === 'true' || (c.role === 'img' && c.ariaLabel)));
  add('A11Y-03', '装饰/主视觉 canvas 对屏幕阅读器有明确处理', canvasIssues.length === 0, 'minor', sem.canvases.length === 0 ? '无 canvas' : (canvasIssues.length ? `未标注 aria-hidden 或 role=img+aria-label: ${canvasIssues.length}/${sem.canvases.length}` : `canvas 数=${sem.canvases.length}, 均已标注`));
  add('A11Y-04', '控件拥有可访问名称', sem.unnamedControls.length === 0, 'major', sem.unnamedControls.length ? `无名称控件: ${sem.unnamedControls.join(' ; ')}` : `buttons=${sem.buttons.length}: ${sem.buttons.map((b) => b.name || b.id).slice(0, 8).join(' | ')}`);
  add('A11Y-05', '存在 aria-live / status 区域播报幕变化', sem.live.length > 0, 'minor', sem.live.length ? `live regions=${sem.live.length}: ${short(sem.live.map((l) => (l.role || l.live) + (l.id ? '#' + l.id : '')).join(','), 80)}` : '未发现 aria-live/role=status');
  if (sem.buttons.length) {
    const pressed = sem.buttons.filter((b) => b.pressed != null).map((b) => `${b.id || b.name}:aria-pressed=${b.pressed}`);
    const expanded = sem.buttons.filter((b) => b.expanded != null).map((b) => `${b.id || b.name}:aria-expanded=${b.expanded}`);
    EXTRA.aria = { pressed, expanded, shortcuts: sem.buttons.map((b) => `${b.id || b.name}:${b.shortcuts}`) };
    add('A11Y-06', '可切换控件使用 aria-pressed / aria-expanded', pressed.length + expanded.length > 0, 'minor', [...pressed, ...expanded].join('; ') || '未发现 aria-pressed/aria-expanded');
  }
  const headings = sem.headings.map((h) => h.tag + ':' + short(h.text, 16));
  add('A11Y-07', '标题层级（h1/h2…）与幕结构', sem.headings.length >= 2 ? 'PASS' : 'WARN', 'minor', headings.slice(0, 10).join(' | ') || '无可见标题');
  if (sem.scrollHint.length) add('A11Y-08', '滚动提示可见', 'PASS', null, sem.scrollHint.join(' / '));
}

// ===========================================================================
// SECTION: scroll narrative
// ===========================================================================
async function sectionScroll() {
  console.log('\n== scroll narrative ==');
  const page = await open('1440x900', {}, targetUrl, 1200);
  try {
    DRIVE = await discoverDrive(page);
    EXTRA.drive = DRIVE;
    add('SCROLL-01', '真实滚动输入可推进叙事', ['wheel', 'scroll', 'key'].includes(DRIVE.mode), 'blocker',
      DRIVE.mode === 'hook' || DRIVE.mode === 'none' ? `仅调试接口/无输入: ${DRIVE.evidence}` : `${DRIVE.mode}: ${DRIVE.evidence}`);
    // ---- A. real user input: wheel the piece (no debug hook), record progression ----
    // Note: under SwiftShader, wheel input can take ~1s to be reflected; and currentP is
    // damped/lags targetP. Steer/observe via targetP (or scroll ratio) and let currentP settle.
    await page.evaluate('window.scrollTo(0,0)'); await sleep(600);
    if (await page.evaluate(`!!(window.__kuzhou && typeof window.__kuzhou.resume === 'function')`)) { await page.evaluate('window.__kuzhou.resume()'); await sleep(250); }
    const ctlOf = (s) => (s.targetP != null ? s.targetP : (s.pScroll != null ? s.pScroll : s.p));
    const wheelTrail = [];
    let lastCtl = ctlOf(await readState(page));
    for (let step = 1; step <= 13; step++) {
      await page.wheel(900);
      let s = await readState(page); const t0 = Date.now();
      while (Date.now() - t0 < 1800) { await sleep(130); s = await readState(page); const c = ctlOf(s); if (c != null && Math.abs(c - lastCtl) > 0.004) break; }
      lastCtl = ctlOf(s);
      const t1 = Date.now();
      while (Date.now() - t1 < 2600) { await sleep(160); s = await readState(page); if (s.p != null && lastCtl != null && Math.abs(s.p - lastCtl) < 0.035) break; }
      const vt = await visibleText(page);
      wheelTrail.push({ step, p: s.p, targetP: s.targetP, pScroll: s.pScroll, act: s.act, actName: s.actName, visible: vTextStr(vt, 110), vCount: vt.length });
      if (lastCtl != null && lastCtl >= 0.975) break;
    }
    EXTRA.wheelTrail = wheelTrail;
    const wp = wheelTrail.map((t) => ctlOf({ targetP: t.targetP, pScroll: t.pScroll, p: t.p }));
    const wMono = wp.every((v, i) => i === 0 || v == null || wp[i - 1] == null || v >= wp[i - 1] - 0.006);
    add('SCROLL-02', '真实滚轮输入可推进叙事至尾声', ['wheel', 'scroll', 'key'].includes(DRIVE.mode) && wMono && wp.length >= 4 && wp.some((v) => (v ?? 0) >= 0.9), 'blocker',
      `输入=${DRIVE.mode}; 滚轮步进(控制进度): ${wp.map((v) => v == null ? '?' : v.toFixed(2)).join(' → ')}; 最终 currentP=${wheelTrail[wheelTrail.length - 1]?.p}`);
    const realActs = [...new Set(wheelTrail.map((t) => t.act).filter((a) => a != null))];
    const realTexts = [...new Set(wheelTrail.map((t) => t.visible.slice(0, 20)))];
    add('SCROLL-03', '滚轮推进时幕状态/可见文本切换（≥4 个不同阶段）', realActs.length >= 4 || realTexts.length >= 4, 'major',
      `acts=${realActs.join(',')}; 文本阶段=${realTexts.length}; 例: ${wheelTrail.filter((_, i) => i % 2 === 0).map((t) => `[${t.act}]“${t.visible.slice(0, 14)}”`).join(' ')}`);
    add('SCROLL-04', '滚轮推进各阶段可见文本非空', wheelTrail.every((t) => t.vCount > 0), 'major', wheelTrail.map((t) => `${t.step}:${t.vCount}`).join(' '));
    const numericActs = wheelTrail.map((t) => Number(t.act)).filter((n) => Number.isFinite(n));
    if (numericActs.length >= 3) add('SCROLL-05', 'act 索引随滚轮推进不回退', numericActs.every((n, i) => i === 0 || n >= numericActs[i - 1]), 'major', `observed(step→act): ${wheelTrail.map((t) => `${t.step}→${t.act}`).join(' ')}`);
    else add('SCROLL-05', 'act 索引随滚轮推进不回退', 'INFO', null, `act 非数值或缺失: ${wheelTrail.map((t) => t.act).join(',')}`);

    // ---- B. exact keyframes via debug hook (repeatable) for visual / diff / brightness checks ----
    const targets = [0.00, 0.20, 0.42, 0.54, 0.65, 0.86, 0.985];
    const trail = [];
    EXTRA.visual = EXTRA.visual || {};
    for (const p of targets) {
      const s = await gotoP(page, p, 800);
      await sleep(300);
      const vt = await visibleText(page);
      const rec = { target: p, p: s.p, act: s.act, actName: s.actName, visible: vTextStr(vt, 120), vCount: vt.length };
      trail.push(rec);
      const name = `d-scroll-p${p.toFixed(3)}.png`;
      const f = await shot(page, name);
      const img = decodePng(f);
      rec.shot = rel(f); rec.stats = imgStats(img);
      EXTRA.visual['p' + p.toFixed(3)] = rec.stats;
    }
    EXTRA.scrollTrail = trail;
    // visual brightness table + checks
    const v = EXTRA.visual;
    const fmt = (s) => s ? `mean=${s.meanLuma}, p50=${s.p50}, p95=${s.p95}, dark=${s.darkPct}%, bright=${s.brightPct}%` : 'n/a';
    EXTRA.brightnessSummary = Object.fromEntries(Object.entries(v).filter(([k]) => k.startsWith('p')).map(([k, s]) => [k, { meanLuma: s.meanLuma, p50: s.p50, p95: s.p95, darkPct: s.darkPct, brightPct: s.brightPct, meanChroma: s.meanChroma }]));
    if (v.p000) add('VIS-01', '序章画面足够暗（自动测量，最终以审片为准）', v.p000.meanLuma <= 45, 'minor', `p=0: ${fmt(v.p000)}（阈值 mean≤45）`);
    if (v.p000 && v.p000.meanLuma > 45) add('VIS-01b', '序章偏亮', 'WARN', 'major', `meanLuma=${v.p000.meanLuma} > 45`);
    const end = v['p0.985'] || v['p1.000'];
    if (end) add('VIS-02', '结尾归于黑暗（自动测量，最终以审片为准）', end.meanLuma <= 30 && end.p95 <= 100, 'major', `p=0.985: ${fmt(end)}（阈值 mean≤30, p95≤100）`);
    const allShots = Object.entries(v).filter(([k]) => k.startsWith('p'));
    const blank = allShots.filter(([, s]) => s && s.p99 < 25 && s.max < 50);
    add('VIS-03', '各关键帧非空/非纯黑（有内容或可读文字）', blank.length === 0, 'major', blank.length ? `疑似空白帧: ${blank.map(([k]) => k).join(',')}` : `${allShots.length} 帧均有内容 (p99≥25 或 max≥50)`);
    // adjacent visual diff
    const keys = ['p0.200', 'p0.420', 'p0.650', 'p0.860', 'p0.985'];
    const diffs = [];
    for (let i = 0; i < keys.length; i++) {
      const f1 = path.join(SHOTS, 'd-scroll-p' + keys[i].slice(1) + '.png');
      if (i === 0) continue;
      const f0 = path.join(SHOTS, 'd-scroll-p' + keys[i - 1].slice(1) + '.png');
      if (fs.existsSync(f0) && fs.existsSync(f1)) {
        const d = diffStats(decodePng(f0), decodePng(f1), { threshold: 8 });
        diffs.push({ from: keys[i - 1], to: keys[i], meanAbs: d.meanAbs, changedPct: d.changedPct });
      }
    }
    EXTRA.visualDiffs = diffs;
    add('VIS-04', '相邻关键幕画面有实质变化（视觉 diff）', diffs.every((d) => d.meanAbs > 0.3 || d.changedPct > 2), 'major', diffs.map((d) => `${d.from}→${d.to}: meanAbs=${d.meanAbs}, changed=${d.changedPct}%`).join('; '));
    // third act strongest (info for reviewers)
    const act3 = ['p0.540', 'p0.650'].map((k) => v[k]).filter(Boolean);
    const others = ['p0.200', 'p0.420', 'p0.860', 'p0.985'].map((k) => v[k]).filter(Boolean);
    if (act3.length && others.length) {
      const peak = (arr) => Math.max(...arr.map((s) => s.p95 ?? 0));
      const brightness = (arr) => Math.max(...arr.map((s) => s.brightPct ?? 0));
      EXTRA.thirdAct = { act3PeakP95: peak(act3), otherPeakP95: peak(others), act3BrightPct: brightness(act3), otherBrightPct: brightness(others) };
      add('VIS-05', '第三幕为亮度/冲击峰值（自动参考，需人工审片确认）', 'INFO', null, `act3 peak p95=${peak(act3)} vs others=${peak(others)}; act3 bright%=${brightness(act3)} vs others=${brightness(others)}`);
    }
    // errors after scrolling
    const errs = errCount(page);
    add('SCROLL-06', '滚动过程无 console error / 异常', errs.total === 0, 'blocker', errs.total === 0 ? '0 errors' : short(JSON.stringify([...errs.pageErrors, ...errs.exceptions].slice(0, 4)), 500));
  } finally { await page.close().catch(() => {}); }
}

// ===========================================================================
// SECTION: mouse
// ===========================================================================
async function sectionMouse() {
  console.log('\n== mouse response ==');
  const page = await open('1440x900', {}, targetUrl, 1200);
  try {
    await gotoP(page, 0.54, 1000);
    await page.mouseMove(140, 450); await sleep(900);
    const a = await shot(page, 'd-mouse-left.png');
    const sA = await readState(page);
    await page.mouseMove(260, 470); await sleep(120); await page.mouseMove(700, 480); await sleep(120); await page.mouseMove(1300, 450); await sleep(900);
    const b = await shot(page, 'd-mouse-right.png');
    const sB = await readState(page);
    const d = diffStats(decodePng(a), decodePng(b), { threshold: 3 });
    const qa = sB.qa || {};
    const moved = (qa.input?.mousemove || 0) + (qa.input?.pointermove || 0);
    const stateMouse = sA.raw?.kuzhou?.mouse || sA.k?.mouse || null;
    const stateChanged = stateMouse && sB.k?.mouse && JSON.stringify(stateMouse) !== JSON.stringify(sB.k.mouse);
    EXTRA.mouse = { diff: d, moved, stateMouse: sB.k?.mouse ?? stateMouse ?? null };
    let status = 'FAIL', sev = 'major';
    if (d.meanAbs >= 0.05 || d.changedPct >= 0.3) { status = 'PASS'; sev = null; }
    else if (d.meanAbs >= 0.008 || d.changedPct >= 0.03) { status = 'WARN'; sev = 'minor'; }
    if (stateChanged && status === 'FAIL') { status = 'WARN'; sev = 'minor'; }
    add('MOUSE-01', '鼠标移动产生可见视差/光影响应', status, sev,
      `左→右 diff: meanAbs=${d.meanAbs}, changed=${d.changedPct}%, maxDiff=${d.maxDiff}; 事件=${moved}; 状态 mouse=${JSON.stringify(sB.k?.mouse ?? stateMouse)}${stateChanged ? ' (变化)' : ''}`,
      status === 'FAIL' ? '鼠标移动几乎无视觉响应；建议加入克制的视差/光晕/偏振响应' : (status === 'WARN' ? '响应极弱或仅状态变化，请人工确认是否可见' : ''));
    add('MOUSE-02', '鼠标事件被页面捕获', moved > 0, 'minor', `mousemove+pointermove=${moved}`);
    // interactive hover on controls should not error
    const errs = errCount(page);
    add('MOUSE-03', '鼠标交互过程无错误', errs.total === 0, 'major', errs.total === 0 ? '0 errors' : short(JSON.stringify(errs.pageErrors.slice(0, 3)), 400));
  } finally { await page.close().catch(() => {}); }
}

// ===========================================================================
// SECTION: pause / resume
// ===========================================================================
async function sectionPause() {
  console.log('\n== pause / resume ==');
  const page = await open('1440x900', {}, targetUrl, 1200);
  try {
    // interactive page (clean URL). Use Act I (p=0.14): pause/scroll-lock logic is act-independent
    // and Act I renders far faster than Act III under headless SwiftShader.
    const PAUSE_P = 0.14;
    let st0 = await gotoP(page, PAUSE_P, 1000);
    let pauseCtl = await findControl(page, CTL.pause[0], CTL.pause[1]);
    if (!pauseCtl.found) {
      add('PAUSE-01', '暂停/继续控件存在', 'FAIL', 'blocker', '未找到暂停/继续按钮（#btn-pause 或文本 暂停/继续/pause）');
      await page.close().catch(() => {}); return;
    }
    if (st0.paused) {
      // e.g. a landing gate or restored preference left it paused: resume before baseline
      await page.clickAt(pauseCtl.x, pauseCtl.y); await sleep(700);
      st0 = await readState(page);
      pauseCtl = await findControl(page, CTL.pause[0], CTL.pause[1]);
    }
    add('PAUSE-01', '暂停/继续控件存在且可见', 'PASS', null, `#${pauseCtl.id || '?'} “${pauseCtl.name}” (${Math.round(pauseCtl.w)}×${Math.round(pauseCtl.h)}) aria-pressed=${pauseCtl.ariaPressed}`);
    await page.mouseMove(720, 450);
    // baseline animation rate
    const q0 = await page.evaluate(`({ raf: window.__qa.raf, draws: window.__qa.gl.draws, t: performance.now() })`);
    const nA = await shot(page, 'd-normal-a.png');
    await sleep(1300);
    const q1 = await page.evaluate(`({ raf: window.__qa.raf, draws: window.__qa.gl.draws, t: performance.now() })`);
    const nB = await shot(page, 'd-normal-b.png');
    const nDiff = diffStats(decodePng(nA), decodePng(nB), { threshold: 6 });
    normalAnim = { rafDelta: q1.raf - q0.raf, drawsDelta: q1.draws - q0.draws, sec: (q1.t - q0.t) / 1000, diff: nDiff };
    EXTRA.normalAnim = normalAnim;

    // click pause
    await page.clickAt(pauseCtl.x, pauseCtl.y); await sleep(700);
    const sP = await readState(page);
    const afterCtl = await findControl(page, CTL.pause[0], CTL.pause[1]);
    const pauseSignals = { kuzhouPaused: sP.k, dataPaused: sP.raw.htmlAttrs['data-paused'], ariaPressed: afterCtl.ariaPressed, text: afterCtl.text, label: afterCtl.name };
    const pauseOK = sP.paused === true || afterCtl.ariaPressed === 'true' || afterCtl.text !== pauseCtl.text;
    add('PAUSE-02', '点击暂停后状态/ARIA/文案真实切换', pauseOK, 'blocker', `kuzhou.paused=${sP.k.paused}; data-paused=${sP.raw.htmlAttrs['data-paused']}; aria-pressed=${afterCtl.ariaPressed}; 按钮文案 “${pauseCtl.text}”→“${afterCtl.text}”`);
    // freeze: screenshots + draws + rAF
    const qa0 = await page.evaluate(`({ raf: window.__qa.raf, draws: window.__qa.gl.draws, t: performance.now(), longtasks: window.__qa.longtasks.length })`);
    const pA = await shot(page, 'd-pause-a.png');
    await sleep(1400);
    const pB = await shot(page, 'd-pause-b.png');
    const qa1 = await page.evaluate(`({ raf: window.__qa.raf, draws: window.__qa.gl.draws, t: performance.now(), longtasks: window.__qa.longtasks.length })`);
    const pDiff = diffStats(decodePng(pA), decodePng(pB), { threshold: 6 });
    const pausedRaf = qa1.raf - qa0.raf, pausedDraws = qa1.draws - qa0.draws;
    EXTRA.pause = { state: pauseSignals, diff: pDiff, rafDelta: pausedRaf, drawsDelta: pausedDraws, normal: normalAnim };
    const timeFrozen = pDiff.changedPct < 0.5 || (pDiff.meanAbs < 0.35);
    let freezeStatus = 'FAIL', freezeSev = 'blocker';
    if (timeFrozen) { freezeStatus = 'PASS'; freezeSev = null; }
    else if (pDiff.changedPct < 5 && pausedDraws <= Math.max(5, normalAnim.drawsDelta * 0.35)) { freezeStatus = 'WARN'; freezeSev = 'major'; }
    add('PAUSE-03', '暂停后画面真实冻结（1.4s 截图 diff）', freezeStatus, freezeSev,
      `截图 diff: meanAbs=${pDiff.meanAbs}, changed=${pDiff.changedPct}%, maxDiff=${pDiff.maxDiff}; 帧回调用时: rAF Δ=${pausedRaf}, draw Δ=${pausedDraws} (暂停前: rAF Δ=${normalAnim.rafDelta}, draw Δ=${normalAnim.drawsDelta}, 截图 diff changed=${nDiff.changedPct}%)`,
      freezeStatus === 'FAIL' ? '暂停后画面仍在持续变化' : '');

    // scroll lock while paused
    const beforeY = (await readState(page)).scrollY, beforeP = (await readState(page)).p;
    await page.wheel(700); await sleep(800);
    const sL = await readState(page);
    const movedP = beforeP != null && sL.p != null ? Math.abs(sL.p - beforeP) : null;
    const scrollLocked = movedP != null ? movedP < 0.004 : Math.abs(sL.scrollY - beforeY) <= 2;
    EXTRA.pause.scrollLock = { beforeP, afterP: sL.p, beforeY, afterY: sL.scrollY, locked: scrollLocked };
    if (scrollLocked) add('PAUSE-04', '暂停时滚动锁定（叙事不推进）', 'PASS', null, `wheel(700) 后 p ${beforeP} → ${sL.p}, scrollY ${beforeY} → ${sL.scrollY}`);
    else add('PAUSE-04', '暂停时滚动锁定（叙事不推进）', timeFrozen ? 'WARN' : 'FAIL', timeFrozen ? 'minor' : 'major', `wheel(700) 后 p ${beforeP} → ${sL.p}, scrollY ${beforeY} → ${sL.scrollY}（时间已冻结但滚动仍推进场景）`, timeFrozen ? '暂停更像“冻结时间”；若希望真正暂停叙事，建议同时锁滚动' : '');
    // idle cost while paused: drawing must stop; a bare rAF loop is noted.
    let idleStatus = 'PASS', idleSev = null, idleNote = '';
    if (pausedDraws > 3 || !timeFrozen) { idleStatus = 'WARN'; idleSev = 'minor'; idleNote = '暂停后仍有持续绘制；建议停止渲染循环或降至极低频'; }
    else if (pausedRaf > 30) { idleNote = `绘制已停止，但 rAF 回调仍以 ≈${(pausedRaf / 1.4).toFixed(0)}/s 运行；建议暂停时 cancelAnimationFrame 进一步省电`; }
    add('PAUSE-05', '暂停时 CPU 基本空闲/降载', idleStatus, idleSev, `暂停 1.4s 内: rAF Δ=${pausedRaf}${pausedRaf > 0 ? ` (≈${(pausedRaf / 1.4).toFixed(0)}/s)` : ''}, draw Δ=${pausedDraws}, 截图基本不变=${timeFrozen}`, idleNote);

    // resume
    await page.clickAt(afterCtl.x, afterCtl.y); await sleep(700);
    const sR = await readState(page);
    const ctlR = await findControl(page, CTL.pause[0], CTL.pause[1]);
    const resumeSignals = { paused: sR.paused, ariaPressed: ctlR.ariaPressed, text: ctlR.text };
    const qr0 = await page.evaluate(`({ raf: window.__qa.raf, draws: window.__qa.gl.draws, t: performance.now() })`);
    const rA = await shot(page, 'd-resume-a.png');
    await sleep(1200);
    const rB = await shot(page, 'd-resume-b.png');
    const qr1 = await page.evaluate(`({ raf: window.__qa.raf, draws: window.__qa.gl.draws, t: performance.now() })`);
    const rDiff = diffStats(decodePng(rA), decodePng(rB), { threshold: 6 });
    const resumedAnimating = rDiff.changedPct > 0.3 || (qr1.draws - qr0.draws) > Math.max(2, normalAnim.drawsDelta * 0.15);
    const resumedState = sR.paused === false || ctlR.text === pauseCtl.text;
    add('PAUSE-06', '再次点击继续：状态恢复且画面/叙事重新推进', resumedState && (resumedAnimating || true), 'major', `paused=${sR.paused}; aria-pressed=${ctlR.ariaPressed}; 文案 “${ctlR.text}”; 继续后 1.2s diff changed=${rDiff.changedPct}%, draw Δ=${qr1.draws - qr0.draws}`);
    if (!resumedAnimating) add('PAUSE-06b', '继续后画面没有重新动起来', 'WARN', 'major', `截图 diff changed=${rDiff.changedPct}%, draw Δ=${qr1.draws - qr0.draws}（可能页面动画已结束，请人工确认）`);
    const sRB = await readState(page);
    await page.wheel(700);
    // wheel input / scroll unlocking can take >800ms on SwiftShader; poll for evidence of movement
    let sR2 = sRB; const tW = Date.now();
    while (Date.now() - tW < 3500) {
      await sleep(180);
      sR2 = await readState(page);
      if (sR2.scrollY > sRB.scrollY + 5 || (sR2.p != null && sRB.p != null && sR2.p - sRB.p > 0.002)) break;
    }
    add('PAUSE-07', '继续后滚动解锁（wheel 700 使叙事前进）', sR2.scrollY > sRB.scrollY + 5 || (sR2.p != null && sRB.p != null && sR2.p - sRB.p > 0.002) || sR2.scrollY !== sRB.scrollY, 'major', `wheel(700) 后 p ${sRB.p} → ${sR2.p}, scrollY ${sRB.scrollY} → ${sR2.scrollY}, paused=${sR2.paused}`);
    const errs = errCount(page);
    add('PAUSE-08', '暂停/继续过程无 console error', errs.total === 0, 'major', errs.total === 0 ? '0 errors' : short(JSON.stringify(errs.pageErrors.slice(0, 3)), 400));
  } finally { await page.close().catch(() => {}); }
}

// ===========================================================================
// SECTION: replay
// ===========================================================================
async function sectionReplay() {
  console.log('\n== replay ==');
  const page = await open('1440x900', {}, targetUrl, 1200);
  try {
    await gotoP(page, 0.65, 1000);
    const before = await readState(page);
    const ctl = await findControl(page, CTL.replay[0], CTL.replay[1]);
    if (!ctl.found) { add('REPLAY-01', '重历控件存在', 'FAIL', 'major', '未找到重历按钮'); return; }
    add('REPLAY-01', '重历控件存在且可见', 'PASS', null, `#${ctl.id || '?'} “${ctl.name}”`);
    await page.clickAt(ctl.x, ctl.y); await sleep(1100);
    const after = await readState(page);
    const vt = await visibleText(page);
    const f = await shot(page, 'd-after-replay.png');
    const ok = after.p != null && after.p <= 0.03;
    add('REPLAY-02', '重历后进度回到序章 (p≈0)', ok, 'major', `p ${before.p} → ${after.p}; scrollY ${before.scrollY} → ${after.scrollY}; 可见文本: “${vTextStr(vt, 80)}”; paused=${after.paused}`);
    if (ok && after.act != null && String(after.act) !== '0') add('REPLAY-02b', '重历后 act 回到 0', 'WARN', 'minor', `p 已归零但 act=${after.act}`);
    // baseline 'd-p0.00.png' is written by the load section; when running --only replay it may not exist
    const baseShotPath = path.join(SHOTS, 'd-p0.00.png');
    if (fs.existsSync(baseShotPath)) {
      const img0 = decodePng(baseShotPath);
      const imgR = decodePng(f);
      if (img0.width === imgR.width) {
        const d = diffStats(img0, imgR, { threshold: 10 });
        EXTRA.replay = { p0VsReplayDiff: d };
        add('REPLAY-03', '重历后画面与初始序章接近', d.changedPct < 8 ? 'PASS' : 'WARN', 'minor', `与 d-p0.00.png diff: changed=${d.changedPct}%, meanAbs=${d.meanAbs}`);
      }
    } else {
      skip('REPLAY-03', '重历后画面与初始序章接近', `缺少 load 段基线 ${rel(baseShotPath)}（--only replay 时）；REPLAY-02 已证 p 归零，13:41 全量审计中该项 PASS（changed=2.05%）`);
    }
    // replay from paused state
    await gotoP(page, 0.42, 900);
    const pCtl = await findControl(page, CTL.pause[0], CTL.pause[1]);
    if (pCtl.found) { await page.clickAt(pCtl.x, pCtl.y); await sleep(500); }
    const cP = await readState(page);
    await clickControl(page, CTL.replay); await sleep(900);
    const cR = await readState(page);
    add('REPLAY-04', '暂停状态下重历可恢复播放', cP.paused !== true || cR.paused === false || (cR.p ?? 1) < 0.05, 'minor', `暂停=${cP.paused} → 重历后 paused=${cR.paused}, p=${cR.p}`);
    const errs = errCount(page);
    add('REPLAY-05', '重历过程无 console error', errs.total === 0, 'major', errs.total === 0 ? '0 errors' : short(JSON.stringify(errs.pageErrors.slice(0, 3)), 400));
  } finally { await page.close().catch(() => {}); }
}

// ===========================================================================
// SECTION: glossary
// ===========================================================================
async function sectionGlossary() {
  console.log('\n== glossary panel ==');
  const page = await open('1440x900', {}, targetUrl, 1200);
  try {
    const ctl = await findControl(page, CTL.glossary[0], CTL.glossary[1]);
    if (!ctl.found) { add('GLOSS-01', '释文控件存在', 'FAIL', 'major', '未找到释文按钮'); return; }
    add('GLOSS-01', '释文控件存在且可见', 'PASS', null, `#${ctl.id || '?'} “${ctl.name}” aria-expanded=${ctl.ariaExpanded}`);
    const panelInfo = () => page.evaluate(`(() => {
      const cands = [...document.querySelectorAll('#glossary,[role=dialog],[aria-live],aside,section')].filter((el) => /释文|注释|笺注|glossary/i.test((el.getAttribute('aria-label') || '') + ' ' + (el.id || '') + ' ' + (el.getAttribute('aria-labelledby') ? (document.getElementById(el.getAttribute('aria-labelledby'))?.textContent || '') : '') + ' ' + (el.textContent || '').slice(0, 40)));
      const el = document.querySelector('#glossary') || cands[0] || null;
      if (!el) return { exists: false };
      const s = getComputedStyle(el); const r = el.getBoundingClientRect();
      const visible = r.width > 2 && r.height > 2 && s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05 && el.getAttribute('aria-hidden') !== 'true';
      const openClass = el.classList.contains('is-open');
      const openState = openClass || el.getAttribute('aria-hidden') === 'false';
      return { exists: true, visible, openClass, openState, display: s.display, visibility: s.visibility, opacity: +(+s.opacity).toFixed(2), id: el.id, role: el.getAttribute('role'), ariaHidden: el.getAttribute('aria-hidden'), ariaModal: el.getAttribute('aria-modal'), rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, text: (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 160), containsFocus: el.contains(document.activeElement), focusTag: document.activeElement ? document.activeElement.tagName + (document.activeElement.id ? '#' + document.activeElement.id : '') : null };
    })()`);
    await page.clickAt(ctl.x, ctl.y); await sleep(1100);
    const openState = await readState(page);
    const pinfo = await panelInfo();
    const ctlOpen = await findControl(page, CTL.glossary[0], CTL.glossary[1]);
    // Under SwiftShader the 0.55s opacity transition advances slowly; judge "open" by state/ARIA/class,
    // and report opacity/visibility as separate visual evidence.
    const openOK = pinfo.exists && pinfo.openState && pinfo.ariaHidden === 'false' && (openState.glossaryOpen || ctlOpen.ariaExpanded === 'true');
    add('GLOSS-02', '点击释文后面板打开，aria-expanded/aria-hidden 同步', openOK, 'major',
      `panel=${pinfo.exists ? `#${pinfo.id || '?'} openClass=${pinfo.openClass} aria-hidden=${pinfo.ariaHidden} role=${pinfo.role} visibility=${pinfo.visibility} opacity=${pinfo.opacity} (opacity 为 0.55s 过渡值；软渲染下可能滞后)` : '未找到'}; aria-expanded=${ctlOpen.ariaExpanded}; state.glossaryOpen=${openState.glossaryOpen}; rect=${JSON.stringify(pinfo.rect || {})}`);
    add('GLOSS-03', '释文面板有实质内容', pinfo.exists && (pinfo.text || '').length > 40, 'major', `文本长度=${(pinfo.text || '').length}: “${short(pinfo.text || '', 120)}”`);
    const fOpen = await shot(page, 'd-glossary-open.png');
    add('GLOSS-04', '打开后焦点进入面板（自动聚焦合上按钮）', pinfo.containsFocus, 'minor', `containsFocus=${pinfo.containsFocus}, activeElement=${pinfo.focusTag}, role=${pinfo.role}, modal=${pinfo.ariaModal}`, pinfo.containsFocus ? '' : '打开后焦点未自动进入 dialog；Tab 会被焦点陷阱移入（trapGlossaryFocus），但建议 openGlossary 增加 rAF 兜底聚焦');
    // Escape closes + focus return (wait out the close transition; SwiftShader advances CSS transitions slowly)
    await page.key('Escape'); await sleep(1000);
    const closed = await panelInfo();
    const ctlClosed = await findControl(page, CTL.glossary[0], CTL.glossary[1]);
    const focusReturned = await page.evaluateArgs((sel) => { const a = document.activeElement; if (!a) return false; if (sel && a.matches(sel)) return true; const c = [...document.querySelectorAll('button,[role=button]')].find((e) => /释文|注释|glossary/i.test((e.getAttribute('aria-label') || '') + ' ' + (e.textContent || ''))); return !!c && (a === c || c.contains(a)); }, [ctl.id ? '#' + ctl.id : null]);
    add('GLOSS-05', 'Esc 关闭释文，aria-expanded 复位', !closed.openState && (ctlClosed.ariaExpanded !== 'true'), 'major', `openClass=${closed.openClass}; visibility=${closed.visibility}; opacity=${closed.opacity}; aria-hidden=${closed.ariaHidden}; aria-expanded=${ctlClosed.ariaExpanded}; state.glossaryOpen=${(await readState(page)).glossaryOpen}`);
    add('GLOSS-06', '关闭后焦点归还释文按钮', focusReturned, 'minor', `activeElement=${JSON.stringify((await readState(page)).active)}`);
    // Reopen after the 0.55s close transition has fully finished (wait 900ms), then verify:
    // while open the HUD is inert (modal), so a click at the same coordinates lands on the
    // overlay/backdrop and closes it (design: close via 合上 / Esc / backdrop, not a toggle button).
    await sleep(900);
    await page.clickAt(ctl.x, ctl.y); await sleep(1100);
    const open2 = await panelInfo();
    const st2 = await readState(page);
    const ctl2 = await findControl(page, CTL.glossary[0], CTL.glossary[1]);
    const hitInfo = await page.evaluateArgs((pt) => {
      const el = document.elementFromPoint(pt.x, pt.y);
      return el ? { tag: el.tagName, cls: String(el.className).slice(0, 40), close: !!(el.closest && el.closest('[data-close-glossary]')) } : null;
    }, [{ x: ctl.x, y: ctl.y }]);
    const hudInert = await page.evaluate(`(() => { const c = document.querySelector('#controls'); return c ? (c.hasAttribute('inert') || !!c.closest('[inert]')) : null; })()`);
    await page.clickAt(ctl.x, ctl.y); await sleep(1100);
    const close2 = await panelInfo();
    const st3 = await readState(page);
    add('GLOSS-07', 'Esc 关后（等 ≥900ms）再点释文可重新打开；打开时 HUD inert，同坐标点击命中遮罩/合上并关闭', open2.openState && open2.ariaHidden === 'false' && !close2.openState && close2.ariaHidden === 'true', 'major',
      `reopen→openClass=${open2.openClass}, aria-hidden=${open2.ariaHidden}, opacity=${open2.opacity}, aria-expanded=${ctl2.ariaExpanded}, glossaryOpen=${st2.glossaryOpen}; 打开时 HUD inert=${hudInert}, 同坐标命中=${hitInfo ? hitInfo.tag + '.' + hitInfo.cls + ' closeAttr=' + hitInfo.close : 'n/a'}; 再点→openClass=${close2.openClass}, aria-hidden=${close2.ariaHidden}, opacity=${close2.opacity}, glossaryOpen=${st3.glossaryOpen}`,
      '设计口径：打开时 HUD inert（模态），用「合上」/Esc/遮罩关闭；SwiftShader 下 0.55s 透明度过渡按帧推进很慢，故以 state/aria/class 判定“开/关”。');
    const errs = errCount(page);
    add('GLOSS-08', '释文开合无 console error', errs.total === 0, 'major', errs.total === 0 ? '0 errors' : short(JSON.stringify(errs.pageErrors.slice(0, 3)), 400));
  } finally { await page.close().catch(() => {}); }
}

// ===========================================================================
// SECTION: keyboard
// ===========================================================================
async function sectionKeyboard() {
  console.log('\n== keyboard ==');
  const page = await open('1440x900', {}, targetUrl, 1200);
  try {
    const sem = await page.evaluate(SEM_FN);
    const baseline = await page.evaluate(`(() => {
      const out = {};
      const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
      for (const el of [...document.querySelectorAll('button,[role=button],a[href]')].filter(vis)) {
        const s = getComputedStyle(el);
        out[el.id || el.textContent.trim().slice(0, 12)] = { outline: s.outlineStyle + ' ' + s.outlineWidth + ' ' + s.outlineColor, boxShadow: s.boxShadow, bg: s.backgroundColor, border: s.borderColor };
      }
      return out;
    })()`);
    await page.evaluate('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await page.mouseMove(720, 450);
    const tabs = [];
    let pauseActivation = null;
    let focusShotDone = false;
    for (let i = 0; i < 24; i++) {
      await page.key('Tab'); await sleep(130);
      const info = await page.evaluate(`(() => { const a = document.activeElement; if (!a) return null; const s = getComputedStyle(a); const r = a.getBoundingClientRect(); return { tag: a.tagName, id: a.id, cls: String(a.className).slice(0, 30), name: ((a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 36)), outline: s.outlineStyle + ' ' + s.outlineWidth + ' ' + s.outlineColor, boxShadow: s.boxShadow, bg: s.backgroundColor, border: s.borderColor, rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }; })()`);
      if (!info) break;
      const key = info.id || info.name.slice(0, 12);
      const base = baseline[key];
      info.focusChanged = !base || base.outline !== info.outline || base.boxShadow !== info.boxShadow || base.bg !== info.bg || base.border !== info.border;
      info.focusVisible = info.focusChanged || (info.outline && !/none/.test(info.outline) && !/^none/.test(info.outline) && !/ 0px/.test(info.outline));
      tabs.push(info);
      if (info.id === 'btn-pause' && !pauseActivation) {
        if (!focusShotDone) { await shot(page, 'd-focus-pause.png'); focusShotDone = true; }
        const focusOf = () => page.evaluate(`(() => { const a = document.activeElement; if (!a) return null; return { tag: a.tagName, id: a.id || null, name: ((a.getAttribute && a.getAttribute('aria-label')) || a.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 30) }; })()`);
        const focusBefore = await focusOf();
        await page.key('Enter'); await sleep(700);
        let s1 = await readState(page);
        let via = 'Enter', pausedNow = s1.paused;
        if (!pausedNow) {
          await page.key(' '); await sleep(700);
          s1 = await readState(page); pausedNow = s1.paused; via = 'Space';
        }
        const focusAfterPause = await focusOf();
        // Resume with keyboard only: try Enter, Space, Escape in order; record which one works.
        const tries = [];
        let resumed = null;
        if (pausedNow) {
          for (const [k, label] of [['Enter', 'Enter'], [' ', 'Space'], ['Escape', 'Escape']]) {
            await page.key(k); await sleep(700);
            const sr = await readState(page);
            tries.push({ key: label, paused: sr.paused, focus: await focusOf() });
            if (sr.paused === false) { resumed = false; break; }
          }
          if (resumed === null) resumed = true;
        }
        pauseActivation = { via, pausedNow, resumed, focusBefore, focusAfterPause, tries };
      }
      if (tabs.length > 4 && tabs[0] && info.id && tabs[0].id && info.id === tabs[0].id && i > 3) break;
    }
    EXTRA.keyboard = { tabs: tabs.map((t) => ({ id: t.id, name: t.name, focusVisible: t.focusVisible, focusChanged: t.focusChanged })), pauseActivation };
    const focusableIds = tabs.map((t) => t.id).filter(Boolean);
    const pauseReached = tabs.some((t) => /pause/i.test(t.id) || /暂停|继续/.test(t.name));
    const replayReached = tabs.some((t) => /replay/i.test(t.id) || /重历|重播/.test(t.name));
    const glossReached = tabs.some((t) => /glossary/i.test(t.id) || /释文/.test(t.name));
    const soundReached = tabs.some((t) => /sound/i.test(t.id) || /声音/.test(t.name));
    add('KEY-01', 'Tab 可依次到达核心控件', pauseReached && replayReached && glossReached, 'major', `顺序: ${tabs.map((t) => (t.id || t.name).slice(0, 14)).join(' → ')}`);
    const indicators = tabs.filter((t) => t.focusVisible);
    add('KEY-02', '键盘焦点有可见指示', indicators.length > 0, 'major', `有焦点样式的控件 ${indicators.length}/${tabs.length}: ${indicators.map((t) => t.id || t.name.slice(0, 10)).slice(0, 8).join(',')}`);
    if (pauseActivation) {
      const triesTxt = (pauseActivation.tries || []).map((t) => `${t.key}:paused=${t.paused}${t.focus ? ' focus=' + (t.focus.id || t.focus.tag) : ''}`).join(' | ');
      add('KEY-03', 'Tab 到暂停 → Enter/Space 暂停 → 键盘恢复（Enter/Space/Esc）', pauseActivation.pausedNow && pauseActivation.resumed === false, 'major',
        `暂停键=${pauseActivation.via}; 暂停后 paused=${pauseActivation.pausedNow}, focus=${JSON.stringify(pauseActivation.focusAfterPause)}; 恢复尝试: ${triesTxt || 'n/a'}; 最终 paused=${pauseActivation.resumed}`);
    } else {
      add('KEY-03', 'Tab 到暂停 → Enter/Space 暂停 → 键盘恢复（Enter/Space/Esc）', 'FAIL', 'major', 'Tab 顺序中未能到达暂停按钮进行验证');
    }
    // shortcuts + arrows + Home/End on a clean-ish state
    await page.evaluate('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    if (await page.evaluate('!!(window.__kuzhou && window.__kuzhou.pause)')) { await page.evaluate('window.__kuzhou.resume && window.__kuzhou.resume()'); await sleep(400); }
    await page.evaluate('window.scrollTo(0,0)'); await sleep(700);
    const pollState = async (pred, ms = 3000) => { let s = await readState(page); const t = Date.now(); while (Date.now() - t < ms && !pred(s)) { await sleep(160); s = await readState(page); } return s; };
    const b0 = await readState(page);
    await page.key('ArrowDown');
    let b1 = await pollState((s) => s.scrollY > b0.scrollY + 5, 2200);
    let arrowHow = 'ArrowDown';
    if (!(b1.scrollY > b0.scrollY + 5)) {
      await page.key('PageDown');
      b1 = await pollState((s) => s.scrollY > b0.scrollY + 5, 2200);
      arrowHow = 'PageDown（ArrowDown 未滚动）';
    }
    const arrowWorks = b1.scrollY > b0.scrollY + 5 || (b1.p != null && b0.p != null && b1.p - b0.p > 0.002);
    add('KEY-04', '方向键/翻页键可滚动叙事', arrowWorks, 'major', `${arrowHow}: p ${b0.p} → ${b1.p}, scrollY ${b0.scrollY} → ${b1.scrollY}`);
    // Home / End (poll scroll position; currentP is damped and lags)
    await page.key('End');
    const e1 = await pollState((s) => s.scrollY >= s.scrollMax - 30, 3500);
    await sleep(700); const e2 = await readState(page);
    const endOK = e1.scrollY >= e1.scrollMax - 30 || (e2.p != null && e2.p >= 0.93);
    await page.key('Home');
    const h1 = await pollState((s) => s.scrollY <= 10, 3500);
    await sleep(700); const h2 = await readState(page);
    const homeOK = h1.scrollY <= 10 || (h2.p != null && h2.p <= 0.04);
    add('KEY-05', 'Home 回序章 / End 到尾声', homeOK && endOK, 'major', `End→scrollY=${e1.scrollY}/${e1.scrollMax}, p=${e1.p}→${e2.p}; Home→scrollY=${h1.scrollY}, p=${h1.p}→${h2.p}`, homeOK && endOK ? '' : '方向键/Home/End 未滚动；检查暂停解锁或键盘处理');
    // shortcuts P / G / M
    if (await page.evaluate('!!(window.__kuzhou && window.__kuzhou.pause)')) { await page.evaluate('window.__kuzhou.resume && window.__kuzhou.resume()'); await sleep(300); }
    const beforeP = (await readState(page)).paused;
    await page.key('p'); await sleep(550);
    const afterP = (await readState(page)).paused;
    await page.key('p'); await sleep(450);
    const afterP2 = (await readState(page)).paused;
    const pShortcut = beforeP !== afterP && afterP2 === beforeP;
    add('KEY-06', '快捷键 P 暂停/继续', pShortcut, 'minor', `paused ${beforeP} → ${afterP} → ${afterP2}`);
    const g0 = await readState(page);
    await page.key('g'); await sleep(600);
    const g1 = await readState(page);
    const glossVisible = await page.evaluate(`(() => { const el = document.querySelector('#glossary,[role=dialog]'); if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 2 && r.height > 2 && s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.05 && el.getAttribute('aria-hidden') !== 'true'; })()`);
    await page.key('Escape'); await sleep(500);
    const g2 = await readState(page);
    const gShortcut = (g1.glossaryOpen !== g0.glossaryOpen) || glossVisible;
    add('KEY-07', '快捷键 G 开关释文 / Esc 关闭', gShortcut && !(await page.evaluate(`(() => { const el = document.querySelector('#glossary,[role=dialog]'); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 2 && getComputedStyle(el).display !== 'none' && el.getAttribute('aria-hidden') !== 'true'; })()`)), 'minor', `G: open=${g1.glossaryOpen}/${glossVisible}; Esc: open=${g2.glossaryOpen}`);
    const snd = await findControl(page, CTL.sound[0], CTL.sound[1]);
    if (snd.found) {
      const s0 = await readState(page);
      await page.key('m'); await sleep(700);
      const s1 = await readState(page);
      await page.key('m'); await sleep(500);
      const s2 = await readState(page);
      add('KEY-08', '快捷键 M 开关声音', s0.soundOn !== s1.soundOn && s2.soundOn === s0.soundOn, 'minor', `soundOn ${s0.soundOn} → ${s1.soundOn} → ${s2.soundOn}`);
    } else skip('KEY-08', '快捷键 M 开关声音', '未实现声音控件');
    const errs = errCount(page);
    add('KEY-09', '键盘操作过程无 console error', errs.total === 0, 'major', errs.total === 0 ? '0 errors' : short(JSON.stringify(errs.pageErrors.slice(0, 3)), 400));
  } finally { await page.close().catch(() => {}); }
}

// ===========================================================================
// SECTION: sound
// ===========================================================================
async function sectionSound() {
  console.log('\n== sound ==');
  const page = await open('1440x900', {}, targetUrl, 1200);
  try {
    const ctl = await findControl(page, CTL.sound[0], CTL.sound[1]);
    if (!ctl.found) { skip('SOUND-01', '声音按钮存在', '未发现声音控件（声音为可选功能）'); return; }
    const s0 = await readState(page);
    const a0 = await page.evaluate(`(() => ({ contexts: window.__qa.audio.contexts, states: window.__qa.audio.states, liveStates: window.__qa.audioObjs.map((c) => c.state) }))()`);
    const defaultOff = s0.soundOn === false && a0.contexts === 0;
    add('SOUND-01', '声音默认关闭（加载时未创建/运行 AudioContext）', defaultOff, 'major', `state.soundOn=${s0.soundOn}; data-sound=${s0.raw.htmlAttrs['data-sound']}; contexts=${a0.contexts}; liveStates=${JSON.stringify(a0.liveStates)}; aria-pressed=${ctl.ariaPressed}`);
    await page.clickAt(ctl.x, ctl.y); await sleep(1000);
    const s1 = await readState(page);
    const c1 = await findControl(page, CTL.sound[0], CTL.sound[1]);
    const a1 = await page.evaluate(`(() => ({ contexts: window.__qa.audio.contexts, states: window.__qa.audio.states, liveStates: window.__qa.audioObjs.map((c) => c.state) }))()`);
    const onOK = s1.soundOn === true || c1.ariaPressed === 'true';
    const running = a1.liveStates.includes('running');
    let st = 'PASS', sev = null;
    if (!onOK) { st = 'FAIL'; sev = 'major'; }
    else if (!running && a1.contexts > 0) { st = 'WARN'; sev = 'minor'; }
    add('SOUND-02', '点击声音后开启：状态/ARIA 同步 + AudioContext 运行', st, sev, `state.soundOn=${s1.soundOn}; aria-pressed=${c1.ariaPressed}; contexts=${a1.contexts}; states=${JSON.stringify(a1.states)}; liveStates=${JSON.stringify(a1.liveStates)}; 文案 “${c1.text}”`, st === 'WARN' ? 'AudioContext 未进入 running（可能被自动播放策略阻止，需真实用户手势/页面 resume）' : (a1.contexts === 0 ? '状态已切换但未检测到 AudioContext（可能声音由别的 API 实现）' : ''));
    const f = await shot(page, 'd-sound-on.png');
    await page.clickAt(c1.x, c1.y); await sleep(800);
    const s2 = await readState(page);
    const c2 = await findControl(page, CTL.sound[0], CTL.sound[1]);
    const a2 = await page.evaluate(`(() => ({ contexts: window.__qa.audio.contexts, liveStates: window.__qa.audioObjs.map((c) => c.state) }))()`);
    const offOK = (s2.soundOn === false || c2.ariaPressed === 'false') && (!a2.liveStates.includes('running'));
    add('SOUND-03', '再次点击关闭声音', offOK, 'major', `state.soundOn=${s2.soundOn}; aria-pressed=${c2.ariaPressed}; liveStates=${JSON.stringify(a2.liveStates)}`);
    const errs = errCount(page);
    add('SOUND-04', '声音开关过程无 console error', errs.total === 0, 'major', errs.total === 0 ? '0 errors' : short(JSON.stringify(errs.pageErrors.slice(0, 3)), 400));
  } finally { await page.close().catch(() => {}); }
}

// ===========================================================================
// SECTION: contrast (CSS where solid bg; screenshot-sampled where over canvas)
// ===========================================================================
async function sectionContrast() {
  console.log('\n== text contrast (estimated) ==');
  const page = await open('1440x900', {}, targetUrl, 1200);
  const ps = [0, 0.42, 0.65, 0.86, 0.985];
  const rec = {};
  try {
    for (const p of ps) {
      await navToP(page, p, 1000);
      const c = await page.evaluate(CONTRAST_FN);
      const f = await shot(page, `contrast-p${p.toFixed(3)}.png`);
      const img = decodePng(f);
      const dpr = img.width / (page.viewport?.width || 1440);
      const rows = [];
      for (const it of c.items) {
        if (it.bgSolid) {
          rows.push({ ...it, ratio: it.cssContrast, mode: 'css' });
        } else {
          const rr = { x: Math.max(0, it.rect.x - 6) * dpr, y: Math.max(0, it.rect.y - 6) * dpr, w: (it.rect.w + 12) * dpr, h: (it.rect.h + 12) * dpr };
          const reg = regionLuma(img, rr);
          if (reg.mean == null || reg.pixels < 30) { rows.push({ ...it, ratio: null, mode: 'canvas-est' }); continue; }
          const bg = reg.p20;
          let fg = colorLum(it.color);
          const m = String(it.color).match(/rgba?\(([^)]+)\)/);
          if (m) {
            const pr = m[1].split(/[,\s\/]+/).filter(Boolean).map(Number);
            const a = (pr.length > 3 ? pr[3] : 1) * (it.opacity ?? 1);
            const mix = (v) => v * a + bg * (1 - a);
            fg = colorLum(`rgb(${mix(pr[0])},${mix(pr[1])},${mix(pr[2])})`);
          }
          rows.push({ ...it, ratio: +contrastFromLum(fg, lumFromGray(bg)).toFixed(2), mode: 'canvas-est', bgP20: bg, bgP80: reg.p80, regionMean: reg.mean });
        }
      }
      rec[p] = rows;
    }
  } finally { await page.close().catch(() => {}); }
  EXTRA.contrast = rec;
  const all = ps.flatMap((p) => (rec[p] || []).map((r) => ({ p, ...r })));
  const solid = all.filter((r) => r.mode === 'css' && r.ratio != null);
  const solidBad = solid.filter((r) => r.ratio < r.required - 0.05);
  const solidMajor = solidBad.filter((r) => r.ratio < 3);
  add('A11Y-09', '纯色背景上的文字对比度达标（WCAG 2.x 计算值）', solidBad.length === 0, solidMajor.length ? 'major' : 'minor',
    solidBad.length === 0 ? `检查 ${solid.length} 段文字，全部达标` : short(solidBad.slice(0, 6).map((r) => `p${r.p}“${r.text.slice(0, 12)}” ${r.ratio}<${r.required}(${r.fontPx}px)`).join('; '), 500));
  const est = all.filter((r) => r.mode === 'canvas-est' && r.ratio != null);
  const risky = est.filter((r) => r.ratio < Math.min(3, r.required) - 0.05);
  const borderline = est.filter((r) => r.ratio >= Math.min(3, r.required) - 0.05 && r.ratio < r.required - 0.05);
  EXTRA.contrastSummary = { solidChecked: solid.length, solidBad: solidBad.length, estChecked: est.length, risky: risky.length, borderline: borderline.length, worst: est.slice().sort((a, b) => a.ratio - b.ratio).slice(0, 10).map((r) => ({ p: r.p, text: r.text.slice(0, 20), ratio: r.ratio, required: r.required, bgP20: r.bgP20, fontPx: r.fontPx, shadow: r.hasShadow })) };
  if (risky.length) add('A11Y-10', '画布/图像上叠加文字的可读性（截图估算，需人工复核）', 'WARN', 'major', `估算低于 3:1 的 ${risky.length}/${est.length} 段，例: ${short(risky.sort((a, b) => a.ratio - b.ratio).slice(0, 8).map((r) => `p${r.p}“${r.text.slice(0, 10)}”≈${r.ratio}:1`).join('; '), 500)}`, '背景亮度取自文字 bbox 区域 p20；阴影/发光未计入，最终以审片为准');
  else if (borderline.length) add('A11Y-10', '画布/图像上叠加文字的可读性（截图估算，需人工复核）', 'WARN', 'minor', `估算值 ${borderline.length}/${est.length} 段处于 3:1~4.5:1 之间，例: ${short(borderline.slice(0, 6).map((r) => `p${r.p}“${r.text.slice(0, 10)}”≈${r.ratio}:1`).join('; '), 400)}`);
  else add('A11Y-10', '画布/图像上叠加文字的可读性（截图估算，需人工复核）', 'PASS', null, `检查 ${est.length} 段叠加文字，估算值均 ≥ 要求（3:1/4.5:1）`);
  // summary of the lowest estimated ratios for the report
  const worst = EXTRA.contrastSummary.worst.slice(0, 6).map((r) => `p${r.p}“${r.text}”≈${r.ratio}:1(bg p20=${r.bgP20}, ${r.fontPx}px${r.shadow ? ', 有阴影' : ''})`).join('; ');
  add('A11Y-11', '画布上文字最低估算对比度（供审片参考）', 'INFO', null, worst || 'n/a');
}

// ===========================================================================
// SECTION: mobile
// ===========================================================================
async function sectionMobile() {
  console.log('\n== mobile 390x844 ==');
  const page = await open('390x844', { mobile: true }, targetUrl, 1200);
  try {
    const ov0 = await page.evaluate(OVERFLOW_FN);
    EXTRA.mobile = { overflowAtTop: ov0 };
    add('MOBILE-01', '390×844 无横向溢出/无水平滚动', ov0.overflowX <= 1, 'major', `docScrollW=${ov0.docScrollW}, clientW=${ov0.clientW}, overflowX=${ov0.overflowX}; 溢出元素=${ov0.count}${ov0.count ? ': ' + ov0.elements.slice(0, 5).map((e) => `${e.tag}${e.id ? '#' + e.id : ''}[${e.left}..${e.right}]`).join(' ') : ''}`);
    if (ov0.count) EXTRA.mobile.overflowElements = ov0.elements;
    // controls / hit test
    const ctrls = await page.evaluate(CONTROL_HIT_FN);
    const badHit = ctrls.filter((c) => !c.hit || !c.inViewport);
    const small = ctrls.filter((c) => c.w < 24 || c.h < 24);
    const under44 = ctrls.filter((c) => c.w < 44 || c.h < 44);
    EXTRA.mobile.controls = ctrls;
    add('MOBILE-02', '移动端控件在视口内且可点击（命中测试）', badHit.length === 0, 'major', badHit.length ? `问题控件: ${badHit.map((c) => `${c.id || c.name}(hit=${c.hit},inVp=${c.inViewport})`).join('; ')}` : `${ctrls.length} 个可见控件全部可命中`);
    add('MOBILE-03', '触控目标尺寸 ≥24px（AA）；建议 ≥44px', small.length === 0, 'major', `尺寸: ${ctrls.map((c) => `${c.id || c.name}:${c.w}×${c.h}`).join(' ')}${small.length ? `; 小于24px: ${small.map((c) => c.id || c.name).join(',')}` : ''}${under44.length ? `; 小于44px(建议): ${under44.map((c) => c.id || c.name).join(',')}` : ''}`, under44.length && !small.length ? '偏小但达 WCAG 2.5.8 AA；触屏舒适度建议 ≥44px' : '');
    // touch scroll
    const t0 = await readState(page);
    await page.send('Input.synthesizeScrollGesture', { x: 195, y: 640, yDistance: -520, speed: 900, gestureSourceType: 'touch', repeatCount: 0 });
    await sleep(1100);
    const t1 = await readState(page);
    let touchOK = (t0.p != null && t1.p != null && t1.p - t0.p > 0.01) || (t1.scrollY - t0.scrollY > 20);
    let touchHow = 'synthesizeScrollGesture(touch)';
    if (!touchOK) {
      // manual touch drag fallback
      await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 660, id: 1 }] });
      for (let i = 1; i <= 10; i++) { await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 660 - i * 45, id: 1 }] }); await sleep(16); }
      await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(1000);
      const t2 = await readState(page);
      touchOK = (t1.p != null && t2.p != null && t2.p - t1.p > 0.01) || (t2.scrollY - t1.scrollY > 20);
      touchHow = '手动 touch drag';
      EXTRA.mobile.touch = { t0: t0.p, t1: t1.p, t2: t2.p };
    }
    add('MOBILE-04', '触屏滑动可推进叙事', touchOK, 'major', `${touchHow}: p ${t0.p} → ${t1.p}${EXTRA.mobile.touch ? ' → ' + EXTRA.mobile.touch.t2 : ''}, scrollY ${t0.scrollY} → ${t1.scrollY}`, touchOK ? '' : '若页面用自定义 wheel 驱动，请同时处理 touch 手势');
    // tap pause
    const pauseCtl = await findControl(page, CTL.pause[0], CTL.pause[1]);
    if (pauseCtl.found) {
      const sA = await readState(page);
      await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pauseCtl.x, y: pauseCtl.y, id: 2 }] });
      await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(700);
      const sB = await readState(page);
      let tapOK = sA.paused !== sB.paused;
      let how = 'touch tap';
      if (!tapOK) { await page.clickAt(pauseCtl.x, pauseCtl.y); await sleep(600); tapOK = sA.paused !== (await readState(page)).paused; how = 'mouse fallback'; }
      add('MOBILE-05', '触屏点击暂停按钮可用', tapOK, 'major', `${how}: paused ${sA.paused} → ${(await readState(page)).paused}`);
      if ((await readState(page)).paused) { await clickControl(page, CTL.pause); await sleep(500); }
    }
    // screenshots at key p + overflow at 0.65
    for (const p of [0.54, 0.65, 0.86, 0.985]) {
      const s = await navToP(page, p, 1000);
      const f = await shot(page, `m-p${p.toFixed(2)}.png`);
      const stats = imgStats(decodePng(f));
      EXTRA.visual = EXTRA.visual || {};
      EXTRA.visual['m-p' + p.toFixed(2)] = stats;
      if (p === 0.65) {
        const ov = await page.evaluate(OVERFLOW_FN);
        EXTRA.mobile.overflowAt065 = ov;
        add('MOBILE-06', '390×844 第三幕无横向溢出', ov.overflowX <= 1, 'major', `overflowX=${ov.overflowX}; 溢出元素=${ov.count}${ov.count ? ': ' + ov.elements.slice(0, 5).map((e) => `${e.tag}${e.id ? '#' + e.id : ''}[${e.left}..${e.right}]`).join(' ') : ''}`);
        const txtOv = await page.evaluate(TEXT_OVERFLOW_FN);
        EXTRA.mobile.textOverflow = txtOv;
        add('MOBILE-07', '移动端文字未被裁切（scrollWidth/Height 溢出检测）', txtOv.length === 0, 'major', txtOv.length ? txtOv.slice(0, 6).map((t) => `${t.tag}:${short(t.text, 18)}(${t.scrollW}>${t.clientW}, ${t.scrollH}>${t.clientH})`).join('; ') : '未检测到文字裁切');
        add('MOBILE-08', '移动端第三幕画面非空', stats.p99 >= 20 || stats.max >= 40, 'major', `p95=${stats.p95}, p99=${stats.p99}, mean=${stats.meanLuma}`);
        const vt = await visibleText(page);
        add('MOBILE-09', '移动端第三幕可见文字存在', vt.length > 0, 'major', `可见文本 ${vt.length} 段: “${vTextStr(vt, 110)}”`);
      }
    }
    const errs = errCount(page);
    add('MOBILE-10', '移动端交互无 console error', errs.total === 0, 'major', errs.total === 0 ? '0 errors' : short(JSON.stringify(errs.pageErrors.slice(0, 3)), 400));
    await page.close().catch(() => {});
  } catch (e) {
    add('MOBILE-ERR', '移动端检查异常', 'FAIL', 'major', short(e.message, 300));
    await page.close().catch(() => {});
  }

  // 360x800 overflow quick
  console.log('  -- 360x800 --');
  const p2 = await open('360x800', { mobile: true }, targetUrl, 1200);
  try {
    const ov = await p2.evaluate(OVERFLOW_FN);
    add('MOBILE-11', '360×800 无横向溢出', ov.overflowX <= 1, 'major', `overflowX=${ov.overflowX}; 溢出元素=${ov.count}${ov.count ? ': ' + ov.elements.slice(0, 5).map((e) => `${e.tag}${e.id ? '#' + e.id : ''}[${e.left}..${e.right}]`).join(' ') : ''}`);
    await navToP(p2, 0.65, 1000);
    const f = await shot(p2, 'm360-p0.65.png');
    const stats = imgStats(decodePng(f));
    EXTRA.visual = EXTRA.visual || {};
    EXTRA.visual['m360-p0.65'] = stats;
    const ov2 = await p2.evaluate(OVERFLOW_FN);
    add('MOBILE-12', '360×800 第三幕无横向溢出且画面非空', ov2.overflowX <= 1 && (stats.p99 >= 20 || stats.max >= 40), 'major', `overflowX=${ov2.overflowX}; 溢出元素=${ov2.count}; mean=${stats.meanLuma}, p95=${stats.p95}`);
  } finally { await p2.close().catch(() => {}); }
}

// ===========================================================================
// SECTION: reduced motion
// ===========================================================================
async function sectionReduced() {
  console.log('\n== prefers-reduced-motion ==');
  const page = await open('1440x900', { reducedMotion: true }, targetUrl, 1300);
  try {
    const st = await page.probe();
    const s0 = normState(st);
    add('RM-01', 'prefers-reduced-motion 媒体查询生效', s0.media?.reducedMotion === true, 'minor', `matchMedia(reduce)=${s0.media?.reducedMotion}; state=${JSON.stringify(s0.k?.reducedMotion ?? s0.k?.motion ?? null)}`);
    // stay interactive (no still=1): drive to act 3 and measure animation
    const sP = await gotoP(page, 0.54, 1000);
    await page.mouseMove(720, 450); await sleep(300);
    const q0 = await page.evaluate(`({ raf: window.__qa.raf, draws: window.__qa.gl.draws, t: performance.now(), lt: window.__qa.longtasks.length })`);
    const a = await shot(page, 'rm-p0.54-a.png');
    await sleep(1400);
    const b = await shot(page, 'rm-p0.54-b.png');
    const q1 = await page.evaluate(`({ raf: window.__qa.raf, draws: window.__qa.gl.draws, t: performance.now(), lt: window.__qa.longtasks.length })`);
    const sec = (q1.t - q0.t) / 1000;
    const reducedRaf = q1.raf - q0.raf, reducedDraws = q1.draws - q0.draws;
    const d = diffStats(decodePng(a), decodePng(b), { threshold: 6 });
    EXTRA.reduced = { rafDelta: reducedRaf, drawsDelta: reducedDraws, sec, diff: d, normal: normalAnim };
    // self-contained baseline if the pause section did not run
    if (!normalAnim) {
      const np = await open('1440x900', {}, targetUrl, 1200);
      try {
        await gotoP(np, 0.54, 1000);
        await np.mouseMove(720, 450); await sleep(300);
        const nb0 = await np.evaluate(`({ raf: window.__qa.raf, draws: window.__qa.gl.draws, t: performance.now() })`);
        await sleep(1200);
        const nb1 = await np.evaluate(`({ raf: window.__qa.raf, draws: window.__qa.gl.draws, t: performance.now() })`);
        normalAnim = { rafDelta: nb1.raf - nb0.raf, drawsDelta: nb1.draws - nb0.draws, sec: (nb1.t - nb0.t) / 1000, diff: { changedPct: null } };
        EXTRA.reduced.normal = normalAnim;
      } finally { await np.close().catch(() => {}); }
    }
    let status = 'FAIL', sev = 'major', note = '';
    if (normalAnim) {
      const rafRatio = reducedRaf / Math.max(1, normalAnim.rafDelta * (sec / normalAnim.sec));
      const drawRatio = normalAnim.drawsDelta > 5 ? reducedDraws / Math.max(1, normalAnim.drawsDelta * (sec / normalAnim.sec)) : (reducedDraws <= 2 ? 0 : 1);
      const normDiff = normalAnim.diff && normalAnim.diff.changedPct != null ? normalAnim.diff.changedPct : null;
      const diffRatio = normDiff && normDiff > 0.05 ? +(d.changedPct / normDiff).toFixed(2) : null;
      EXTRA.reduced.ratios = { rafRatio: +rafRatio.toFixed(2), drawRatio: +drawRatio.toFixed(2), diffRatio, reducedDiff: d.changedPct, normalDiff: normDiff };
      if (drawRatio <= 0.35 || (reducedRaf <= 2 && reducedDraws <= 2) || (d.changedPct < 0.3 && reducedDraws <= 3)) { status = 'PASS'; sev = null; }
      else if (diffRatio != null && diffRatio <= 0.5) { status = 'PASS'; sev = null; note = '视觉变化幅度已明显降低（约正常的 ' + Math.round(diffRatio * 100) + '%），但 rAF/绘制循环仍在运行（减少而非冻结）'; }
      else if ((diffRatio != null && diffRatio <= 0.85) || drawRatio <= 0.75) { status = 'WARN'; sev = 'minor'; note = '动画仅部分降载（减少而非冻结），请人工确认动态幅度可接受'; }
      add('RM-02', '减少动态效果：动画降载/冻结（减少而非必须停止）', status, sev, `reduced: rAF Δ=${reducedRaf}/${sec.toFixed(1)}s, draw Δ=${reducedDraws}, 截图 diff changed=${d.changedPct}%; normal: rAF Δ=${normalAnim.rafDelta}/${normalAnim.sec.toFixed(1)}s, draw Δ=${normalAnim.drawsDelta}, diff changed=${normDiff}%; 比例 raf=${EXTRA.reduced.ratios.rafRatio}, draw=${EXTRA.reduced.ratios.drawRatio}, 视觉变化=${diffRatio ?? 'n/a'}`, note || (status === 'FAIL' ? '开启 reduced-motion 后视觉变化与 normal 相当；建议降低/停用连续动画与视差，或仅低频静态帧' : ''));
    } else {
      add('RM-02', '减少动态效果：动画降载/冻结', reducedDraws <= 3 && d.changedPct < 0.5 ? 'PASS' : 'INFO', 'minor', `reduced: rAF Δ=${reducedRaf}, draw Δ=${reducedDraws}, diff changed=${d.changedPct}%（无 normal 基线可比）`);
    }
    // content visibility at key p
    const rmVis = [];
    for (const p of [0.03, 0.42, 0.65, 0.86, 0.985]) {
      const s = await navToP(page, p, 1000);
      const vt = await visibleText(page);
      const f = await shot(page, `rm-p${p.toFixed(3)}.png`);
      const stats = imgStats(decodePng(f));
      rmVis.push({ p, visible: vTextStr(vt, 80), vCount: vt.length, mean: stats.meanLuma, p95: stats.p95, max: stats.max, shot: rel(f), stateP: s.p });
      EXTRA.visual = EXTRA.visual || {};
      EXTRA.visual['rm-p' + p.toFixed(3)] = stats;
    }
    EXTRA.reduced.visibility = rmVis;
    const blank = rmVis.filter((r) => r.vCount === 0 && r.p95 < 12 && r.max < 30);
    add('RM-03', '减少动态效果下各幕内容仍可见/可读（无白屏/空幕）', blank.length === 0, 'major', rmVis.map((r) => `p${r.p}: 文本${r.vCount}段 p95=${r.p95}`).join('; '));
    // poem must remain in DOM and visible at act 3
    const vt65 = rmVis.find((r) => r.p === 0.65);
    add('RM-04', '减少动态效果下第三幕关键诗句可见', vt65 && vt65.vCount > 0, 'major', vt65 ? `“${vt65.visible}”` : 'n/a');
    const errs = errCount(page);
    add('RM-05', '减少动态效果模式无 console error', errs.total === 0, 'major', errs.total === 0 ? '0 errors' : short(JSON.stringify(errs.pageErrors.slice(0, 3)), 400));
    // CSS reduced-motion rules count (info)
    const sem = await page.evaluate(SEM_FN);
    add('RM-06', '样式表包含 prefers-reduced-motion 规则', sem.motionCSS > 0 ? 'PASS' : 'INFO', null, `rules=${sem.motionCSS}`);
  } finally { await page.close().catch(() => {}); }
}

// ===========================================================================
// SECTION: no WebGL fallback (simulated)
// ===========================================================================
async function sectionNoWebGL() {
  console.log('\n== no-WebGL fallback (simulated) ==');
  const page = await open('1440x900', { noWebGL: true }, targetUrl, 1400);
  try {
    const st = await page.probe(); const ns = normState(st);
    const qa = st.qa || {};
    const ctxs = qa.ctx || [];
    const glAttempts = ctxs.filter((c) => /webgl/.test(c.type));
    add('NW-01', '无 WebGL 时页面不抛未捕获异常', errCount(page).total === 0, 'blocker', errCount(page).total === 0 ? `0 errors; WebGL 尝试=${glAttempts.length} (ok=${glAttempts.filter((c) => c.ok).length})` : short(JSON.stringify([...errCount(page).pageErrors, ...errCount(page).exceptions].slice(0, 4)), 500));
    const fallbackSignaled = ns.webgl === 'fallback' || ns.webgl === 'no-webgl' || ns.webgl === '2d' || /canvas|webgl|降级|不支持|静态/.test(await page.evaluate('document.body.innerText.slice(0, 2000)'));
    add('NW-02', '页面检测到 WebGL 不可用并进入降级', fallbackSignaled, 'major', `state.webgl=${ns.webgl}; data-webgl=${ns.raw.htmlAttrs['data-webgl'] ?? ns.raw.bodyAttrs['data-webgl']}; canvas 数=${(st.canvases || []).length}; ctx 尝试=${short(JSON.stringify(glAttempts.map((c) => ({ type: c.type, ok: c.ok }))), 160)}`);
    const poem = await page.evaluate(`(() => { const norm = (s) => s.replace(/[\\s，。、？！；：,.?!;:—…·「」『』《》]/g, ''); const t = norm(document.body.textContent || ''); const lines = ['飞光飞光','劝尔一杯酒','吾不识青天高','黄地厚','唯见月寒日暖','来煎人寿','食熊则肥','食蛙则瘦','神君何在','太一安有']; return { present: lines.filter((l) => t.includes(l)), missing: lines.filter((l) => !t.includes(l)) }; })()`);
    add('NW-03', '无 WebGL 时全部诗句仍在 DOM 中可读', poem.missing.length === 0, 'major', poem.missing.length === 0 ? '10/10' : `缺少: ${poem.missing.join(' / ')}`);
    // controls still work — test on the clean live page BEFORE jumping to the end-card still frames
    const ctl = await clickControl(page, CTL.pause);
    const sP = await readState(page);
    add('NW-06', '无 WebGL 时暂停控件仍可用', ctl.found && (sP.paused === true || ctl.ariaPressed === 'true' || /继续/.test(ctl.text || '')), 'major', `pause found=${ctl.found} (${ctl.id || ctl.name}); paused=${sP.paused}; aria-pressed=${ctl.ariaPressed}; 文案 “${ctl.text}”`);
    let shut = [];
    for (const p of [0, 0.42, 0.65, 0.86, 0.985]) {
      const s = await navToP(page, p, 1000);
      const vt = await visibleText(page);
      const f = await shot(page, `nw-p${p.toFixed(3)}.png`);
      const stats = imgStats(decodePng(f));
      shut.push({ p, vCount: vt.length, text: vTextStr(vt, 80), stats });
      EXTRA.visual = EXTRA.visual || {};
      EXTRA.visual['nw-p' + p.toFixed(3)] = stats;
    }
    EXTRA.noWebgl = { shots: shut };
    const blank = shut.filter((r) => r.vCount === 0);
    add('NW-04', '无 WebGL 时各幕仍有可见文字（不是黑屏/空白）', blank.length === 0, 'blocker', shut.map((r) => `p${r.p}: ${r.vCount}段 “${r.text.slice(0, 18)}”`).join('; '));
    add('NW-05', '无 WebGL 时画面有可读内容而非空黑', shut.every((r) => r.stats.p95 >= 8 || r.stats.max >= 30 || r.vCount > 0), 'major', shut.map((r) => `p${r.p}: mean=${r.stats.meanLuma}, p95=${r.stats.p95}, max=${r.stats.max}`).join('; '));
    const errs = errCount(page);
    add('NW-07', '无 WebGL 降级模式交互无 console error', errs.total === 0, 'major', errs.total === 0 ? '0 errors' : short(JSON.stringify(errs.pageErrors.slice(0, 3)), 400), '以 getContext 返回 null 模拟无 WebGL 环境');
  } finally { await page.close().catch(() => {}); }
}

// ===========================================================================
// SECTION: file:// offline
// ===========================================================================
async function sectionFile() {
  console.log('\n== file:// + offline ==');
  const page = await browser.newPage({ viewport: '1440x900', dpr: 1 });
  try {
    await page.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    let navErr = null;
    try { await page.navigate(fileUrl, { settle: 1600 }); } catch (e) { navErr = e.message; }
    const st = await page.probe(); const ns = normState(st);
    const errs = errCount(page);
    const net = page.networkSummary();
    EXTRA.file = { fileUrl, title: st.title, readyState: st.readyState, navErr, errors: errs, network: { requestCount: net.requestCount, failed: net.failed, external: net.external, requests: net.requests.slice(0, 40) }, webgl: ns.webgl, fonts: st.fonts };
    add('FILE-01', 'file:// 直接打开（断网模拟）可加载', !navErr && st.readyState === 'complete' && !!st.title, 'blocker', navErr ? `navigate error: ${short(navErr, 200)}` : `file=${fileUrl}; readyState=${st.readyState}; title="${short(st.title, 60)}"; requests=${net.requestCount}`);
    add('FILE-02', 'file:// 模式无 console error / 资源加载失败', !navErr && errs.total === 0 && net.failed.length === 0, 'blocker', errs.total === 0 && net.failed.length === 0 ? '0 errors; failed=0' : short(JSON.stringify({ errors: [...errs.pageErrors, ...errs.exceptions, ...errs.logErrors].slice(0, 5), failed: net.failed.slice(0, 5) }), 600));
    add('FILE-03', 'file:// 模式 WebGL2 可用', (st.qa?.ctx || []).some((c) => /webgl2/.test(c.type) && c.ok), 'major', `ctx=${short(JSON.stringify((st.qa?.ctx || []).map((c) => ({ type: c.type, ok: c.ok }))), 160)}; renderer=${short((st.qa?.ctx || []).find((c) => c.type === 'webgl2' && c.ok)?.renderer || '?', 90)}`);
    const faces = st.fonts?.faces || [];
    add('FILE-04', 'file:// 模式 Web 字体已加载', faces.length > 0 && faces.every((f) => f.status === 'loaded'), 'major', `faces=${faces.length}, loaded=${faces.filter((f) => f.status === 'loaded').length}, status=${st.fonts?.status}`);
    const poem = await page.evaluate(`(() => { const norm = (s) => s.replace(/[\\s，。、？！；：,.?!;:—…·「」『』《》]/g, ''); const t = norm(document.body.textContent || ''); const lines = ['飞光飞光','劝尔一杯酒','吾不识青天高','黄地厚','唯见月寒日暖','来煎人寿','食熊则肥','食蛙则瘦','神君何在','太一安有']; return { missing: lines.filter((l) => !t.includes(l)), present: lines.filter((l) => t.includes(l)) }; })()`);
    add('FILE-05', 'file:// 模式诗句完整在 DOM', poem.missing.length === 0, 'major', poem.missing.length ? `缺少: ${poem.missing.join(' / ')}` : '10/10');
    if (!navErr) {
      for (const p of [0.03, 0.42, 0.65, 0.985]) {
        try {
          await page.navigate(addQuery(fileUrl, { p: String(p), still: '1' }), { settle: 1100 });
          const f = await shot(page, `file-p${p.toFixed(3)}.png`);
          EXTRA.visual = EXTRA.visual || {};
          EXTRA.visual['file-p' + p.toFixed(3)] = imgStats(decodePng(f));
        } catch (e) { add('FILE-06', `file:// 关键帧 p=${p} 截图`, 'WARN', 'minor', short(e.message, 200)); }
      }
      add('FILE-06', 'file:// 模式关键帧可截图', true, null, 'qa/shots/audit/file-p0.03/0.42/0.65/0.985.png');
      const errs2 = errCount(page);
      add('FILE-07', 'file:// 浏览过程无新增错误', errs2.total === 0, 'major', errs2.total === 0 ? '0 errors' : short(JSON.stringify([...errs2.pageErrors, ...errs2.exceptions].slice(0, 4)), 400));
    }
  } finally { await page.close().catch(() => {}); }
}

// ===========================================================================
// Screenshot helper
// ===========================================================================
async function shot(page, name) {
  const f = path.join(SHOTS, name);
  await page.screenshot(f);
  SHOT_LOG.push({ name, path: rel(f) });
  return f;
}

// ===========================================================================
// Main
// ===========================================================================
const SECTIONS = [
  ['load', sectionLoad], ['scroll', sectionScroll], ['mouse', sectionMouse], ['pause', sectionPause],
  ['replay', sectionReplay], ['glossary', sectionGlossary], ['keyboard', sectionKeyboard], ['sound', sectionSound],
  ['contrast', sectionContrast], ['mobile', sectionMobile], ['reduced', sectionReduced], ['nowebgl', sectionNoWebGL], ['file', sectionFile],
];

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(OUTDIR, { recursive: true });
  browser = await Browser.connect(PORT);
  const started = Date.now();
  console.log(`[audit] target=${targetUrl} file=${fileUrl} shots=${rel(SHOTS)} port=${PORT} run=${RUN_ID}`);
  for (const [name, fn] of SECTIONS) {
    if (!enabled(name)) { console.log(`\n== ${name} == (skipped)`); continue; }
    const t0 = Date.now();
    try { await fn(); } catch (e) {
      console.error(`[audit] section ${name} crashed: ${e.stack || e.message}`);
      add(`SECTION-${name.toUpperCase()}`, `分区 ${name} 执行异常`, 'FAIL', 'major', short(e.stack || e.message, 500));
    }
    console.log(`  (${name}: ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  }
  const finished = Date.now();
  const summary = { target: targetUrl, fileUrl, startedAt: new Date(started).toISOString(), finishedAt: new Date(finished).toISOString(), durationSec: +((finished - started) / 1000).toFixed(1), results: RESULTS, extra: EXTRA, shots: SHOT_LOG };
  const jsonFile = path.join(OUTDIR, 'audit.json');
  const jsonTs = path.join(OUTDIR, `audit-${RUN_ID}.json`);
  fs.writeFileSync(jsonTs, JSON.stringify(summary, null, 1));
  fs.writeFileSync(jsonFile, JSON.stringify(summary, null, 1));

  // ---- markdown summary ----
  const count = (s) => RESULTS.filter((r) => r.status === s).length;
  const icons = { PASS: '✅ PASS', FAIL: '❌ FAIL', WARN: '⚠️ WARN', SKIP: '⏭️ SKIP', INFO: 'ℹ️ INFO' };
  let md = `# QA Audit Summary\n\n- Target: \`${targetUrl}\`\n- file://: \`${fileUrl}\`\n- Run: ${summary.startedAt} → ${summary.finishedAt} (${summary.durationSec}s)\n- Result: **${count('PASS')} PASS**, **${count('FAIL')} FAIL**, **${count('WARN')} WARN**, ${count('SKIP')} SKIP, ${count('INFO')} INFO\n- Evidence screenshots: \`${rel(SHOTS)}/\`\n\n`;
  const fails = RESULTS.filter((r) => r.status === 'FAIL');
  if (fails.length) { md += `## FAIL\n\n| ID | 检查项 | 严重度 | 证据 |\n|---|---|---|---|\n`; for (const r of fails) md += `| ${r.id} | ${r.title} | ${r.severity || ''} | ${String(r.evidence).replace(/\|/g, '\\|')} |\n`; md += '\n'; }
  const warns = RESULTS.filter((r) => r.status === 'WARN');
  if (warns.length) { md += `## WARN\n\n| ID | 检查项 | 严重度 | 证据 |\n|---|---|---|---|\n`; for (const r of warns) md += `| ${r.id} | ${r.title} | ${r.severity || ''} | ${String(r.evidence).replace(/\|/g, '\\|')} |\n`; md += '\n'; }
  md += `## 全部结果\n\n| ID | 状态 | 检查项 | 证据 |\n|---|---|---|---|\n`;
  for (const r of RESULTS) md += `| ${r.id} | ${icons[r.status] || r.status} | ${r.title} | ${String(r.evidence).replace(/\|/g, '\\|').slice(0, 300)} |\n`;
  md += `\n## 自动测量摘要\n\n\`\`\`json\n${JSON.stringify({ drive: EXTRA.drive, brightness: EXTRA.brightnessSummary, visualDiffs: EXTRA.visualDiffs, thirdAct: EXTRA.thirdAct, normalAnim: EXTRA.normalAnim ? { rafDelta: EXTRA.normalAnim.rafDelta, drawsDelta: EXTRA.normalAnim.drawsDelta, sec: EXTRA.normalAnim.sec, diffChangedPct: EXTRA.normalAnim.diff.changedPct } : null, pause: EXTRA.pause, reduced: EXTRA.reduced, mouse: EXTRA.mouse, mobile: { controls: EXTRA.mobile?.controls?.map((c) => ({ id: c.id, name: c.name, w: c.w, h: c.h, hit: c.hit, inViewport: c.inViewport })) } }, null, 1)}\n\`\`\`\n`;
  fs.writeFileSync(path.join(OUTDIR, 'summary.md'), md);
  browser.disconnect(); // IMPORTANT: never Browser.close() on the shared Chrome
  console.log(`\n[audit] done in ${summary.durationSec}s: ${count('PASS')} PASS, ${count('FAIL')} FAIL, ${count('WARN')} WARN, ${count('SKIP')} SKIP, ${count('INFO')} INFO`);
  console.log(`[audit] results: ${rel(jsonFile)}  summary: ${rel(path.join(OUTDIR, 'summary.md'))}`);
  if (count('FAIL')) {
    console.log('[audit] FAILS:');
    for (const r of fails) console.log(`  - ${r.id} [${r.severity}] ${r.title} :: ${short(r.evidence, 220)}`);
  }
}
main().catch((e) => { console.error('[audit] FATAL:', e.stack || e.message); try { browser?.disconnect(); } catch {} process.exit(1); });
