# QA Audit Summary

- Target: `file:///D:/dhs/index.html?q=low`
- file://: `file:///D:/dhs/index.html?q=low`
- Run: 2026-12-26T06:01:30.696Z → 2026-12-26T06:03:55.155Z (144.5s)
- Result: **27 PASS**, **1 FAIL**, **0 WARN**, 0 SKIP, 0 INFO
- Evidence screenshots: `qa/shots/final/audit4/`

## FAIL

| ID | 检查项 | 严重度 | 证据 |
|---|---|---|---|
| SECTION-REPLAY | 分区 replay 执行异常 | major | Error: ENOENT: no such file or directory, open 'D:\dhs\qa\shots\final\audit4\d-p0.00.png'
    at Object.openSync (node:fs:621:18)
    at Object.readFileSync (node:fs:487:35)
    at decodePng (file:///D:/dhs/tools/lib/png.mjs:12:51)
    at sectionReplay (file:///D:/dhs/tools/audit.mjs:848:18)
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    at async main (file:///D:/dhs/tools/audit.mjs:1428:11) |

## 全部结果

| ID | 状态 | 检查项 | 证据 |
|---|---|---|---|
| PAUSE-01 | ✅ PASS | 暂停/继续控件存在且可见 | #btn-pause “暂停体验” (50×44) aria-pressed=false |
| PAUSE-02 | ✅ PASS | 点击暂停后状态/ARIA/文案真实切换 | kuzhou.paused=true; data-paused=true; aria-pressed=true; 按钮文案 “暂停”→“继续” |
| PAUSE-03 | ✅ PASS | 暂停后画面真实冻结（1.4s 截图 diff） | 截图 diff: meanAbs=0, changed=0%, maxDiff=0; 帧回调用时: rAF Δ=368, draw Δ=0 (暂停前: rAF Δ=44, draw Δ=52, 截图 diff changed=1.174%) |
| PAUSE-04 | ✅ PASS | 暂停时滚动锁定（叙事不推进） | wheel(700) 后 p 0.14 → 0.14, scrollY 1260 → 1260 |
| PAUSE-05 | ✅ PASS | 暂停时 CPU 基本空闲/降载 | 暂停 1.4s 内: rAF Δ=368 (≈263/s), draw Δ=0, 截图基本不变=true |
| PAUSE-06 | ✅ PASS | 再次点击继续：状态恢复且画面/叙事重新推进 | paused=false; aria-pressed=false; 文案 “暂停”; 继续后 1.2s diff changed=1.508%, draw Δ=64 |
| PAUSE-07 | ✅ PASS | 继续后滚动解锁（wheel 700 使叙事前进） | wheel(700) 后 p 0.14 → 0.1772, scrollY 1260 → 1960, paused=false |
| PAUSE-08 | ✅ PASS | 暂停/继续过程无 console error | 0 errors |
| REPLAY-01 | ✅ PASS | 重历控件存在且可见 | #btn-replay “重新体验” |
| REPLAY-02 | ✅ PASS | 重历后进度回到序章 (p≈0) | p 0.65 → 0; scrollY 5850 → 0; 可见文本: “声音 / 暂停 / 重历 / 释文 / 李贺 / 唐 / · / 790—816 / BITTER DAYLIGHT / AN INTERACTIVE POEM”; paused=false |
| SECTION-REPLAY | ❌ FAIL | 分区 replay 执行异常 | Error: ENOENT: no such file or directory, open 'D:\dhs\qa\shots\final\audit4\d-p0.00.png'
    at Object.openSync (node:fs:621:18)
    at Object.readFileSync (node:fs:487:35)
    at decodePng (file:///D:/dhs/tools/lib/png.mjs:12:51)
    at sectionReplay (file:///D:/dhs/tools/audit.mjs:848:18)
    at  |
| GLOSS-01 | ✅ PASS | 释文控件存在且可见 | #btn-glossary “打开释文与作品说明” aria-expanded=false |
| GLOSS-02 | ✅ PASS | 点击释文后面板打开，aria-expanded/aria-hidden 同步 | panel=#glossary openClass=true aria-hidden=false role=dialog visibility=visible opacity=1 (opacity 为 0.55s 过渡值；软渲染下可能滞后); aria-expanded=true; state.glossaryOpen=true; rect={"x":0,"y":0,"w":1440,"h":900} |
| GLOSS-03 | ✅ PASS | 释文面板有实质内容 | 文本长度=160: “释文 NOTE 合上释文 × 苦昼短 李贺 唐 790 — 816 飞光飞光，劝尔一杯酒。 吾不识青天高，黄地厚。 唯见月寒日暖，来煎人寿。 食熊则肥，食蛙则瘦。 神君何在？太一安有？ 全诗 · 后半 天东有若木，下置衔烛龙。 吾将斩龙足，…” |
| GLOSS-04 | ✅ PASS | 打开后焦点进入面板（自动聚焦合上按钮） | containsFocus=true, activeElement=BUTTON#btn-close-glossary, role=dialog, modal=true |
| GLOSS-05 | ✅ PASS | Esc 关闭释文，aria-expanded 复位 | openClass=false; visibility=hidden; opacity=0; aria-hidden=true; aria-expanded=false; state.glossaryOpen=false |
| GLOSS-06 | ✅ PASS | 关闭后焦点归还释文按钮 | activeElement={"tag":"BUTTON","id":"btn-glossary","cls":"ctrl","name":"打开释文与作品说明"} |
| GLOSS-07 | ✅ PASS | Esc 关后（等 ≥900ms）再点释文可重新打开；打开时 HUD inert，同坐标点击命中遮罩/合上并关闭 | reopen→openClass=true, aria-hidden=false, opacity=1, aria-expanded=true, glossaryOpen=true; 打开时 HUD inert=true, 同坐标命中=DIV.glossary__backdrop closeAttr=true; 再点→openClass=false, aria-hidden=true, opacity=0, glossaryOpen=false |
| GLOSS-08 | ✅ PASS | 释文开合无 console error | 0 errors |
| KEY-01 | ✅ PASS | Tab 可依次到达核心控件 | 顺序: skipLink → btn-sound → btn-pause → btn-replay → btn-glossary → 跳至释文与作品说明 苦昼短  → skipLink |
| KEY-02 | ✅ PASS | 键盘焦点有可见指示 | 有焦点样式的控件 7/7: skipLink,btn-sound,btn-pause,btn-replay,btn-glossary,跳至释文与作品说明 ,skipLink |
| KEY-03 | ✅ PASS | Tab 到暂停 → Enter/Space 暂停 → 键盘恢复（Enter/Space/Esc） | 暂停键=Enter; 暂停后 paused=true, focus={"tag":"BUTTON","id":"btn-resume","name":"继续体验"}; 恢复尝试: Enter:paused=false focus=btn-pause; 最终 paused=false |
| KEY-04 | ✅ PASS | 方向键/翻页键可滚动叙事 | ArrowDown: p 0 → 0.0032, scrollY 0 → 40 |
| KEY-05 | ✅ PASS | Home 回序章 / End 到尾声 | End→scrollY=9000/9000, p=1→1; Home→scrollY=0, p=0→0 |
| KEY-06 | ✅ PASS | 快捷键 P 暂停/继续 | paused false → true → false |
| KEY-07 | ✅ PASS | 快捷键 G 开关释文 / Esc 关闭 | G: open=true/true; Esc: open=false |
| KEY-08 | ✅ PASS | 快捷键 M 开关声音 | soundOn false → true → false |
| KEY-09 | ✅ PASS | 键盘操作过程无 console error | 0 errors |

## 自动测量摘要

```json
{
 "normalAnim": {
  "rafDelta": 44,
  "drawsDelta": 52,
  "sec": 4.1235,
  "diffChangedPct": 1.174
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
  "rafDelta": 368,
  "drawsDelta": 0,
  "normal": {
   "rafDelta": 44,
   "drawsDelta": 52,
   "sec": 4.1235,
   "diff": {
    "meanAbs": 1.655,
    "changedPct": 1.174,
    "maxDiff": 77,
    "meanRGBDelta": [
     1.46,
     1.58,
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
