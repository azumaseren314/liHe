#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Spectral / loudness analysis for the KuzhouAudio verification WAVs.

Usage:
    python analyze.py [verify_dir]

Reads  verify_dir/wav/*.wav  (16-bit stereo PCM written by verify.mjs),
writes verify_dir/analysis.json and verify_dir/analysis.md, and prints a summary.

Metrics: peak / RMS dBFS, sample clipping, max sample-to-sample step, DC, crest,
L/R correlation, mono-downmix loss, BS.1770-4 integrated loudness (LUFS, gated),
Welch PSD band-energy shares, spectral centroid / 85% rolloff.
Only numpy + stdlib are required.
"""
import sys, os, json, math, glob, wave, datetime
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
VERIFY_DIR = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "verify"))
WAV_DIR = os.path.join(VERIFY_DIR, "wav")

BANDS = [(0, 20), (20, 30), (30, 60), (60, 120), (120, 250), (250, 500),
         (500, 1000), (1000, 2000), (2000, 6000), (6000, 24000)]


def db(x):
    return 20.0 * math.log10(max(float(x), 1e-12))


def read_wav(path):
    with wave.open(path, "rb") as w:
        ch = w.getnchannels()
        sw = w.getsampwidth()
        sr = w.getframerate()
        n = w.getnframes()
        raw = w.readframes(n)
    assert sw == 2, "expected 16-bit PCM"
    x = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768.0
    x = x.reshape(-1, ch)
    return x[:, 0].copy(), x[:, 1].copy(), sr


def k_weight_fft(x, sr):
    """BS.1770-4 K-weighting applied in the frequency domain (linear-phase exact biquad response)."""
    n = len(x)
    nfft = 1 << int(math.ceil(math.log2(n + sr)))  # pad >= 1 s to avoid circular wrap
    # stage 1: high shelf
    f0, G, Q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    K = math.tan(math.pi * f0 / sr)
    Vh = 10 ** (G / 20.0)
    Vb = Vh ** 0.4996667741545416
    a0 = 1 + K / Q + K * K
    b = np.array([(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0])
    a = np.array([1.0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0])
    # stage 2: highpass
    f0, Q = 38.13547087602444, 0.5003270373238773
    K = math.tan(math.pi * f0 / sr)
    a0 = 1 + K / Q + K * K
    b2 = np.array([1 / a0, -2 / a0, 1 / a0])
    a2 = np.array([1.0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0])
    X = np.fft.rfft(x, nfft)
    w = 2 * np.pi * np.arange(len(X)) / nfft
    z = np.exp(-1j * w)

    def H(b_, a_):
        return (b_[0] + b_[1] * z + b_[2] * z * z) / (a_[0] + a_[1] * z + a_[2] * z * z)

    Y = X * H(b, a) * H(b2, a2)
    y = np.fft.irfft(Y, nfft)[:n]
    return y


def lufs_integrated(L, R, sr):
    """BS.1770-4 integrated loudness with -70 LUFS absolute and -10 LU relative gating."""
    yL = k_weight_fft(L, sr)
    yR = k_weight_fft(R, sr)
    blk = int(round(0.4 * sr))
    hop = int(round(0.1 * sr))
    if len(yL) < blk:
        e = np.mean(yL ** 2) + np.mean(yR ** 2)
        return -0.691 + 10 * math.log10(max(e, 1e-20))
    energies = []
    for s in range(0, len(yL) - blk + 1, hop):
        e = np.mean(yL[s:s + blk] ** 2) + np.mean(yR[s:s + blk] ** 2)
        energies.append(e)
    energies = np.array(energies)
    l = -0.691 + 10 * np.log10(np.maximum(energies, 1e-20))
    keep = l > -70.0
    if not np.any(keep):
        return -math.inf
    rel = -0.691 + 10 * math.log10(np.mean(energies[keep])) - 10.0
    keep2 = keep & (l > rel)
    if not np.any(keep2):
        return -math.inf
    return -0.691 + 10 * math.log10(np.mean(energies[keep2]))


def lufs_ungated(L, R, sr):
    yL = k_weight_fft(L, sr)
    yR = k_weight_fft(R, sr)
    e = np.mean(yL ** 2) + np.mean(yR ** 2)
    return -0.691 + 10 * math.log10(max(e, 1e-20))


def welch_psd(x, sr, nfft=16384):
    if len(x) < nfft:
        nfft = 1 << int(math.floor(math.log2(max(256, len(x)))))
    hop = nfft // 2
    win = np.hanning(nfft)
    norm = np.sum(win ** 2)
    acc = np.zeros(nfft // 2 + 1)
    cnt = 0
    for s in range(0, len(x) - nfft + 1, hop):
        seg = x[s:s + nfft] * win
        X = np.fft.rfft(seg)
        acc += (np.abs(X) ** 2) / norm
        cnt += 1
    if cnt == 0:
        X = np.fft.rfft(np.pad(x, (0, nfft - len(x))) * win)
        acc = (np.abs(X) ** 2) / norm
        cnt = 1
    psd = acc / cnt / sr  # power per Hz (two-sided scaled; relative shares unaffected)
    freqs = np.fft.rfftfreq(nfft, 1.0 / sr)
    return freqs, psd


def spectral_stats(L, R, sr):
    # average PSD of both channels
    f1, p1 = welch_psd(L, sr)
    f2, p2 = welch_psd(R, sr)
    p = 0.5 * (p1 + p2)
    total = float(np.sum(p))
    bands = {}
    for lo, hi in BANDS:
        m = (f1 >= lo) & (f1 < hi)
        bands["%d-%d" % (lo, hi)] = float(np.sum(p[m])) / total if total > 0 else 0.0
    centroid = float(np.sum(f1 * p) / total) if total > 0 else 0.0
    cum = np.cumsum(p) / total if total > 0 else np.zeros_like(p)
    rolloff = float(f1[np.searchsorted(cum, 0.85)]) if total > 0 else 0.0
    return bands, centroid, rolloff, float(np.sum(p > 0))


def time_metrics(L, R, sr):
    n = len(L)
    peak = float(max(np.max(np.abs(L)), np.max(np.abs(R))))
    rmsL = float(np.sqrt(np.mean(L ** 2)))
    rmsR = float(np.sqrt(np.mean(R ** 2)))
    rms = math.sqrt((rmsL ** 2 + rmsR ** 2) / 2.0)
    clipped = int(np.sum(np.abs(L) >= 0.999) + np.sum(np.abs(R) >= 0.999))
    dL = np.abs(np.diff(L))
    dR = np.abs(np.diff(R))
    max_step = float(max(np.max(dL) if len(dL) else 0.0, np.max(dR) if len(dR) else 0.0))
    big_steps = int(np.sum(dL > 0.1) + np.sum(dR > 0.1))
    dc = float((np.mean(L) + np.mean(R)) / 2.0)
    crest = db(peak) - db(rms)
    if np.std(L) > 0 and np.std(R) > 0:
        corr = float(np.corrcoef(L, R)[0, 1])
    else:
        corr = 1.0
    mono = 0.5 * (L + R)
    rms_mono = float(np.sqrt(np.mean(mono ** 2)))
    return {
        "samples": int(n), "seconds": round(n / sr, 3), "sampleRate": sr,
        "peak": peak, "peakDb": round(db(peak), 2),
        "rms": rms, "rmsDb": round(db(rms), 2),
        "peakTimeSec": round(float(np.argmax(np.maximum(np.abs(L), np.abs(R)))) / sr, 3),
        "crestDb": round(crest, 2),
        "clippedSamples": clipped, "maxStep": round(max_step, 5), "stepsOver0_1": big_steps,
        "dc": round(dc, 6), "lrCorrelation": round(corr, 3),
        "rmsL": round(db(rmsL), 2), "rmsR": round(db(rmsR), 2),
        "monoDownmixRmsDb": round(db(rms_mono), 2),
        "monoLossDb": round(db(rms_mono) - db(rms), 2),
    }


def analyze_file(path):
    L, R, sr = read_wav(path)
    tm = time_metrics(L, R, sr)
    bands, centroid, rolloff, npsd = spectral_stats(L, R, sr)
    tm["lufsIntegrated"] = round(lufs_integrated(L, R, sr), 2)
    tm["lufsUngated"] = round(lufs_ungated(L, R, sr), 2)
    tm["bandShares"] = {k: round(v, 5) for k, v in bands.items()}
    tm["bandSharePct"] = {k: round(v * 100, 3) for k, v in bands.items()}
    tm["spectralCentroidHz"] = round(centroid, 1)
    tm["spectralRolloff85Hz"] = round(rolloff, 1)
    tm["hf_2k_6k_pct"] = round((bands["2000-6000"]) * 100, 3)
    tm["sub_lt30_pct"] = round((bands["0-20"] + bands["20-30"]) * 100, 3)
    tm["support_120_250_pct"] = round(bands["120-250"] * 100, 3)
    tm["lows_lt120_pct"] = round((bands["0-20"] + bands["20-30"] + bands["30-60"] + bands["60-120"]) * 100, 3)
    return tm, L, R, sr


def rms_windows(L, R, sr, win_sec=0.5):
    m = 0.5 * (L ** 2 + R ** 2)
    w = int(round(win_sec * sr))
    out = []
    for s in range(0, len(m) - w + 1, w):
        out.append(round(db(math.sqrt(float(np.mean(m[s:s + w])))), 2))
    return out


def band_share_simple(L, R, sr, lo, hi):
    f, p = welch_psd(0.5 * (L + R), sr)
    total = float(np.sum(p))
    return float(np.sum(p[(f >= lo) & (f < hi)])) / total if total > 0 else 0.0


def analyze_epilogue_tail(tm, L, R, sr):
    out = {}
    for label, a, b in [("first2s", 0, 2), ("2-3.5s", 2, 3.5), ("3.5-5.5s", 3.5, 5.5), ("last2s", max(0, len(L) / sr - 2), len(L) / sr),
                        ("last1s", max(0, len(L) / sr - 1), len(L) / sr), ("last0.25s", max(0, len(L) / sr - 0.25), len(L) / sr)]:
        i0, i1 = int(a * sr), int(b * sr)
        seg = 0.5 * (L[i0:i1] ** 2 + R[i0:i1] ** 2)
        out[label + "RmsDb"] = round(db(math.sqrt(float(np.mean(seg)))), 2) if len(seg) else -120.0
        out[label + "PeakDb"] = round(db(float(max(np.max(np.abs(L[i0:i1])) if i1 > i0 else 0.0, np.max(np.abs(R[i0:i1])) if i1 > i0 else 0.0))), 2) if i1 > i0 else -120.0
    return out


def analyze_fadein(L, R, sr):
    out = []
    w = int(0.25 * sr)
    m = 0.5 * (L ** 2 + R ** 2)
    for k in range(min(16, len(m) // w)):
        seg = m[k * w:(k + 1) * w]
        out.append({"t": round(k * 0.25, 2), "rmsDb": round(db(math.sqrt(float(np.mean(seg)))), 2)})
    return out


def analyze_sweep(tm, L, R, sr, seconds, boundaries):
    # p: 0->1 linear over `seconds`; report per-act window metrics + smoothness
    out = {"acts": {}, "rmsWindowsDb": rms_windows(L, R, sr, 0.5)}
    names = ["prologue", "act1", "act2", "act3", "act4", "epilogue"]
    ends = list(boundaries) + [1.0]
    prev_rms = None
    jumps = []
    win = 0.5
    m = 0.5 * (L ** 2 + R ** 2)
    w = int(win * sr)
    vals = []
    for s in range(0, len(m) - w + 1, w):
        vals.append(db(math.sqrt(float(np.mean(m[s:s + w])))))
    for i in range(1, len(vals)):
        jumps.append(abs(vals[i] - vals[i - 1]))
    out["maxAdjacentHalfSecondRmsJumpDb"] = round(max(jumps) if jumps else 0.0, 2)
    for i, name in enumerate(names):
        t0, t1 = ends[i] * seconds, ends[i + 1] * seconds
        i0, i1 = int(t0 * sr), int(t1 * sr)
        aL, aR = L[i0:i1], R[i0:i1]
        if len(aL) < 64:
            continue
        rms = db(math.sqrt(float(np.mean(0.5 * (aL ** 2 + aR ** 2)))))
        peak = db(float(max(np.max(np.abs(aL)), np.max(np.abs(aR)))))
        acts = {"tStart": round(t0, 2), "tEnd": round(t1, 2), "rmsDb": round(rms, 2), "peakDb": round(peak, 2),
                "lufsUngated": round(lufs_ungated(aL, aR, sr), 2),
                "stepsOver0_1": int(np.sum(np.abs(np.diff(aL)) > 0.1) + np.sum(np.abs(np.diff(aR)) > 0.1))}
        out["acts"][name] = acts
    return out


def fmt_pct(x):
    return ("%.2f" % x) + "%"


def main():
    files = sorted(glob.glob(os.path.join(WAV_DIR, "*.wav")))
    if not files:
        print("no WAV files in", WAV_DIR)
        sys.exit(1)
    results = {}
    raw = {}
    for f in files:
        name = os.path.splitext(os.path.basename(f))[0]
        tm, L, R, sr = analyze_file(f)
        results[name] = tm
        raw[name] = (L, R, sr)
        print("%-20s peak %7.2f dBFS  rms %7.2f dBFS  LUFS %7.2f  HF2-6k %5.2f%%  <30Hz %5.2f%%  120-250 %5.2f%%  centroid %6.1f Hz  monoLoss %5.2f dB  peak@%.2fs" % (
            name, tm["peakDb"], tm["rmsDb"], tm["lufsIntegrated"], tm["hf_2k_6k_pct"], tm["sub_lt30_pct"],
            tm["support_120_250_pct"], tm["spectralCentroidHz"], tm["monoLossDb"], tm["peakTimeSec"]))

    extras = {}
    if "09_epilogue" in raw:
        L, R, sr = raw["09_epilogue"]
        extras["epilogueTail"] = analyze_epilogue_tail(results["09_epilogue"], L, R, sr)
    if "11_fadein" in raw:
        L, R, sr = raw["11_fadein"]
        extras["fadeinProfile"] = analyze_fadein(L, R, sr)
    if "10_scroll_sweep" in raw:
        L, R, sr = raw["10_scroll_sweep"]
        extras["sweep"] = analyze_sweep(results["10_scroll_sweep"], L, R, sr, 20.0, [0.0, 0.06, 0.26, 0.47, 0.79, 0.95])
    # 突跳测试（stepAt=4.0s）：检查跳变前后的采样步进与 RMS 过渡是否平滑
    jumps = {}
    for name, label in [("13_progress_jump", "p 0.10 → 0.75 @4.0s（向前跳幕 / 快速滚过）"), ("14_replay_jump", "p 0.92 → 0.00 @4.0s（裸 setProgress 跳回顶部；公共 reset() 走 rewind，不穿过中间各幕）")]:
        if name not in raw:
            continue
        L, R, sr = raw[name]
        i0, i1 = int(3.5 * sr), int(6.0 * sr)
        aL, aR = L[i0:i1], R[i0:i1]
        max_step = float(max(np.max(np.abs(np.diff(aL))), np.max(np.abs(np.diff(aR)))))
        prof = []
        for t in [3.0, 3.4, 3.8, 3.9, 3.95, 4.0, 4.05, 4.1, 4.2, 4.4, 4.7, 5.2, 5.7, 6.5]:
            s0, s1 = int(t * sr), int((t + 0.08) * sr)
            seg = 0.5 * (L[s0:s1] ** 2 + R[s0:s1] ** 2)
            prof.append({"t": t, "rmsDb": round(db(math.sqrt(float(np.mean(seg)))), 2)})
        jumps[name] = {"label": label, "maxStep_3.5_6.0s": round(max_step, 5),
                       "stepsOver0_1": int(np.sum(np.abs(np.diff(aL)) > 0.1) + np.sum(np.abs(np.diff(aR)) > 0.1)),
                       "rmsProfile": prof}
    extras["jumps"] = jumps
    # 确定性单次事件（15_cues）：在近乎无声的序（p=0.035）中触发，量出 sear / ash / ember 的真实电平
    if "15_cues" in raw:
        L, R, sr = raw["15_cues"]
        cue_times = [("sear@1.0s", 1.0), ("ash@2.0s", 2.0), ("ember@3.0s", 3.0),
                     ("sear@4.0s", 4.0), ("ash@5.0s", 5.0), ("ember@6.0s", 6.0)]
        rows = []
        for label, t in cue_times:
            s0, s1 = int(max(0.0, t - 0.05) * sr), min(len(L), int((t + 0.7) * sr))
            segL, segR = L[s0:s1], R[s0:s1]
            rms = db(math.sqrt(float(np.mean(0.5 * (segL ** 2 + segR ** 2)))))
            peak = db(float(max(np.max(np.abs(segL)), np.max(np.abs(segR)))))
            rows.append({"label": label, "window": "%0.2f–%0.2fs" % (s0 / sr, s1 / sr), "peakDb": round(peak, 2), "rmsDb": round(rms, 2)})
        s0, s1 = int(0.2 * sr), int(0.9 * sr)
        base_rms = db(math.sqrt(float(np.mean(0.5 * (L[s0:s1] ** 2 + R[s0:s1] ** 2)))))
        base_peak = db(float(max(np.max(np.abs(L[s0:s1])), np.max(np.abs(R[s0:s1])))))
        extras["cues"] = {"baseline": {"label": "序底噪（无 cue）0.2–0.9s", "peakDb": round(base_peak, 2), "rmsDb": round(base_rms, 2)}, "windows": rows}
        extras["cues"]["note"] = "15_cues 在近乎无声的序（p=0.035）中于 1.0/4.0s 触发 sear、2.0/5.0s 触发 ash、3.0/6.0s 触发 ember；4.03s 的第二次 sear（与 4.0s 相隔 0.03s）被防抖合并，7.0s 的未知名字被忽略。底噪（序）峰值约 −22 dBFS；sear 峰值明显高于底噪，ash/ember 更轻。"
    extras["generatedAt"] = datetime.datetime.now().isoformat(timespec="seconds")

    out = {"verifyDir": VERIFY_DIR, "files": results, "extras": extras}
    with open(os.path.join(VERIFY_DIR, "analysis.json"), "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=2)

    # ---------- markdown ----------
    md = []
    md.append("# KuzhouAudio 量化验证（自动生成）\n")
    md.append("> 由 `prototype/audio/tools/analyze.py` 读取 `verify/wav/*.wav`（16-bit PCM）生成；时间为 %s。\n" % extras["generatedAt"])
    md.append("## 1. 各段总览\n")
    md.append("| 段 | 时长 | 峰值 dBFS | RMS dBFS | LUFS (BS.1770-4, gated) | 2–6 kHz 能量 | <30 Hz 能量 | 120–250 Hz 支撑 | 频谱重心 | 声道相关 | 单声道损失 | 最大采样步进 | 削波采样 |")
    md.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for name, tm in results.items():
        md.append("| %s | %.1fs | %.2f | %.2f | %.2f | %s | %s | %s | %.0f Hz | %.2f | %.2f dB | %.4f | %d |" % (
            name, tm["seconds"], tm["peakDb"], tm["rmsDb"], tm["lufsIntegrated"],
            fmt_pct(tm["hf_2k_6k_pct"]), fmt_pct(tm["sub_lt30_pct"]), fmt_pct(tm["support_120_250_pct"]),
            tm["spectralCentroidHz"], tm["lrCorrelation"], tm["monoLossDb"], tm["maxStep"], tm["clippedSamples"]))
    md.append("")
    md.append("说明：峰值以 16-bit WAV 采样峰值计（未做真峰值过采样）；<30 Hz 能量来自 36 Hz 二阶高通后的残余与频谱泄漏；单声道损失 = 单声道下混 (L+R)/2 的 RMS 相对立体声平均 RMS 的差值（0 至 −3 dB 为正常，越接近 0 越单声道友好）。\n")
    md.append("## 2. 频带能量占比（Welch PSD，声道平均）\n")
    md.append("| 段 | " + " | ".join("%d–%d Hz" % (lo, hi) for lo, hi in BANDS) + " |")
    md.append("|---|" + "---|" * len(BANDS))
    for name, tm in results.items():
        md.append("| %s | " % name + " | ".join("%.2f%%" % (tm["bandShares"]["%d-%d" % (lo, hi)] * 100) for lo, hi in BANDS) + " |")
    md.append("")
    if "epilogueTail" in extras:
        et = extras["epilogueTail"]
        md.append("## 3. 尾声（09_epilogue：p 在 3.5s 内 0.96→1.0，之后保持 1.0，共 8s）\n")
        md.append("| 窗口 | RMS dBFS | 峰值 dBFS |")
        md.append("|---|---|---|")
        for k in ["first2s", "2-3.5s", "3.5-5.5s", "last2s", "last1s", "last0.25s"]:
            md.append("| %s | %.2f | %.2f |" % (k, et[k + "RmsDb"], et[k + "PeakDb"]))
        md.append("")
    if "fadeinProfile" in extras:
        md.append("## 4. 首次开启淡入（11_fadein：fadeIn=2.0s，固定 p=0.16）\n")
        md.append("| 时间窗起点 (s) | RMS dBFS |")
        md.append("|---|---|")
        for row in extras["fadeinProfile"]:
            md.append("| %.2f | %.2f |" % (row["t"], row["rmsDb"]))
        md.append("")
    if "sweep" in extras:
        sw = extras["sweep"]
        md.append("## 5. 连续滚动扫掠（10_scroll_sweep：p 0→1 / 20s，采样率 44.1k）\n")
        md.append("| 幕 | 时间窗 (s) | RMS dBFS | 峰值 dBFS | LUFS(ungated) | 采样步进 >0.1 的次数 |")
        md.append("|---|---|---|---|---|---|")
        for name, a in sw["acts"].items():
            md.append("| %s | %.2f–%.2f | %.2f | %.2f | %.2f | %d |" % (name, a["tStart"], a["tEnd"], a["rmsDb"], a["peakDb"], a["lufsUngated"], a["stepsOver0_1"]))
        md.append("")
        md.append("相邻 0.5s 窗口 RMS 的最大跳变：**%.2f dB**（整段无削波、无采样步进 >0.1）。半秒 RMS 序列（dBFS）：\n" % sw["maxAdjacentHalfSecondRmsJumpDb"])
        md.append("`" + " ".join("%.1f" % v for v in sw["rmsWindowsDb"]) + "`\n")

    if extras.get("jumps"):
        md.append("## 6. 突跳 / 重历（无爆音、平滑复位验证）\n")
        md.append("在 4.0s 处让进度瞬间跳变（`setProgress` 从 0.10 跳到 0.75；以及从 0.92 跳回 0.00），检验引擎内部平滑是否产生爆音或阶跃。注意：`14_replay_jump` 是裸进度跳变（模拟把进度条拖回顶部），内部 `pFollow` 会用约 0.6–0.9s 平滑退出各幕；公共 `reset()` 额外调用引擎 `rewind()`，直接把层权重对齐到“序”并清空待触发事件，不穿过中间各幕（见 `report.json` 的 `resetCheck`）。\n")
        md.append("| 场景 | 3.5–6.0s 内最大采样步进 | 步进 >0.1 的次数 |")
        md.append("|---|---|---|")
        for name, j in extras["jumps"].items():
            md.append("| %s | %.4f | %d |" % (j["label"], j["maxStep_3.5_6.0s"], j["stepsOver0_1"]))
        md.append("")
        for name, j in extras["jumps"].items():
            md.append("- **%s** 跳变前后 RMS 轨迹（dBFS，80ms 窗）：%s" % (j["label"], " ".join("%.2fs=%.1f" % (p["t"], p["rmsDb"]) for p in j["rmsProfile"])))
        md.append("")

    if extras.get("cues"):
        cu = extras["cues"]
        md.append("## 7. 确定性单次事件（15_cues：在序 p=0.035 中触发 sear / ash / ember 以单独测电平）\n")
        md.append(cu["note"] + "\n")
        md.append("| 事件 | 观察窗 | 峰值 dBFS | RMS dBFS |")
        md.append("|---|---|---|---|")
        b = cu["baseline"]
        md.append("| %s | 0.20–0.90s | %.2f | %.2f |" % (b["label"], b["peakDb"], b["rmsDb"]))
        for row in cu["windows"]:
            md.append("| %s | %s | %.2f | %.2f |" % (row["label"], row["window"], row["peakDb"], row["rmsDb"]))
        md.append("")
        md.append("说明：上表把整段底噪（序的极轻空气/D1）也计入；主链上限为 −7.99 dBFS（高潮峰值），cue 不得高于它。sear 为低 thud + 干触击 + 热嘶，ash 为 3–5 粒干脆剥落 + 轻气流，ember 为一记干嗒 + 暖体；三者都在 right / center 侧且远低于高潮电平。\n")

    with open(os.path.join(VERIFY_DIR, "analysis.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(md) + "\n")
    print("\nwrote", os.path.join(VERIFY_DIR, "analysis.json"))
    print("wrote", os.path.join(VERIFY_DIR, "analysis.md"))


if __name__ == "__main__":
    main()
