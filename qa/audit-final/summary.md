# QA Audit Summary

- Target: `file:///D:/dhs/index.html?q=low`
- file://: `file:///D:/dhs/index.html?q=low`
- Run: 2026-12-26T05:42:23.685Z → 2026-12-26T05:51:15.794Z (532.1s)
- Result: **89 PASS**, **7 FAIL**, **2 WARN**, 0 SKIP, 2 INFO
- Evidence screenshots: `qa/shots/final/audit/`

## FAIL

| ID | 检查项 | 严重度 | 证据 |
|---|---|---|---|
| PAUSE-07 | 继续后滚动解锁 | major | wheel(700) 后 p 0.54 → 0.54, scrollY 4860 → 4860 |
| KEY-03 | Enter/Space 可激活按钮（以暂停按钮验证） | major | 激活键=Space; 激活后 paused=true; 再激活后 paused=true |
| KEY-04 | 方向键/翻页键可滚动叙事 | major | ArrowDown: p 0 → 0, scrollY 0 → 0 |
| KEY-05 | Home 回序章 / End 到尾声 | major | End→p=0.0021 (scrollY=40/9000); Home→p=0.2223 |
| MOBILE-02 | 移动端控件在视口内且可点击（命中测试） | major | 问题控件: skipLink(hit=true,inVp=false) |
| RM-02 | 减少动态效果：动画降载/冻结 | major | reduced: rAF Δ=34/12.1s, draw Δ=50, 1.4s 截图 diff changed=0.689%; normal: rAF Δ=30/15.2s, draw Δ=45, diff changed=2.401%; 比例 raf=1.42, draw=1.39 |
| NW-06 | 无 WebGL 时暂停控件仍可用 | major | pause found=true; paused=false; aria-pressed=null |

## WARN

| ID | 检查项 | 严重度 | 证据 |
|---|---|---|---|
| A11Y-07 | 标题层级（h1/h2…）与幕结构 | minor | H1:苦昼短 |
| A11Y-10 | 画布/图像上叠加文字的可读性（截图估算，需人工复核） | major | 估算低于 3:1 的 3/44 段，例: p0.42“HEAVEN AND”≈2.69:1; p0.65“FRYING A L”≈2.69:1; p0.86“FATE”≈2.69:1 |

## 全部结果

| ID | 状态 | 检查项 | 证据 |
|---|---|---|---|
| LOAD-01 | ✅ PASS | 页面加载完成 / 标题存在 | readyState=complete; title="苦昼短 · 李贺 — BITTER DAYLIGHT"; load=703ms |
| LOAD-02 | ✅ PASS | 加载后无 console error / 未捕获异常 | pageErrors=0, exceptions=0（console.error=0, log.error=0） |
| NET-01 | ✅ PASS | 无任何外部网络请求（离线可运行） | requests=2, external=0, bytes=6257652 |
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
| WEBGL-04 | ✅ PASS | WebGL contextlost 后页面仍可用（健壮性） | loseContext 后: 可见文本 23 段, 新增错误 0, paused=false, webgl=fallback |
| SCROLL-01 | ✅ PASS | 真实滚动输入可推进叙事 | wheel: wheel(900): scrollY 0→900, targetP 0→0.1, currentP 0→0.0667 |
| SCROLL-02 | ✅ PASS | 真实滚轮输入可推进叙事至尾声 | 输入=wheel; 滚轮步进(控制进度): 0.10 → 0.20 → 0.30 → 0.40 → 0.50 → 0.60 → 0.70 → 0.80 → 0.90 → 1.00; 最终 currentP=0.9826 |
| SCROLL-03 | ✅ PASS | 滚轮推进时幕状态/可见文本切换（≥4 个不同阶段） | acts=1,2,3,4,5; 文本阶段=2; 例: [1]“声音 / 暂停 / 重历 /” [2]“苦昼短 / 李贺 / · /” [3]“苦昼短 / 李贺 / · /” [3]“苦昼短 / 李贺 / · /” [4]“苦昼短 / 李贺 / · /” |
| SCROLL-04 | ✅ PASS | 滚轮推进各阶段可见文本非空 | 1:5 2:17 3:8 4:15 5:13 6:18 7:11 8:11 9:15 10:6 |
| SCROLL-05 | ✅ PASS | act 索引随滚轮推进不回退 | observed(step→act): 1→1 2→1 3→2 4→2 5→3 6→3 7→3 8→3 9→4 10→5 |
| VIS-01 | ✅ PASS | 序章画面足够暗（自动测量，最终以审片为准） | p=0: mean=4.67, p50=2, p95=9, dark=99%, bright=0.55%（阈值 mean≤45） |
| VIS-02 | ✅ PASS | 结尾归于黑暗（自动测量，最终以审片为准） | p=0.985: mean=0.73, p50=0, p95=2, dark=99.6%, bright=0%（阈值 mean≤30, p95≤100） |
| VIS-03 | ✅ PASS | 各关键帧非空/非纯黑（有内容或可读文字） | 8 帧均有内容 (p99≥25 或 max≥50) |
| VIS-04 | ✅ PASS | 相邻关键幕画面有实质变化（视觉 diff） | p0.200→p0.420: meanAbs=3.935, changed=4.898%; p0.420→p0.650: meanAbs=11.937, changed=18.534%; p0.650→p0.860: meanAbs=13.744, changed=21.239%; p0.860→p0.985: meanAbs=8.164, changed=15.744% |
| VIS-05 | ℹ️ INFO | 第三幕为亮度/冲击峰值（自动参考，需人工审片确认） | act3 peak p95=51 vs others=33; act3 bright%=1.69 vs others=0.15 |
| SCROLL-06 | ✅ PASS | 滚动过程无 console error / 异常 | 0 errors |
| MOUSE-01 | ✅ PASS | 鼠标移动产生可见视差/光影响应 | 左→右 diff: meanAbs=5.416, changed=36.596%, maxDiff=224.3; 事件=8; 状态 mouse=null |
| MOUSE-02 | ✅ PASS | 鼠标事件被页面捕获 | mousemove+pointermove=8 |
| MOUSE-03 | ✅ PASS | 鼠标交互过程无错误 | 0 errors |
| PAUSE-01 | ✅ PASS | 暂停/继续控件存在且可见 | #btn-pause “暂停体验” (50×44) aria-pressed=false |
| PAUSE-02 | ✅ PASS | 点击暂停后状态/ARIA/文案真实切换 | kuzhou.paused=true; data-paused=true; aria-pressed=true; 按钮文案 “暂停”→“继续” |
| PAUSE-03 | ✅ PASS | 暂停后画面真实冻结（1.4s 截图 diff） | 截图 diff: meanAbs=0.028, changed=0%, maxDiff=1.7; 帧回调用时: rAF Δ=348, draw Δ=0 (暂停前: rAF Δ=30, draw Δ=45, 截图 diff changed=2.401%) |
| PAUSE-04 | ✅ PASS | 暂停时滚动锁定（叙事不推进） | wheel(700) 后 p 0.54 → 0.54, scrollY 4860 → 4860 |
| PAUSE-05 | ✅ PASS | 暂停时 CPU 基本空闲/降载 | 暂停 1.4s 内: rAF Δ=348 (≈249/s), draw Δ=0, 截图基本不变=true |
| PAUSE-06 | ✅ PASS | 再次点击继续：状态恢复且画面/叙事重新推进 | paused=false; aria-pressed=false; 文案 “暂停”; 继续后 1.2s diff changed=4.869%, draw Δ=49 |
| PAUSE-07 | ❌ FAIL | 继续后滚动解锁 | wheel(700) 后 p 0.54 → 0.54, scrollY 4860 → 4860 |
| PAUSE-08 | ✅ PASS | 暂停/继续过程无 console error | 0 errors |
| REPLAY-01 | ✅ PASS | 重历控件存在且可见 | #btn-replay “重新体验” |
| REPLAY-02 | ✅ PASS | 重历后进度回到序章 (p≈0) | p 0.65 → 0; scrollY 5850 → 0; 可见文本: “序 / 入昼 / 声音 / 暂停 / 重历 / 释文 / 苦 / 昼 / 短 / 李贺 / 唐 / · / 790—816 / BITTER DAYLIGHT ”; paused=false |
| REPLAY-03 | ✅ PASS | 重历后画面与初始序章接近 | 与 d-p0.00.png diff: changed=2.047%, meanAbs=3.797 |
| REPLAY-04 | ✅ PASS | 暂停状态下重历可恢复播放 | 暂停=true → 重历后 paused=false, p=0 |
| REPLAY-05 | ✅ PASS | 重历过程无 console error | 0 errors |
| GLOSS-01 | ✅ PASS | 释文控件存在且可见 | #btn-glossary “打开释文与作品说明” aria-expanded=false |
| GLOSS-02 | ✅ PASS | 点击释文后面板打开，aria-expanded/aria-hidden 同步 | panel=#glossary visible=true role=dialog aria-hidden=false; aria-expanded=true; state.glossaryOpen=true; rect={"x":0,"y":0,"w":1440,"h":900} |
| GLOSS-03 | ✅ PASS | 释文面板有实质内容 | 文本长度=160: “释文 NOTE 合上释文 × 苦昼短 李贺 唐 790 — 816 飞光飞光，劝尔一杯酒。 吾不识青天高，黄地厚。 唯见月寒日暖，来煎人寿。 食熊则肥，食蛙则瘦。 神君何在？太一安有？ 全诗 · 后半 天东有若木，下置衔烛龙。 吾将斩龙足，…” |
| GLOSS-04 | ✅ PASS | 打开时焦点进入面板（或面板为 dialog） | containsFocus=false, focus=BODY, role=dialog |
| GLOSS-05 | ✅ PASS | Esc 关闭释文，aria-expanded 复位 | visible=false; aria-hidden=true; aria-expanded=false; state.glossaryOpen=false |
| GLOSS-06 | ✅ PASS | 关闭后焦点归还释文按钮 | activeElement={"tag":"BUTTON","id":"btn-glossary","cls":"ctrl","name":"打开释文与作品说明"} |
| GLOSS-07 | ✅ PASS | 再次点击按钮可开/关 | click→visible=true; click→visible=false |
| GLOSS-08 | ✅ PASS | 释文开合无 console error | 0 errors |
| KEY-01 | ✅ PASS | Tab 可依次到达核心控件 | 顺序: skipLink → btn-sound → btn-pause → btn-replay → btn-glossary → btn-resume → 跳至释文与作品说明 苦昼短  → skipLink |
| KEY-02 | ✅ PASS | 键盘焦点有可见指示 | 有焦点样式的控件 8/8: skipLink,btn-sound,btn-pause,btn-replay,btn-glossary,btn-resume,跳至释文与作品说明 ,skipLink |
| KEY-03 | ❌ FAIL | Enter/Space 可激活按钮（以暂停按钮验证） | 激活键=Space; 激活后 paused=true; 再激活后 paused=true |
| KEY-04 | ❌ FAIL | 方向键/翻页键可滚动叙事 | ArrowDown: p 0 → 0, scrollY 0 → 0 |
| KEY-05 | ❌ FAIL | Home 回序章 / End 到尾声 | End→p=0.0021 (scrollY=40/9000); Home→p=0.2223 |
| KEY-06 | ✅ PASS | 快捷键 P 暂停/继续 | paused false → true → false |
| KEY-07 | ✅ PASS | 快捷键 G 开关释文 / Esc 关闭 | G: open=true/true; Esc: open=false |
| KEY-08 | ✅ PASS | 快捷键 M 开关声音 | soundOn false → true → false |
| KEY-09 | ✅ PASS | 键盘操作过程无 console error | 0 errors |
| SOUND-01 | ✅ PASS | 声音默认关闭（加载时未创建/运行 AudioContext） | state.soundOn=false; data-sound=off; contexts=0; liveStates=[]; aria-pressed=false |
| SOUND-02 | ✅ PASS | 点击声音后开启：状态/ARIA 同步 + AudioContext 运行 | state.soundOn=true; aria-pressed=true; contexts=1; states=["running","resume()"]; liveStates=["running"]; 文案 “声音” |
| SOUND-03 | ✅ PASS | 再次点击关闭声音 | state.soundOn=false; aria-pressed=false; liveStates=["suspended"] |
| SOUND-04 | ✅ PASS | 声音开关过程无 console error | 0 errors |
| A11Y-09 | ✅ PASS | 纯色背景上的文字对比度达标（WCAG 2.x 计算值） | 检查 0 段文字，全部达标 |
| A11Y-10 | ⚠️ WARN | 画布/图像上叠加文字的可读性（截图估算，需人工复核） | 估算低于 3:1 的 3/44 段，例: p0.42“HEAVEN AND”≈2.69:1; p0.65“FRYING A L”≈2.69:1; p0.86“FATE”≈2.69:1 |
| A11Y-11 | ℹ️ INFO | 画布上文字最低估算对比度（供审片参考） | p0.42“HEAVEN AND EARTH”≈2.69:1(bg p20=2, 7.5px, 有阴影); p0.65“FRYING A LIFE”≈2.69:1(bg p20=2, 7.5px, 有阴影); p0.86“FATE”≈2.69:1(bg p20=2, 7.5px, 有阴影); p0“SCROLL MOVE LISTEN”≈3.37:1(bg p20=2, 7.5px); p0.985“THE CUP IS EMPTY. TH”≈4.91:1(bg p20=0, 7.5px); p0“BITTER DAYLIGHT”≈5.65:1(bg p20=4, 8.9px) |
| MOBILE-01 | ✅ PASS | 390×844 无横向溢出/无水平滚动 | docScrollW=390, clientW=390, overflowX=0; 溢出元素=2: SPAN[-17..17] SPAN[-2..2] |
| MOBILE-02 | ❌ FAIL | 移动端控件在视口内且可点击（命中测试） | 问题控件: skipLink(hit=true,inVp=false) |
| MOBILE-03 | ✅ PASS | 触控目标尺寸 ≥24px（AA）；建议 ≥44px | 尺寸: skipLink:169×43 btn-sound:48×44 btn-pause:40×44 btn-replay:40×44 btn-glossary:40×44; 小于44px(建议): skipLink,btn-pause,btn-replay,btn-glossary |
| MOBILE-04 | ✅ PASS | 触屏滑动可推进叙事 | 手动 touch drag: p 0 → 0 → 0.0515, scrollY 0 → 0 |
| MOBILE-05 | ✅ PASS | 触屏点击暂停按钮可用 | touch tap: paused false → true |
| MOBILE-06 | ✅ PASS | 390×844 第三幕无横向溢出 | overflowX=0; 溢出元素=2: SPAN[-17..17] SPAN[-2..2] |
| MOBILE-07 | ✅ PASS | 移动端文字未被裁切（scrollWidth/Height 溢出检测） | 未检测到文字裁切 |
| MOBILE-08 | ✅ PASS | 移动端第三幕画面非空 | p95=145, p99=219, mean=22.97 |
| MOBILE-09 | ✅ PASS | 移动端第三幕可见文字存在 | 可见文本 12 段: “苦昼短 / 李贺 / · / 790—816 / III / 煎人寿 / 声音 / 暂停 / 重历 / 释文 / 月 / 寒” |
| MOBILE-10 | ✅ PASS | 移动端交互无 console error | 0 errors |
| MOBILE-11 | ✅ PASS | 360×800 无横向溢出 | overflowX=0; 溢出元素=2: SPAN[-17..17] SPAN[-2..2] |
| MOBILE-12 | ✅ PASS | 360×800 第三幕无横向溢出且画面非空 | overflowX=0; 溢出元素=2; mean=23.41, p95=146 |
| RM-01 | ✅ PASS | prefers-reduced-motion 媒体查询生效 | matchMedia(reduce)=true; state=true |
| RM-02 | ❌ FAIL | 减少动态效果：动画降载/冻结 | reduced: rAF Δ=34/12.1s, draw Δ=50, 1.4s 截图 diff changed=0.689%; normal: rAF Δ=30/15.2s, draw Δ=45, diff changed=2.401%; 比例 raf=1.42, draw=1.39 |
| RM-03 | ✅ PASS | 减少动态效果下各幕内容仍可见/可读（无白屏/空幕） | p0.03: 文本15段 p95=9; p0.42: 文本17段 p95=12; p0.65: 文本13段 p95=48; p0.86: 文本19段 p95=39; p0.985: 文本7段 p95=2 |
| RM-04 | ✅ PASS | 减少动态效果下第三幕关键诗句可见 | “苦昼短 / 李贺 / · / 790—816 / III / 煎人寿 / FRYING A LIFE / 声音 / 暂停 / 重历 / 释文 / 月 / 寒” |
| RM-05 | ✅ PASS | 减少动态效果模式无 console error | 0 errors |
| RM-06 | ✅ PASS | 样式表包含 prefers-reduced-motion 规则 | rules=1 |
| NW-01 | ✅ PASS | 无 WebGL 时页面不抛未捕获异常 | 0 errors; WebGL 尝试=2 (ok=0) |
| NW-02 | ✅ PASS | 页面检测到 WebGL 不可用并进入降级 | state.webgl=fallback; data-webgl=fallback; canvas 数=3; ctx 尝试=[{"type":"webgl2","ok":false},{"type":"webgl2","ok":false}] |
| NW-03 | ✅ PASS | 无 WebGL 时全部诗句仍在 DOM 中可读 | 10/10 |
| NW-04 | ✅ PASS | 无 WebGL 时各幕仍有可见文字（不是黑屏/空白） | p0: 23段 “序 / 入昼 / 声音 / 暂停 /”; p0.42: 17段 “苦昼短 / 李贺 / · / 790”; p0.65: 15段 “苦昼短 / 李贺 / · / 790”; p0.86: 19段 “苦昼短 / 李贺 / · / 790”; p0.985: 7段 “声音 / 释文 / THE CUP ” |
| NW-05 | ✅ PASS | 无 WebGL 时画面有可读内容而非空黑 | p0: mean=11.56, p95=28, max=224; p0.42: mean=11.04, p95=27, max=220; p0.65: mean=22.59, p95=95, max=225; p0.86: mean=14.67, p95=31, max=220; p0.985: mean=6, p95=11, max=225 |
| NW-06 | ❌ FAIL | 无 WebGL 时暂停控件仍可用 | pause found=true; paused=false; aria-pressed=null |
| NW-07 | ✅ PASS | 无 WebGL 降级模式交互无 console error | 0 errors |
| FILE-01 | ✅ PASS | file:// 直接打开（断网模拟）可加载 | file=file:///D:/dhs/index.html?q=low; readyState=complete; title="苦昼短 · 李贺 — BITTER DAYLIGHT"; requests=2 |
| FILE-02 | ✅ PASS | file:// 模式无 console error / 资源加载失败 | 0 errors; failed=0 |
| FILE-03 | ✅ PASS | file:// 模式 WebGL2 可用 | ctx=[{"type":"webgl2","ok":true},{"type":"2d","ok":true},{"type":"webgl2","ok":true},{"type":"2d","ok":true},{"type":"2d","ok":true}]; renderer=ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader drive… |
| FILE-04 | ✅ PASS | file:// 模式 Web 字体已加载 | faces=1, loaded=1, status=loaded |
| FILE-05 | ✅ PASS | file:// 模式诗句完整在 DOM | 10/10 |
| FILE-06 | ✅ PASS | file:// 模式关键帧可截图 | qa/shots/audit/file-p0.03/0.42/0.65/0.985.png |
| FILE-07 | ✅ PASS | file:// 浏览过程无新增错误 | 0 errors |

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
   "brightPct": 0.55,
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
   "meanLuma": 4.71,
   "p50": 3,
   "p95": 12,
   "darkPct": 99.1,
   "brightPct": 0.15,
   "meanChroma": 2.1
  },
  "p0.420": {
   "meanLuma": 5.06,
   "p50": 3,
   "p95": 12,
   "darkPct": 98.5,
   "brightPct": 0.03,
   "meanChroma": 2.4
  },
  "p0.540": {
   "meanLuma": 7.89,
   "p50": 3,
   "p95": 14,
   "darkPct": 96.5,
   "brightPct": 0.01,
   "meanChroma": 3.1
  },
  "p0.650": {
   "meanLuma": 13.36,
   "p50": 4,
   "p95": 51,
   "darkPct": 94.4,
   "brightPct": 1.69,
   "meanChroma": 5.8
  },
  "p0.860": {
   "meanLuma": 8.09,
   "p50": 3,
   "p95": 33,
   "darkPct": 94.8,
   "brightPct": 0.06,
   "meanChroma": 4.8
  },
  "p0.985": {
   "meanLuma": 0.73,
   "p50": 0,
   "p95": 2,
   "darkPct": 99.6,
   "brightPct": 0,
   "meanChroma": 0.2
  }
 },
 "visualDiffs": [
  {
   "from": "p0.200",
   "to": "p0.420",
   "meanAbs": 3.935,
   "changedPct": 4.898
  },
  {
   "from": "p0.420",
   "to": "p0.650",
   "meanAbs": 11.937,
   "changedPct": 18.534
  },
  {
   "from": "p0.650",
   "to": "p0.860",
   "meanAbs": 13.744,
   "changedPct": 21.239
  },
  {
   "from": "p0.860",
   "to": "p0.985",
   "meanAbs": 8.164,
   "changedPct": 15.744
  }
 ],
 "thirdAct": {
  "act3PeakP95": 51,
  "otherPeakP95": 33,
  "act3BrightPct": 1.69,
  "otherBrightPct": 0.15
 },
 "normalAnim": {
  "rafDelta": 30,
  "drawsDelta": 45,
  "sec": 15.185,
  "diffChangedPct": 2.401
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
    "fps": 23,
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
   "meanAbs": 0.028,
   "changedPct": 0,
   "maxDiff": 1.7,
   "meanRGBDelta": [
    0.03,
    0.03,
    0.03
   ],
   "pixels": 1296000
  },
  "rafDelta": 348,
  "drawsDelta": 0,
  "normal": {
   "rafDelta": 30,
   "drawsDelta": 45,
   "sec": 15.185,
   "diff": {
    "meanAbs": 1.862,
    "changedPct": 2.401,
    "maxDiff": 77.3,
    "meanRGBDelta": [
     1.82,
     1.76,
     2.01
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
 "reduced": {
  "rafDelta": 34,
  "drawsDelta": 50,
  "sec": 12.118,
  "diff": {
   "meanAbs": 1.374,
   "changedPct": 0.689,
   "maxDiff": 69,
   "meanRGBDelta": [
    1.33,
    1.32,
    1.47
   ],
   "pixels": 1296000
  },
  "normal": {
   "rafDelta": 30,
   "drawsDelta": 45,
   "sec": 15.185,
   "diff": {
    "meanAbs": 1.862,
    "changedPct": 2.401,
    "maxDiff": 77.3,
    "meanRGBDelta": [
     1.82,
     1.76,
     2.01
    ],
    "pixels": 1296000
   }
  },
  "ratios": {
   "rafRatio": 1.42,
   "drawRatio": 1.39
  },
  "visibility": [
   {
    "p": 0.03,
    "visible": "序 / 入昼 / 声音 / 暂停 / 重历 / 释文 / 苦 / 昼 / 短 / 李贺 / 唐 / · / 790—816 / BITTER DAYLIGHT ",
    "vCount": 15,
    "mean": 4.55,
    "p95": 9,
    "max": 222,
    "shot": "qa/shots/final/audit/rm-p0.030.png",
    "stateP": 0.03
   },
   {
    "p": 0.42,
    "visible": "苦昼短 / 李贺 / · / 790—816 / II / 天地 / HEAVEN AND EARTH / 声音 / 暂停 / 重历 / 释文 / 吾 / 不 ",
    "vCount": 17,
    "mean": 4.83,
    "p95": 12,
    "max": 255,
    "shot": "qa/shots/final/audit/rm-p0.420.png",
    "stateP": 0.42
   },
   {
    "p": 0.65,
    "visible": "苦昼短 / 李贺 / · / 790—816 / III / 煎人寿 / FRYING A LIFE / 声音 / 暂停 / 重历 / 释文 / 月 / 寒",
    "vCount": 13,
    "mean": 12.93,
    "p95": 48,
    "max": 254,
    "shot": "qa/shots/final/audit/rm-p0.650.png",
    "stateP": 0.65
   },
   {
    "p": 0.86,
    "visible": "苦昼短 / 李贺 / · / 790—816 / IV / 命运 / FATE / 声音 / 暂停 / 重历 / 释文 / 食 / 熊 / 则 / 肥 / 食 ",
    "vCount": 19,
    "mean": 7.98,
    "p95": 39,
    "max": 220,
    "shot": "qa/shots/final/audit/rm-p0.860.png",
    "stateP": 0.86
   },
   {
    "p": 0.985,
    "visible": "声音 / 释文 / THE CUP IS EMPTY. THE DAY IS SPENT. / 杯空，昼尽。 / 再斟一杯 / REPLAY / 苦昼短 李贺 ",
    "vCount": 7,
    "mean": 0.81,
    "p95": 2,
    "max": 225,
    "shot": "qa/shots/final/audit/rm-p0.985.png",
    "stateP": 0.985
   }
  ]
 },
 "mouse": {
  "diff": {
   "meanAbs": 5.416,
   "changedPct": 36.596,
   "maxDiff": 224.3,
   "meanRGBDelta": [
    5.49,
    5.38,
    5.38
   ],
   "pixels": 1296000
  },
  "moved": 8,
  "stateMouse": null
 },
 "mobile": {
  "controls": [
   {
    "id": "skipLink",
    "name": "跳至释文与作品说明",
    "w": 169,
    "h": 43,
    "hit": true,
    "inViewport": false
   },
   {
    "id": "btn-sound",
    "name": "开启声音",
    "w": 48,
    "h": 44,
    "hit": true,
    "inViewport": true
   },
   {
    "id": "btn-pause",
    "name": "暂停体验",
    "w": 40,
    "h": 44,
    "hit": true,
    "inViewport": true
   },
   {
    "id": "btn-replay",
    "name": "重新体验",
    "w": 40,
    "h": 44,
    "hit": true,
    "inViewport": true
   },
   {
    "id": "btn-glossary",
    "name": "打开释文与作品说明",
    "w": 40,
    "h": 44,
    "hit": true,
    "inViewport": true
   }
  ]
 }
}
```
