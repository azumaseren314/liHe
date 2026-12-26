#!/usr/bin/env node
/**
 * 苦昼短 — build script
 *   node build.mjs --dev   → external src/ assets (fast iteration)
 *   node build.mjs         → single self-contained index.html (font + css + js inlined)
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const dev = process.argv.includes('--dev');
const read = (p) => readFileSync(join(root, p), 'utf8');

const shell = read('src/shell.html');
const css = read('src/styles.css');
const scripts = ['src/shaders.js', 'src/art-shaders.js', 'src/kuzhou-mega.js', 'src/audio.js', 'src/app.js'].filter((f) => existsSync(join(root, f)));
const fontPath = join(root, 'assets/SourceHanSerifSC-Heavy.ttf');
const fontData = readFileSync(fontPath).toString('base64');

const fontFace = dev
  ? `@font-face{font-family:"KZSerifHeavy";src:url("assets/SourceHanSerifSC-Heavy.ttf") format("truetype");font-weight:900;font-style:normal;font-display:swap;}`
  : `@font-face{font-family:"KZSerifHeavy";src:url("data:font/ttf;base64,${fontData}") format("truetype");font-weight:900;font-style:normal;font-display:swap;}`;

// Use function replacers: inlined code contains `$` sequences that would otherwise
// be interpreted as String.replace patterns and silently corrupt the bundle.
let html = shell
  .replace('/* @FONTFACE */', () => fontFace)
  .replace('<!-- @STYLES -->', () => (dev ? `<link rel="stylesheet" href="src/styles.css">` : `<style>\n${css}\n</style>`))
  .replace(
    '<!-- @SCRIPTS -->',
    () => (dev
      ? scripts.map((f) => `<script src="${f}"></script>`).join('\n')
      : scripts.map((f) => `<script>\n${read(f)}\n</script>`).join('\n'))
  );

// Guard: a literal </script> inside inlined JS would terminate its tag early.
if (!dev && /<\/script/i.test(scripts.map((f) => read(f)).join('\n').replace(/<\/script>/gi, ''))) {
  console.warn('[build] note: script sources contain a literal closing-script token; check inline safety');
}

writeFileSync(join(root, 'index.html'), html, 'utf8');
const kb = (Buffer.byteLength(html) / 1024).toFixed(1);
console.log(`Built index.html (${dev ? 'dev' : 'self-contained'}, ${kb} KB)`);
