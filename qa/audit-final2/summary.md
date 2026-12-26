# QA Audit Summary

- Target: `file:///D:/dhs/index.html?q=low`
- file://: `file:///D:/dhs/index.html?q=low`
- Run: 2026-12-26T05:51:32.247Z → 2026-12-26T05:55:34.011Z (241.8s)
- Result: **60 PASS**, **2 FAIL**, **1 WARN**, 0 SKIP, 1 INFO
- Evidence screenshots: `qa/shots/final/audit2/`

## FAIL

| ID | 检查项 | 严重度 | 证据 |
|---|---|---|---|
| SECTION-REPLAY | 分区 replay 执行异常 | major | Error: CDP Runtime.evaluate: Session with given id not found. (-32001)
    at Browser._onMessage (file:///D:/dhs/tools/lib/cdp.mjs:262:29)
    at WebSocket.<anonymous> (file:///D:/dhs/tools/lib/cdp.mjs:253:51)
    at [nodejs.internal.kHybridDispatch] (node:internal/event_target:848:20)
    at WebSocket.dispatchEvent (node:internal/event_target:789:26)
    at fireEvent (node:internal/deps/undici/undici:14438:14)
    at #onMessage (node:internal/deps/undici/undici:15762:9)
    at Object.onMessage … |
| GLOSS-07 | 再次点击按钮可开/关 | major | click→visible=false; click→visible=false |

## WARN

| ID | 检查项 | 严重度 | 证据 |
|---|---|---|---|
| A11Y-07 | 标题层级（h1/h2…）与幕结构 | minor | H1:苦昼短 |

## 全部结果

| ID | 状态 | 检查项 | 证据 |
|---|---|---|---|
| LOAD-01 | ✅ PASS | 页面加载完成 / 标题存在 | readyState=complete; title="苦昼短 · 李贺 — BITTER DAYLIGHT"; load=2404ms |
| LOAD-02 | ✅ PASS | 加载后无 console error / 未捕获异常 | pageErrors=0, exceptions=0（console.error=0, log.error=0） |
| NET-01 | ✅ PASS | 无任何外部网络请求（离线可运行） | requests=2, external=0, bytes=6259491 |
| NET-02 | ✅ PASS | 无失败请求 / HTTP 错误 | requests=2, failed=0 |
| WEBGL-01 | ✅ PASS | WebGL2 上下文创建成功 | webgl2 ok; renderer=ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver); maxTex=8192 |
| WEBGL-03 | ✅ PASS | 无 WebGL / 着色器警告 | 0 warnings |
| FONT-01 | ✅ PASS | Web 字体已加载 | faces=1; loaded=1; status=loaded; families=KZSerifHeavy |
| STATE-01 | ✅ PASS | 调试接口 / data-* 约定可用 | __kuzhou keys: ready,getState,setProgress,goTo,pause,resume,togglePause,replay,toggleGlossary,openGlossary,closeGlossary,toggleSound,setSound,setQuality,setAutoQuality,setRenderScale,elements |
| POEM-01 | ✅ PASS | 核心诗句全部存在于 DOM 文本（可被屏幕阅读器读取） | 10/10 句存在于 DOM（去标点后） |
| A11Y-01 | ✅ PASS | 文档语言 / 标题 / viewport / 辅助技术可见的 h1 | lang=zh-Hans; h1(AT 可见)=“苦昼短”; 全文档 h1=3; viewport="width=device-width, initial-scale=1, viewport-fit=cover" |
| A11Y-02 | ✅ PASS | 存在 main 地标与语义结构 | landmarks: HEADER NAV#controls MAIN#stage HEADER SECTION FOOTER |
| A11Y-03 | ✅ PASS | 装饰/主视觉 canvas 对屏幕阅读器有明确处理 | canvas 数=3, 均已标注 |
| A11Y-04 | ✅ PASS | 控件拥有可访问名称 | buttons=5: 跳至释文与作品说明 \| 开启声音 \| 暂停体验 \| 重新体验 \| 打开释文与作品说明 |
| A11Y-05 | ✅ PASS | 存在 aria-live / status 区域播报幕变化 | live regions=2: status#toast,status#live-status |
| A11Y-06 | ✅ PASS | 可切换控件使用 aria-pressed / aria-expanded | btn-sound:aria-pressed=false; btn-pause:aria-pressed=false; btn-glossary:aria-expanded=false |
| A11Y-07 | ⚠️ WARN | 标题层级（h1/h2…）与幕结构 | H1:苦昼短 |
| WEBGL-04 | ✅ PASS | WebGL contextlost 后页面仍可用（健壮性） | loseContext 后: 可见文本 24 段, 新增错误 0, paused=false, webgl=fallback |
| SCROLL-01 | ✅ PASS | 真实滚动输入可推进叙事 | wheel: wheel(900): scrollY 0→900, targetP 0→0.1, currentP 0→0.0667 |
| SCROLL-02 | ✅ PASS | 真实滚轮输入可推进叙事至尾声 | 输入=wheel; 滚轮步进(控制进度): 0.10 → 0.20 → 0.30 → 0.40 → 0.50 → 0.60 → 0.70 → 0.80 → 0.90 → 1.00; 最终 currentP=0.9659 |
| SCROLL-03 | ✅ PASS | 滚轮推进时幕状态/可见文本切换（≥4 个不同阶段） | acts=1,2,3,4,5; 文本阶段=2; 例: [1]“声音 / 暂停 / 重历 /” [2]“苦昼短 / 李贺 / · /” [3]“苦昼短 / 李贺 / · /” [3]“苦昼短 / 李贺 / · /” [4]“苦昼短 / 李贺 / · /” |
| SCROLL-04 | ✅ PASS | 滚轮推进各阶段可见文本非空 | 1:5 2:19 3:10 4:14 5:8 6:18 7:11 8:11 9:19 10:6 |
| SCROLL-05 | ✅ PASS | act 索引随滚轮推进不回退 | observed(step→act): 1→1 2→1 3→2 4→2 5→3 6→3 7→3 8→3 9→4 10→5 |
| VIS-01 | ✅ PASS | 序章画面足够暗（自动测量，最终以审片为准） | p=0: mean=4.67, p50=2, p95=9, dark=99%, bright=0.56%（阈值 mean≤45） |
| VIS-02 | ✅ PASS | 结尾归于黑暗（自动测量，最终以审片为准） | p=0.985: mean=0.8, p50=0, p95=2, dark=99.6%, bright=0.1%（阈值 mean≤30, p95≤100） |
| VIS-03 | ✅ PASS | 各关键帧非空/非纯黑（有内容或可读文字） | 8 帧均有内容 (p99≥25 或 max≥50) |
| VIS-04 | ✅ PASS | 相邻关键幕画面有实质变化（视觉 diff） | p0.200→p0.420: meanAbs=3.931, changed=4.887%; p0.420→p0.650: meanAbs=12.012, changed=18.659%; p0.650→p0.860: meanAbs=13.818, changed=21.442%; p0.860→p0.985: meanAbs=8.241, changed=16.096% |
| VIS-05 | ℹ️ INFO | 第三幕为亮度/冲击峰值（自动参考，需人工审片确认） | act3 peak p95=53 vs others=32; act3 bright%=1.68 vs others=0.14 |
| SCROLL-06 | ✅ PASS | 滚动过程无 console error / 异常 | 0 errors |
| MOUSE-01 | ✅ PASS | 鼠标移动产生可见视差/光影响应 | 左→右 diff: meanAbs=5.026, changed=37.061%, maxDiff=221; 事件=8; 状态 mouse=null |
| MOUSE-02 | ✅ PASS | 鼠标事件被页面捕获 | mousemove+pointermove=8 |
| MOUSE-03 | ✅ PASS | 鼠标交互过程无错误 | 0 errors |
| PAUSE-01 | ✅ PASS | 暂停/继续控件存在且可见 | #btn-pause “暂停体验” (50×44) aria-pressed=false |
| PAUSE-02 | ✅ PASS | 点击暂停后状态/ARIA/文案真实切换 | kuzhou.paused=true; data-paused=true; aria-pressed=true; 按钮文案 “暂停”→“继续” |
| PAUSE-03 | ✅ PASS | 暂停后画面真实冻结（1.4s 截图 diff） | 截图 diff: meanAbs=0, changed=0%, maxDiff=0; 帧回调用时: rAF Δ=438, draw Δ=0 (暂停前: rAF Δ=20, draw Δ=37, 截图 diff changed=2.483%) |
| PAUSE-04 | ✅ PASS | 暂停时滚动锁定（叙事不推进） | wheel(700) 后 p 0.54 → 0.54, scrollY 4860 → 4860 |
| PAUSE-05 | ✅ PASS | 暂停时 CPU 基本空闲/降载 | 暂停 1.4s 内: rAF Δ=438 (≈313/s), draw Δ=0, 截图基本不变=true |
| PAUSE-06 | ✅ PASS | 再次点击继续：状态恢复且画面/叙事重新推进 | paused=false; aria-pressed=false; 文案 “暂停”; 继续后 1.2s diff changed=5.084%, draw Δ=48 |
| PAUSE-07 | ✅ PASS | 继续后滚动解锁（wheel 700 使叙事前进） | wheel(700) 后 p 0.54 → 0.5966, scrollY 4860 → 5560, paused=false |
| PAUSE-08 | ✅ PASS | 暂停/继续过程无 console error | 0 errors |
| REPLAY-01 | ✅ PASS | 重历控件存在且可见 | #btn-replay “重新体验” |
| REPLAY-02 | ✅ PASS | 重历后进度回到序章 (p≈0) | p 0.65 → 0; scrollY 5850 → 0; 可见文本: “苦昼短 / 李贺 / · / 790—816 / 声音 / 暂停 / 重历 / 释文 / 李贺 / 唐 / · / 790—816 / BITTER DAYLI”; paused=false |
| REPLAY-03 | ✅ PASS | 重历后画面与初始序章接近 | 与 d-p0.00.png diff: changed=2.051%, meanAbs=3.665 |
| SECTION-REPLAY | ❌ FAIL | 分区 replay 执行异常 | Error: CDP Runtime.evaluate: Session with given id not found. (-32001)
    at Browser._onMessage (file:///D:/dhs/tools/lib/cdp.mjs:262:29)
    at WebSocket.<anonymous> (file:///D:/dhs/tools/lib/cdp.mjs:253:51)
    at [nodejs.internal.kHybridDispatch] (node:internal/event_target:848:20)
    at WebSoc |
| GLOSS-01 | ✅ PASS | 释文控件存在且可见 | #btn-glossary “打开释文与作品说明” aria-expanded=false |
| GLOSS-02 | ✅ PASS | 点击释文后面板打开，aria-expanded/aria-hidden 同步 | panel=#glossary visible=true role=dialog aria-hidden=false; aria-expanded=true; state.glossaryOpen=true; rect={"x":0,"y":0,"w":1440,"h":900} |
| GLOSS-03 | ✅ PASS | 释文面板有实质内容 | 文本长度=160: “释文 NOTE 合上释文 × 苦昼短 李贺 唐 790 — 816 飞光飞光，劝尔一杯酒。 吾不识青天高，黄地厚。 唯见月寒日暖，来煎人寿。 食熊则肥，食蛙则瘦。 神君何在？太一安有？ 全诗 · 后半 天东有若木，下置衔烛龙。 吾将斩龙足，…” |
| GLOSS-04 | ✅ PASS | 打开时焦点进入面板（或面板为 dialog） | containsFocus=false, focus=BODY, role=dialog |
| GLOSS-05 | ✅ PASS | Esc 关闭释文，aria-expanded 复位 | visible=false; aria-hidden=true; aria-expanded=false; state.glossaryOpen=false |
| GLOSS-06 | ✅ PASS | 关闭后焦点归还释文按钮 | activeElement={"tag":"BUTTON","id":"btn-glossary","cls":"ctrl","name":"打开释文与作品说明"} |
| GLOSS-07 | ❌ FAIL | 再次点击按钮可开/关 | click→visible=false; click→visible=false |
| GLOSS-08 | ✅ PASS | 释文开合无 console error | 0 errors |
| KEY-01 | ✅ PASS | Tab 可依次到达核心控件 | 顺序: skipLink → btn-sound → btn-pause → btn-replay → btn-glossary → 跳至释文与作品说明 苦昼短  → skipLink |
| KEY-02 | ✅ PASS | 键盘焦点有可见指示 | 有焦点样式的控件 7/7: skipLink,btn-sound,btn-pause,btn-replay,btn-glossary,跳至释文与作品说明 ,skipLink |
| KEY-03 | ✅ PASS | Tab 到暂停 → Enter/Space 暂停 → 键盘恢复（Enter/Space/Esc） | 暂停键=Space; 暂停后 paused=true, focus={"tag":"BUTTON","id":"btn-resume","name":"继续体验"}; 恢复尝试: Enter:paused=true focus=btn-resume \| Space:paused=false focus=btn-pause; 最终 paused=false |
| KEY-04 | ✅ PASS | 方向键/翻页键可滚动叙事 | ArrowDown: p 0 → 0.0026, scrollY 0 → 39 |
| KEY-05 | ✅ PASS | Home 回序章 / End 到尾声 | End→scrollY=9000/9000, p=1→1; Home→scrollY=0, p=0→0 |
| KEY-06 | ✅ PASS | 快捷键 P 暂停/继续 | paused false → true → false |
| KEY-07 | ✅ PASS | 快捷键 G 开关释文 / Esc 关闭 | G: open=true/true; Esc: open=false |
| KEY-08 | ✅ PASS | 快捷键 M 开关声音 | soundOn false → true → false |
| KEY-09 | ✅ PASS | 键盘操作过程无 console error | 0 errors |
| SOUND-01 | ✅ PASS | 声音默认关闭（加载时未创建/运行 AudioContext） | state.soundOn=false; data-sound=off; contexts=0; liveStates=[]; aria-pressed=false |
| SOUND-02 | ✅ PASS | 点击声音后开启：状态/ARIA 同步 + AudioContext 运行 | state.soundOn=true; aria-pressed=true; contexts=1; states=["running","resume()"]; liveStates=["running"]; 文案 “声音” |
| SOUND-03 | ✅ PASS | 再次点击关闭声音 | state.soundOn=false; aria-pressed=false; liveStates=["suspended"] |
| SOUND-04 | ✅ PASS | 声音开关过程无 console error | 0 errors |

## 自动测量摘要

```json
{
 "drive": {
  "mode": "wheel",
  "evidence": "wheel(900): scrollY 0→900, targetP 0→0.1, currentP 0→0.0667"
 },
 "brightness": {
  "p000": {
   "meanLuma": 4.67,
   "p50": 2,
   "p95": 9,
   "darkPct": 99,
   "brightPct": 0.56,
   "meanChroma": 1.9
  },
  "p0.000": {
   "meanLuma": 4.62,
   "p50": 2,
   "p95": 9,
   "darkPct": 99,
   "brightPct": 0.56,
   "meanChroma": 1.9
  },
  "p0.200": {
   "meanLuma": 4.72,
   "p50": 3,
   "p95": 12,
   "darkPct": 99.1,
   "brightPct": 0.14,
   "meanChroma": 2.1
  },
  "p0.420": {
   "meanLuma": 5.07,
   "p50": 3,
   "p95": 12,
   "darkPct": 98.5,
   "brightPct": 0.02,
   "meanChroma": 2.4
  },
  "p0.540": {
   "meanLuma": 7.9,
   "p50": 3,
   "p95": 14,
   "darkPct": 96.5,
   "brightPct": 0.01,
   "meanChroma": 3.1
  },
  "p0.650": {
   "meanLuma": 13.46,
   "p50": 4,
   "p95": 53,
   "darkPct": 94.3,
   "brightPct": 1.68,
   "meanChroma": 5.8
  },
  "p0.860": {
   "meanLuma": 8.04,
   "p50": 3,
   "p95": 32,
   "darkPct": 94.9,
   "brightPct": 0.06,
   "meanChroma": 4.8
  },
  "p0.985": {
   "meanLuma": 0.8,
   "p50": 0,
   "p95": 2,
   "darkPct": 99.6,
   "brightPct": 0.1,
   "meanChroma": 0.2
  }
 },
 "visualDiffs": [
  {
   "from": "p0.200",
   "to": "p0.420",
   "meanAbs": 3.931,
   "changedPct": 4.887
  },
  {
   "from": "p0.420",
   "to": "p0.650",
   "meanAbs": 12.012,
   "changedPct": 18.659
  },
  {
   "from": "p0.650",
   "to": "p0.860",
   "meanAbs": 13.818,
   "changedPct": 21.442
  },
  {
   "from": "p0.860",
   "to": "p0.985",
   "meanAbs": 8.241,
   "changedPct": 16.096
  }
 ],
 "thirdAct": {
  "act3PeakP95": 53,
  "otherPeakP95": 32,
  "act3BrightPct": 1.68,
  "otherBrightPct": 0.14
 },
 "normalAnim": {
  "rafDelta": 20,
  "drawsDelta": 37,
  "sec": 8.70229999999702,
  "diffChangedPct": 2.483
 },
 "pause": {
  "state": {
   "kuzhouPaused": {
    "p": 0.54,
    "targetP": 0.54,
    "progress": 0.54,
    "act": 3,
    "actId": "act3",
    "actName": "煎人寿",
    "actEn": "FRYING A LIFE",
    "paused": true,
    "soundOn": false,
    "glossaryOpen": false,
    "webgl": "ok",
    "ready": true,
    "quality": "low",
    "qualityAuto": false,
    "renderScale": 1,
    "renderSize": [
     955,
     597
    ],
    "still": false,
    "reducedMotion": false,
    "pointer": {
     "x": 0.173,
     "y": 0.204
    },
    "fps": 20,
    "audio": {
     "supported": true
    },
    "webglRenderer": "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
    "mega": "ready"
   },
   "dataPaused": "true",
   "ariaPressed": "true",
   "text": "继续",
   "label": "继续体验"
  },
  "diff": {
   "meanAbs": 0,
   "changedPct": 0,
   "maxDiff": 0,
   "meanRGBDelta": [
    0,
    0,
    0
   ],
   "pixels": 1296000
  },
  "rafDelta": 438,
  "drawsDelta": 0,
  "normal": {
   "rafDelta": 20,
   "drawsDelta": 37,
   "sec": 8.70229999999702,
   "diff": {
    "meanAbs": 1.88,
    "changedPct": 2.483,
    "maxDiff": 72.7,
    "meanRGBDelta": [
     1.83,
     1.78,
     2.03
    ],
    "pixels": 1296000
   }
  },
  "scrollLock": {
   "beforeP": 0.54,
   "afterP": 0.54,
   "beforeY": 4860,
   "afterY": 4860,
   "locked": true
  }
 },
 "mouse": {
  "diff": {
   "meanAbs": 5.026,
   "changedPct": 37.061,
   "maxDiff": 221,
   "meanRGBDelta": [
    5.07,
    4.99,
    5.01
   ],
   "pixels": 1296000
  },
  "moved": 8,
  "stateMouse": null
 },
 "mobile": {}
}
```
