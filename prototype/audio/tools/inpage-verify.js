/* In-page helpers for sound verification (injected by verify.mjs, not part of the deliverable). */
(function () {
  'use strict';
  var V = window.__verify = window.__verify || {};
  V.wavs = {};

  function toB64(u8) {
    var parts = [], CH = 0x8000;
    for (var i = 0; i < u8.length; i += CH) {
      parts.push(String.fromCharCode.apply(null, u8.subarray(i, i + CH)));
    }
    return btoa(parts.join(''));
  }

  // 16-bit stereo PCM WAV, base64
  V.encodeWav = function (L, R, sr) {
    var n = L.length, ch = 2, bps = 16, block = 4, dataSize = n * block;
    var buf = new ArrayBuffer(44 + dataSize), dv = new DataView(buf);
    function ws(off, s) { for (var i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); }
    ws(0, 'RIFF'); dv.setUint32(4, 36 + dataSize, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * block, true); dv.setUint16(32, block, true); dv.setUint16(34, bps, true);
    ws(36, 'data'); dv.setUint32(40, dataSize, true);
    var off = 44, i, l, r;
    for (i = 0; i < n; i++) {
      l = Math.max(-1, Math.min(1, L[i])); r = Math.max(-1, Math.min(1, R[i]));
      dv.setInt16(off, l < 0 ? l * 32768 : l * 32767, true); off += 2;
      dv.setInt16(off, r < 0 ? r * 32768 : r * 32767, true); off += 2;
    }
    return toB64(new Uint8Array(buf));
  };

  V.metrics = function (L, R) {
    var n = L.length, peak = 0, sum = 0, clipped = 0, maxDelta = 0, nans = 0, peakAt = 0;
    var prevL = 0, prevR = 0;
    for (var i = 0; i < n; i++) {
      var a = L[i], b = R[i];
      if (!isFinite(a) || !isFinite(b)) nans++;
      var m = Math.max(Math.abs(a), Math.abs(b));
      if (m > peak) { peak = m; peakAt = i; }
      if (m >= 0.999) clipped++;
      sum += (a * a + b * b) * 0.5;
      var da = Math.abs(a - prevL), db = Math.abs(b - prevR);
      if (da > maxDelta) maxDelta = da;
      if (db > maxDelta) maxDelta = db;
      prevL = a; prevR = b;
    }
    var rms = Math.sqrt(sum / (n || 1));
    return {
      samples: n, peak: peak, peakDb: 20 * Math.log10(peak || 1e-12), peakAtSec: peakAt / 48000,
      rms: rms, rmsDb: 20 * Math.log10(rms || 1e-12), clipped: clipped, maxDelta: maxDelta, nans: nans
    };
  };

  // 渲染并（可选）编码 WAV；返回页内指标
  V.renderAndStore = async function (cfg) {
    var A = window.KuzhouAudio;
    if (!A || !A.__test || !A.__test.renderOffline) throw new Error('KuzhouAudio.__test.renderOffline missing');
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    var p = cfg.progress;
    if (p == null && cfg.from != null) {
      p = function (t, dur) {
        var ramp = cfg.rampSeconds || dur;
        return cfg.from + (cfg.to - cfg.from) * Math.min(1, t / ramp);
      };
    }
    if (p == null && cfg.stepAt != null) {
      p = function (t) { return t < cfg.stepAt ? cfg.before : cfg.after; };
    }
    var r = await A.__test.renderOffline({
      seconds: cfg.seconds,
      progress: p,
      sampleRate: cfg.sr || 48000,
      seed: cfg.seed,
      fadeIn: cfg.fadeIn || 0,
      volume: cfg.volume != null ? cfg.volume : 1,
      cues: cfg.cues || null
    });
    var m = V.metrics(r.left, r.right);
    m.peakAtSec = m.samples ? (m.peakAtSec * 48000 / r.sampleRate) : 0;
    var out = {
      name: cfg.name, sr: r.sampleRate, seconds: r.seconds, length: r.length,
      errors: r.errors, stats: r.stats, cal: r.cal,
      renderMs: Math.round(((window.performance && performance.now) ? performance.now() : Date.now()) - t0),
      jsMetrics: m, wav: !!cfg.wav
    };
    if (cfg.wav) {
      var b64 = V.encodeWav(r.left, r.right, r.sampleRate);
      V.wavs[cfg.name] = b64;
      out.b64Length = b64.length;
    }
    return out;
  };

  V.getChunk = function (name, start, len) {
    var s = V.wavs[name];
    if (s == null) return null;
    return s.slice(start, start + len);
  };
  V.drop = function (name) { delete V.wavs[name]; };
  V.dropAll = function () { V.wavs = {}; };
})();
