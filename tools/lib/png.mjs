// Minimal dependency-free PNG reader + image statistics for QA visual checks.
// Supports 8-bit RGB / RGBA / grayscale non-interlaced PNGs (what Chrome emits).
// Usage:
//   import { decodePng, imgStats, diffStats } from './lib/png.mjs';
//   const a = decodePng('qa/shots/a.png');
//   imgStats(a) -> { width, height, meanLuma, p50, p95, p99, darkPct, brightPct, meanRGB, ... }
//   diffStats(a, b) -> { meanAbs, changedPct, maxDiff }
import fs from 'node:fs';
import zlib from 'node:zlib';

export function decodePng(input) {
  const buf = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!buf.subarray(0, 8).equals(sig)) throw new Error('not a PNG');
  let off = 8, width = 0, height = 0, bitDepth = 8, colorType = 6, interlace = 0;
  const idat = [];
  let palette = null, trns = null;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (bitDepth !== 8) throw new Error('unsupported PNG bit depth ' + bitDepth);
  if (interlace) throw new Error('interlaced PNG unsupported');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error('unsupported PNG color type ' + colorType);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = channels;
  const stride = width * bpp;
  const out = Buffer.alloc(width * height * 4);
  const prev = Buffer.alloc(stride);
  const cur = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[p++];
    raw.copy(cur, 0, p, p + stride); p += stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let val = cur[x];
      if (filter === 1) val = (val + a) & 255;
      else if (filter === 2) val = (val + b) & 255;
      else if (filter === 3) val = (val + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const pp = a + b - c;
        const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        val = (val + pr) & 255;
      }
      cur[x] = val;
    }
    const rowOut = y * width * 4;
    for (let x = 0; x < width; x++) {
      let r, g, bl, al = 255;
      if (colorType === 6) { r = cur[x * 4]; g = cur[x * 4 + 1]; bl = cur[x * 4 + 2]; al = cur[x * 4 + 3]; }
      else if (colorType === 2) { r = cur[x * 3]; g = cur[x * 3 + 1]; bl = cur[x * 3 + 2]; }
      else if (colorType === 0) { r = g = bl = cur[x]; }
      else if (colorType === 4) { r = g = bl = cur[x * 2]; al = cur[x * 2 + 1]; }
      else if (colorType === 3) { const idx = cur[x]; r = palette[idx * 3]; g = palette[idx * 3 + 1]; bl = palette[idx * 3 + 2]; if (trns && idx < trns.length) al = trns[idx]; }
      out[rowOut + x * 4] = r; out[rowOut + x * 4 + 1] = g; out[rowOut + x * 4 + 2] = bl; out[rowOut + x * 4 + 3] = al;
    }
    cur.copy(prev);
  }
  return { width, height, data: out };
}

function luma(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }

export function imgStats(img, region = null) {
  const { width, height, data } = img;
  const x0 = region ? Math.max(0, Math.floor(region.x * width)) : 0;
  const y0 = region ? Math.max(0, Math.floor(region.y * height)) : 0;
  const x1 = region ? Math.min(width, Math.ceil((region.x + region.w) * width)) : width;
  const y1 = region ? Math.min(height, Math.ceil((region.y + region.h) * height)) : height;
  const hist = new Float64Array(256);
  let n = 0, sumL = 0, sumR = 0, sumG = 0, sumB = 0, sumChroma = 0, sumSat = 0;
  let bright = 0, dark16 = 0, dark32 = 0, dark48 = 0, nearBlack = 0;
  const step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 60000)));
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
    const i = (y * width + x) * 4;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const L = luma(r, g, b);
    hist[Math.round(L)]++; n++;
    sumL += L; sumR += r; sumG += g; sumB += b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sumChroma += mx - mn; sumSat += mx > 0 ? (mx - mn) / mx : 0;
    if (L >= 200) bright++;
    if (L < 16) dark16++;
    if (L < 32) dark32++;
    if (L < 48) dark48++;
    if (mx <= 4) nearBlack++;
  }
  const pct = (q) => { let acc = 0; const target = n * q; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= target) return i; } return 255; };
  return {
    width, height, sampled: n,
    meanLuma: +(sumL / n).toFixed(2), p05: pct(0.05), p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: (() => { for (let i = 255; i >= 0; i--) if (hist[i] > 0) return i; return 0; })(),
    meanRGB: [+(sumR / n).toFixed(1), +(sumG / n).toFixed(1), +(sumB / n).toFixed(1)],
    meanChroma: +(sumChroma / n).toFixed(1), meanSat: +(sumSat / n).toFixed(3),
    darkPct: +((dark32 / n) * 100).toFixed(1), dark16Pct: +((dark16 / n) * 100).toFixed(1), dark48Pct: +((dark48 / n) * 100).toFixed(1),
    brightPct: +((bright / n) * 100).toFixed(2), nearBlackPct: +((nearBlack / n) * 100).toFixed(1),
  };
}

export function diffStats(a, b, { threshold = 8, region = null } = {}) {
  if (a.width !== b.width || a.height !== b.height) return { error: `size mismatch ${a.width}x${a.height} vs ${b.width}x${b.height}` };
  const { width, height } = a;
  const x0 = region ? Math.max(0, Math.floor(region.x * width)) : 0;
  const y0 = region ? Math.max(0, Math.floor(region.y * height)) : 0;
  const x1 = region ? Math.min(width, Math.ceil((region.x + region.w) * width)) : width;
  const y1 = region ? Math.min(height, Math.ceil((region.y + region.h) * height)) : height;
  let n = 0, sum = 0, changed = 0, max = 0, sumR = 0, sumG = 0, sumB = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * width + x) * 4;
    const dr = Math.abs(a.data[i] - b.data[i]), dg = Math.abs(a.data[i + 1] - b.data[i + 1]), db = Math.abs(a.data[i + 2] - b.data[i + 2]);
    const d = (dr + dg + db) / 3;
    sum += d; sumR += dr; sumG += dg; sumB += db; n++;
    if (d > threshold) changed++;
    if (d > max) max = d;
  }
  return {
    meanAbs: +(sum / n).toFixed(3), changedPct: +((changed / n) * 100).toFixed(3), maxDiff: +max.toFixed(1),
    meanRGBDelta: [+(sumR / n).toFixed(2), +(sumG / n).toFixed(2), +(sumB / n).toFixed(2)],
    pixels: n,
  };
}

// Mean luma of a rectangle given in *image pixel* coordinates (useful to check
// background behind a DOM text box). Returns { mean, p95, max }.
export function regionLuma(img, rectPx) {
  const { width, height, data } = img;
  const x0 = Math.max(0, Math.floor(rectPx.x)), y0 = Math.max(0, Math.floor(rectPx.y));
  const x1 = Math.min(width, Math.ceil(rectPx.x + rectPx.w)), y1 = Math.min(height, Math.ceil(rectPx.y + rectPx.h));
  const hist = new Float64Array(256);
  let n = 0, sum = 0, max = 0, sumR = 0, sumG = 0, sumB = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * width + x) * 4;
    const L = luma(data[i], data[i + 1], data[i + 2]);
    hist[Math.round(L)]++; sum += L; n++; if (L > max) max = L;
    sumR += data[i]; sumG += data[i + 1]; sumB += data[i + 2];
  }
  if (!n) return { mean: null, pixels: 0 };
  const pct = (q) => { let acc = 0; const target = n * q; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= target) return i; } return 255; };
  return { mean: +(sum / n).toFixed(1), p10: pct(0.1), p20: pct(0.2), p50: pct(0.5), p80: pct(0.8), p90: pct(0.9), max: +max.toFixed(0), pixels: n, meanRGB: [+(sumR / n).toFixed(0), +(sumG / n).toFixed(0), +(sumB / n).toFixed(0)] };
}
