# QA Audit Summary

- Target: `file:///D:/dhs/index.html?q=low`
- file://: `file:///D:/dhs/index.html?q=low`
- Run: 2026-12-26T05:59:36.375Z → 2026-12-26T06:01:07.948Z (91.6s)
- Result: **31 PASS**, **1 FAIL**, **0 WARN**, 0 SKIP, 0 INFO
- Evidence screenshots: `qa/shots/final/audit3/`

## FAIL

| ID | 检查项 | 严重度 | 证据 |
|---|---|---|---|
| GLOSS-02 | 点击释文后面板打开，aria-expanded/aria-hidden 同步 | major | panel=#glossary visible=false role=dialog aria-hidden=false; aria-expanded=true; state.glossaryOpen=true; rect={"x":0,"y":0,"w":1440,"h":900} |

## 全部结果

| ID | 状态 | 检查项 | 证据 |
|---|---|---|---|
| PAUSE-01 | ✅ PASS | 暂停/继续控件存在且可见 | #btn-pause “暂停体验” (50×44) aria-pressed=false |
| PAUSE-02 | ✅ PASS | 点击暂停后状态/ARIA/文案真实切换 | kuzhou.paused=true; data-paused=true; aria-pressed=true; 按钮文案 “暂停”→“继续” |
| PAUSE-03 | ✅ PASS | 暂停后画面真实冻结（1.4s 截图 diff） | 截图 diff: meanAbs=0, changed=0%, maxDiff=0; 帧回调用时: rAF Δ=402, draw Δ=0 (暂停前: rAF Δ=26, draw Δ=34, 截图 diff changed=1.165%) |
| PAUSE-04 | ✅ PASS | 暂停时滚动锁定（叙事不推进） | wheel(700) 后 p 0.14 → 0.14, scrollY 1260 → 1260 |
| PAUSE-05 | ✅ PASS | 暂停时 CPU 基本空闲/降载 | 暂停 1.4s 内: rAF Δ=402 (≈287/s), draw Δ=0, 截图基本不变=true |
| PAUSE-06 | ✅ PASS | 再次点击继续：状态恢复且画面/叙事重新推进 | paused=false; aria-pressed=false; 文案 “暂停”; 继续后 1.2s diff changed=1.55%, draw Δ=71 |
| PAUSE-07 | ✅ PASS | 继续后滚动解锁（wheel 700 使叙事前进） | wheel(700) 后 p 0.14 → 0.1772, scrollY 1260 → 1960, paused=false |
| PAUSE-08 | ✅ PASS | 暂停/继续过程无 console error | 0 errors |
| GLOSS-01 | ✅ PASS | 释文控件存在且可见 | #btn-glossary “打开释文与作品说明” aria-expanded=false |
| GLOSS-02 | ❌ FAIL | 点击释文后面板打开，aria-expanded/aria-hidden 同步 | panel=#glossary visible=false role=dialog aria-hidden=false; aria-expanded=true; state.glossaryOpen=true; rect={"x":0,"y":0,"w":1440,"h":900} |
| GLOSS-03 | ✅ PASS | 释文面板有实质内容 | 文本长度=160: “释文 NOTE 合上释文 × 苦昼短 李贺 唐 790 — 816 飞光飞光，劝尔一杯酒。 吾不识青天高，黄地厚。 唯见月寒日暖，来煎人寿。 食熊则肥，食蛙则瘦。 神君何在？太一安有？ 全诗 · 后半 天东有若木，下置衔烛龙。 吾将斩龙足，…” |
| GLOSS-04 | ✅ PASS | 打开时焦点进入面板（或面板为 dialog） | containsFocus=true, focus=BUTTON#btn-close-glossary, role=dialog |
| GLOSS-05 | ✅ PASS | Esc 关闭释文，aria-expanded 复位 | visible=false; aria-hidden=true; aria-expanded=false; state.glossaryOpen=false |
| GLOSS-06 | ✅ PASS | 关闭后焦点归还释文按钮 | activeElement={"tag":"BUTTON","id":"btn-glossary","cls":"ctrl","name":"打开释文与作品说明"} |
| GLOSS-07 | ✅ PASS | Esc 关后（等 900ms）再点释文可重新打开；打开时 HUD inert，同坐标点击命中遮罩/合上并关闭 | reopen→visible=true, aria-expanded=true, glossaryOpen=true; 打开时 HUD inert=true, 同坐标命中=DIV.glossary__backdrop closeAttr=true; 再点→visible=false, glossaryOpen=false |
| GLOSS-08 | ✅ PASS | 释文开合无 console error | 0 errors |
| KEY-01 | ✅ PASS | Tab 可依次到达核心控件 | 顺序: skipLink → btn-sound → btn-pause → btn-replay → btn-glossary → 跳至释文与作品说明 苦昼短  → skipLink |
| KEY-02 | ✅ PASS | 键盘焦点有可见指示 | 有焦点样式的控件 7/7: skipLink,btn-sound,btn-pause,btn-replay,btn-glossary,跳至释文与作品说明 ,skipLink |
| KEY-03 | ✅ PASS | Tab 到暂停 → Enter/Space 暂停 → 键盘恢复（Enter/Space/Esc） | 暂停键=Enter; 暂停后 paused=true, focus={"tag":"BUTTON","id":"btn-resume","name":"继续体验"}; 恢复尝试: Enter:paused=false focus=btn-pause; 最终 paused=false |
| KEY-04 | ✅ PASS | 方向键/翻页键可滚动叙事 | ArrowDown: p 0 → 0.0021, scrollY 0 → 40 |
| KEY-05 | ✅ PASS | Home 回序章 / End 到尾声 | End→scrollY=9000/9000, p=1→1; Home→scrollY=0, p=0→0 |
| KEY-06 | ✅ PASS | 快捷键 P 暂停/继续 | paused false → true → false |
| KEY-07 | ✅ PASS | 快捷键 G 开关释文 / Esc 关闭 | G: open=true/false; Esc: open=false |
| KEY-08 | ✅ PASS | 快捷键 M 开关声音 | soundOn false → true → false |
| KEY-09 | ✅ PASS | 键盘操作过程无 console error | 0 errors |
| NW-01 | ✅ PASS | 无 WebGL 时页面不抛未捕获异常 | 0 errors; WebGL 尝试=2 (ok=0) |
| NW-02 | ✅ PASS | 页面检测到 WebGL 不可用并进入降级 | state.webgl=fallback; data-webgl=fallback; canvas 数=3; ctx 尝试=[{"type":"webgl2","ok":false},{"type":"webgl2","ok":false}] |
| NW-03 | ✅ PASS | 无 WebGL 时全部诗句仍在 DOM 中可读 | 10/10 |
| NW-06 | ✅ PASS | 无 WebGL 时暂停控件仍可用 | pause found=true (btn-pause); paused=true; aria-pressed=false; 文案 “暂停” |
| NW-04 | ✅ PASS | 无 WebGL 时各幕仍有可见文字（不是黑屏/空白） | p0: 23段 “序 / 入昼 / 声音 / 暂停 /”; p0.42: 17段 “苦昼短 / 李贺 / · / 790”; p0.65: 15段 “苦昼短 / 李贺 / · / 790”; p0.86: 19段 “苦昼短 / 李贺 / · / 790”; p0.985: 7段 “声音 / 释文 / THE CUP ” |
| NW-05 | ✅ PASS | 无 WebGL 时画面有可读内容而非空黑 | p0: mean=11.56, p95=28, max=224; p0.42: mean=11.05, p95=27, max=220; p0.65: mean=21.67, p95=86, max=225; p0.86: mean=14.67, p95=31, max=220; p0.985: mean=0.54, p95=0, max=225 |
| NW-07 | ✅ PASS | 无 WebGL 降级模式交互无 console error | 0 errors |

## 自动测量摘要

```json
{
 "normalAnim": {
  "rafDelta": 26,
  "drawsDelta": 34,
  "sec": 5.63079999999702,
  "diffChangedPct": 1.165
 },
 "pause": {
  "state": {
   "kuzhouPaused": {
    "p": 0.14,
    "targetP": 0.14,
    "progress": 0.14,
    "act": 1,
    "actId": "act1",
    "actName": "飞光",
    "actEn": "FLYING LIGHT",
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
  "rafDelta": 402,
  "drawsDelta": 0,
  "normal": {
   "rafDelta": 26,
   "drawsDelta": 34,
   "sec": 5.63079999999702,
   "diff": {
    "meanAbs": 1.653,
    "changedPct": 1.165,
    "maxDiff": 85,
    "meanRGBDelta": [
     1.46,
     1.57,
     1.92
    ],
    "pixels": 1296000
   }
  },
  "scrollLock": {
   "beforeP": 0.14,
   "afterP": 0.14,
   "beforeY": 1260,
   "afterY": 1260,
   "locked": true
  }
 },
 "mobile": {}
}
```
