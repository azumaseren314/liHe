#!/usr/bin/env node
// Minimal zero-dependency static file server for QA.
// Usage: node tools/serve.mjs [--port 4173] [--root D:\dhs] [--quiet]
// Binds 127.0.0.1 only. Serves any file under root, with correct MIME types.
// No caching (Cache-Control: no-store) so every reload sees the latest build.
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
function arg(name, dflt) {
  const i = argv.indexOf('--' + name);
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1];
  const eq = argv.find((a) => a.startsWith('--' + name + '='));
  if (eq) return eq.slice(name.length + 3);
  return dflt;
}
const PORT = Number(arg('port', process.env.QA_PORT || 4173));
const ROOT = path.resolve(arg('root', process.env.QA_ROOT || path.resolve(__dirname, '..')));
const QUIET = argv.includes('--quiet');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.map': 'application/json',
};

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(u.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(ROOT, '.' + rel);
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('forbidden'); return;
    }
    let st;
    try { st = await fsp.stat(file); } catch {
      if (rel === '/favicon.ico') { res.writeHead(204, { 'Cache-Control': 'no-store' }); res.end(); return; }
      res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('404 ' + rel); return;
    }
    if (st.isDirectory()) {
      const idx = path.join(file, 'index.html');
      try { st = await fsp.stat(idx); } catch { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('directory listing disabled'); return; }
      return serveFile(idx, st, req, res);
    }
    return serveFile(file, st, req, res);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain' }); res.end(String(e && e.stack || e));
  }
});
function serveFile(file, st, req, res) {
  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const headers = {
    'Content-Type': type,
    'Content-Length': st.size,
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Access-Control-Allow-Origin': '*',
  };
  if (req.method === 'HEAD') { res.writeHead(200, headers); res.end(); return; }
  res.writeHead(200, headers);
  createReadStream(file).pipe(res);
}

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`[serve] port ${PORT} in use; try --port ${PORT + 1}`);
    process.exit(2);
  }
  console.error('[serve] error', e); process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`[serve] http://127.0.0.1:${PORT}/  root=${ROOT}  (pid ${process.pid})`);
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
