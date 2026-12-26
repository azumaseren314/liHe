# 声景验证工具（KuzhouAudio verification）

全部脚本仅依赖 Node ≥ 22（内置 `fetch` / `WebSocket`）、Python 3 + numpy 与一个带 CDP 的 Chrome；**不需要 npm 安装**。

## 一键运行

```powershell
# 1) 共享 Chrome 需要带 CDP 端口（本机验证用 9222；--autoplay-policy=no-user-gesture-required 便于真实点击解锁）
#    例如由 lead/QA 启动的常驻 headless Chrome：
#    chrome --headless=new --remote-debugging-port=9222 --user-data-dir=... --autoplay-policy=no-user-gesture-required about:blank

# 2) 浏览器内验证：OfflineAudioContext 分段渲染 → WAV + 实时生命周期（真实点击）+ 降级 + 截图
node prototype/audio/tools/verify.mjs --port 9222 --out prototype/audio/verify

# 3) 频谱 / 响度 / 削波 / 单声道 / 平滑性分析（numpy）
python prototype/audio/tools/analyze.py prototype/audio/verify
```

产物：

- `prototype/audio/verify/report.json` — 生命周期/状态机/实时统计/`cue` 检查/重历/降级/截图字节数/console 错误
- `prototype/audio/verify/wav/*.wav` — 14 段离线渲染（16-bit PCM，48k/44.1k；`12_act2_44k_check` 不落盘）；含 13/14 突跳与重历、15 确定性 cue（sear/ash/ember）
- `prototype/audio/verify/analysis.json`、`analysis.md` — 峰值 / RMS / BS.1770 LUFS / 频带能量 / 单声道损失 / 尾声静音 / 淡入曲线 / 扫掠 / 突跳平滑性 / cue 电平
- `prototype/audio/verify/desktop_off_p070.png`、`desktop_on_p070.png`、`mobile_on_p085.png`

运行特性（共享 Chrome 上更稳）：

- 离线渲染每 4 段换一个新标签页（避免 OfflineAudioContext/大缓冲累积被回收），单段失败自动重开标签重试（最多 3 次）；生命周期在全新标签页里跑，失败自动重试一次。
- 全部断言使用轮询/elapsed 守卫，不依赖紧时间窗；共享 Chrome 被别的代理占 CPU 只会变慢，不会误报（除非标签被其它自动化关闭——会自动重试）。
- 整个脚本约 2 分钟；结束后关闭自己打开的标签页（不会动其它标签）。
- 一次完整的 `verify.mjs` 会给出 `issues=0` 才算通过；`consoleErrors`/`pageErrors` 应为 0。

> 沙箱说明：本机部分代理沙箱里 Chromium 无法创建 Mojo 管道（crashpad/mojo 0x5），若 `verify.mjs` 连不上 9222，请让拥有 full-access 的 lead/QA 启动共享 Chrome 后再跑；脚本本身不启动 Chrome。
>
> 在 test 页/控制台手动确认 cue：`KuzhouAudio.cue('sear')` / `('ash')` / `('ember')`（先点开声音；未开启时返回 false）。

## 文件

| 文件 | 作用 |
|---|---|
| `cdp.mjs` | 最小 CDP 客户端（`/json/new` → WebSocket → `Runtime.evaluate` / `Input.dispatchMouseEvent` / `Page.captureScreenshot`） |
| `inpage-verify.js` | 注入页面的渲染 + WAV 编码辅助（`window.__verify`） |
| `verify.mjs` | 离线渲染 15 段 + 生命周期 30 余项断言（含 cue）+ 无 AudioContext 降级测试 + 截图 |
| `analyze.py` | numpy 分析（Welch PSD、BS.1770-4 LUFS、单声道下混、尾部静音/淡入、扫掠、突跳/重历、cue 电平） |

`verify.mjs` 只读打开 `prototype/audio/index.html`（`file://` 或静态服务均可），每个测试都在新标签页里跑，结束后关闭标签页；`--url` 可指定其它页面/静态服务 URL。

## 单独冒烟（可选）

打开 `prototype/audio/index.html` 后可在控制台读取：

- `KuzhouAudio.getState()` / `KuzhouAudio.__test.runtime()` / `KuzhouAudio.__test.liveStats()`
- `window.__audioPage`（测试页调试接口，含 `setProgress`、`setScene`、`getState`）

## 已知工具限制

- 采样峰值不等于真峰值（未做 4× 过采样真峰值测量）；Crest/带宽/削波足以覆盖本作品的保守电平。
- 离线渲染使用同一引擎与同一调度器（OfflineAudioContext.suspend 按 128 帧对齐步进），但 DynamicsCompressor 为浏览器实现，实时与离线理论上存在极小的电平差异。
- 截图依赖 headless Chrome 的字体环境（本机有宋体/等宽字体）；跨机器字形会略有不同。
