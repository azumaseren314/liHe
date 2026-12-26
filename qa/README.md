# QA 工具链 · 《苦昼短》沉浸式文学网页

> **最终状态（2026-12-26 14:15 CST）**：交付 `D:\dhs\index.html`（3,735,134 B，SHA256 `82CCEA2D…`，14:00:08 自包含）；完整 QA 报告已落盘 [`qa/report.md`](report.md)（功能矩阵 94 PASS / 4 WARN / 0 FAIL / 2 INFO；终版定向复验 `qa/audit-final4` 27 PASS / 1 FAIL[测试工具缺基线，非页面]；终版关键帧 33 张在 `qa/shots/final/`）。Chrome(9222) 由 lead 停止、静态服务(4173) 由 QA 停止；如需复跑请按 §1 重新启动。`_scratch/` 下 QA 临时物可清理。

> 面向 lead / art-director / 全队的浏览器 QA 手册：截图、交互审计、性能测量、视觉审片。
> 范围：`tools/`、`qa/`。**不改** `index.html` 与队友源文件；所有测试只读页面。

---

## 0. TL;DR（最常用的 5 条命令）

假设共享 headless Chrome 已在 `127.0.0.1:9222`、静态服务已在 `127.0.0.1:4173`（见 §1）。

```powershell
# 工具自检：Chrome 是否在线（只读，不会关闭浏览器）
& $node tools/shot.mjs --ping

# 单张截图（桌面 1440×900，进度 0.65）
& $node tools/shot.mjs --url index.html --progress 0.65 --out qa/shots/tmp/p065.png

# 手机 390×844 @2x
& $node tools/shot.mjs --url index.html --progress 0.65 --viewport 390x844 --mobile --dpr 2 --out qa/shots/tmp/m065.png

# 批量场景（最终关键帧、原型、回归）——最常用
& $node tools/shot.mjs --scenario tools/scenarios/index.json
& $node tools/shot.mjs --scenario tools/scenarios/type-charred.json

# 功能 / 可访问性 / 降级审计（全量约 3–5 分钟；可 --only 选分区）
& $node tools/audit.mjs
& $node tools/audit.mjs --only load,scroll,pause,keyboard

# 性能采集（rAF 帧间隔、长任务、draw call、暂停空闲、DPR 对比）
& $node tools/perf.mjs
```

其中 `$node` 指本机 Node 24：
`C:\Users\yhn\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`

> 所有脚本只依赖 Node 内置模块（`WebSocket` / `fetch` / `child_process` / `zlib`），**无 npm 安装**。
> 脚本结束时只 `disconnect()`（断开 WebSocket）；**只有 `tools/chrome-stop.mjs` 会 `Browser.close()` 关闭共享 Chrome**。

---

## 1. 环境：共享 Chrome 与静态服务器

### 1.1 为什么不能直接启动 Chrome（本机沙箱结论）

在 delegated subagent 的 workspace-write 沙箱里启动 Chrome / Edge / Electron 都会失败：

```
crashpad_client_win.cc:431 OpenProcess: 拒绝访问 (0x5)
FATAL:mojo\public\cpp\platform\platform_channel.cc:112 Check failed: . : 拒绝访问 (0x5)
crashpad_client_win.cc:145 crash server failed to launch, self-terminating
```

- 根因是低完整性/受限令牌下 Chromium 无法完成 Mojo 管道与自沙箱 ACL 设置，**不是 crashpad**（`--disable-crash-reporter --disable-breakpad` 无效）。
- 已验证无效的尝试：`--single-process --no-zygote --no-sandbox`、`--headless=old`、Edge 152/153、Electron 43（`_scratch/electron_probe`）。
- **唯一可行路径**：由具有 `danger-full-access` 的 lead 启动一个常驻 headless Chrome，其他人用 Node 通过 **localhost CDP** 驱动它。Node 在沙箱内可访问 `127.0.0.1`（已实测）。
- 本会话中：Chrome 由 lead 的后台 job 保持（CDP `127.0.0.1:9222`）；静态服务由 qa 的后台 job 保持（`127.0.0.1:4173`）。

### 1.2 启动 Chrome（仅需 lead，全权限）

```powershell
# pwsh 工具：sandbox_permissions="danger-full-access"，建议 run_in_background=true
powershell -NoProfile -ExecutionPolicy Bypass -File D:\dhs\tools\chrome-start.ps1
```

- 脚本启动后轮询 `/json/version` 并保持进程存活（后台 job 结束时 Chrome 可能被回收，所以建议后台运行）。
- 端口默认 `9222`；profile `D:\dhs\_scratch\qa-chrome-profile`；日志 `qa/logs/chrome-stderr.log`。
- 启动参数（关键）：`--headless=new --no-sandbox --disable-gpu-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist --enable-webgl --disable-crash-reporter --disable-breakpad --hide-scrollbars --force-color-profile=srgb --mute-audio --autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --remote-debugging-port=9222 --remote-allow-origins=* --window-size=1440,900`。
- **WebGL 结论**：上述参数下 `getContext('webgl2')` 成功，renderer =
  `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)`。
  即 **纯 CPU 软件光栅**；真实 GPU 的帧率不可由此推断，性能数据只作**相对参考**（见 `qa/report.md` 性能节）。
- 世界时钟/字体：`file://` 下相对路径 `@font-face` 可加载（已实测）；`http://127.0.0.1:4173` 也可。

停止（**QA 全部结束后**再执行）：

```powershell
& $node tools/chrome-stop.mjs
```

### 1.3 静态服务器（qa 后台 job，已在跑）

```powershell
& $node tools/serve.mjs --port 4173 --root D:\dhs
```

- 只绑定 `127.0.0.1`；`Cache-Control: no-store`；`/favicon.ico` 不存在时返回 204（避免无意义的 404 报警）；目录不列目录；禁止路径穿越。
- 若 4173 被占用：`--port 4174`，并在 `shot`/`audit` 用 `--base http://127.0.0.1:4174/`。
- 当前服务是 qa 的受管后台 job；**若 QA 结束且 lead 需要保留，可保留**（会写明）。

### 1.4 Chrome 自动化的两个坑（已修）

1. **不要 `Browser.close()`**：`shot --ping` / 截图 / 审计结束只断开 WS；共享 Chrome 保持运行。早期 `--ping` 误调 `Browser.close()` 曾让浏览器退出，已修复。
2. **移动端点击不要启用 `Emulation.setEmitTouchEventsForMouse`**：`--mobile` + 鼠标点击会挂死（45s CDP timeout，连 fixture 都复现）；工具现在只启用 `setTouchEmulationEnabled`，触屏测试用 `Input.dispatchTouchEvent` / `Input.synthesizeScrollGesture`。
3. 多标签页在 headless 下可能让非前台页 `document.hidden=true`、rAF 被节流；`newPage()` 会自动 `Page.bringToFront`，测性能/动画时每页独占测试。

---

## 2. 工具清单

| 文件 | 作用 |
|---|---|
| `tools/lib/cdp.mjs` | 零依赖 CDP 客户端：`Browser.connect(port)` / `newPage()` / `Page`（导航、截图、鼠标/键盘/触控/滚轮、进度驱动、状态探针、console/异常/网络采集、`QA_INJECT` 注入）。 |
| `tools/lib/png.mjs` | 零依赖 PNG 解码 + 图像统计：`imgStats`（平均亮度/分位/暗部占比/彩色度）、`diffStats`（两图差异）、`regionLuma`（区域亮度分位，用于对比度估算）。 |
| `tools/shot.mjs` | 截图 CLI + 场景清单批处理；输出 PNG + manifest（状态/错误/网络/eval）。 |
| `tools/audit.mjs` | 功能/可访问性/降级自动审计（load、scroll、mouse、pause、replay、glossary、keyboard、sound、contrast、mobile、reduced、nowebgl、file）。 |
| `tools/perf.mjs` | 帧率/帧间隔/长任务/draw call/暂停空闲/DPR 与视口对比；输出 `qa/perf.json` + `qa/perf.md`。 |
| `tools/keyframes.mjs` | **最终关键帧批量**：每个视口只加载一次页面（`?still=1`），用 `window.__kuzhou.setProgress` / `window.__type.setProgress` 逐帧跳转截图，避免每次重载的 shader 编译/首帧开销；支持 `--q low|med|high`、`--outdir`、`--only`。 |
| `tools/serve.mjs` | 本地静态服务器。 |
| `tools/chrome-start.ps1` / `chrome-stop.mjs` | 启动/停止共享 headless Chrome（start 需 full-access）。 |
| `tools/fixtures/fixture.html` | 契约自测页：实现 `__kuzhou` + data-* + 控件 + WebGL2 + 降级；用于验证工具本身（`?bug=1` 注入错误、`?external=1` 注入外链）。 |
| `tools/scenarios/*.json` | 场景清单：`fixture-smoke.json`、`audio-smoke.json`、`index.json`、`index-smoke.json`、`type-*.json`、`shader-*.json`。 |
| `qa/audit/` | 最近一次审计：`audit.json`、`summary.md`（+ `audit-<时间>.json` 历史）。 |
| `qa/shots/` | 截图：`smoke/`（自测）、`proto/`（原型冒烟）、`audit/`（审计证据）、`index/`（最终关键帧）、`review/`（审片标注用图）。 |
| `qa/logs/` | 运行日志与 shot manifest。 |
| `qa/report.md` | 最终 QA 报告（功能矩阵、审片意见、性能、可访问性、问题清单）。 |

---

## 3. `shot.mjs` 用法

### 3.1 单张

```powershell
& $node tools/shot.mjs --url index.html --progress 0.65 --out qa/shots/tmp/a.png
& $node tools/shot.mjs --url index.html --progress 0.65 --viewport 390x844 --mobile --dpr 2 --out qa/shots/tmp/m.png
& $node tools/shot.mjs --url prototype/type/charred.html?p=0.70 --out qa/shots/proto/type/charred-d-p0.70.png
& $node tools/shot.mjs --url index.html --progress 0.42 --reduced-motion --out qa/shots/tmp/rm.png
& $node tools/shot.mjs --url index.html --no-webgl --progress 0.65 --out qa/shots/tmp/nw.png   # 模拟无 WebGL
```

常用参数：

| 参数 | 说明 |
|---|---|
| `--url` | 相对 `--base`（默认 `http://127.0.0.1:4173/`）的路径，或绝对 `http(s)://` / `file://`。`index.html` 即 `http://127.0.0.1:4173/index.html`。 |
| `--viewport` | `1440x900`（默认）、`1920x1080`、`390x844`、`360x800`。 |
| `--dpr` | 设备像素比，默认 1；推荐关键帧 DPR=1 稳定，另测一组 DPR=2。 |
| `--mobile` | 启用移动端模拟（`mobile:true`、触摸、iPhone UA）。 |
| `--progress p` | 0..1 全局进度：优先调 `window.__kuzhou.setProgress(p)`；否则滚动到 `p*(scrollHeight-innerHeight)`。 |
| `--progress-mode` | `auto`（默认）/`hook`/`scroll`/`wheel`（虚拟滚动页用滚轮逼近）。 |
| `--wait ms` | 导航后、操作前的稳定等待（默认 900）。另有 `document.fonts.ready`、`window.__ready`/`__kuzhou.ready`、2×rAF 自动等待。 |
| `--click sel` / `--key K` / `--eval expr` / `--wheel dy` / `--scrollTo y` | 可重复；在截图前顺序执行（简单场景用；复杂交互用场景清单）。 |
| `--reduced-motion` | 模拟 `prefers-reduced-motion: reduce`。 |
| `--no-webgl` | 注入脚本让 `getContext('webgl*')` 返回 null（模拟无 WebGL；`__qa.ctx` 仍记录失败尝试）。 |
| `--full-page` | 整页长截图（会包含固定元素在首屏位置）。 |
| `--out` | 输出 PNG 路径；默认 `qa/shots/<name>.png`。 |
| `--manifest` | 输出 manifest JSON；默认 `qa/logs/shots-<时间>.json`。 |
| `--quiet` / `--strict` | 少打印；有页面错误时 exit 1。 |

输出示例（stdout）：

```
[shot] d-p0.65  1440x900@1 -> qa/shots/index/index-d-p0.65.png  p=0.6501 act=3 errors=0  (2450ms)
   eval: window.__kuzhou.getState() => {...}
```

manifest 每个 job：`requestedProgress`、`progressApplied`、`shots[].pixels`、`evals[]`、`state`（完整探针：`kuzhou`、`htmlAttrs`、`qa.ctx`、`qa.gl`、`qa.audio`、`canvases`、`controls`、`fonts`、`media`、`activeElement`…）、`errors`（pageErrors/exceptions/consoleErrors/logErrors）、`network`（external/failed/requests/bytes）、`console`、`logs`、`dialogs`、`ms`。

### 3.2 场景清单（推荐）

格式（`tools/scenarios/index.json` 即最终关键帧清单）：

```json
{
  "baseUrl": "http://127.0.0.1:4173/index.html",
  "outDir": "qa/shots/index",
  "prefix": "index",
  "defaults": { "viewport": "1440x900", "dpr": 1, "wait": 1500 },
  "scenarios": [
    { "tag": "d", "progresses": [0, 0.03, 0.08, 0.14, 0.20] },
    { "tag": "m", "viewport": "390x844", "mobile": true, "progresses": [0, 0.42, 0.65, 1.0] },
    { "tag": "d2", "dpr": 2, "progresses": [0.03, 0.42, 0.65, 0.70, 0.86, 1.0] },
    { "name": "paused", "tag": "d", "progress": 0.54, "actions": [
      { "click": "#btn-pause" }, { "wait": 700 }, { "shot": "index-d-paused.png" },
      { "probe": true }, { "eval": "window.__kuzhou.getState()" }
    ] }
  ]
}
```

- 每个 `progresses` 值生成一张：`<outDir>/<prefix>-<tag>-p<p>.png`（如 `index-d-p0.65.png`、`index-m-p0.65.png`、`index-d2-p0.65.png`）。
- 不带 `progresses` 的条目执行一次 `actions`：`--only <正则>` 可按 `name` 过滤；`--list` 只列任务；`--outdir` 覆盖输出目录；`--dpr` 覆盖 DPR；`--base` 覆盖 baseUrl。
- **注意**：`?p=&still=1` 通常意味着“冻结/暂停”。所以：**截图**用 `progress`（或 URL 带 `?p&still=1`）没问题；**交互测试**（暂停/继续、滚动、键盘、鼠标）必须从干净 URL 进入，由 `audit.mjs` 的 `gotoP()` 用 `__kuzhou.setProgress` / 滚轮驱动，避免先被 `still=1` 置为暂停。
- 页面就绪信号：工具会等 `load` → `document.fonts.ready` → `window.__ready`（Promise 或 boolean）→ `window.__kuzhou.ready`（Promise 或 boolean）→ 2×rAF → `wait`。**建议**页面在字体+幕布淡出+首帧合成完成后再 resolve `ready`；`still=1` 时也如此（约 0.5s）。

### 3.3 `actions` 语法

| 动作 | 说明 |
|---|---|
| `{"wait": 600}` | 等待 ms |
| `{"progress": 0.62, "mode": "wheel"}` | 跳到进度（默认 auto） |
| `{"scrollTo": 1200}` / `{"scrollBy": 600}` / `{"wheel": 700}` | 滚动 |
| `{"click": "#btn-pause"}` / `{"clickAt": [x,y]}` / `{"hover": "#btn-sound"}` / `{"mouse": [x,y]}` | 鼠标 |
| `{"mouseSweep": [x1,y1,x2,y2,steps]}` | 连续移动（视差/光晕验证） |
| `{"key": "Tab"}` / `{"keys": ["Tab","Enter"]}` / `{"type": "text"}` | 键盘（Tab/Enter/Space/ArrowUp/Down/Left/Right/Home/End/PageUp/PageDown/Escape/Backspace 及单字符） |
| `{"touch": [x,y]}` | 触屏点击（需 `--mobile`/mobile 场景） |
| `{"eval": "expr"}` | 求值并记入 manifest 的 `evals` |
| `{"shot": "name.png"}` | 中途截图（相对 outDir） |
| `{"probe": true}` | 中途状态快照 |
| `{"reload": true}` / `{"resize": "390x844"}` / `{"waitFor": "expr"}` | 重载 / 改视口 / 等待条件 |

---

## 4. `audit.mjs` 用法

```powershell
& $node tools/audit.mjs                                   # 默认审计 index.html（桌面 1440×900 为主）
& $node tools/audit.mjs --url tools/fixtures/fixture.html --out qa/audit-fixture --shots qa/shots/audit-fixture
& $node tools/audit.mjs --only load,scroll,mouse,pause      # 只跑指定分区
& $node tools/audit.mjs --file-url file:///D:/dhs/index.html # 指定 file:// 测试目标
```

- 分区：`load`（加载/console/外链/WebGL/字体/契约/诗句 DOM/WebGL contextlost）、`scroll`（真实滚轮驱动、幕切换、亮度/空白帧/画面 diff）、`mouse`（左右移动截图 diff）、`pause`（状态/冻结/锁滚动/空闲/恢复）、`replay`、`glossary`（开合/焦点/Esc/aria）、`keyboard`（Tab 顺序、可见焦点、Enter/Space、方向键、Home/End、P/G/M 快捷键）、`sound`（默认静音、开启后 AudioContext running、关闭）、`contrast`（纯色背景 WCAG 计算 + 画布上文字截图估算）、`mobile`（390×844 + 360×800 溢出/命中测试/触控目标/触屏滑动/触屏点击/文字裁切/关键帧）、`reduced`（rAF/draw 对比与内容可见性）、`nowebgl`（无 WebGL 降级）、`file`（file:// + 断网模拟）。
- 输出：`qa/audit/audit.json`（完整证据）、`qa/audit/summary.md`（矩阵）、`qa/shots/audit/*.png`（证据图）。
- 状态：`PASS / FAIL / WARN / SKIP / INFO`；`FAIL/WARN` 带 `severity`（blocker/major/minor）。退出码 0（结果为 FAIL 时也 0，便于完整跑完；看 summary/FAILS 列表）。
- 页面没有完整契约时的回退：`p` 依次取 `__kuzhou.p/progress` → `data-progress` → 滚动比例；控件按 `#btn-*` 或按钮文案（暂停/继续、重历、释文、声音）定位；进度跳转依次尝试 hook → scroll → wheel。
- **已知限制**：
  - 无 WebGL 为 `getContext('webgl*')→null` 模拟；与真实禁 WebGL 浏览器基本等价，但不覆盖 `WebGL2RenderingContext` 未定义的极端情况。
  - 画布上文字的对比度是用截图文字 bbox 的 p20 亮度估算（不计 text-shadow/发光/渐变）；仅作预警，最终以审片为准。
  - 焦点可见性通过 Tab 后的 computed outline/box-shadow/bg/border 与基线对比；不解析伪元素。
  - `prefers-reduced-motion` 的“降载”判断基于 rAF 次数、draw call 与截图 diff 的相对比例，软件渲染下只能相对比较。
  - 声音只验证状态/aria/AudioContext 生命周期；不验听感与频谱（由 sound-designer 的离线渲染验证）。
  - 截图是静态帧；动态质感（滚动阻尼、粒子、余烬节奏）需人工看录屏或连续帧。
  - 多标签页时 `document.hidden` 可能影响 rAF；工具已 `bringToFront`，但同机其他页可能抢焦点。

---

### 4.1 关键帧批处理（SwiftShader 慢帧的推荐方式）

完整 index 的 Act III/IV 在 SwiftShader 下**单帧可耗时 10–50s**（高画质更久）。`shot.mjs` 每个 job 都会新开页面（重付 boot/字体/shader 编译），不适合 40+ 帧；用 `keyframes.mjs`：

```powershell
# 低画质快速全量（布局/可读性/构图审片）
& $node tools/keyframes.mjs --scenario tools/scenarios/index.json --q low --outdir qa/shots/index-low

# 高画质精选（Act III/IV 慢，建议只跑关键 8–12 帧）
& $node tools/keyframes.mjs --url index.html --view 1440x900 --ps 0.03,0.20,0.42,0.54,0.65,0.70,0.76,0.77,0.86,0.985 --q high --outdir qa/shots/index-high --tag d --prefix index

# 手机 / 360 专项
& $node tools/keyframes.mjs --url index.html --view 390x844 --mobile --ps 0.00,0.14,0.42,0.46,0.54,0.70,0.77,0.90,0.92,0.97,0.985,1.00 --q low --outdir qa/shots/index-low --tag m --prefix index
& $node tools/keyframes.mjs --url index.html --view 360x800 --mobile --ps 0.00,0.46,0.70,0.77,0.90,0.985,1.00 --q low --outdir qa/shots/index-low --tag m360 --prefix index
```

- 输出命名与 `shot.mjs` 一致：`<prefix>-<tag>-p<进度>.png`（进度至少两位小数：`0.00/0.10/0.70/0.985/1.00`）。
- 页面必须支持 `?still=1` + `setProgress`（index 支持 `__kuzhou`；type 原型支持 `__type`）；否则自动退化为每帧 `?p=&still=1` 导航。
- 每帧会核对 `state.p`、打印 `meanLuma/p95/dark%/bright%`，并写 manifest `qa/logs/keyframes-<时间>.json`。
- 场景文件：`index.json`（最终全套）、`index-smoke.json`（25 帧快速）、`type-index.json`（type 全片原型 38+15 帧）、`type-charred.json`（巨字专项）、`shader-protos.json`（act3/act4 原型）、`audio-smoke.json`。
- **自包含构建的离线验证**：可把 `src/`、`assets/`、`build.mjs` 复制到 `_scratch/buildtest/` 运行 `node build.mjs`，得到 3.6MB 单文件后用 `/_scratch/buildtest/index.html` 或 `file:///D:/dhs/_scratch/buildtest/index.html` 测试，**不触碰 lead 的 index.html**。
- SwiftShader 下耗时参考（1440×900, q=low）：Act I/II 单帧 2–5s；Act III 10–20s；file/终章 2–4s；q=high 的 Act III 单帧可达 30–60s。`shot.mjs`/CDP 命令超时已放宽到 150s。

## 5. `perf.mjs` 用法（性能）

```powershell
& $node tools/perf.mjs                      # 默认：桌面/宽屏/手机 + DPR1/2 + act3 重点 + 暂停空闲
& $node tools/perf.mjs --only base          # 只跑某个配置（按 name 子串）
```

- 采集：rAF 时间戳（去重后帧数、帧间隔 p50/p95/p99、>25ms 掉帧数、长任务）、WebGL draw call/帧、canvas 像素数（与视口×DPR² 的过绘倍率）、`Performance.getMetrics`（JSHeapUsedSize、Nodes、TaskDuration、ScriptDuration、LayoutCount…）、暂停 1.5s 的 rAF/draw 增量。
- 输出：`qa/perf.json`、`qa/perf.md`。
- **SwiftShader 说明**：所有帧率均为 CPU 软件渲染结果，**不代表真实 GPU 设备**；用于相对比较（视口/DPR/幕、暂停前后、改动前后）。真实 60fps 目标需在 lead 的实机 GPU 上确认——报告中给出 DPR/分辨率/画质档建议。
- 在已有负载（多人共用 Chrome / 其他标签页）下测量会有噪声；测量前确保没有别的 CDP 任务在跑。

---

## 6. 截图审片约定

- 审片图放 `qa/shots/review/`（可复制到 `qa/shots/index/` 的图做标注版；不覆盖原始帧）。
- 命名：`<prefix>-<tag>-p<进度>.png`；`tag`：`d`=1440×900、`w`=1920×1080、`m`=390×844、`m360`=360×800、`d2`=1440×900@DPR2、`m2`=390×844@DPR2。
- 自动辅助指标（`tools/png.mjs`）：每帧 `meanLuma / p50 / p95 / p99 / darkPct(<32) / brightPct(≥200) / meanChroma`。用于快速定位过亮、过饱和、空白帧、结尾非黑。
- 视觉判断仍以人眼（`read_image` 实际查看）为准：黑是否够、诗是否可读、是否有廉价古风/星空壁纸感、手机是否遮挡/溢出、第三幕是否全页最强、结尾是否真正归于黑暗、优点是否保留。
- 审片意见写入 `qa/report.md`（逐幕 + 截图路径 + 严重级别 + 定位：进度/视口/元素 + 建议修复）。

---

## 7. 给队友的「代截」流程

QA 无法直接启动 Chrome（权限限制），但可以驱动共享 Chrome 批量截图。需要截原型时：

1. 把**目录 + URL 清单**（文件、参数、进度、视口）发给 qa-engineer；或直接写一个 `tools/scenarios/<name>.json` 场景文件。
2. 若页面是确定性冻结（`?p=&still=1` + `data-ready=1`/`window.__ready`），qa 可直接按清单批量运行；**请确认 ready 信号在字体加载+首帧渲染之后**，否则会截到回退字体/首帧黑。
3. QA 运行 `node tools/shot.mjs --scenario ...`，把截图路径、console/pageerror、字体状态、状态探针发回；问题直接反馈给作者。

已完成的原型冒烟：
- `prototype/audio/index.html` → `qa/shots/proto/audio/`（见 `qa/logs/audio-smoke.log`）。
- `prototype/shader/`、`prototype/type/` 待页面落盘后追加。

---

## 8. 自测 fixture 与回归

`tools/fixtures/fixture.html` 实现了与最终 index 相同的可测性契约（`window.__kuzhou`、`data-act/progress/paused/ready/webgl/glossary/sound`、`#btn-pause/#btn-replay/#btn-glossary/#btn-sound/#glossary`、`?p=&still=1`、`?bug=1`、`?external=1`、WebGL2 + 降级）。

```powershell
& $node tools/shot.mjs --scenario tools/scenarios/fixture-smoke.json     # 10 张，桌面/手机/pause
& $node tools/audit.mjs --url tools/fixtures/fixture.html --out qa/audit-fixture --shots qa/shots/audit-fixture
```

工具改动后先用 fixture 回归，再测 index。fixture 的自测结果保存在 `qa/shots/audit-fixture/`、`qa/audit-fixture/`。

---

## 9. 常见问题

| 现象 | 处理 |
|---|---|
| `Cannot reach Chrome CDP at http://127.0.0.1:9222` | Chrome 被关了或 lead 的 job 结束。请 lead 重跑 `chrome-start.ps1`（full-access）。`--ping` 只读不关。 |
| `ECONNREFUSED` 4173 | 静态服务没了：`node tools/serve.mjs --port 4173 --root D:\dhs`（后台 job）。 |
| 截图黑屏/旧帧 | 检查页面 `ready` 信号与 `wait`；用 manifest 中 `state.ready`、`state.kuzhou`、`console` 判断；场景里加 `{"wait": 800}`。 |
| `progress` 没变化 | 页面可能用虚拟滚动（wheel）或只支持 `?p=`；查看 manifest 的 `progressApplied.via`；用 `--progress-mode wheel` 或场景 `mode`；或请 lead 确认 `setProgress` 暴露。 |
| 手机点击挂起 | 已修复：不要启用 `EmitTouchEventsForMouse`；若自定义脚本遇到同样问题，改用 `Input.dispatchTouchEvent`。 |
| 审计报 favicon 404 | 静态服务已返回 204；若换端口/别的服务器，可忽略 favicon 或自行补 204。 |
| 截图时长 | 单张约 2–4s（SwiftShader + 字体）；40 张约 2 分钟。可用 `--only` 分段。 |
| 端口冲突 | Chrome `--port 9222`，服务 `--port 4173`；换端口时 `shot/audit/perf --port/--base` 同步调整，并写入本文件。 |
