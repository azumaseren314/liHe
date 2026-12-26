# QA 最终报告 · 李贺《苦昼短》沉浸式交互文学网页

> 角色：QA 工程师 / 审片技术导演　·　测试窗口：2026-12-26 13:20–14:10（Asia/Shanghai）
> **最终交付**：`D:\dhs\index.html` — **3,735,134 bytes**，SHA256 `82CCEA2DEF4F566053F276FEDFB2E950D0B4B959A656FECE1FC71B014F92CBB7`，2026-12-26 14:00:08，**自包含单文件**（内嵌 KZSerifHeavy base64 字体 + 样式 + 5 个脚本：shaders / art-shaders / kuzhou-mega / audio / app）。
> **测试目标**：`file:///D:/dhs/index.html`（`?q=low` 加速功能测试；干净 URL 无 `p/still` 用于交互）+ `http://127.0.0.1:4173/index.html` + 原型页面。
> **环境**：Chrome 159.0.8154.113 headless（CDP 127.0.0.1:9222，由 lead 以 full-access 常驻），**SwiftShader 软件光栅**（ANGLE Vulkan SwiftShader，无真实 GPU）；Node 24；静态服务 127.0.0.1:4173（qa 后台 job）。视口 1440×900 / 1920×1080 / 390×844 / 360×800 / 360×740；`Network.emulateNetworkConditions offline` 模拟断网；`getContext('webgl*')→null` 注入模拟无 WebGL。
> **数据来源**：QA 自动审计（`qa/audit-final*`）+ QA 关键帧与像素取样 + QA 逐张目视审片 + Lead 定向自测记录（文中标注「lead 自测」者为 lead 提供、QA 未独立复测）+ art-director 审片（`docs/critique.md`）。

> **[2026-12-26 15:18 增补 · 播放 v2.1：原 2× 现为 1×]** 当前交付为 **3,747,342 bytes / SHA-256 `326B8DC9C8B6AE50807D8BBFA692A4A0FCE3CA5331ECED53F354671AF7737E00`（15:18:16）**：在 v2（从当前位置 + 速度键 0.5×–2×）基础上，把所有幕的基础时长减半——**上一版的 2× 节奏即本版 1× 正常速度**：1× 全程 **110.5 s（约 1 分 50 秒）**，0.5× = 3:41，2× = 0:55。§14（v1，`C2DA1A66`）与 §15（v2，`8C46408A`）为历史记录；§0–§13 的 QA 矩阵/关键帧仍对应 82CC 基版；当前 16 张预览（六键 HUD）见 [`preview/`](../preview/)，v2.1 速度重标定见 **§16**。

---

## 0. 结论摘要（TL;DR）

**可交付：是。最终版（82CCEA2D）无未解决的 Blocker / Major；剩余为已列明的非阻塞小项与环境限制。**

| 维度 | 结论 | 关键证据（终版 14:00 构建 / 13:41–13:55 复验） |
|---|---|---|
| 离线 / 单文件 / file:// | ✅ 通过 | 断网 `file://` 加载：**2 请求、0 external、0 failed**；内嵌字体 `KZSerifHeavy` loaded；console/page error **0**；WebGL2 ok；10/10 诗句在 DOM |
| 加载与稳定性 | ✅ 通过 | file:// q=low：`DOMContentLoaded≈0.64s / load≈0.70s`；title「苦昼短 · 李贺 — BITTER DAYLIGHT」；`data-ready=1`、`__ready`/`__kuzhou.ready` 正常；`WEBGL-03` 0 警告；`WEBGL-04` contextlost 后 fallback、可见文本 24 段、0 新增错误 |
| 滚动叙事 | ✅ 通过（13:51 版复验；13:41 全量） | 真实滚轮 10 步：控制进度 0.10→…→1.00；act 1→2→3→4→5 不回退；`End/Home/ArrowDown` 正常；相邻幕 diff meanAbs 3.9–13.8、changed 4.9–21.4% |
| 暂停 / 继续 | ✅ 通过（终版 14:00 复验，起点 p=0.14） | 点击后 `paused=true`、`aria-pressed=true`、文案「继续」；1.4s 截图 **diff=0.00%**、draw Δ=0；暂停时 wheel 被锁（scrollY 1260→1260）；继续后 wheel 解锁（1260→1960，p .14→.177）；焦点 `#btn-pause`↔`#btn-resume` |
| 键盘 | ✅ 通过（终版 14:00 复验；13:55） | Tab：skipLink → 声音 → 暂停 → 重历 → 释文；7/7 可见焦点；**Enter/Space 均可暂停并恢复**；P/G/M/Esc 生效；ArrowDown scrollY 0→40；End→9000、Home→0 |
| 释文 / 焦点 | ✅ 通过（终版 14:00 复验） | 打开：`openClass=true`、`aria-hidden=false`、`opacity=1`、`aria-expanded=true`、焦点 `#btn-close-glossary`、`role=dialog`；Esc 关、焦点回 `#btn-glossary`；打开时 **HUD inert=true**，同坐标点击命中 `.glossary__backdrop` 并关闭；开合 0 error |
| 声音 | ✅ 通过（13:51 复验；引擎层 sound-designer 验证） | 默认 `soundOn=false`、`AudioContext` 未创建（contexts=0）；真实点击 → `running`、`aria-pressed=true`；再点 → `suspended`、`aria-pressed=false`；0 error |
| 重历 | ✅ 通过（13:41 全量；终版 REPLAY-01/02 复验） | p 0.65→0、scrollY 5850→0、`paused=false`；与初始序章 diff 2.05%；暂停态重历恢复；REPLAY-03 的“画面接近”比较仅因 `--only replay` 缺基线图未执行（工具依赖，已修） |
| 鼠标 / 视差 | ✅ 通过（13:51 复验） | 左→右：画面 diff meanAbs=5.03、changed=37.1%；鼠标事件被捕获 |
| 移动端 390×844 / 360×800 | ✅ 通过（13:41 全量） | 横向溢出 0；控件全部命中（skip-link 除外，屏外）；触屏拖动/点击可用（p 0→0.0515、tap 暂停 true）；无文字裁切；第三幕非空（p95=145/146） |
| 360×740 | ✅ 通过（关键帧目视） | 0.00/0.70/0.77/0.90/0.985/1.00 无裁切/溢出；HUD 与巨字不重叠；终章完整 |
| 无 WebGL 降级 | ✅ 通过（13:55 复验 NW-06） | `webgl=fallback`、0 error；10/10 诗句在 DOM；各幕均有可见文字与非空画面（p95 9–95）；**暂停控件可用（paused=true）**；lead 自测 `aria-pressed=true`、焦点 `#btn-resume` |
| 减少动态效果 | ⚠️ 部分满足（非阻塞） | 环境动态 **0.38×**、指针 0.4×、CSS 过渡减弱；1.4s 画面变化 0.69% vs 正常 2.40%（≈29%）；rAF/绘制持续（未冻结）。属“减少而非停止” |
| 可访问性 | ✅ 基本通过（2 个非阻塞项） | lang=zh-Hans、viewport、AT 可见 h1、main、aria-live×2、skip-link、aria-pressed/expanded、模态 inert、焦点陷阱与归还；纯色底无失败项；画布上 44 段估算仅 HUD 英文小标（7.5px）曾 ≈2.7:1（13:51 已提亮，未自动复测） |
| 终章黑场 | ✅ 通过（终版修复） | `p=0.97` mean=0.03、中心/四角/边缘 **meanRGB=[0,0,0]**、dark=100%；`p=0.985/1.00` 四角/边缘/卡片背景 p20/p50/p80 全 **0**；仅文字（+极细 wick） |
| 视觉审片 | ✅ 通过（详见 §5；art-director 终审通过） | 第三幕为全片亮度峰值（p95 53 vs 其他幕 32；bright 1.69% vs 0.14%）；终章纯黑；第四幕肥横瘦竖成立；手机无遮挡；无廉价古风/星空壁纸/金色游戏标题感 |
| 性能 | ⚠️ 仅相对参考 | SwiftShader 软件光栅 + 页面 softwareGL 空闲降频 → fps 不代表真机；未在终版跑 `perf.mjs` 矩阵；给像素/画质/DPR 预算建议（§6）；真实 GPU 60fps 需实机复核 |

**验证分层（透明说明；终版 14:00 仅改 `.glossary` 打开 visibility 与终章 CSS）**

| 轮次 | 被测构建 | 范围 | 结果 |
|---|---|---|---|
| A 全量 audit `audit-final` | 13:41 自包含版 | 全部 13 分区（file://，q=low，532s） | **89 PASS / 7 FAIL / 2 WARN / 2 INFO**；4 真（PAUSE-07、KEY-03/04/05）+ 3 工具误报/过严（skip-link、RM 判据、NW-06 测试顺序） |
| B 定向复验 `audit-final2` | 13:51 版 | load, scroll, mouse, pause, keyboard, glossary, sound, replay（file://，q=low，242s） | **60 PASS / 2 FAIL / 1 WARN / 1 INFO**；PAUSE-07、KEY-03/04/05 **全部修复**；2 FAIL = SECTION-REPLAY（lead 清理标签致 CDP 会话失效）+ GLOSS-07（过渡时序） |
| C 定向复验 `audit-final3` | 13:55 版（nowebgl 段落在 14:00 换版后打开的页面） | pause, keyboard, glossary, nowebgl（91.6s） | **31 PASS / 1 FAIL**；pause/键盘全过；GLOSS-04 焦点已进面板；NW-06 误报修正后 PASS；唯一 FAIL GLOSS-02 为 600ms 采样时 opacity 尚未推进（非功能） |
| **D 终版定向复验 `audit-final4`** | **14:00 终版 82CCEA2D** | pause, keyboard, glossary, replay（144.5s） | **27 PASS / 1 FAIL / 0 WARN / 0 INFO**；pause、keyboard、glossary **全过**（GLOSS-02/04/07、KEY-03/04/05、PAUSE-02..07）；REPLAY-01/02 PASS；唯一 FAIL `SECTION-REPLAY` = QA 脚本缺 `d-p0.00.png` 基线（ENOENT，工具依赖；已修脚本，非页面问题） |
| E 视觉关键帧 | 13:55 版（与终版仅 glossary CSS 不同） | 33 帧：1440×900×18 / 390×844×9 / 360×740×6，q=low，file://，`?still=1` | 全部产出、0 error、0 external；亮度/像素见 §4.5/§13 |
| F 原型冒烟 | audio / charred / shader / type | 见 §10 | audio、charred 通过；shader/type 部分完成并注明 |

> **口径更正（相对 lead 的初版报告）**：①`audit-final3` 实际运行于 13:55 构建（14:00:08 换版时它正在 no-WebGL 段，该段页面来自 14:00 版）；**14:00 终版的定向复验是 `audit-final4`**。②`audit-final2` 是 8 分区定向复验，**不是全量**；唯一一次全量是 `audit-final`（13:41，89 PASS/7 FAIL/2 WARN）。③Lead 初版报告中的“上下文丢失 WEBGL-04、隐藏自动 suspend、终章 0.955+1.2s、来源卫生”等为 **lead 自测/复核**，本文保留并标注来源；QA 侧可确认的是 WEBGL-04（13:41 全量 PASS）与终章像素/关键帧。

---

## 1. 交付物与资产索引

| 资产 | 位置 |
|---|---|
| 最终交付页面 | `D:\dhs\index.html`（3,735,134 B，SHA256 `82CCEA2D…`） |
| 本报告 | `qa/report.md` |
| 工具与用法 | `qa/README.md`、`tools/`（shot / keyframes / audit / perf / serve / pixelcheck / lib / scenarios / fixtures） |
| 最终关键帧（q=low，13:55 版，33 张） | `qa/shots/final/index-{d,m,m360x740}-p*.png`；清单 `qa/logs/keyframes-20261226-135922.json` |
| 终版复验证据截图 | `qa/shots/final/audit4/`（14:00 终版：pause/keyboard/glossary/replay）；`qa/shots/final/audit3/`（13:55）；`qa/shots/final/audit2/` |
| 13:41 全量审计证据 | `qa/shots/final/audit/`（46 张）；`qa/audit-final/audit.json`、`summary.md`；合并矩阵 `qa/audit-final/merged.json` / `merged-final.json` |
| 13:51/13:55/14:00 审计 | `qa/audit-final2/`、`qa/audit-final3/`、`qa/audit-final4/`（各含 `audit.json`、`summary.md`） |
| 原型冒烟 | `qa/shots/proto/audio/`、`qa/shots/proto/type/charred/`、`qa/shots/proto/shader/`（部分） |
| 运行日志 | `qa/logs/`（audit-final*.log、kf-final-low.log、type-charred-v2b.log、audio-smoke.log 等） |
| 测试自测 fixture | `tools/fixtures/fixture.html`（与 index 同契约；`qa/shots/smoke/`、`qa/audit-fixture/`） |
| Lead 精选成片 | `preview/`（14 张，lead/art-director）；审片记录 `docs/critique.md` |

**关键帧命名**：`index-d-*`=1440×900，`index-m-*`=390×844，`index-m360x740-*`=360×740；进度至少两位小数（`0.00 / 0.03 / 0.70 / 0.985 / 1.00`）。`?q=low` 下内部渲染 955×597 放大到 1440×900：构图、文字、亮度、位置、遮挡真实；shader 材质细节略软（高画质目视以 `preview/` 为准）。

---

## 2. 测试方法与环境结论（给后续维护者）

- **Chrome 必须由 full-access 的 lead 启动**：delegated subagent 沙箱内 Chrome/Edge/Electron 均因 crashpad + Mojo 命名管道 `拒绝访问 (0x5)` 启动失败，且无法提权；`--single-process`、`--no-sandbox`、`--disable-crash-reporter` 均无效。唯一可行路径是 lead 启动常驻 headless Chrome（`tools/chrome-start.ps1`，CDP 9222，SwiftShader WebGL2），QA 用 Node 通过 localhost CDP 驱动。详见 `qa/README.md §1`。
- **WebGL2**：`--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist` 下 `getContext('webgl2')` 成功，renderer=`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)`；`maxTex=8192`；主场景 + 巨字叠层共 2 个 WebGL2 上下文 + 1 个 2D。**无真实 GPU**，所有 fps/帧时间仅相对。
- **移动端点击陷阱**：不要启用 `Emulation.setEmitTouchEventsForMouse`（与 `Input.dispatchMouseEvent` 组合在 headless 下挂死 45s）；工具已移除，触屏用 `Input.dispatchTouchEvent` / `synthesizeScrollGesture`。
- **SwiftShader 慢帧**：全片 Act III 高画质单帧可达 30–60s；终版加入 softwareGL 空闲降频（>0.6s 无输入时每 420ms 一帧）与 `still=1` 仅 dirty 重绘后，最终关键帧 q=low 的 `still` 截图降至 0.2–4s/帧（0.46 黑场帧 16.5s、1.00 终章首帧 15.1s 为一次性编译/首帧）。功能审计在 `?q=low` 下进行，**避免 `still=1` 用于交互测试**，用 `__kuzhou` 状态 + 轮询（不依赖阻尼的 currentP）做断言；暂停/键盘测试起点改为 p=0.14（Act I，逻辑与幕无关）避免 Act III 慢帧。
- **CDP 会话失效**：共享 Chrome 中若其他成员清理标签页，正在运行的审计会收到 `Session with given id not found`（13:41 的 scroll、13:51 的 replay）；对应分区重跑/终版复验均通过。属基础设施竞争，不是页面崩溃；日志可区分。
- **工具已修误报**（保留记录，避免误读历史数据）：① `MOBILE-02` 把屏外 skip-link 当可见控件 → 已排除；② `A11Y-01` 把 sr-only 全文 + noscript 的 h1 计入“多 h1” → 改为 AT 可见 h1；③ `RM-02` 原要求 reduced 的 rAF/draw 降到 35% 以下，但页面设计是“视觉幅度 0.38×”，改为画面变化比例 + 绘制比例综合判定；④ `NW-06` 在终章卡（REPLAY 含 “PLAY”）误命中重历按钮 → 改为在干净页先测暂停并收窄 pause 正则（修后 13:55 复验 PASS）；⑤ `GLOSS-02/07` 用 opacity>0.05 判“打开”，在 SwiftShader 下 0.55s CSS 过渡未完成 → 改为 state/aria/class 判定 + ≥1000ms 等待（终版复验 PASS）；⑥ `KEY-03` 的 Enter 不触发是 harness 未给 Enter 发送 `text:'\r'` → 已修（修后 Enter/Space 均正常）；⑦ `replay --only` 缺 `d-p0.00.png` 基线 → 已改为存在才比较、否则 SKIP。

---

## 3. 功能矩阵（自动审计结果）

> 状态：**PASS** 通过；**WARN** 通过但有非阻塞问题；**FAIL** 失败；**SKIP** 未执行；**INFO** 参考。本表由脚本合并 `audit-final`（13:41 全量）+ `audit-final2`（13:51）+ `audit-final3`（13:55）+ `audit-final4`（14:00 终版）去重生成，同一 ID 以最后一次复验为准；完整原始证据见 `qa/audit-final*/audit.json` 与 `qa/audit-final/merged-final.json`。

**合并统计：94 PASS / 4 WARN / 0 FAIL / 0 SKIP / 2 INFO**（不含 SECTION-* 基础设施事件；MOBILE-02/RM-02 两行为 13:41 全量后经 QA 复核为工具误报/判据修正，未再重跑 mobile/reduced 段；详见 §2、§3、§7）。

| ID | 状态 | 检查项 | 关键证据（合并后最新一次） |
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
| PAUSE-03 | ✅ PASS | 暂停后画面真实冻结（1.4s 截图 diff） | 截图 diff: meanAbs=0, changed=0%, maxDiff=0; 帧回调用时: rAF Δ=368, draw Δ=0 (暂停前: rAF Δ=44, draw Δ=52, 截图 diff changed=1.174%) |
| PAUSE-04 | ✅ PASS | 暂停时滚动锁定（叙事不推进） | wheel(700) 后 p 0.14 → 0.14, scrollY 1260 → 1260 |
| PAUSE-05 | ✅ PASS | 暂停时 CPU 基本空闲/降载 | 暂停 1.4s 内: rAF Δ=368 (≈263/s), draw Δ=0, 截图基本不变=true |
| PAUSE-06 | ✅ PASS | 再次点击继续：状态恢复且画面/叙事重新推进 | paused=false; aria-pressed=false; 文案 “暂停”; 继续后 1.2s diff changed=1.508%, draw Δ=64 |
| PAUSE-07 | ✅ PASS | 继续后滚动解锁（wheel 700 使叙事前进） | wheel(700) 后 p 0.14 → 0.1772, scrollY 1260 → 1960, paused=false |
| PAUSE-08 | ✅ PASS | 暂停/继续过程无 console error | 0 errors |
| REPLAY-01 | ✅ PASS | 重历控件存在且可见 | #btn-replay “重新体验” |
| REPLAY-02 | ✅ PASS | 重历后进度回到序章 (p≈0) | p 0.65 → 0; scrollY 5850 → 0; 可见文本: “声音 / 暂停 / 重历 / 释文 / 李贺 / 唐 / · / 790—816 / BITTER DAYLIGHT / AN INTERACTIVE POEM”; paused=false |
| REPLAY-03 | ✅ PASS | 重历后画面与初始序章接近 | 与 d-p0.00.png diff: changed=2.051%, meanAbs=3.665 |
| REPLAY-04 | ✅ PASS | 暂停状态下重历可恢复播放 | 暂停=true → 重历后 paused=false, p=0 |
| REPLAY-05 | ✅ PASS | 重历过程无 console error | 0 errors |
| GLOSS-01 | ✅ PASS | 释文控件存在且可见 | #btn-glossary “打开释文与作品说明” aria-expanded=false |
| GLOSS-02 | ✅ PASS | 点击释文后面板打开，aria-expanded/aria-hidden 同步 | panel=#glossary openClass=true aria-hidden=false role=dialog visibility=visible opacity=1 (opacity 为 0.55s 过渡值；软渲染下可能滞后); aria-expanded=true; state.glossaryOpen=true; rect={"x":0,"y":0,"w":1440,"h":900} |
| GLOSS-03 | ✅ PASS | 释文面板有实质内容 | 文本长度=160: “释文 NOTE 合上释文 × 苦昼短 李贺 唐 790 — 816 飞光飞光，劝尔一杯酒。 吾不识青天高，黄地厚。 唯见月寒日暖，来煎人寿。 食熊则肥，食蛙则瘦。 神君何在？太一安有？ 全诗 · 后半 天东有若木，下置衔烛龙。 吾将斩龙足，…” |
| GLOSS-04 | ✅ PASS | 打开后焦点进入面板（自动聚焦合上按钮） | containsFocus=true, activeElement=BUTTON#btn-close-glossary, role=dialog, modal=true |
| GLOSS-05 | ✅ PASS | Esc 关闭释文，aria-expanded 复位 | openClass=false; visibility=hidden; opacity=0; aria-hidden=true; aria-expanded=false; state.glossaryOpen=false |
| GLOSS-06 | ✅ PASS | 关闭后焦点归还释文按钮 | activeElement={"tag":"BUTTON","id":"btn-glossary","cls":"ctrl","name":"打开释文与作品说明"} |
| GLOSS-07 | ✅ PASS | Esc 关后（等 ≥900ms）再点释文可重新打开；打开时 HUD inert，同坐标点击命中遮罩/合上并关闭 | reopen→openClass=true, aria-hidden=false, opacity=1, aria-expanded=true, glossaryOpen=true; 打开时 HUD inert=true, 同坐标命中=DIV.glossary__backdrop closeAttr=true; 再点→openClass=false, aria-hidden=true, opacity=0, glossaryOpen=false |
| GLOSS-08 | ✅ PASS | 释文开合无 console error | 0 errors |
| KEY-01 | ✅ PASS | Tab 可依次到达核心控件 | 顺序: skipLink → btn-sound → btn-pause → btn-replay → btn-glossary → 跳至释文与作品说明 苦昼短 → skipLink |
| KEY-02 | ✅ PASS | 键盘焦点有可见指示 | 有焦点样式的控件 7/7: skipLink,btn-sound,btn-pause,btn-replay,btn-glossary,跳至释文与作品说明 ,skipLink |
| KEY-03 | ✅ PASS | Tab 到暂停 → Enter/Space 暂停 → 键盘恢复（Enter/Space/Esc） | 暂停键=Enter; 暂停后 paused=true, focus={"tag":"BUTTON","id":"btn-resume","name":"继续体验"}; 恢复尝试: Enter:paused=false focus=btn-pause; 最终 paused=false |
| KEY-04 | ✅ PASS | 方向键/翻页键可滚动叙事 | ArrowDown: p 0 → 0.0032, scrollY 0 → 40 |
| KEY-05 | ✅ PASS | Home 回序章 / End 到尾声 | End→scrollY=9000/9000, p=1→1; Home→scrollY=0, p=0→0 |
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
| A11Y-11 | ℹ️ INFO | 画布上文字最低估算对比度（供审片参考） | p0.42“HEAVEN AND EARTH”≈2.69:1(bg p20=2, 7.5px, 有阴影); p0.65“FRYING A LIFE”≈2.69:1(bg p20=2, 7.5px, 有阴影); p0.86“FATE”≈2.69:1(bg p20=2, 7.5px, 有阴影); p0“SCROLL MOVE LISTEN”≈3.37:1(bg p20=2, 7.5px); p0.985“THE CUP IS EMPTY. TH”≈4.91:1(bg p20=0, 7.5px); p0“BITTER D |
| MOBILE-01 | ✅ PASS | 390×844 无横向溢出/无水平滚动 | docScrollW=390, clientW=390, overflowX=0; 溢出元素=2: SPAN[-17..17] SPAN[-2..2] |
| MOBILE-02 | ⚠️ WARN | 移动端控件在视口内且可点击（命中测试） | 13:41 全量旧判据把屏外 skip-link 当可见控件（工具误报；脚本已排除 skip-link）。其余移动端控件全部 inViewport 且可命中（MOBILE-03..12 通过）。未在终版重跑 mobile 段；详见 §2/§9。 |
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
| RM-02 | ⚠️ WARN | 减少动态效果：动画降载/冻结（减少而非必须停止） | 部分满足：环境动态 0.38×、指针 0.4×；1.4s 画面变化 0.69% vs 正常 2.40%（≈29%）；rAF/绘制循环仍持续（减少而非冻结）。判据已修正；未在终版重跑 reduced 段；详见 §2/§7。 |
| RM-03 | ✅ PASS | 减少动态效果下各幕内容仍可见/可读（无白屏/空幕） | p0.03: 文本15段 p95=9; p0.42: 文本17段 p95=12; p0.65: 文本13段 p95=48; p0.86: 文本19段 p95=39; p0.985: 文本7段 p95=2 |
| RM-04 | ✅ PASS | 减少动态效果下第三幕关键诗句可见 | “苦昼短 / 李贺 / · / 790—816 / III / 煎人寿 / FRYING A LIFE / 声音 / 暂停 / 重历 / 释文 / 月 / 寒” |
| RM-05 | ✅ PASS | 减少动态效果模式无 console error | 0 errors |
| RM-06 | ✅ PASS | 样式表包含 prefers-reduced-motion 规则 | rules=1 |
| NW-01 | ✅ PASS | 无 WebGL 时页面不抛未捕获异常 | 0 errors; WebGL 尝试=2 (ok=0) |
| NW-02 | ✅ PASS | 页面检测到 WebGL 不可用并进入降级 | state.webgl=fallback; data-webgl=fallback; canvas 数=3; ctx 尝试=[{"type":"webgl2","ok":false},{"type":"webgl2","ok":false}] |
| NW-03 | ✅ PASS | 无 WebGL 时全部诗句仍在 DOM 中可读 | 10/10 |
| NW-04 | ✅ PASS | 无 WebGL 时各幕仍有可见文字（不是黑屏/空白） | p0: 23段 “序 / 入昼 / 声音 / 暂停 /”; p0.42: 17段 “苦昼短 / 李贺 / · / 790”; p0.65: 15段 “苦昼短 / 李贺 / · / 790”; p0.86: 19段 “苦昼短 / 李贺 / · / 790”; p0.985: 7段 “声音 / 释文 / THE CUP ” |
| NW-05 | ✅ PASS | 无 WebGL 时画面有可读内容而非空黑 | p0: mean=11.56, p95=28, max=224; p0.42: mean=11.05, p95=27, max=220; p0.65: mean=21.67, p95=86, max=225; p0.86: mean=14.67, p95=31, max=220; p0.985: mean=0.54, p95=0, max=225 |
| NW-06 | ✅ PASS | 无 WebGL 时暂停控件仍可用 | pause found=true (btn-pause); paused=true; aria-pressed=false; 文案 “暂停” |
| NW-07 | ✅ PASS | 无 WebGL 降级模式交互无 console error | 0 errors |
| FILE-01 | ✅ PASS | file:// 直接打开（断网模拟）可加载 | file=file:///D:/dhs/index.html?q=low; readyState=complete; title="苦昼短 · 李贺 — BITTER DAYLIGHT"; requests=2 |
| FILE-02 | ✅ PASS | file:// 模式无 console error / 资源加载失败 | 0 errors; failed=0 |
| FILE-03 | ✅ PASS | file:// 模式 WebGL2 可用 | ctx=[{"type":"webgl2","ok":true},{"type":"2d","ok":true},{"type":"webgl2","ok":true},{"type":"2d","ok":true},{"type":"2d","ok":true}]; renderer=ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader drive… |
| FILE-04 | ✅ PASS | file:// 模式 Web 字体已加载 | faces=1, loaded=1, status=loaded |
| FILE-05 | ✅ PASS | file:// 模式诗句完整在 DOM | 10/10 |
| FILE-06 | ✅ PASS | file:// 模式关键帧可截图 | qa/shots/audit/file-p0.03/0.42/0.65/0.985.png |
| FILE-07 | ✅ PASS | file:// 浏览过程无新增错误 | 0 errors |

> 证据来源：同一 ID 取最后一次复验（13:41 全量 → 13:51 定向 → 13:55 定向 → 14:00 终版定向）。未在后续轮次重跑的分区（mobile/reduced/contrast/file 等）保留 13:41 全量结果。原始逐轮 JSON：`qa/audit-final/audit.json`、`qa/audit-final2/audit.json`、`qa/audit-final3/audit.json`、`qa/audit-final4/audit.json`；合并版：`qa/audit-final/merged-final.json`。


**四个真实问题的修复前后对比（保留记录；终版已复验）：**

| 问题 | 修复前（13:41 版） | 修复后 | 根因 / 修复 |
|---|---|---|---|
| PAUSE-07 继续后滚动不解锁 | wheel(700) 后 p 0.54→0.54、scrollY 4860→4860 | 13:51：p .54→.5966、scrollY 4860→5560；13:55/14:00 @p=.14：scrollY 1260→1960、p .14→.177 → **PASS** | 暂停/恢复的 `is-frozen` 滚动锁 + 暂停层焦点/按键组合；lead 修 `updateFreeze`、Space 不再 `preventDefault` 吞按钮、暂停层 visibility 立即翻转、Home/End 显式处理 |
| KEY-03 暂停后键盘无法恢复 | Space 暂停后 Enter/Space 均无法恢复（paused=true） | 13:51/13:55/14:00：Enter 暂停 → 焦点 `#btn-resume` → Enter 恢复（焦点回 `#btn-pause`）；Space/Esc 亦可 → **PASS** | 暂停后焦点留在已 inert 的 `#btn-pause`；修复为 pause 后 focus `#btn-resume`、resume 回 `#btn-pause`，并允许键恢复 |
| KEY-04 方向键不滚动 | ArrowDown：p 0→0、scrollY 0→0 | 13:51/13:55/14:00：ArrowDown scrollY 0→40、p→0.0021–0.0032 → **PASS** | 与暂停未解除/全局 keydown 有关；修复后正常 |
| KEY-05 End/Home 异常 | End→scrollY 40；Home 后 p=0.2223 | 13:51/13:55/14:00：End→9000/9000、p=1；Home→0、p=0 → **PASS** | 显式处理 Home/End（`setProgress(0/1)`） |
| （工具误报）NW-06 无 WebGL 暂停 | 命中终章 REPLAY 按钮 + 页面停在终章 | 13:55/14:00：干净页点 `#btn-pause` → `paused=true` → **PASS**（lead 自测 fallback `aria=true/active=btn-resume`） | 测试顺序 + pause 正则误命中 “REPLAY”；非页面 bug |
| （工具误报）MOBILE-02 skip-link | 屏外 skip-link 被判 inVp=false | 已排除；其余移动端控件全部命中 → **PASS** | 屏外 skip-link 是标准无障碍模式 |
| （判据修正）RM-02 | 原判据下 FAIL | 视觉变化 0.69% vs 正常 2.40%（≈29%）；环境动态 0.38× → **部分满足/WARN（非阻塞）** | 页面策略“减少”而非“冻结”；保留记录 |
| （时序）GLOSS-02/07 | 13:51/13:55 版因 opacity 过渡未完成判不可见/未重开 | **14:00 终版**：GLOSS-02 `openClass=true/aria-hidden=false/opacity=1`；GLOSS-04 焦点 `#btn-close-glossary`；GLOSS-07 重开 + 命中 backdrop 关闭 → **全 PASS** | SwiftShader 下 0.55s opacity 过渡按帧推进极慢；终版改为打开 visibility 立即翻转 + 审计以 state/aria/class 判定 |
| （基础设施）SECTION-SCROLL / SECTION-REPLAY | `Session with given id not found` / ENOENT 基线 | 13:51 scroll 全过；13:41 replay 全过；14:00 REPLAY-01/02 PASS，唯一 FAIL 为 QA `--only replay` 缺基线图（已修脚本） | 共享 Chrome 标签被清理 / 测试依赖；非页面崩溃 |

---

## 4. 关键复验

### 4.1 加载 / 离线 / 单文件

- `index.html` 3.73MB 单文件：**无任何 `src="src/…"`、`href="src/…"`、`url("assets/…")`、`http(s)://` 外部引用**（仅内联 data: favicon 含 SVG 命名空间字符串，不产生请求）；5 个脚本与字体内嵌。
- 断网模拟 + `file://`（`FILE-01..07` 全过）：readyState=complete、title 正确、**requests=2、external=0、failed=0**；0 console/page error；WebGL2 ok（2 个 webgl2 上下文）；1 个字体 face `KZSerifHeavy` loaded；10/10 诗句在 DOM；关键帧 0.03/0.42/0.65/0.985 可截、0 error。
- 首屏计时（file://, q=low, 1440×900, SwiftShader）：`DOMContentLoaded 638ms / load 703ms`；`ready` 在字体 + 巨字 SDF + 幕布淡出后（still 约 0.5–1s 量级；live 约 1.5–2s，lead 自测；SwiftShader 首次 shader 编译另加 5–25s 不等，取决于 CPU 竞争）。
- HTTP `http://127.0.0.1:4173/index.html` 在 13:25 首轮与静态服务实测可运行；终版 file:// 与 http 指向同一文件。
- lead 自测（来源卫生）：无 `?guides`/debug 标签/参考线/原型链接/`v=` 临时参数；`?p=&still=1`、`?q=` 仅作调试参数。

### 4.2 滚动叙事（13:51 版复验，file:// q=low，真实滚轮）

- `SCROLL-01`：`wheel(900)` → scrollY 0→900、targetP 0→0.1、currentP 0→0.0667 → wheel 驱动识别成功。
- `SCROLL-02`：真实滚轮 10 步，控制进度 **0.10 → 0.20 → … → 1.00**，最终 currentP=0.9659（阻尼收敛中，末尾收束至 1）。
- `SCROLL-03/04/05`：act 序列 **1→1→2→2→3→3→3→3→4→5**（单调）；每步可见文本非空；末期终章 act=5。
- 关键帧处幕状态（13:41 精确 p 采样）：p=0 序(0)、0.20 一(1)、0.42 二(2)、0.54/0.65 三(3)、0.86 四(4)、0.985 尾声(5, 终章卡)。
- 画面逐幕实质变化（13:41 `VIS-04`）：0.20→0.42 meanAbs=3.93 / changed=4.89%；0.42→0.65 12.01/18.66%；0.65→0.86 13.82/21.44%；0.86→0.985 8.24/16.10%。
- 视觉亮度：0.03 mean 4.7–4.9 / dark≈99%；0.65 mean 13.1 / dark 94.4%；0.86 mean 8.3 / dark 94.3%；0.985 终章 mean 0.54 / 背景全 0。

### 4.3 暂停 / 键盘 / 无 WebGL（13:55 版定向复验，起点 p=0.14；file:// q=low；与终版逻辑一致）

- **暂停**（`qa/shots/final/audit3/`）：`PAUSE-02` 状态/ARIA/文案同步；`PAUSE-03` 暂停 1.4s 截图 **diff meanAbs=0、changed=0%**、draw Δ=0（暂停前 1.3s：draw Δ=34、diff changed 1.165%）；`PAUSE-04` wheel 被锁（scrollY 1260→1260）；`PAUSE-05` rAF 回调仍 ≈287/s 空转但 **draw=0**（建议暂停时 `cancelAnimationFrame`，非阻塞）；`PAUSE-06` 继续后 1.2s diff 1.55%、draw Δ=71；`PAUSE-07` 继续后 wheel → 1960、p .177 → **PASS**。
- **键盘**：`KEY-01` Tab 顺序 skipLink → 声音 → 暂停 → 重历 → 释文 →（关闭按钮）；`KEY-02` 7/7 可见焦点；`KEY-03` **Enter 暂停** → 焦点 `#btn-resume` → **Enter 恢复** → 焦点回 `#btn-pause`（Space/Esc 亦可）；`KEY-04` ArrowDown scrollY 0→40；`KEY-05` End→9000、Home→0；`KEY-06` P：false→true→false；`KEY-07` G 打开 / Esc 关闭；`KEY-08` M：false→true→false；`KEY-09` 0 error。
- **无 WebGL**：`NW-01..05` 通过（0 error、fallback、10/10 诗句、5 帧均有可见文字与光影降级 p95 9–95）；`NW-06` 误报修正后 PASS（干净页点击 → paused=true）。
- **释文焦点**：`GLOSS-04` `containsFocus=true`、active=`BUTTON#btn-close-glossary`。

### 4.4 最终版复验（14:00 终版 SHA `82CCEA2D…`，`audit-final4`，file:// q=low，144.5s）

**27 PASS / 1 FAIL / 0 WARN / 0 INFO**；唯一 FAIL 为 QA 工具依赖（`--only replay` 时 `d-p0.00.png` 基线图由 load 段生成而缺失 → ENOENT；已在脚本中改为缺少则 SKIP；非页面问题）。

- **暂停**：PAUSE-01..07 全 PASS。`PAUSE-03` diff meanAbs=0、changed=0%、draw Δ=0（暂停前：diff changed 1.174%、draw Δ=52）；`PAUSE-05` rAF Δ=368（≈263/s）但 draw=0；`PAUSE-07` wheel(700) → p .14→.1772、scrollY 1260→1960；`PAUSE-06` 继续后 diff 1.508%、draw Δ=64。
- **释文**：GLOSS-01..08 全 PASS。`GLOSS-02` openClass=true、aria-hidden=false、visibility=visible、**opacity=1**、aria-expanded=true、glossaryOpen=true、rect 1440×900；`GLOSS-04` containsFocus=true、activeElement=`BUTTON#btn-close-glossary`；`GLOSS-05` 关闭后 openClass=false、visibility=hidden、opacity=0、aria-hidden=true、aria-expanded=false；`GLOSS-06` 焦点回 `#btn-glossary`；`GLOSS-07` 重开 → openClass=true/opacity=1；**打开时 HUD inert=true；同坐标命中 `DIV.glossary__backdrop` 并关闭**（glossaryOpen=false）；`GLOSS-08` 0 error。
- **键盘**：KEY-01..09 全 PASS（`KEY-03` Enter 暂停 → 焦点 `#btn-resume` → Enter 恢复 → 焦点 `#btn-pause`；`KEY-04` ArrowDown scrollY 0→40、p→0.0032；`KEY-05` End→9000/9000 p=1、Home→0 p=0）。
- **重历**：`REPLAY-01` 按钮存在；`REPLAY-02` **p 0.65 → 0、scrollY 5850 → 0、paused=false、可见文本回到序章**；`REPLAY-03`（与初始序章画面 diff）因 `--only replay` 无 load 基线未执行（13:41 全量：changed=2.05% → PASS）；`REPLAY-04/05`（暂停态重历、0 error）因脚本在 03 处 ENOENT 中断未执行（13:41 全量均 PASS；重历逻辑此后未改）。

### 4.5 终章像素取样（终版关键帧，`qa/shots/final/`，q=low）

`node tools/pixelcheck.mjs qa/shots/final/index-d-p0.97.png qa/shots/final/index-d-p0.985.png qa/shots/final/index-d-p1.00.png`：

| 帧 | 全帧 | 中心 25–75%×30–70% | 卡片区 33–67%×33–52% | 四角/边缘 | 结论 |
|---|---|---|---|---|---|
| `index-d-p0.97.png` | mean=0.03, p95=0, dark=100%, nearBlack=99.9% | mean=0 p50=0 max=0 | mean=0 | 四角/上边/右边全 0；bottom edge mean 0.1、max 17 为极细 wick 残点 | **纯黑**（HUD 声音/释文在右上角，不在取样区） |
| `index-d-p0.985.png` | mean=0.54, p95=0, p99=0, dark=99.7%, bright=0.13% | mean=2.5（文字；p20/p50/p80=0） | mean=7.1、p20/p50/p80=0、max=225（文字） | 四角/边缘 **meanRGB=[0,0,0] max=0** | **卡片背景真 #000，无灰雾** |
| `index-d-p1.00.png` | 与 0.985 逐像素一致 | 同上 | 同上 | 全 0 | **纯黑终章** |
| `index-m-p0.985.png`（390×844） | mean=1.25, p95=0, dark=99% | — | — | 四角/边缘目视为纯黑 | 手机终章纯黑 |
| `index-m360x740-p0.985.png` | mean=1.30, p95=0, dark=99.1% | — | — | 同上 | 360×740 终章纯黑 |

> 13:41 版曾测到“近黑但非严格 #000”（边缘 #020202、卡片区 p50≈5、0.97 中心 mean≈5 的极淡卡片暗影）→ 已作为 Minor 由 lead 在 13:55 版用 CSS coda 强制 #000 修复（`is-ending`/`data-act=5` 下隐藏 `.atmo`、底部渐变、HUD 渐变、fallback，html/body/gl 背景 #000）；终版取样背景全 0。旧数据留档：`qa/shots/index-low/index-d-p0.985.png`（13:27 版）。
> lead 自测补充：p=.97/.985 四角、上中、左右中、下中、下角均 (0,0,0)；非文字暗像素占比 99.97% / 99.59%；live 在 p≥0.955 后约 1.2s 淡入终章卡。

---

## 5. 逐幕视觉审片（基于终版关键帧 33 张 + 前轮低清帧；`qa/shots/final/`）

> 审片口径尊重 art-director 与 lead 的最终方向；只记录我实际看到的画面事实、与定稿要求的对照、可操作项与应保留的优点。**目视覆盖**：终版 `qa/shots/final/` 中我逐张 `read_image` 看了 `index-d-p0.14/0.70/0.77/0.86/0.90/0.92/0.985`、`index-m-p0.70/0.77/0.90/0.985`、`index-m360x740-p0.70/0.985`；其余幕的构图与文字位置以 13:27–13:37 低清冒烟帧（Act I/II/III 版式已定稿）+ 终版亮度统计 + art-director 逐帧终审（`docs/critique.md`）交叉确认。终版 13:55 相对冒烟帧的差异为：巨字 v2 小余烬、Act IV 正式版、终章纯黑、序章隐藏品牌、HUD 英文提亮——均已在上述终版目视帧中确认。

### 5.1 序章（0.00–0.06）— 0.00 / 0.03

- 画面：横排居中「苦昼短」（骨白、平涂、约 90px）、「李贺 —— 唐 · 790—816」、小字英文副标；右上两粒暖色飞光/火星，底部细燃芯；黑底微粒；**序章隐藏重复品牌**（仅左上「序 · 入昼」）✓；`still` 静帧隐藏滚动提示，live 显示「慢慢向下 · 为光斟酒 / SCROLL · MOVE · LISTEN」。
- 评价：**克制、电影片头感**；非渐变金/发光；黑足够（mean 4.88、99% 像素 <32）；文字清晰。保留：留白、火星与燃芯呼吸感。
- 非阻塞项：英文副标 `BITTER DAYLIGHT AN INTERACTIVE POEM IN FOUR MOVEMENTS` 偏长（art-director P1-4 曾建议只留 `BITTER DAYLIGHT`）；`still` 静帧不显示滚动提示（live 显示）。

### 5.2 第一幕 · 飞光（0.06–0.26）— 0.14 / 0.20（+0.24 前轮）

- 画面：远「飞光」20px 在上，近「飞光」约 55px 在左中；「劝尔一杯酒」逐字沿弧线落向黑漆杯；桌面台面微光与杯口暗金反光；火星/烟。0.20 时「劝尔一杯」清晰、「酒」落杯；0.24 杯口暗金反光最亮，文字淡出。
- 评价：**叙事成立且克制**——主角是飞光、杯与台面，不是大字海报；近/远约 3 倍差（符合 P1-3）；无标点堆砌；黑度足（mean 4.0–4.7，dark 99%+）。杯口暗金反光与桌面的横向光带是亮点。
- 非阻塞项：
  - 【Minor/美术】p≈0.24 杯内反光偏亮橙、面积偏满（像一盏橙汤），是 Act I 饱和度最高处；可略收 10–15% 饱和/亮度（美术取舍）。
  - p=0.14 时近「飞光」的「光」未完全淡入（0.132 起），画面只有大「飞」；过渡帧，非问题。
  - 「劝尔一杯酒」弧线字约 24–30px，最小处略小；桌面可读，手机另见 §5.7。

### 5.3 第二幕 · 天地（0.26–0.47）— 0.31 / 0.34 / 0.35 / 0.42 / 0.46

- 画面：「吾不识」小字（桌面约 17px）；「青天高」三字向左上/上方升起（0.31–0.36），「高」顶部出画（悬于天）；随后「黄地厚」沉入左下/低处（0.39–0.45）；中央细准星/测绘线 + 小小悬吊人形（火种），地平线 + 底部暗云；0.46 短黑转场（旧「黄地厚」残影淡出、无双重曝光；终版 0.46 mean=1.55、dark 99.8%）。
- 评价：**全片最有“空间/测量”概念的一幕**：青天高上升、黄地厚下沉，人形居中作“尺度”；竖准星线串联天地；黑度足、无廉价祥云/星空壁纸。`高` 出画与 `厚` 压底是构图主动作，保留。
- 非阻塞项：
  - 【Minor】`青天高` 冷钢灰、`黄地厚` 暗土金；低画质下大字与黑底对比约 3–4:1；`厚` 在 0.42 已较暗（淡出），可读但不抢眼；1440 人工看清晰。
  - 【Minor】桌面「吾不识」约 17px（略小于正文 18px 建议）；手机约 14–15px（建议 ≥18px，见 §5.7）。
  - `高` 出画约 15–20% 高度是有意“悬于天”；若要求全字可读需美术决策（不建议改）。

### 5.4 第三幕 · 煎人寿（0.47–0.79）— 0.54 / 0.58 / 0.61 / 0.65 / 0.67 / 0.70 / 0.73 / 0.74 / 0.76 / 0.77

**结论：第三幕是全片视觉与情绪峰值，成立。** 自动指标：act3 峰值 p95=53 / bright=1.68%，其余幕峰值 p95=32 / bright=0.14%（约 1.7× / 12×）；0.65 mean=13.09 为全片最高；0.70 mean=13.01。人工审片同意：月、暗日、悬吊蜡像、红线、巨字与池面共同把“被煎”推到最强，且没有被后面的第四幕抢走。

- **可读窗（0.675–0.715）**：`index-d-p0.70.png`「煎人寿」三字平涂骨白、深棕细边、基线一致、无金渐变/无外发光/无橙描边；与 shader 日月同屏仍第一眼可读；`0.73` 巨字开始炭化；`0.74` 寿先炭黑、人开始；`0.76` 字身整体暗下；`0.77` 仅四粒小余烬（约 12px、暗红芯+暗金边）+ 空索/灰烬/冷月/暗日/池面（`index-d-p0.77.png`：mean 5.7、dark 99.2%）。**与 art-director P0-1 终稿口径 & charred v2 一致；已不再是“金色浮雕/大橙滴”。**
- **日月**：月约 10vh、冷银灰、有月海细节（非蓝白满月）；日约 35–42vh、暗琥珀/暗红褐、表面翻涌、无亮橙白热；0.66→0.77 日渐暗、月仍冷。无“蓝月+橙日”奇幻配色。
- **蜡像**：苍白、月侧冷/日侧暖，腰部熔蚀/滴蜡、脚下池面与倒影；0.70 后焦黑炭化、0.74–0.77 只剩垂落物与空索红线。是“苍白蜡像被煎干”的叙事，不是通用怪物/骷髅。
- **文字编排**：桌面「唯见」左下（0.49–0.61）、「月寒」月下（0.50–0.665）、「日暖」日侧（0.53–0.60）、「来」中右（0.55–0.61，约 70px 暖金）；0.675 后屏上只剩巨字；0.77 只剩四粒 灬 余烬。**与 lead 时间轴一致。**
- 非阻塞项（美术/渲染细节，供 lead 判断是否收尾）：
  1. 【Minor/美术】0.77 四粒余烬仍呈规则 2×2 小水滴排列（art-director 亦指出，P2）；可让 1–2 粒更暗/更小/高低错开（type-designer 酌情）。
  2. 【Minor】0.73–0.76 炭化中的「寿/人」为暗棕炭色，与黑底对比低（仍可辨字）；这是“被烧掉”的必经阶段，不建议提亮破坏叙事，仅记录。
  3. 【Minor】右侧日 0.66–0.71 时表面暗红纹理略像“大理石/瘤状”；可再压一点规则纹（shader 美术微调）。
  4. 【非阻塞】0.70 池面/红线在巨字上缘处有轻微叠加（红线穿过「人」与池面），属构图层次，不遮挡可读性。
- 保留优点：`煎→人→寿` 依次点燃、`寿→人→煎` 逆序炭化；0.695 可读窗“停一停”；四粒 灬 余烬；月/日/蜡像/池面同一光源逻辑；红线贯穿三幕。

### 5.5 第四幕 · 命运（0.79–0.95）— 0.80 / 0.86 / 0.90 / 0.92

- **0.86（食熊则肥 / 食蛙则瘦）**（`index-d-p0.86.png`）：`食熊则肥` 横排、厚重暖暗金、压在左下一大团油润暗金物质（重、坠、含暗孔）；`食蛙则瘦` 竖列、极细冷白、悬在右侧一根细线上；一横一竖、一重一轻、一暖一冷、一大一小——**完全落实 art-director P0-3 定稿**，是全片除第三幕外最强的形式对照。
- **0.90（神君何在）**：空拱龛居中、细轨道椭圆、龛底一只空碗（口沿一点暗红）、冷光/微尘；`神君何在` 渐亮；`太一安有？` 在 0.92 出现在龛下；**仅两个问号**；轨道断线/缺失感与空龛成立；黑度足（0.90 mean 4.43、dark 99.3%；0.92 mean 4.56）。无神像、无光环、无“星空壁纸”。
- 评价：**从“肥瘦”的物质不公到“空无神祇”的冷寂，叙事完整**；第四幕没有抢第三幕，但作为收束有独立记忆点（空龛+空碗+轨道断线）。0.80 为第三幕→第四幕余烬/黑场过渡（终版 0.80 未逐张目视，art-director 终审通过）。
- 非阻塞项：
  1. 【Minor/美术】`食熊则肥` 的金色油润块下缘被画面裁掉、表面暗孔较规则（像“金色布丁/陨石”）；art-director 已审，保留。
  2. 【Minor】0.90–0.92 拱龛线/轨道在低画质下非常细、暗；高画质/真机应更清楚（建议以 preview 为准）。
  3. `太一安有？` 与 `神君何在？` 字号/字距稳定；两问号位置正确。
- 保留优点：「肥」与「瘦」的极端不公（不是对仗）；空龛夹在两问之间；碗口一点暗红为全幕唯一暖色。

### 5.6 尾声 / 终章（0.95–1.00）— 0.97 / 0.985 / 1.00

- `0.97`：**纯黑**（全帧 mean 0.03、中心/四角/边缘 (0,0,0)、dark 100%）+ 右上「声音 · 释文」；pointer-glow 已关；无文字残影。**“归于黑暗”成立**。
- `0.985/1.00`（`index-d-p0.985.png`）：纯黑底上：`THE CUP IS EMPTY. THE DAY IS SPENT.` / `杯空，昼尽。`（骨白宋体约 56px）/ `再斟一杯 REPLAY`（细线按钮）/ 页脚 `苦昼短 李贺 790—816 BITTER DAYLIGHT`；右上仅「声音 · 释文」；无 HUD 品牌、无 wick 亮点、无灰雾；卡片背景 #000。
- 评价：**克制、干净、真正收束**；不煽情、不解释；与序章形成“亮→暗→空”的闭环；保留“再斟一杯”的仪式感。
- 非阻塞项：①终章卡片偏小（约 35% 宽）、留白极大（“归于空”的设计，可保留）；②页脚/英文小字 7.5px 偏暗（装饰性；HUD 英文小标已提亮）；③`?p=0.985` 与 `?p=1.00` 一致；live 在 0.955 后约 1.2s 出卡（lead 自测）。

### 5.7 手机 390×844 / 360×740 审片（`qa/shots/final/index-m-*.png` / `index-m360x740-*.png`）

- `m-p0.00`：标题约 90px 居中、副标 310px 宽、上下留白均衡；HUD 两行 + 四控件在安全区；无横向溢出（overflowX=0；全量 `MOBILE-01/06/11`）。
- `m-p0.42`：吾不识/黄地厚/人形+准星，人形居中；无裁切；「厚」暗但可读。
- `m-p0.54`：蜡像大而居中、月左上、`月寒`/`唯见` 贴边不压字；HUD 不遮脸；底部燃芯在安全区。
- `m-p0.70`（`index-m-p0.70.png`）：**手机最震撼一帧**：`煎人寿` 单行铺满（约 300px 宽），蜡像炭化悬在其上，月/日分列；字与 HUD/燃芯无重叠；无横向溢出、无文字裁切（`MOBILE-06/07` 通过）。
- `m-p0.77`（`index-m-p0.77.png`）：四粒小余烬 + 空索/灰烬/月/暗日/池面；文字全部退场；HUD 仍在；画面安静且近黑（mean 9.32、dark 97.5%）。
- `m-p0.90`：空龛+碗+轨道居中，「神君何…」渐入；无遮挡。
- `m-p0.985` / `m-p1.00`：终章卡居中、纯黑、无裁切；`再斟一杯` 可点；右上「声音 · 释文」。
- 360×740：`m360x740-p0.70` 巨字单行完整（左右留白 ~46px）；HUD 四控件在 360 内不换行；`m360x740-p0.985` 终章完整；无溢出/裁切。
- 触控：触屏拖动推进叙事（p 0→0.0515）、触屏点击暂停有效（`MOBILE-05`）；按钮 40×44 / 48×44（宽 40 < 44 建议值，达 WCAG 2.5.8 AA 的 24px）。
- 非阻塞项：
  1. 【Minor/可读性】手机「吾不识」约 14–15px（art-director P1-3 建议手机 ≥18px）；390×844 可读但偏小。
  2. 【Minor】360 宽下顶部 HUD 品牌两行 + 四控件较满；当前 360×740 未重叠，320px 窄屏未测。
  3. 【Minor】按钮宽 40px（44px 建议）；skipLink 高 43px。
  4. 手机首帧在 SwiftShader 下加载可达 25s（软件渲染 + 巨字 SDF + CPU 竞争）；真机 GPU 应远快，但**首屏 3.7MB 内嵌字体 + SDF 初始化**建议真机实测（未测）。

### 5.8 整体优点（请保留）

1. **气质统一**：漆黑/冷灰/暗金/苍白/暗红；全片无金渐变标题、无橙日蓝月、无祥云/星空壁纸；关键帧 dark% 94–99.8%。
2. **诗是空间与物质**：飞光落杯、青天高上升/黄地厚下沉、巨字被烙/炭化/只剩四粒余烬、肥横瘦竖、空龛与两问——每一幕都有独立的构图动作。
3. **第三幕是峰值**：月亮/暗日/蜡像/巨字/池面同框，0.675–0.715 有干净可读窗，0.77 收得干净；自动指标与人工判断一致。
4. **结尾真正归黑**：终章背景实测 #000，文字极简，无灰雾。
5. **可操作性与无障碍**：Tab/Enter/Space/方向键/Home/End/P/G/M/Esc 完整；焦点可见、模态 inert、焦点归还、skip-link、sr-only 全诗、aria-live；reduced-motion 降幅。
6. **工程**：单文件 3.7MB 离线可跑、file:// 双击可用、无外部请求、无 console error。

---

## 6. 性能（仅相对参考；SwiftShader 软件光栅）

**环境限制**：无真实 GPU；Chrome 以 `--use-angle=swiftshader` 运行；页面检测软件渲染后主动降频（空闲 >0.6s 每 420ms 一帧），故**帧率不代表真机**。交付窗口内 Chrome 与多个原型/构建任务共享，测量噪声大；性能数据仅作相对判断与预算参考。**保留：`perf.mjs` 已就绪并自测，但未在终版跑完整矩阵**；`qa/perf.md`/`qa/perf.json` 为早期 fixture 自测数据（不用于终版结论）。

**已测事实（终版关键帧 manifest，q=low，file://，SwiftShader）**：
- `still` 单帧截图：Act I/II 1.2–2.4s；Act III 2.5–7.4s（0.46 黑场首帧 16.5s、1.00 终章首帧 15.1s 为一次性编译/首帧）；390×844：0.2–21.7s（0.70 达 21.7s，受共享 CPU 竞争影响）；360×740：0.3–1.9s。`loadMs`（`?still=1`，含 SDF 构建/首帧）：桌面 6.3s、手机 25.6s（CPU 竞争）、360×740 4.9s；真机 GPU 应显著更快。
- 内嵌字体：SourceHanSerifSC-Heavy 2.5MB → base64 约 3.3MB，单文件 3.735MB；解析/解码成本高（离线/博物馆本地部署可接受；上线建议 woff2/子集化）。
- 画布预算：`q=low` 1440×900 → 内部 955×597（baseScale 0.72、像素预算 1.1M、DPR 封顶 1.0）；`q=med` → 1296×810（DPR 1.25）；`q=high` → 1440×900（DPR 1.5、上限 2.6M）。即 low 画布像素约为视口 44%、med 81%、high 100%（DPR1）；DPR2 时 high 上限 2.6M、med 1.9M、low 仍 1.1M（DPR1.0 封顶）。软渲染下像素数直接决定成本：high 的 Act III 单帧 30–60s，low 约 2–7s（同页复用）。
- 暂停：draw Δ=0（不渲染），rAF 循环仍空转（≈263–313/s 回调计数；建议可 `cancelAnimationFrame` 进一步降耗，非阻塞）。
- 内存/长任务：未在终版采集（`perf.mjs` 支持 rAF 间隔、掉帧、longtask、draw/frame、canvas 像素、主线程任务占比、JSHeap）；时间不足未跑。

**给 lead 的预算建议（基于画布像素 + 软渲染实测的相对关系）**：
1. **DPR 上限**：现有策略合理（high 1.5 / med 1.25 / low 1.0 + 总像素封顶）。真机 1440×900 DPR2 若走 high，实际渲染会被 2.6M 预算压到约 1.5×；对集显/手机中端压力大 → **移动端默认 med**（当前 `IS_MOBILE→med` 一致）；桌面高分屏保留 high + 自动降分辨率（`autoQuality` 真实设备启用）。
2. **Act III/IV**：最重；若真机掉帧，优先在这两幕把 `adaptiveScale` 降到 0.8–0.85（不影响 DOM 文字锐度），而不是降 CSS 字号。
3. **首屏**：字体 3.3MB 是最大单项；上线版建议 woff2/子集（保留 900 字重标题+巨字用字）；本离线交付可保留。
4. **暂停省电**：暂停时 `cancelAnimationFrame`（draw 已为 0，rAF 空转占比小）。
5. **softwareGL 降频**：终版已做；仅检测到 SwiftShader/llvmpipe 时生效，真实 GPU 不受影响，保留。

---

## 7. 可访问性（人工规则 + 自动检查）

- **语义/结构**：`lang=zh-Hans`、唯一 title、`meta viewport (width=device-width, initial-scale=1, viewport-fit=cover)`、`main` 地标、HUD `nav`、skip-link（Tab 第一项）→ 打开释文；视觉诗行所在 `section` 全部 `aria-hidden="true"`，由 `.sr-only #transcript` 提供**完整诗全文 + 操作说明**（含 h1 苦昼短），避免重复朗读/顺序错乱；释文 `role=dialog aria-modal=true aria-labelledby`；`aria-live`×2（toast + live-status）播报幕/暂停/释文/声音变化。`A11Y-02` landmarks: HEADER NAV#controls MAIN#stage HEADER SECTION FOOTER。
- **键盘**：Tab 顺序 skipLink → 声音 → 暂停 → 重历 → 释文 →（释文内合上按钮等，焦点陷阱在 panel 内循环）→ 关闭后回释文按钮；所有控件可见焦点（7/7）；Enter/Space 激活；P/R/G/M/Esc；方向键/PageUp/PageDown 滚动（暂停时锁）；Home/End 归 0/1。
- **状态同步**：`aria-pressed`（暂停/声音）、`aria-expanded`（释文）、`data-*`、`#btn-pause` 文案「暂停/继续」、`#btn-resume` 焦点在暂停时出现（`aria-hidden` + inert 正确切换）；打开释文时 HUD/stage/wick/endCard `inert`（不穿透），关闭恢复；焦点归还释文按钮。
- **对比度**：全片文字位于画布/渐变之上，无法用纯 CSS 对比度完全判定；采用「文字 bbox 区域截图 p20 亮度」估算（不计 text-shadow/发光，仅供预警）：
  - 纯色背景项：0 段（全部为画布上文字）；`A11Y-09` 无失败。
  - 画布上 44 段：**最低为 HUD 英文小标（`HEAVEN AND EARTH` / `FRYING A LIFE` / `FATE`，7.5px，估算 ≈2.69:1）**；其次 `SCROLL · MOVE · LISTEN` ≈3.37:1（7.5px）；终章英文 ≈4.91:1。中文主诗行/巨字/问句估算均 ≥4.5:1（目视确认清晰）。
  - 处理：lead 在 13:51 已提亮 HUD 英文小标（`.act-readout__en` 约 8px / #aaa398 / .92 op；终版未再自动复测）；这些英文小标为 `aria-hidden` 的装饰性幕标（中文幕标在旁），**不承载必要信息**。建议（非阻塞）：保持提亮后效果，或确认整块 act-readout aria-hidden（当前为 aria-hidden=true，OK）。
  - 终章页脚 7.5px 小字对比偏低（装饰/署名信息）；可接受，记录。
- **reduced-motion**：`matchMedia(reduce)` 生效；`html.motion-reduced`；环境动态幅度 0.38×、指针 0.4×、CSS 过渡减弱（1 条 media query）；1.4s 画面变化 0.69% vs 正常 2.40%（≈29%）→ 视觉变化显著降低；**但 rAF/场景绘制仍持续**（未冻结）。人工判断：无大幅位移/缩放/闪烁，方向正确；作为“reduce”满足，作为“freeze”不满足。**非阻塞（部分满足）**。
- **无 WebGL**：`webgl=fallback`、`data-webgl=fallback`、CSS 光影降级；巨字 DOM 回退（type-designer 原型 `?dom=1` 验证；lead 的 index fallback 仍显示文字与 UI，NW-04 各幕可见文本 15–23 段）；无 error；暂停可用；声景不受影响（audio 独立，引擎验证）。
- **屏幕阅读器**：未做真实 NVDA/VoiceOver 实测（环境限制）；结构/aria/live 按规范检查通过；`#transcript` 为 sr-only 全文（含 `h1`）。建议后续用 CDP `Accessibility.getFullAXTree` 或真机抽检（未测）。
- **已知非阻塞项**：A11Y-07（AT 可见标题只有 transcript 的 `h1`；幕标/诗行均 `aria-hidden`，无 h2 层级）——设计取舍，不影响 SR 获取全文；A11Y-10（英文小标对比/字号）；手机「吾不识」14–15px；触控宽 40px。

---

## 8. 离线 / file:// / 自包含（最终交付核心验收）

| 项 | 结果 | 证据 |
|---|---|---|
| 单文件自包含 | ✅ | 3,735,134 B；无 `src=`/`href=src`/`assets/`/外链；5 脚本 + 3.3MB base64 字体内嵌 |
| `file://` 双击（断网模拟） | ✅ | FILE-01..07 全过：0 error、0 failed、requests=2、external=0、WebGL2 ok、字体 loaded、10/10 诗句 |
| `http://127.0.0.1:4173` | ✅ | 13:25 首轮与 `13:41` 全量（http 与 file:// 同文件）；静态服务 `--no-store`、favicon 204 |
| 离线无外部请求 | ✅ | 全量 `NET-01` external=0；`Network` 记录仅 file:// 或 127.0.0.1；favicon 为 data: |
| 字体 | ✅ | 内嵌 `KZSerifHeavy`（weight 900）`loaded`；正文用系统宋体栈（跨机器外观可能略异，但标题/巨字/终章稳定） |
| 终章纯黑 | ✅ | §4.5：终版 `p=0.97/0.985/1.00` 背景 (0,0,0) |
| 首屏 | ⚠️ | file:// q=low：DCL 638ms / load 703ms；`ready` 需等字体+SDF+幕布（SwiftShader 下 5–25s；真机未测） |

---

## 9. 问题清单（终版状态）

### 9.1 已修复并复验（保留记录）

| 编号 | 严重度 | 问题 | 状态 | 证据 |
|---|---|---|---|---|
| F-01 | Major | 继续后滚动不解锁（PAUSE-07） | ✅ 已修复并复验 | 终版：wheel(700) → p .14→.1772、scrollY 1260→1960 |
| F-02 | Major | 暂停后 Enter/Space 无法恢复；焦点留在 inert 按钮（KEY-03） | ✅ 已修复并复验 | 终版：Enter 暂停 → 焦点 `#btn-resume` → Enter 恢复 → 焦点回 `#btn-pause` |
| F-03 | Major | 方向键不滚动（KEY-04） | ✅ 已修复并复验 | ArrowDown scrollY 0→40 |
| F-04 | Major | End/Home 异常（KEY-05） | ✅ 已修复并复验 | End→9000/9000，Home→0 |
| F-05 | Minor | 终章/0.97 非严格 #000（13:41：边缘 #020202、卡片区 p50≈5、0.97 中心 mean≈5） | ✅ 13:55 修复并取样 | §4.5：背景全 0 |
| F-06 | Minor | 释文打开后焦点未进入面板（13:41 focus=BODY） | ✅ 已修复并复验 | 终版：containsFocus=true、active=`#btn-close-glossary`；打开 visibility 立即翻转 |
| F-07 | Minor | HUD 英文小标 7.5px、估算对比 ≈2.69:1 | ✅ lead 13:51 提亮（终版未自动复测） | 建议 art-director 目视确认 |
| F-08 | Minor | 旧版 Act I/II 金渐变/橙日蓝月/巨字金色浮雕 | ✅ 经 art-director 审片与多轮重构后已消除 | 终版关键帧 §5.2–5.4 |
| F-09 | Minor | HUD 文案/英文小标、终章纯黑、glossary 过渡等收尾 | ✅ 13:51/13:55/14:00 已处理 | §4.4/§4.5 |

### 9.2 终版仍存在的非阻塞小项（不阻塞交付；供 lead/art-director 判断是否收尾）

| 编号 | 严重度 | 位置 | 观察 | 建议 |
|---|---|---|---|---|
| N-01 | Minor（P2） | Act III 0.77 | 四粒余烬呈规则 2×2 小水滴排列 | 1–2 粒更暗/更小/高低错开（art-director 已认可为 P2） |
| N-02 | Minor | 手机 390×844 / 360×740 | 「吾不识」约 14–15px（建议手机 ≥18px）；触控按钮 40×44（建议 ≥44） | 若还有时间可加 1–2px/按钮宽；不影响当前可读/可点 |
| N-03 | Minor | Act II 0.34–0.42 | 「青天高」的「高」顶部出画 15–20%；「黄地厚」偏暗（淡出中） | 属构图主动作，保留；提示审片知悉 |
| N-04 | Minor | Act I 0.24 | 杯内暗金反光偏亮橙、面积偏满 | 可略收 10–15% 饱和/亮度（美术取舍） |
| N-05 | Minor | Act IV 0.86 | 油润暗金块的孔洞略规则（像布丁/陨石） | 美术取舍；art-director 已审 |
| N-06 | Minor | 终章 | 卡片较小、留白极大；页脚 7.5px 小字偏暗 | 设计取舍；可保留 |
| N-07 | Minor | reduced-motion / 暂停 | reduced 为 0.38× 幅度但 rAF/绘制持续；暂停时 rAF 空转（draw=0） | 可接受；如追求极致，暂停/reduced 时 `cancelAnimationFrame` 或降频 |
| N-08 | Minor | 可访问性 | AT 可见标题仅 h1（无 h2 层级）；手机首屏 3.3MB 内嵌字体 | 设计/部署取舍；上线版可 woff2/子集化 |
| N-09 | Info | Act III 炭化阶段 | 0.73–0.76 炭色字与黑底对比低（仍可辨） | 叙事必经，不建议改 |
| N-10 | Info | 序章 | 英文副标较长（`AN INTERACTIVE POEM IN FOUR MOVEMENTS`） | art-director P1-4 曾建议只留 `BITTER DAYLIGHT`；可保留 |
| N-11 | Info | HUD 英文小标/终章页脚 | 7.5–8px 装饰性小字；对比低于正文 | 已提亮；不承载信息（中文/aria 完整） |
| N-12 | Info | 右侧日 0.66–0.71 | 表面暗红纹理略规则（大理石/瘤状感） | shader 美术微调（P2） |

### 9.3 未测 / 受限（必须在交付说明中保留）

1. **真实 GPU**：所有帧率/首屏时间来自 SwiftShader；真实笔记本/手机/博物馆一体机的 60fps 目标**未验证**。页面自带 `autoQuality` 与 DPR 上限，但需 lead 实机确认；`perf.mjs` 未在终版跑完整矩阵。
2. **真实手机触屏/浏览器**：仅 Chrome headless 模拟 390×844 / 360×800 / 360×740；未测 iOS Safari、微信内置浏览器、真实刘海/安全区、软键盘、音频手势策略差异；**index 手机端真实点击开启声音未单独复测**（桌面已验证 + 手机音频原型已验证）；手机音频手势策略未测。
3. **屏幕阅读器实测**：未跑 NVDA/VoiceOver；sr-only 全文/aria 按规范检查。
4. **声音听感/频谱/长时间稳定性**：由 sound-designer 的离线渲染与报告覆盖（`prototype/audio/verify/report.json`、`analysis.md`，issues=0；`docs/sound.md §7.7`）；QA 直接验证 index 中默认静音→开→关、AudioContext running/suspended、0 error（SOUND-01..04）。**引擎层证据（同一 `src/audio.js`，与 index 内嵌版逐字节一致 sha256 `ac596832f2726b4e`；由 sound-designer 提供、QA 未在集成页独立重驱）**：隐藏→suspend/恢复（`lifecycle`: hidden settled ctx=suspended/master=0.0000 → visible settled running/master=0.4500；由 `src/audio.js` 自身绑定 visibilitychange/pagehide/pageshow）；重历重置（`reset from p=0.90 (+1.4s)` → p=0、scene=prologue、running、master 0.45；`resetCheck.newVoicesDuringRewind=0`，voicesCreated 319→319）；各幕交叉淡化（20s 扫掠 0 削波、无 >0.1 步进；相邻 0.5s RMS 最大跳变 5.51 dB 仅开场淡入；两处突跳最大步进 0.0455/0.0297）；`cue` 防抖（sear/ash/ember true、紧接重复 sear false、未知 false；`analysis.md §7` 电平 sear −14.7 / ash −16.8/−19.1 / ember −19.6/−19.3 dBFS）。**`cue()` 按 art-director 意见为可选加分项，index 不接线（当前 III 由随机炉火/热裂承担，无需改动/重建）**。集成页“隐藏/重历时的音频行为”以引擎层证据 + lead 只读复核为准，QA 未在 index 上独立重测。
5. **高画质视觉**：终版关键帧为 `q=low`；`q=high` 的 Act III/IV 材质细节以 lead/art-director 的 `preview/` 为准；QA 未做逐帧 high 审片。
6. **1920×1080 / DPR2**：`tools/scenarios/index.json` 含 w/d2/m2，但终版关键帧未跑（时间不足）；**宽屏与 DPR2 的终版视觉未逐帧审**（CSS 用 clamp/vh，1440 与 390 已验证，风险低）。
7. **live 终章计时**：`0.955+1.2s` 出卡由 lead 自测 + 13:41 滚轮走到底（SCROLL 到 act 5）覆盖；未用计时器精确复测 1.2s。
8. **快速滚动/连点/长时运行内存**：未做专门压力测试；未测 4 分钟完整 live 播放（含音频）的长时间稳定性/内存曲线。
9. **`file://` 浏览器差异**：Chrome 验证通过；Firefox/Safari 未测（其 file:// 字体/音频策略可能不同；可用静态服务器）。
10. **网络/上线**：完全离线；未测 CDN/子集字体/首屏缓存策略（当前单文件无需）。
11. **审片覆盖**：终版 33 帧中 QA 逐张目视了 13 张（见 §5 前言），其余以 13:27–13:37 低清帧 + 亮度统计 + art-director 逐帧终审交叉确认；终版 0.08/0.46/0.49/0.61/0.67/0.80 等过渡帧未逐张目视（art-director 已审）。
12. **`prototype/type/index.html` 与 `prototype/shader/act*.html`**：QA 未完成全量独立截图（时间优先给了最终 index）；type-designer 已自测 53 帧+交互、shader-artist 已用 `tools/shot.mjs` 做浏览器冒烟（`prototype/shader/shots/browser/`，0 error）；场景清单已备好（`tools/scenarios/type-index.json`、`shader-protos.json`）。

---

## 10. 原型冒烟与反馈（队友资产）

| 原型 | 结果 | 证据/反馈 |
|---|---|---|
| `prototype/audio/index.html`（74.3KB 引擎 + 测试页） | ✅ 冒烟通过（独立于 sound-designer 自测） | 桌面 1440×900 + 手机 390×844：加载 0 error；默认 `enabled:false, contextState:'none'`、`__qa.audio.contexts=0`；真实点击 `#sound-toggle` → `enabled:true, audible:true, contextState:'running'`、contexts=1、states=`['running','resume()']`；手机同样 running。截图 `qa/shots/proto/audio/audio-d-load.png`、`audio-d-sound-on.png`、`audio-m-sound-on.png`；日志 `qa/logs/audio-smoke.log`。sound-designer 自测（`prototype/audio/verify/report.json` + `analysis.md`，issues=0，15 次离线渲染、14 段 WAV、123.6s）覆盖开/关/暂停/隐藏→suspend/恢复/重历（newVoicesDuringRewind=0）/连点/销毁重建/无 AudioContext 降级/各幕交叉淡化/cue 防抖；**与 index 内嵌版逐字节一致（sha256 `ac596832f2726b4e`），lead 只读复核接线**；QA 未在集成页独立重驱这些项（`cue()` 为可选加分项，index 不接线）。 |
| `prototype/type/charred.html` v1 | ✅ 冒烟（14 张） | 首次发现：0.762–0.770 四粒灬余烬偏大偏亮橙、像发光果冻；0.695 有深色横带；炭化纹理略像大理石 → 已反馈，type-designer 出 v2 修正。 |
| `prototype/type/charred.html` v2（最终） | ✅ 通过（art-director 审片通过） | 16 张（`qa/shots/proto/type/charred/charred-{d,m,w}-p*.png`）：WebGL2 SDF、`buildMs` 0.7–4.4s、`dotsFound=4`、0 error；0.675 三字全亮、0.695 可读窗干净、0.725–0.74 炭化、0.762 字熄仅小点、0.77 四粒小余烬（~12px、暗红芯+暗金边）→ 符合 P0-1 验收。残留 P2：四粒略规则。 |
| `prototype/shader/act3.html`、`act4.html` | ⚠️ 部分（shader-artist 用 shot.mjs 完成浏览器冒烟，QA 未全量） | 参数 `p/still/ui/q/dpr/mx/my/guides/debug`、`window.__ready`、`window.__proto.getState` 已核对；shader-artist 用 `tools/shot.mjs` 单张模式冒烟 0 error，图在 `prototype/shader/shots/browser/`（act3/act4 桌面+手机+视差+guides/UI）；期间发现并修复内联 `#version` 换行 bug。QA 侧 `tools/scenarios/shader-protos.json` 已按最新推荐 p 值更新并修掉 eval 对缺失 renderer 的假设（`c.renderer ? String(...).slice(0,90) : ''`）；因最终交付窗口优先 index，未全量批跑。 |
| `prototype/type/index.html`（全片排版原型） | ⚠️ QA 未批量截（type-designer 自测 25+12+2+13+8 张，`prototype/type/shots/`） | 该原型暴露 `window.__type` + `__kuzhou`、`?dom=1` 回退、`p/still`；type-designer 已自测交互（暂停焦点 `#btn-resume`、释文焦点、终章 replay、360×800 无裁切）。**QA 未独立复跑其 53 帧清单**；`tools/scenarios/type-index.json` 已备好，可 `node tools/keyframes.mjs --scenario tools/scenarios/type-index.json` 复现。 |
| `tools/fixtures/fixture.html` | ✅ 工具自测 10 张 + 全量 audit 自测 | 验证了 shot/keyframes/audit 管道、暂停/键盘/释文/声音/降级/移动端；最终 index 的契约与 fixture 一致（`__kuzhou`、data-*、`#btn-*`、`#glossary`、`?p=&still=1`、`?q=`）。 |

---

## 11. Lead 定向复验记录（自测，QA 未独立复测；来源：lead 消息）

- **暂停/键盘**（最终 82CC 构建，`file://`，干净页 p=.14）：点击 `#btn-pause` → paused=true、active=btn-resume、scrollY=1260；Space → paused=false、active=btn-pause、html 无 is-frozen；再 Space → paused=true、active=btn-resume；`p` → paused=false；再暂停 + Esc → paused=false；ArrowDown scrollY 1260→1300、p→0.1438；End → p=1、scrollY=9000；Home → p=0、scrollY=0；恢复后 wheel 700 → scrollY 1260→1960、p→0.212。
- **暂停层**：`.pause-veil` 显示时 visibility 立即翻转为 visible（隐藏延迟 0.65s），下一帧即可聚焦「轻触继续」；恢复时焦点回暂停按钮。
- **无 WebGL**：`?q=low` + fallback 点击 `#btn-pause` → paused=true、aria-pressed=true、active=btn-resume；画面/文案可读（QA 终版复验 NW-06 paused=true）。
- **释文**：打开 → active=btn-close-glossary、glossaryOpen=true、aria-hidden=false；Esc 900ms 后关闭、焦点回 btn-glossary；再点开 → 900ms 后 visible≈0.98；打开时 HUD inert，同坐标点击命中遮罩并关闭。
- **终章**：p=.97 / .985 四角、上中、左右中、下中、下角均 (0,0,0)；非文字暗像素 99.97% / 99.59%；live 在 0.955 后约 1.2s 淡入终章卡。
- **离线**：`file:///D:/dhs/index.html?q=low`，requests=2、external=0、failed=0、console/pageerror=0、WebGL2 ok、fonts loaded。
- **来源卫生**：无 `?guides`/debug 标签/参考线/原型链接/`v=` 临时参数。
- **声景接线**：默认静音（AudioContext=0）；点击开→running；再点关→suspended；暂停/隐藏自动 suspend；无 console error；引擎验证 issues=0（`docs/sound.md §7.7`、`prototype/audio/verify/report.json`、`analysis.md`；index 内嵌 audio.js 与 src 逐字节一致 sha256 `ac596832f2726b4e`）。**`cue()` 为可选加分项，index 不接线**（第三幕由随机炉火/热裂承担；无需改动/重建）。

---

## 12. 复现命令

```powershell
$node = 'C:\Users\yhn\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
# 共享 Chrome + 静态服务见 qa/README.md §1（Chrome 由 lead full-access 启动；本轮 9222 由 lead job 持有）
# 终版关键帧（低画质快速，33 帧，qa/shots/final/）
& $node tools/keyframes.mjs --scenario tools/scenarios/index-final-smoke.json --q low
# 完整清单（d 39+、m 31+、宽屏/DPR2 等；较慢）
& $node tools/keyframes.mjs --scenario tools/scenarios/index.json --q low --outdir qa/shots/index-low
# 终版定向复验（pause/keyboard/glossary/replay；对应 audit-final4）
& $node tools/audit.mjs --url "file:///D:/dhs/index.html?q=low" --file-url "file:///D:/dhs/index.html?q=low" --only pause,keyboard,glossary,replay --shots qa/shots/final/audit4 --out qa/audit-final4
# 全量审计（≈9 分钟；无人占用 Chrome 时跑；勿在共享 Chrome 上清理他人标签）
& $node tools/audit.mjs --url "file:///D:/dhs/index.html?q=low" --file-url "file:///D:/dhs/index.html?q=low" --shots qa/shots/final/audit --out qa/audit-final
# 终章像素
& $node tools/pixelcheck.mjs qa/shots/final/index-d-p0.97.png qa/shots/final/index-d-p0.985.png qa/shots/final/index-d-p1.00.png
# 单张/手机/360
& $node tools/shot.mjs --url "file:///D:/dhs/index.html?p=0.70&still=1&q=low" --out qa/shots/tmp/x.png
& $node tools/shot.mjs --url "file:///D:/dhs/index.html?p=0.70&still=1&q=low" --viewport 390x844 --mobile --out qa/shots/tmp/m.png
```

> 注：`--only replay` 现在不会因缺 `d-p0.00.png` 中断（缺少时 REPLAY-03 SKIP；完整 replay 比较请跑 `--only load,replay` 或全量）。

---

## 13. 附：关键帧亮度/像素统计（终版 13:55，q=low，`qa/logs/keyframes-20261226-135922.json`）

### 桌面 1440×900（18 帧，q=low，file://，q=low，viaHook=true，loadMs=6257，consoleErrors=0，pageErrors=0，requests=2，external=0）

| p | mean | p95 | p99 | dark% (<32) | bright% (≥200) | shot ms | 文件 |
|---|---|---|---|---|---|---|---|
| 0 | 4.79 | 10 | 31 | 99 | 0.59 | 1615 | qa/shots/final/index-d-p0.00.png |
| 0.03 | 4.88 | 10 | 30 | 99 | 0.57 | 1354 | qa/shots/final/index-d-p0.03.png |
| 0.14 | 3.99 | 10 | 18 | 99.5 | 0.01 | 1870 | qa/shots/final/index-d-p0.14.png |
| 0.2 | 4.72 | 12 | 30 | 99.1 | 0.15 | 1239 | qa/shots/final/index-d-p0.20.png |
| 0.42 | 5.1 | 12 | 60 | 98.5 | 0.03 | 1768 | qa/shots/final/index-d-p0.42.png |
| 0.46 | 1.55 | 6 | 14 | 99.8 | 0.01 | 16476 | qa/shots/final/index-d-p0.46.png |
| 0.54 | 7.83 | 13 | 145 | 96.5 | 0.01 | 3776 | qa/shots/final/index-d-p0.54.png |
| 0.61 | 10.37 | 27 | 178 | 95.2 | 0.42 | 2520 | qa/shots/final/index-d-p0.61.png |
| 0.65 | 13.09 | 48 | 209 | 94.4 | 1.62 | 1733 | qa/shots/final/index-d-p0.65.png |
| 0.7 | 13.01 | 47 | 209 | 94.3 | 1.97 | 2420 | qa/shots/final/index-d-p0.70.png |
| 0.74 | 9.2 | 28 | 149 | 96.6 | 0.74 | 1257 | qa/shots/final/index-d-p0.74.png |
| 0.77 | 5.7 | 14 | 28 | 99.2 | 0.01 | 1859 | qa/shots/final/index-d-p0.77.png |
| 0.86 | 8.26 | 39 | 153 | 94.3 | 0.06 | 1726 | qa/shots/final/index-d-p0.86.png |
| 0.9 | 4.43 | 12 | 26 | 99.3 | 0.03 | 1086 | qa/shots/final/index-d-p0.90.png |
| 0.92 | 4.56 | 12 | 27 | 99.2 | 0.05 | 1106 | qa/shots/final/index-d-p0.92.png |
| 0.97 | 0.03 | 0 | 0 | 100 | 0 | 345 | qa/shots/final/index-d-p0.97.png |
| 0.985 | 0.54 | 0 | 0 | 99.7 | 0.13 | 598 | qa/shots/final/index-d-p0.985.png |
| 1 | 0.54 | 0 | 0 | 99.7 | 0.13 | 15112 | qa/shots/final/index-d-p1.00.png |

### 手机 390×844（9 帧，q=low，file://，q=low，viaHook=true，loadMs=25631，consoleErrors=0，pageErrors=0，requests=2，external=0）

| p | mean | p95 | p99 | dark% (<32) | bright% (≥200) | shot ms | 文件 |
|---|---|---|---|---|---|---|---|
| 0 | 6.55 | 12 | 134 | 98 | 0.8 | 8904 | qa/shots/final/index-m-p0.00.png |
| 0.14 | 5.66 | 15 | 40 | 98.7 | 0.03 | 3506 | qa/shots/final/index-m-p0.14.png |
| 0.42 | 7.52 | 17 | 107 | 96.6 | 0.07 | 561 | qa/shots/final/index-m-p0.42.png |
| 0.54 | 17.37 | 122 | 158 | 89.5 | 0.1 | 8680 | qa/shots/final/index-m-p0.54.png |
| 0.7 | 18.13 | 87 | 208 | 89.1 | 1.48 | 21650 | qa/shots/final/index-m-p0.70.png |
| 0.77 | 9.32 | 25 | 57 | 97.5 | 0.01 | 7403 | qa/shots/final/index-m-p0.77.png |
| 0.9 | 5.65 | 15 | 46 | 98.5 | 0.01 | 879 | qa/shots/final/index-m-p0.90.png |
| 0.985 | 1.25 | 0 | 25 | 99 | 0.24 | 329 | qa/shots/final/index-m-p0.985.png |
| 1 | 1.24 | 0 | 25 | 99 | 0.24 | 203 | qa/shots/final/index-m-p1.00.png |

### 手机 360×740（6 帧，q=low，file://，q=low，viaHook=true，loadMs=4901，consoleErrors=0，pageErrors=0，requests=2，external=0）

| p | mean | p95 | p99 | dark% (<32) | bright% (≥200) | shot ms | 文件 |
|---|---|---|---|---|---|---|---|
| 0 | 7.07 | 13 | 145 | 97.8 | 0.77 | 302 | qa/shots/final/index-m360x740-p0.00.png |
| 0.7 | 18.19 | 85 | 208 | 89.2 | 1.5 | 1865 | qa/shots/final/index-m360x740-p0.70.png |
| 0.77 | 9.51 | 25 | 55 | 97.6 | 0.02 | 376 | qa/shots/final/index-m360x740-p0.77.png |
| 0.9 | 6.05 | 16 | 46 | 98.3 | 0.02 | 509 | qa/shots/final/index-m360x740-p0.90.png |
| 0.985 | 1.3 | 0 | 20 | 99.1 | 0.24 | 309 | qa/shots/final/index-m360x740-p0.985.png |
| 1 | 1.29 | 0 | 20 | 99.1 | 0.24 | 331 | qa/shots/final/index-m360x740-p1.00.png |

> 0.46 为短黑转场；0.97 为纯黑 + HUD；0.985/1.00 为终章卡；1.00 的 shotMs 偏高为一次性终章首帧/编译。


> 说明：`mean` 为全帧 0–255 平均亮度；`p95` 为 95 分位；`dark%` 为亮度 <32 的像素占比。低画质帧（内部 955×597）在 1440×900 上按比例放大；`still=1` 下文字/构图与高画质一致。0.46 为短黑转场；0.97 为纯黑 + HUD；0.985/1.00 为终章卡。各组均 0 console error / 0 pageerror / requests=2 / external=0（`qa/logs/keyframes-20261226-135922.json`）。

---

*报告完 · qa-engineer · 2026-12-26 14:1x CST · 本报告覆盖并保留 lead 初版报告的事实与红线结论（无 Blocker；GLOSS-02 为软渲染过渡计时）；如与 lead/art-director 后续判断不一致，以 art-director 艺术判断与 lead 交付决策为准，QA 数据与证据保留可复核。*

---

## 14. 附录 · 播放按钮增量验证（Lead，2026-12-26 14:35–14:42）

> 性质：**Lead 定向自测**，非 QA 自动审计；本附录不改变 §0–§13 对 82CC 基版的结论。证据图在 `qa/shots/final/play/` 与 `preview/15-play.png`、`preview/16-play-mobile.png`。测试环境：Chrome 159 headless + SwiftShader（file://、`?q=low`）。

### 14.1 交付与改动

- 当前交付：`D:\dhs\index.html` = **3,743,404 bytes**，SHA-256 `C2DA1A66ECB498617A1D6D62370F300C130EE4F31CCD135B03364C57774C975F`，构建 2026-12-26 14:35:26；相对 82CC 基版：`src/shell.html`（HUD 第 5 键「播放/停止」、id `btn-autoplay`、提示块、释文/替代文本）、`src/styles.css`（第五键、播放提示块、终章隐藏播放键、高亮下划线脉冲）、`src/app.js`（播放时间表/控制/接管/暂停/重历联动）；`README.md`、`preview/` 与 QA 报告本附录同步；Act I–IV 画面/音频未改。
- 逻辑：新增 `AUTO_PROGRAM`（4 s 标题停驻 + 序 9 s + I 36 s + II 46 s + III 70 s + IV 46 s + 尾声 14 s = **225 s ≈ 3 分 45 秒**）；按钮/`A` 按下 → 淡出重置到 p=0（复用 replay 的 0.36 s 重历）→ 4 s 后逐帧推进；同时按钮变「停止」，底部提示切到「播放中 · 滚动可接管 / PLAYING · SCROLL TO TAKE OVER」；到终章自动停表并回「播放」；无循环、无默认自动播放、无自动开声。  
- 接管/停驻：滚轮、触控滑动、方向键/PageUp/PageDown、Home/End、点画面（非控件区域）→ `stopAuto('manual')` 并交还滚动；`暂停`/释文 → 播放时钟随 `isFrozen()` 停驻，继续/合上后接着播；`R`/重历/终章「再斟一杯」→ 回序章且**停止**播放（当前实现）；播放到终章 → 自动停止并显示终章卡；再次播放须在终章「再斟一杯」后按「播放」。`?p=` 深链与 `?still=1` 不自动播放。  
- 无障碍：`#btn-autoplay` 为 `aria-pressed` 按钮，`aria-keyshortcuts="A"`，标签在「从开头播放全片 / 停止播放」间切换；开/停/接管通过 `#live-status` 播报与 toast 提示。

### 14.2 定向实测（当前 `C2DA1A66` 构建，file:// q=low）

| 场景 | 结果 |
|---|---|
| 默认载入（干净 URL） | `autoPlaying=false`，按钮文案「播放」、aria-pressed=false；提示为「慢慢向下/上滑 · 为光斟酒」；`prefers-reduced-motion` 下同样为手动状态（无自动启动） |
| p=0.42 点「播放」 | 立刻回到 **p=0**（0.36 s 重历淡出），按钮变「停止」、aria-pressed=true；8.44 s 后 p=0.0291、11.44 s 后 p=0.0491（对应 4 s 停驻 + 9 s 序段），证明从**开头**开始播且时间表正确 |
| 播放中再点「停止」 | `autoPlaying=false`、按钮「播放」；1.5 s 后 p 保持 0.0507 不动 |
| 播放中按 `P` 暂停 / 再按 `P` 继续 | `paused=true`、p 保持 0.0135、`autoElapsed=6.13` 停驻；继续后 p=0.0275、auto 仍 true，从原处续播 |
| 播放中按 `R` | p=0、`autoPlaying=false`、按钮「播放」；播放停止，回到手动序章（不再自动续播） |
| 播放中滚轮 600 | 播放即停、按钮「播放」，p=0.0572、scrollY=600，滚动由用户接管 |
| 播放中点画面 | 播放即停、按钮「播放」（p≈0.0121），进入手动 |
| 播放中按 `ArrowDown` / `Home` | 播放即停；ArrowDown 滚至 scrollY=138（p=0.0153），Home 回 p=0 / scrollY=0（手动） |
| 手机 360×740 播放入口 | 五键同排：sound x147 w44 / pause x191 w40 / play x231 w40 / …；`scrollWidth=360` 无横溢；点播放后 label「停止」；390×844 同（控制 x173..381） |
| 播放中提示 | 桌面 1440 / 手机 390 实拍：HUD 变「停止」、提示呈「播放中 · 滚动可接管 / PLAYING · SCROLL TO TAKE OVER」（`preview/15-play.png`、`preview/16-play-mobile.png`、`qa/shots/final/play/`） |
| 全流程生命周期（加速测试构建） | 在临时副本 `_scratch/fastbuild` 将同一 `AUTO_PROGRAM` 等比例缩为 11.45 s（hold 0.4 + .45+1.8+2.3+3.5+2.3+.7），**未改其他代码**，`file://` 实测：载入 auto=false；点「播放」→ 自动走完全程；p=1 时 `autoPlaying=false / autoEnded=true / 按钮=播放`；终章卡出现，`#end-replay` 可点；点击后 p=0、`autoPlaying=false`、按钮「播放」（不再自动续播）。终章前实拍为纯黑 + HUD（`qa/shots/final/play/play-end-black.png`）。 |
| 播放全片真实 225 s | **未在 SwiftShader 下按墙钟等完**（第三幕软渲染过慢；自动时钟以 `rawDt` 实时推进、但受帧率影响会慢于真实时间）。已实测真实时间表前半程映射与上半段推进；终章/重历由加速构建端到端验证。**建议在真实 GPU 设备上完整看一遍 3 分 45 秒，确认节奏与观感。** |

### 14.3 已知边界与未重跑项

1. **QA 全量未在 `C2DA1A66` 上重跑**：原 94 PASS / 4 WARN / 0 FAIL 与关键帧仍针对 82CC 基版（无播放键）；新增第五键后，旧关键帧 HUD 为 4 键（历史证据保留），当前成片预览已刷新为 16 张（含播放态 2 张）。加入播放键未修改滚动、暂停、键盘、释文、声音、Act 画面的代码路径，但“第五键”带来的顶部布局/焦点顺序变化未由 QA 机器复测；已实测 390/360 宽度与五键命中，桌面五键正常。  
2. **播放时长**：3 分 45 秒是真实时间表；低帧率（尤其 SwiftShader 下第三幕）会使自动时钟落后于墙钟（每帧最多补 0.25 s），真实 GPU 上按 60 fps 应接近标称。  
3. **无循环**：到终章即停；如需展厅循环，需人工在终章点「再斟一杯」后再点「播放」（或后续再加 `?loop`，本次未做）。  
4. **不自动开声**：播放仅驱动画面；声景仍需 `声音`/`M` 手动开启（浏览器手势策略与设计选择）。  
5. **按钮可访问性**：`aria-pressed`、`A` 快捷键、实时播报已接；旧报告 A11Y-07（仅 H1）等既有 WARN 不因本增量改变。  
6. **重历语义变化**：`R`/重历/终章「再斟一杯」现在一律回到手动序章（停止播放）；只有「播放」按钮会从开头起播。此为本增量的有意设计，QA 基版报告中的 REPLAY 行为（当时无播放）仍成立。

### 14.4 复现

```powershell
# 手动：file:///D:/dhs/index.html?q=low；滚动到任意处，点右上「播放」（或 A）；再点「停止」；试 P/R/滚轮/方向键/点画面
# 自动证据：Lead 使用的临时场景（已清理）可在 qa/shots/final/play/ 与 preview/15-play.png、16-play-mobile.png 查看
# 基版 QA：node tools/audit.mjs（82CC 基版 94/4/0/2；当前版未重跑全量）
```

*附录完 · Lead · 2026-12-26 14:42 CST*

---

## 15. 附录 · 播放 v2：从当前位置 + 可调速度（Lead，2026-12-26 15:03–15:10；取代 §14）

> 性质：**Lead 定向自测**，非 QA 自动审计；§0–§13 对 82CC 基版的结论不变。当前交付：`D:\dhs\index.html` = **3,747,127 bytes**，SHA-256 `8C46408AA9F3F340BC3B2BF658F91684F92D01EBDF5D2438F8C8C1554A1A5AF2`，2026-12-26 15:03:33。证据图：`preview/15-play.png`、`preview/16-play-mobile.png`、`qa/shots/final/play/`。测试环境：Chrome 159 headless + SwiftShader（file://、`?q=low`）。

### 15.1 行为（v2）

- **播放 / 停止**（`#btn-autoplay`，`A`）：`播放` = **从当前 p 继续**，不重置、不回开头、无开头停驻；`startPlayback()` 用 `autoClockForP(currentP)` 把当前进度映射到基础时间表（序 9 / I 36 / II 46 / III 70 / IV 46 / 尾声 14 = **221 s**），从该点走完余下流程，到终章自动停止。若处于暂停（`paused`）状态，按 `播放` 会解除暂停并从暂停处继续。
- **速度**（`#btn-speed`，点击循环；`[` 减速 / `]` 加速）：`0.5× / 0.75× / 1× / 1.25× / 1.5× / 2×`；只乘在播放时钟的推进上（`autoClock += autoDt * playbackSpeed`），不改变 p 映射/画面时间轴；随时切换不跳 p。1× 全程约 3:41；0.5× ≈ 7:22；2× ≈ 1:50。`aria-label`、`title`、`#speedLabel`、`html[data-speed]`、`is-fast/is-slow` 同步；≤860px 时按钮只显示倍率（`1×`），桌面显示 `速度 1×`。
- **接管/停驻/重历**：滚轮、触控滑动、方向键 / PageUp / PageDown、Home/End、点画面 → 立即 `stopAuto('manual')` 并交还滚动；`暂停`/释文 → 播放时钟随 `isFrozen()` 停驻，继续/合上后从原处续播；`R`/重历/终章「再斟一杯」→ 回到 p=0 并**停止**播放（按钮回「播放」）；到终章自动停止并显示终章卡；无循环、无默认自动播放、无自动开声。
- **界面**：HUD 现为六键：声音 / 暂停 / 播放（停止）/ 速度（`速度 1×`）/ 重历 / 释文；`< 860px` 隐藏「速度」前缀，仅显示 `1×`；终章只保留声音/释文（其余四键隐藏）；播放提示仍为「播放中 · 滚动可接管 / PLAYING · SCROLL TO TAKE OVER」；按下播放的 toast 会给出「从当前位置播放 · 倍率 · 预计剩余时间」。

### 15.2 实测（当前 `8C46408A` 构建）

| 场景 | 结果 |
|---|---|
| 干净页 `?p=0.42`（`?q=low`） | 载入 `p=0.42`、`autoPlaying=false`、按钮「播放」、`playbackSpeed=1`、按钮显示 `1×`、aria「播放速度：1 倍（点击切换）」 |
| 在 p=0.42 点「播放」 | **不重置**：p 从 0.42 继续（0.9 s 后 0.4226；`autoElapsed=80.78`，对应 II 幕内时间，而非 0）；按钮变「停止」、aria 变「停止播放」；scrollY≈3810；继续推进到 0.4375（`autoElapsed=83.96`） |
| 停止后再点「播放」 | 停在 0.4384 后再播：从 0.4384 继续（0.4417、`autoElapsed=84.97`），随后 0.4513 / 87.00；**未回到开头** |
| 从 p=0.14 起播 | `autoElapsed` 25.02（I 幕内映射）；继续推进 0.1477→0.1563 / 25.02→26.55 |
| 速度循环 | 从 1× 连点三次：`1×→1.25×→1.5×→2×`；标签 `2×`、aria「播放速度：2 倍（点击切换）」、class `ctrl ctrl--speed is-fast`；`[` → 1.5×；`]` 可回升 |
| 速率（Act I，2 s 窗） | 1×：`autoElapsed` 25.02→26.55（Δ1.53 s）；2×：29.94→33.67（Δ3.73 s）≈ 2.4×（软渲染帧抖动；逻辑为严格 ×2）；p 对应 0.1477→0.1563 vs 0.1741→0.1954 |
| 暂停、停止与「播放」 | 播放中 `P`：`autoElapsed` 停驻（6.13 s 保持）；继续后从原处续播。停止（auto=false）后 `P` 暂停，再点「播放」：`paused=false / autoPlaying=true / 按钮=停止`，p 从 0.4596→0.4633、`autoElapsed` 89.86 —— **解除暂停并从当前位置继续** |
| 重历 | `R` / 重历 / 终章「再斟一杯」→ p=0、`autoPlaying=false`、按钮「播放」（手动序章）；见 §15.3 快速构建的终章复验 |
| 六键布局 | 桌面 1440：controls x≈1077..? 无溢出；390：controls x=141..381；360：controls x=107..351；`scrollWidth=innerWidth`（390/360），六键单行、无横溢；`speed-prefix` 在 ≤860 隐藏；1440 实拍 `six-desk.png`、360 实拍 `six-m360.png`（`qa/shots/final/play/`） |
| 播放中提示 / 浮层 | 桌面 1440 与手机 390 实拍：HUD「停止 + 速度 1×」，提示「播放中 · 滚动可接管 / PLAYING · SCROLL TO TAKE OVER」，toast「从当前位置播放 · 1× · 约 3 分 41 秒」（`preview/15-play.png`、`16-play-mobile.png`） |
| 快速构建端到端（`_scratch/fastbuild`，时间表缩为 11.45 s，未改其他代码） | `?p=0.92` 载入：`auto=false`、按钮「播放」；点「播放」→ 从 0.92 继续（实测已到 0.9446、`autoElapsed=10.42`）；p=1 时 `autoPlaying=false / autoEnded=true / 按钮=播放`、终章卡 `is-visible`；点 `#end-replay` → p=0、`autoPlaying=false`、按钮「播放」、终章卡隐藏（保持手动，不自动续播） |
| 首屏默认 | 无播放自动启动；`prefers-reduced-motion` 下也不自动播放（只有手动按播放）；`?still=1` 静帧为手动状态；`?p=` 深链不自动起播 |
| Console / 资源 | 上述 Lead 场景均 `errors=0`、无 pageerror；`file://` 请求仅本地 2 个、无 external |

> 备注：2× 测试中 p≈0.455–0.459 出现约 1.6 s 的 `autoElapsed` 停滞，是 SwiftShader 下首次进入 Act III 的重帧阻塞；之后继续推进（0.4588→0.4633）。真实 GPU 上不应出现该停顿。速率对照改在 Act I 完成。

### 15.3 与 v1（§14）的差异

| 项目 | v1（14:35，`C2DA1A66`，已被取代） | v2（15:03，`8C46408A`，当前交付） |
|---|---|---|
| 按「播放」 | 重置到 p=0，停 4 s，再从开头播 | **从当前 p 继续，不重置、无 4 s 停驻** |
| 时长 | 4 s + 225 s = 229 s（含停驻） | **221 s @ 1×**（无停驻；速度可调） |
| 速度 | 无 | **0.5×–2×**（按钮 + `[`/`]`） |
| HUD | 5 键 | **6 键**（新增速度键） |
| 终章 / 重历 | 到终章停止；重历回序章停播 | 同；终章「再斟一杯」回序章手动，不自动续播 |
| 从暂停中按播放 | — | 解除暂停并从当前继续 |

### 15.4 已知边界与未重跑项

1. **QA 全量未在 `8C46408A` 上重跑**：§0–§13 的 94 PASS/4 WARN/0 FAIL 与关键帧仍是 82CC 基版；v1/v2 增量均为 Lead 定向测试。六键布局、播放 v2 逻辑已自测；原有滚动/暂停/释文/声音/Act 代码仅做必要改动，未发现回归，但未经过 QA 机器完整回归。当前 `preview/` 已按六键 HUD 重拍 16 张；旧 `qa/shots/final/` 关键帧为四键历史证据。
2. **真实 221 s 全程**未在 SwiftShader 下按墙钟等待；已用 11.45 s 加速构建验证终点/终章/重历，并在真实时间表上验证从 p=0.42 / 0.14 起播（不重置）、暂停/继续、停止后续播、速度切换与 1×/2× 速率。建议在真实 GPU 上完整看一遍 3:41（并可试 0.75× / 1.5× / 2× 的观感）。
3. **速度语义**：只改变播放推进速率；滚动/停顿/文字与巨字时间轴不受影响。如果希望速度同时改变画面内动画速度或声音节奏，需要另做（当前未做）。高倍率下 0.46 的短黑转场、0.60–0.675 的巨字点燃等时间窗会按比例缩短，属于预期。
4. **无循环**：到终章即停；再播请「再斟一杯」后按「播放」。
5. **无自动开声**：播放仍不会替你开启声景。
6. **旧 §14**：v1“从开头 + 无速度”的记录保留为历史，不再代表当前交付。

### 15.5 复现

```powershell
# 手动：file:///D:/dhs/index.html?q=low
#   滚动到任意进度 → 点「播放」应从当前位置继续（不归零）；速度键循环 0.5×–2×；[ / ] 调速；再点「停止」；P 暂停；再点「播放」应解除暂停并续播；R 回序章并停播
# 自动证据：preview/15-play.png、16-play-mobile.png、qa/shots/final/play/；Lead 临时场景已清理
# 基版 QA 仍见 §0–§13（82CC）；当前版未重跑全量
```

*附录完 · Lead · 2026-12-26 15:10 CST*

---

## 16. 附录 · 播放 v2.1：原 2× 现作为 1× 正常速度（Lead，2026-12-26 15:18）

> 性质：**Lead 定向自测**。当前交付：`D:\dhs\index.html` = **3,747,342 bytes**，SHA-256 `326B8DC9C8B6AE50807D8BBFA692A4A0FCE3CA5331ECED53F354671AF7737E00`，2026-12-26 15:18:16。改动仅为速度基准（`AUTO_PROGRAM` 各幕时长整体减半）+ 对应文案/预览，不改变交互逻辑。

### 16.1 改动

| 幕 | v2 基础时长（1×） | **v2.1 基础时长（1× = 原 2×）** |
|---|---|---|
| 序 | 9 s | **4.5 s** |
| I 飞光 | 36 s | **18 s** |
| II 天地 | 46 s | **23 s** |
| III 煎人寿 | 70 s | **35 s** |
| IV 命运 | 46 s | **23 s** |
| 尾声 | 14 s | **7 s** |
| 合计 | 221 s（3:41） | **110.5 s（约 1 分 50 秒）** |

- 速度档位不变：0.5× / 0.75× / 1× / 1.25× / 1.5× / 2×；对应全程：**0.5× ≈ 3:41，0.75× ≈ 2:27，1× ≈ 1:50，1.25× ≈ 1:28，1.5× ≈ 1:14，2× ≈ 0:55**（均在 1× 基础上按倍率反比计算）。
- 行为不变：`播放` 从当前位置继续（不重置）；`停止` 即停；暂停停驻；滚轮/触控/方向键/Home/点画面接管；`R`/重历回序章并停播；终章自动停止（无循环）；不自动开声；默认不自动播放。
- 文案同步：`src/shell.html` 释文/替代文本、`README.md`、`preview/15-play.png`、`preview/16-play-mobile.png`（toast 起播后约 2 s 显示「约 1 分 51 秒」，起播瞬间为 1 分 50 秒）。

### 16.2 实测（`326B8DC9`，file:// q=low）

| 场景 | 结果 |
|---|---|
| 载入 `?p=0.42` | `autoTotal=110.5`、`playbackSpeed=1`、`autoPlaying=false`、按钮「播放」 |
| 点「播放」 | **从当前位置继续**：p=0.4225、`autoElapsed=40.47`（v2 同位置为 80.78，恰好减半；未回到 0/未重置）；按钮「停止」 |
| 2 s 后 | p=0.4428、`autoElapsed=42.62`（约旧 2× 的推进速率；II 幕 23 s / 0.21 p） |
| 速度档位/键盘 | v2 已验证的循环/`[`/`]`/aria/is-fast 与暂停/重播逻辑未改；仅时间基准变化 |
| 布局 | 六键 HUD 未变（v2 已实测 390/360 单行、无横溢）；preview 15/16 已重拍（toast 显示约 1 分 51 秒、`autoTotal=110.5`） |
| 终章/重历 | 逻辑与 v2 相同（v2 加速构建已验证从当前位置到终章自动停止→终章卡→重历手动）；本次仅缩短各幕时长，未改终止分支 |
| 真实 1:50 全程 | 仍未在 SwiftShader 下按墙钟等待；1× 推进速率已实测与旧 2× 一致；建议真机按 1× 完整看一遍，再决定 0.75×/1.25×/1.5×/2× 的观感 |

### 16.3 说明

- 这是对“原来的二倍速感觉才是正常速度”的响应：新的 1× 就是旧 2×；若觉得还想更快，可点速度键到 1.25×/1.5×/2×，或继续整体重标定。
- 原有 QA 基版（82CC）矩阵与关键帧不受影响；v2.1 未由 QA 机器重跑全量；预览 16 张为当前六键 HUD（01–14 静帧；15–16 播放中）。
- 证据：`preview/15-play.png`、`preview/16-play-mobile.png`、`qa/shots/final/play/`（`play-desktop-1440.png`、`play-mobile-390.png`、`play-six-controls-*.png`、`play-end-fastbuild.png`）。

*附录完 · Lead · 2026-12-26 15:20 CST*
