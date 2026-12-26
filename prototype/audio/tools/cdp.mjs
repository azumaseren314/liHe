// Minimal Chrome DevTools Protocol client (Node >= 22, global WebSocket/fetch).
// Shared by the sound verification scripts; no npm dependencies.
// Usage: import { openPage } from './cdp.mjs'
import fs from 'node:fs';

export async function listTargets(port = 9222) {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`);
  return res.json();
}

export async function openPage(url, opts = {}) {
  const port = opts.port || 9222;
  const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  if (!res.ok) throw new Error(`CDP /json/new failed: ${res.status} ${await res.text()}`);
  const target = await res.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = (e) => reject(new Error('CDP websocket error'));
  });
  let nextId = 0;
  let closed = false;
  const pending = new Map();
  const events = [];
  const consoleErrors = [];
  const pageErrors = [];
  function failAllPending(reason) {
    for (const [, p] of pending) { try { p.reject(new Error(reason)); } catch (e) {} }
    pending.clear();
  }
  ws.onclose = () => {
    closed = true;
    failAllPending('CDP target closed (tab crashed or was closed by another automation)');
  };
  ws.onerror = () => {
    failAllPending('CDP websocket error');
  };
  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch (e) { return; }
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message + ' ' + JSON.stringify(msg.error.data || '')));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method) {
      events.push(msg);
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        pageErrors.push((d.exception && (d.exception.description || d.exception.value)) || d.text);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        const p = msg.params;
        const text = p.args.map((a) => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ');
        if (p.type === 'error') consoleErrors.push(text);
      } else if (msg.method === 'Log.entryAdded') {
        const e = msg.params.entry;
        if (e.level === 'error') consoleErrors.push(`[${e.source}] ${e.text}`);
      }
    }
  };
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (closed) { reject(new Error('CDP target is closed')); return; }
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      try { ws.send(JSON.stringify({ id, method, params })); }
      catch (e) { pending.delete(id); reject(e); }
    });
  }
  async function evaluate(expression, { awaitPromise = true, timeoutMs = 0 } = {}) {
    const r = await send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
      userGesture: true,
      timeout: timeoutMs || undefined
    });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('evaluate exception: ' + ((d.exception && (d.exception.description || d.exception.value)) || d.text));
    }
    return r.result ? r.result.value : undefined;
  }
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  let loadResolve = null;
  function waitForLoad(timeoutMs = 15000) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; clearInterval(t); clearTimeout(to); resolve(); } };
      const t = setInterval(() => { if (events.some((e) => e.method === 'Page.loadEventFired')) finish(); }, 20);
      const to = setTimeout(finish, timeoutMs);
      loadResolve = finish;
    });
  }
  async function navigate(u, timeoutMs = 15000) {
    const before = events.length;
    const wait = new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; clearInterval(t); clearTimeout(to); resolve(); } };
      const t = setInterval(() => {
        if (events.slice(before).some((e) => e.method === 'Page.loadEventFired')) finish();
      }, 20);
      const to = setTimeout(finish, timeoutMs);
      loadResolve = finish;
    });
    await send('Page.navigate', { url: u });
    await wait;
    try { await send('Page.bringToFront'); } catch (e) {}
    try { await send('Emulation.setFocusEmulationEnabled', { enabled: true }); } catch (e) {}
    await new Promise((r) => setTimeout(r, opts.settleMs != null ? opts.settleMs : 350));
  }
  async function screenshot(file) {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    return r.data.length;
  }
  if (url) await navigate(url);
  else {
    try { await send('Page.bringToFront'); } catch (e) {}
    try { await send('Emulation.setFocusEmulationEnabled', { enabled: true }); } catch (e) {}
  }
  async function close() {
    try { if (!closed) await send('Page.close'); } catch (e) {}
    try { ws.close(); } catch (e) {}
    try { await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`); } catch (e) {}
  }
  return { target, send, evaluate, close, navigate, screenshot, consoleErrors, pageErrors, events, ws, isClosed: () => closed };
}

export async function clickSelector(page, selector, { delayMs = 60 } = {}) {
  const box = await page.evaluate(`(function(){ var el=document.querySelector(${JSON.stringify(selector)}); if(!el) return null; var r=el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, w:r.width, h:r.height}; })()`);
  if (!box) throw new Error('selector not found: ' + selector);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await new Promise((r) => setTimeout(r, delayMs));
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
