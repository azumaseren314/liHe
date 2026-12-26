# Shader Notes · 着色器整合说明

> 第三幕「煎人寿」与第四幕「命运」的正式场景由 **shader-artist** 编写（`prototype/shader/`）；
> 序、第一幕「飞光」、第二幕「天地」、后处理与统一合成器由 lead 编写（`src/shaders.js`、`src/app.js`）。
> 本文件记录最终接入方式、坐标/时间约定、性能取舍与已知问题，便于维护或二次创作。

---

## 1. 文件与来源

| 位置 | 内容 |
|---|---|
| `src/shaders.js` | 手写 GLSL：`cosmos`（序/I/II）、`post`（统一胶片后处理），以及 `solar` / `fate` 的早期占位（有 `art-shaders.js` 时被覆盖） |
| `src/art-shaders.js` | **生成物**：`build-art-shaders.mjs` 将 `prototype/shader/glsl/{common,act3,act4}.glsl` 加上宿主 prelude 与权重后打包；`window.KZ_SHADERS_ART = { solar, fate }` |
| `prototype/shader/glsl/common.glsl` | 艺术家公共库：hash / noise / fbm / SDF / finish() / toStage() 等 |
| `prototype/shader/glsl/act3.glsl` | `vec3 sceneAct3(vec2 uv, float p, float time, vec2 pointer, float aspect, float quality)` |
| `prototype/shader/glsl/act4.glsl` | `vec3 sceneAct4(...)`，同签名 |
| `prototype/shader/` | 独立预览页 `act3.html` / `act4.html`、离线 GLES3 渲染器 `tools/glrender.py`、`shots/` 直出图与 bundle |
| `prototype/type/js/kuzhou-mega.js` → `src/kuzhou-mega.js` | 第三幕巨型「煎人寿」透明叠层；独立 WebGL2 + Canvas2D 粒子 + DOM 回退 |
| `src/audio.js` | 程序化 Web Audio 声景（非着色器；见 `docs/sound.md`） |

构建顺序：

```powershell
node build-art-shaders.mjs   # prototype/shader/glsl/*.glsl → src/art-shaders.js
node build.mjs               # src/* + font → 自包含 index.html
```

> 注：脚本在 `art-shaders.js` 生成时不会改写艺术家的 GLSL；`(void)quality;` 这类 C 风格 cast 在 WebGL2 / GLSL ES 3.00 下是非法语法，最终版 `act4.glsl` 已由作者移除。

---

## 2. 坐标与时间约定

- **Cosmos（序/I/II）**：`uv = gl_FragCoord.xy / uRes`，**y 向上**（WebGL 原生）。`sp = (uv - .5) * vec2(aspect, 1)`，单位 = 屏幕高度；地平线 `H = -0.185`（屏幕 68.5% 处）；杯心约 `(-.10*aspect, -.26)`（约 40%, 76%），台沿 `tableY = -0.22`（72% 处）。
- **Act III / Act IV**：艺术家约定 **uv 以 y=0 在顶部**（与 CSS 一致）、`pointer` 为 x 右 / y 上；`p` 为**幕内 0..1**；`time` 为秒；`quality` 0/1/2。宿主 `main()` 执行 `uv.y = 1 - gl_FragCoord.y/uRes.y` 后调用 `sceneActN`。
- **全局进度 → 幕内进度**（`src/app.js`）：
  - Act III：`p3 = clamp((g - 0.470) / 0.320, 0, 1)`（g 0.470 → 0.790）
  - Act IV：`p4 = clamp((g - 0.790) / 0.160, 0, 1)`（g 0.790 → 0.950）
- **幕间权重**（`renderNow`）：
  - `s1 = smoothstep(0.450, 0.492, g)`，`s2 = smoothstep(0.772, 0.800, g)`
  - `wCosmos = 1 - s1`；`wSolar = s1 * (1 - s2)`；`wFate = s2`（三者之和恒为 1）
  - 各场景输出 `vec4(col * weight, weight)`，在 RGBA8 FBO 中以 `blendFunc(ONE, ONE)` additive 合成；再由 `post` 统一后处理。
  - 0.46 附近另加 **short black breath**：`dip = smoothstep(.452,.460,g) * (1 - smoothstep(.463,.474,g))`，`uMaster *= 1 - 0.95*dip`，避免第二幕的提灯人/残影与第三幕月、红线双重曝光。
  - 终局：`uMaster = (1 - smoothstep(.936,.951,g)) * (1 - .95*dip)`，保证 0.95 前画布真黑。
- **统一后处理**（`post`）：边缘轻微色散（按半径平方）、8 点高光溢出、轻 S 曲线、冷暗部/暖高光分调、镜头暗角、24fps 胶片颗粒（阴影略强）、dither。艺术家的 `finish()` 以 `#define ACT_NO_GRAIN` 关闭自身颗粒，但保留其暗角与底部压暗。

---

## 3. 各幕完成内容（简要）

### Cosmos（lead）
- **Act I**：两粒火种（远/近，暖金而非白；无放射星芒/大 flare）；近光沿弧线落入黑漆杯，短拖尾 + 柔和台面反光；`cupRx = min(0.13, 0.19*aspect)`、暗红内壁、断线杯口高光、杯身/杯足/接触阴影；72% 冷灰台沿；杯心反光化作第二幕提灯人的灯（spark 过渡）。
- **Act II**：黑镜海（稀疏不闪远点 + 微弱尘带，无星盘/星座）；暗赭地层剖面与地层线；冷灰断续地平线、仅提灯人脚下 ±4vw 暖团；铅垂线 + 刻度线（自顶部与深地两端淡出）；SDF 提灯人（袍、头、双臂、提灯、倒影）；DOM 测绘准星 + 三态读数 `天高 — / 地厚 — / 人寿 —`（`reticle`）。
- **转场**：0.46 短黑；0.766–0.800 由 III 的余烬/黑水过渡到 IV 的暗金脂体；0.95 之后 master 熄灭。

### Act III（shader-artist + type-designer + lead）
- 月：左（20%,22%）起步，0.555 前不动，随后滑向 (33%,29%)；冷银旧硬币，`mprog = smoothstep(.266,.969,local)`。
- 日：右缘暗琥珀/暗红炉口，0.555 前约 12vh，0.665 约 38vh，0.67 约 39vh，0.72 约 42vh，中心 92%→86%；暗红结壳、黑子、沸边、日冕压暗；0.68 后裂/冷/缩、灰烬烟幕；无亮橙球。
- 蜡像：无五官还愿蜡像，细索悬挂，腕上暗红命线；右半先油亮、焦糖化、熔塌；腰胯改浅灰褐粗布；0.69–0.75 胸裂空腔 + 焦芯；0.78–0.88 塌入黑水，空索/空钩；命线滑落入水，0.77 后无自顶垂下的红线；浅色蜡块/落滴在 g≥0.766 后收掉。
- 巨字「煎人寿」（type-designer 透明叠层，`#mega-gl`，z-index 11；粒子 canvas 自动 z-index 12；DOM `#mega` 仅作可读/回退，WebGL 就绪后隐藏）：
  - 平涂 `#E7D3A7`，焦边/接触影压到 0.010–0.030em；无渐变/描边/外发光/金滴/halo。
  - 点燃 `煎 0.600 → 人 0.628 → 寿 0.655`（各 0.021，0.675 三字全亮）；可读窗 0.675–0.715；
  - 炭化 0.715–0.768：`寿 → 人 → 煎`，哑光炭黑 + 细断续暗红灼缝、灰边/缺口；
  - 字身 0.760–0.771 熄灭；0.778–0.790 仅余四粒暗红/暗金小余烬（连通域定位真实「灬」四点），无 bloom/矩形光块。
  - 几何：横屏 `fs = min(.20W, .26H)`、字面中心 (50%,79%)；1440×900 字面约 x 26–74%、y 67–91%；竖屏 `min(.23W,.13H)`、中心 (50%,82%)；390×844 约 x 16–84%、y 77–87%；360×800 单行不裁切。
- 小字：`唯见` 左下 (14%,64%)；`月寒` (20%,32%) 月下；`日暖` (76%,33.5%) 日侧；`来` 0.555: (74%,44%) → 0.600: (61%,44.5%)（手机 76→60% / 44→45%），0.598–0.610 退场；屏上只于 0.675 前保留这些字，0.675 后可读窗内只剩巨字。

### Act IV（shader-artist + lead text）
- 肥：左下暗金脂体（x 0.02–0.44, y 0.68–1.0），从黑里涨出、0.79–0.85 胀 10–15%，之后凝/哑/沉；不规则、低亮油光，无球形高光/金蛋；文字「食熊则肥」横排压在其上（0.790 起，0.834 全显，0.856–0.880 退）。
- 瘦：x≈0.90、y 0.10–0.80 的一根 1px 冷白细线（#CFCBC2 35–55%），微颤渐细，0.44–0.60 退场；竖排「食蛙则瘦」压在其上（0.800 起，0.835 全显，0.858–0.882 退）。
- 空龛：x=50%、y 26–74%、宽约 19%W、内 #050505；冷灰边光仅左缘/下沿、断线、10–18%；无圣光/神像。
- 空黑漆杯：约 (50%, 67.5%)，半宽约 8.5%W，暗红内壁 #5A1F18、冷光杯沿；空。
- 轨道：中心 (50%,52%)；外圈 rx 30%W / ry 7.5%H、内圈 rx 17%W / ry 4.5%H；1px 细线、反向慢转、0.72–0.90（local）减速到停；去掉环上亮点；两圈都画在龛之后，不横切龛内。
- 中心「几乎亮一次」：local 0.80–0.90（global 0.918–0.934，峰值约 g0.926）微亮后失败；全程无明亮中心。
- 神问：`神君何在？` 居中 19vh；`太一安有？` 居中 82vh；位于龛上/龛下；0.934–0.948 退；0.95 纯黑。
- 指针冷灯：照亮空龛/杯沿；不影响文字对比。

---

## 4. 字体、巨字与可读性

- 显示字体：`KZSerifHeavy`（内嵌 Source Han Serif SC Heavy；OFL 1.1），用于标题、巨字、释文标题、终章。
- 正文诗字为平涂骨白/冷灰/暗金，无渐变/发光；第二幕「青天高」`clamp(60px,8.2vw,142px)`、「黄地厚」`clamp(56px,7.6vw,132px)`；第三幕小字与第四幕文字位置/时间见 `docs/type-system.md` 与 `src/app.js` 的 `LINE_DEFS`。
- 巨字与池面反光：为保证对比度，池面反光峰值控制在 L≤.10 左右；巨字可读态 `#E7D3A7`。
- 画布上的小字（HUD 英文小标 8px）为装饰性 `aria-hidden`，不影响主线；已提亮至约 3:1 以上，主要信息同时由中文标签提供。

---

## 5. 性能与降级

- 两张 WebGL2 画布：主场景（含 post）与透明巨字叠层（z 11 / 粒子 z 12）；HUD/控件 z 50。
- 主渲染器：RGBA8 FBO + additive 合成 + post；`uRes` 随画布实际像素。
- 画质：
  - `?q=high|med|low`；默认桌面 high、手机 med；真实设备自动降档（42fps 以下降分辨率、57fps 以上回升），`headless/webdriver` 与 `still` 默认关闭自动降档以便截帧可复现。
  - DPR 上限 1.5（high）/1.25（med）/1.0（low）；像素预算桌面 2.6M / 手机 1.35M；`still` 仅在 dirty 时重绘。
  - **软件渲染（SwiftShader/llvmpipe）**：空闲 >0.6s 时后台每 ~420ms 画一帧，交互/滚动时恢复全速；这只影响无 GPU 的测试/远程环境，真实 GPU 不受影响。
- 无 WebGL2：`html.no-webgl` + CSS 光影 fallback；DOM 巨字回退；诗、滚动时间轴、控件、释文、声景仍可用；`getState().webgl = 'fallback'`。
- 上下文丢失：`webglcontextlost` → 进入 fallback；`webglcontextrestored` → 重新编译程序与 FBO。
- 纯软件渲染下 Act III 单帧成本高（数秒至数十秒），是 QA 环境限制，不代表真实 GPU 表现；最终 QA 在 SwiftShader 下以 `q=low` 完成功能/离线/截图验证。
- 已知取舍：
  - 巨字与主场景分开两张画布，未合并到同一 FBO；减少耦合，也更便于独立降级。
  - 后处理为单 pass 近似（8 点 bloom + 色散），未做真实多 pass 景深/泛光。
  - 巨字叠层的粒子为 Canvas2D（约 ≤110 粒），会随 p 确定性分布；pause 时暂停。
  - 源文件 `src/shaders.js` 保留占位 solar/fate（当 `art-shaders.js` 缺失时兜底）；正式构建始终使用 `art-shaders.js`。

---

## 6. 验证

- QA 最终报告：`qa/report.md`（若存在）/ `qa/audit-final/`；关键帧 `qa/shots/final/`、`preview/`。
- 已测（Chrome 159 + SwiftShader，file:// 自包含）：无外部请求、WebGL2 ok、字体加载、无 console/page error、滚动/暂停恢复/键盘/释文/声音/重历/无 WebGL/移动端/reduced-motion；终章 0.96/0.97 纯黑、0.985 终章卡；`file://` 直接双击可运行。
- 真实 GPU 帧率与 Safari/Firefox 视觉回归未在本机完成；建议在目标设备上再走查一遍巨字与 Act III 的亮度、声音解锁与 360px 布局。

---

## 7. 艺术家附录（shader-artist）：原型、可调项与直出验证

> 以上 §1–§6 为 lead 的整站整合记录；本节由 shader-artist 补充，专注于 `prototype/shader/` 的独立原型、GLSL 可调项、构图/时间表与离屏直出验证。两者如有出入，整体整合以 §1–§6 与 `index.html` 终版为准；单幕视觉/参数以本节与 `prototype/shader/glsl/*.glsl` 为准。

### 7.1 独立预览与重建

| 产物 | 路径 |
|---|---|
| 第三幕 / 第四幕独立预览 | `prototype/shader/act3.html`、`prototype/shader/act4.html`（自包含、file:// 可开，互相有链接） |
| 可粘贴 GLSL | `glsl/common.glsl`、`act3.glsl`、`act4.glsl`；`act3.bundle.glsl` / `act4.bundle.glsl` = common + 对应幕（无 prelude/main，依赖 `toStage` 等 helper） |
| 完整独立 fragment shader | `glsl/act3.frag`、`act4.frag`（prelude + common + act + main，含 uniform 声明，可直接喂 WebGL2） |
| 页面源码与构建 | `src/{template.html,player.css,player.js}`、`build.mjs` → 生成 HTML / frag / bundle / `tmp/*.frag` |
| 截图（直出） | `prototype/shader/shots/`：`act3_desktop_g*_p*_1440x900.png`（12 帧）、`act3_mobile_*_390x844.png`（7 帧）、`act4_desktop_*`（10 帧）、`act4_mobile_*`（6 帧）与 4 张 `overview_*.png`；文件名同时含 global g 与 local p |
| 离屏渲染工具（无需浏览器） | `tools/glrender.py`（ANGLE libEGL/GLES3 via Electron runtime DLLs，纯 Python ctypes）、`tools/preview.py`、`tools/render_shots.py` |

重建：
```powershell
cd prototype/shader
node build.mjs                 # 生成 act3.html / act4.html / glsl/*.frag / glsl/*.bundle.glsl / tmp/*.frag
python tools/render_shots.py   # 重新直出 shots/（桌面+手机+overview），约 15–25 秒
```
（本机 Node/Python 用 `.dsh` runtime 绝对路径；不依赖 npm 包、网络或系统 Chrome。）

独立预览页参数：`?p=0..1`（local）· `&still=1` 冻结时间（默认 `t=6`，可 `&t=`）· `&ui=0` 隐藏面板 · `&q=low|med|high` · `&dpr=` · `&mx=&my=`（-1..1 冷灯/视差）· `&guides=1` 构图辅助线 · `&debug=1` HUD+console · `&auto=1` 自动推进 · `&adapt=0` 关自适应。就绪：`window.__ready=true` 与 `<html data-ready="1">`（第 3 个 rAF 后）；API：`window.__proto.{setProgress,setPointer,snapPointer,setPaused,setQuality,getState}`；失败时 `window.__error` + `#fallback`。键位：空格暂停、←/→ 调 p（Shift ±0.05）、H 藏面板、D debug。

### 7.2 入口、依赖与输出（与 §2 一致，供维护者速查）

- `vec3 sceneAct3(vec2 uv, float p, float time, vec2 pointer, float aspect, float quality)`；`sceneAct4` 同签名。
- `uv`：y=0 在顶（CSS 方向）；`pointer`：-1..1，x 右 y 上；`p`：幕内 0..1；`quality`：0/1/2（Act III 只控落滴条数 10→7；Act IV 未用）。
- 只依赖 `common.glsl`（含 `toStage`）；不读全局 uniform（AA 用 `fwidth(uv.y)`）；输出 clamp 后 sRGB 0..1、无 HDR。
- 输出已含：shoulder、暗角（III 0.66 / IV 0.70）、约 3% 颗粒（`#define ACT_NO_GRAIN` 可关）、dither、第三幕底部安全区压暗（在叠加池面/滴/红线之前执行：`col *= mix(1.0, 0.14, safe)`，桌面 `safe = smoothstep(0.58, 0.65, uv.y)`）；第四幕内建近黑基调与渐灭。
- `finish(uv, col, time, grainAmt, vigAmt, safe)` 可调；若宿主重做暗角/压暗，改场景内调用与安全区乘数即可。

### 7.3 第三幕最终节奏与参数（local p；global g = 0.47 + 0.32p）

| local | global | 事件 / 实现 |
|---|---|---|
| 0.000 | 0.470 | 暗场；月 (20%,22%) 出现；12vh 暗日自右缘进入 |
| 0.0625 | 0.490 | 蜡像显形（x53%，y8–55%，高 47vh）；命线垂水；水线 80% |
| 0.266–0.406 | 0.555–0.600 | 热锋自右→左（`bandLocal = mix(0.28,-0.34, clamp((p-0.255)/0.19))`）；右臂下垂（`droopR`）；右半先油亮；日 12→23vh |
| 0.42–0.625 | 0.604–0.670 | 熔线入腿（`frontBase` 0.42→0.72 升到 −0.14，右高左低）；右半焦糖/炭化，左半保持苍白；日 23→39vh；月 20→26.4%, 22→25.5% |
| 0.655→0.86 | 0.680→0.745 | 日衰 `decayAmt`：裂纹、暗化、缩 12%、冕/边冷却、灰烬烟幕 |
| 0.685→0.745 | 0.689–0.708 | 胸裂空腔（`cov`）；空腔中心 (0.012,0.206)、半径 0.066–0.083 local；焦芯+余烬+灰烟 |
| 0.82→0.88 | 0.732–0.752 | 命线自腰滑落入水；重滴 0.845–0.885（g0.740–0.753）落水；空索/钩出现 |
| 0.86–0.965 | 0.745–0.779 | 水面暗红浮线；0.878–0.92 冷月一瞥；`embGate` 0.70–0.86 水中余烬；落滴 0.875–0.925 淡出；挂滴在 cut>0.36 后不再生成 |
| 0.9375 | 0.770 | 无空中蜡滴、无自顶红线；空索+钩、暗红浮线将尽、池面几粒余烬、裂烬暗日+灰烟、冷月 |
| 0.955→1.0 | 0.776→0.790 | 线性渐隐到纯黑（p=1.0 输出 0） |

- 太阳节奏函数 `sunGrow(p)`（直径）：g0.555 前 12vh；0.60≈23vh；0.665≈38vh；0.67≈39vh；0.72≈42vh；中心 x 92%→（0.65 前）86%，y 42%。月 `mprog = smoothstep(0.266, 0.969, p)`。
- 蜡像半冷半熟：`cookAmt = smoothstep(mix(0.76,0.34,side), mix(0.93,0.56,side), p)`；`oilAmt = smoothstep(mix(0.46,0.27,side), mix(0.62,0.42,side), p)`（`side = smoothstep(-0.08,0.10,q.x)`）。空腔/焦糖/炭/油光/鼓泡/粗布/旧泪均在该分支内。
- 冷灯：`lamp = smoothstep(0.10,0.55,|pointer|)`，位置 `ptrPos = vec2(ptr.x*aspect*0.5, ptr.y*0.5)`；对蜡像加冷光 `Lp` 并降低局部 `cookAmt/oilAmt`（挡热）；景深 `sunSoft/moonSoft` 随 `ptr.x` 互换；视差：月 −0.012/+0.006、日 +0.010/−0.006、蜡像 +0.008/+0.010（stage/指针单位）。
- 可调入口：`layout3()`（全部坐标/半径/安全区）、`SUN_* / MOON_* / WAX_* / CLOTH_* / CARAMEL / CHAR / EMBER* / RED_THREAD`、`sunLayer` 的 `e` 与冕系数、`moonLayer` 的 `MOON_LIT` 与坑权重、`frontBase/sunGrow/heatFrontX`、`threadSlip/threadRem`、水面系数与 `mix(1.0, 0.14, safe)`。

### 7.4 第四幕最终节奏与参数（local p；global g = 0.79 + 0.16p）

| local | global | 事件 |
|---|---|---|
| 0.00–0.22 | 0.79–0.825 | 脂体自左下黑中涨出（`rise`）；瘦线在右 |
| 0.0625 | 0.800 | 脂体可见（顶 ≈y0.78）；瘦线 x90%、y10–80% |
| 0.3125 | 0.840 | 脂体涨满（顶 y≈0.685，x 2–44%，y 68–100%）；小高光/油光 |
| 0.34–0.56 | 0.844–0.880 | `dull` 凝/哑/沉；`fatVis/thinVis` 0.44–0.60 退场 |
| 0.48–0.585 | 0.867–0.884 | 龛边光（`nicheVis`）；杯 0.50–0.61；双轨 0.47–0.60 |
| 0.594 / 0.719 | 0.885 / 0.905 | DOM 神君何在 / 太一安有（场景对应区域纯黑） |
| 0.6875 | 0.900 | 空龛+空杯+双轨完整；中心不亮 |
| 0.72–0.90 | 0.905–0.934 | `rotEnv` 1→0，轨道减速到停；中心「几乎亮一下」在 0.80–0.90（峰 0.85≈g0.926） |
| 0.86–0.975 | 0.928–0.946 | 整体渐灭（`fade = 1 − smoothstep(0.86,0.975,p)`）；g0.94 峰值 0.17、99.7% 像素 <0.035 |
| 1.000 | 0.950 | 纯黑（p=1.0 输出 0）；之后无雾 |

- 龛边光：`rim = exp(-sq(d/(1.35px+0.0006)))`；`lit = 0.14 + 0.86·pow(max(dot(g, normalize(-0.84,-0.54)),0),1.3)`；`brk = 0.42+0.58·smoothstep(0.32,0.64,vnoise(...))`；`rimCol = (0.64,0.67,0.70)·rim·(0.030+0.260·lit·brk)·nicheVis` → 左缘 ~12–17%、下沿 ~8–11%、右/顶 ~3–6%。
- 轨道：外圈系数 0.255、内圈 0.245（色 0.54,0.57,0.60；叶瓣 `b = 0.60+0.40cos(...)` / `0.56+0.44cos(...)`）；线宽 0.85px/0.80px；`tilt1 = 0.10+0.20 sin(ang1)`、`tilt2 = -0.12-0.19 sin(ang2+0.7)`（反向小幅进动）；绘制于龛之前，被龛内黑遮住。
- 中心微亮：`q=clamp((p-0.80)/0.10)`，`glim=sin²(πq)`；中心两尺度冷晕 0.055/0.075 + 杯沿 `rimGlow = 1+0.10·glim`。
- 脂体：`A4_FAT_D/M/HI`、`emis 0.62`、`sheen 0.115`、`sp1 0.64/sp2 0.105`；泡泡 4 个、半径 0.095×[0.22 鼓→0.78–1.0 破]；`fatVis = intro·(1−smoothstep(0.44,0.60,p))`。
- 瘦线：`thinC` (90%,45%)、`thinHalfH=0.35`；`widthN = mix(1,0.52,smoothstep(0.06,0.52,p))`；`lc = #CFCBC2·(0.44+0.16·pulse)`；第二根细丝在 y 中段分叉。
- 指针：`ptrPos`；`lampEdge = lamp·exp(-sq(|sp−ptrPos|/0.19))` 提亮龛边/内沿。
- 可调入口：`layout4()`（含手机布局）、`A4_*` 色板、`nicheVis/cupVis/orbitVis/rotEnv/fade/glim` 窗口、龛边/轨道/杯/脂体/瘦线各系数。

### 7.5 手机竖屏（390×844）坐标速查

- 第三幕：月 (20%,15%)→(28.5%,19.5%)，直径≈15vw；日 (≈100%,29%)→(88%,29%)，直径 13→25vh（25vh≈54%W）；蜡像 x50%、y14–60%（高 46vh）；水线 80%；安全区 y0.655→0.72 压暗到 14%。
- 第四幕：龛 x50%±15%W、y25–66%；杯中心 (50%,≈0.611)、宽≈21%W；轨道中心 (50%,46%)，外 36%W×5.5%H、内 21%W×3.5%H；脂体 x2–46%、y72–100%；瘦线 x88%、y10–80%；问句留空 y≈0.16 / 0.80。
- 由 `layout3/4(aspect)` 中 `k = 1 − smoothstep(0.76, 1.16, aspect)` 自动切换/插值；`?guides=1` 可看框。

### 7.6 色板（最终）

| 项 | 值 |
|---|---|
| 日（结壳→暗红→暗琥珀→暗金边） | `#0b0605` → `#7A3020` → `#8A5A26` → `#C98C45`（最高光极小面积，约 0.02% 像素 >0.95） |
| 月（旧银） | 高光 `#B0B0AD`、中 `#8A8A88`、暗 `#1C1E20`、薄晕 `#7F8285` |
| 蜡 / 布 / 命线 | `#E6DDC9` / `#C9BDA3` / `#9A8C71`；焦糖 `#855226`–`#A8612A`；炭 `#110E0B`；布 `#8C8773`–`#A89C87`；命线 `#7A2E22` |
| 池面余烬 | `#F2C27A`–`#DB7A3D`（混后 ≤~0.23 亮度）；倒影 ≤~0.19 |
| 第四幕 | 冷 `#CFCBC2`；龛边/轨道 `#A4ABB0`–`#8A9096`（10–18%）；龛内 `#050505`；脂 `#8C6B35`（深 `#1F170C`，高光 `#D6B06B`），内光 `#A35E1F`；杯内壁 `#5A1F18` |

### 7.7 直出验证（离屏 GLES3 / SwiftShader，`time=6`）

- 编译：`act3.frag`/`act4.frag`/bundle 均经 ANGLE 编译链接通过（另：`(void)quality` 曾导致 GLSL 报错，已移除）。
- 黑占比（max-channel 亮度 < 0.035）：Act III g0.49–0.53 ≈ 91–92%，g0.60–0.68 ≈ 67–74%（日月+蜡像），g0.765–0.775 ≈ 75%，g0.79 = 100%；Act IV g0.80–0.86 ≈ 88–92%，g0.90–0.925 ≈ 95–96%，g0.94 = 99.7%，g0.95+ = 100%。
- 最亮：Act III 月高光 ≈0.58–0.60；蜡像暖侧高光少数像素 0.95–1.0（g0.67 约 0.02% 像素 >0.95，已比首版降低）；Act IV 杯沿 ≈0.70–0.75（g0.925 时 0.75，无 255 裁切），g0.94 峰值 0.17。
- 纯黑：`sceneAct3(p=1)`、`sceneAct4(p=1)` 输出 (0,0,0)（mean 0，100% 黑）。
- 画质：`quality=0` vs `2` 在 Act III p=0.71875/0.9375、Act IV p=0.6875/0.8125/0.84375 的 mean/黑占比/峰值完全一致（Act III 仅落滴 7 vs 10；Act IV 不用 quality）。
- 竖屏：`overview_act3_mobile.png` / `overview_act4_mobile.png` 已逐帧目检（月/日/蜡像/水线/龛/杯/轨道/脂/线/留空不重叠）。
- 真实浏览器：由 qa/lead 在 Chrome 159 + SwiftShader 与最终 `index.html` 验证（见 §6 与 `qa/report.md`）；主要结论：Act III 0.54–0.70 与 0.77 通过，Act IV 0.90–0.94 通过，Act IV 在 0.925 的「几乎亮一下」、0.94 渐隐、0.95 纯黑须以最终整帧复核。
- 直出工具：`python tools/preview.py --frag tmp/act3.frag --outdir tmp --prefix x --ps "0.625,0.7" --size 1440x900`；`python tools/render_shots.py` 重出 shots。
- **真实浏览器（shader-artist 用 qa 的 `tools/shot.mjs` + 共享 CDP Chrome 159 / SwiftShader 实测，2026-12-26 14:00–14:10）**：`shots/browser/` 内 9 张页面截图，全部 `errors=0`：
  - `act3` 桌面：`?p=0.625&still=1&ui=0&q=high`（与直出图一致）、`?p=0.9375`（g0.77：空索/钩、无空中蜡块、无自顶红线、池面余烬）、`?p=0.625&...&mx=0.9&my=0.5`（指针冷灯+视差，与默认帧对比见 `compare_pointer_full.png` / `compare_pointer_effigy.png`）、`?p=0.625&guides=1&ui=0&q=low`（构图辅助线正常，见 `act3_guides_1440x900.png`）、带面板 UI（`act3_g0.67_UI_1440x900.png`；面板排版、滑杆、按钮、画质下拉、第四幕链接正常）。
  - `act3` 手机 390×844@DPR2（`act3_g0.67_p0.625_390x844.png`，宽 780 像素）：竖屏布局（月左上/日右缘/蜡像居中/水线 80%）正常。
  - `act4` 桌面：p=0.3125（g0.84 脂体+瘦线）、p=0.6875（g0.90 龛+杯+双轨）、p=0.84375（g0.925 中心几乎亮一下）；手机 390×844@DPR2 p=0.6875（`act4_g0.90_p0.6875_390x844.png`）——全部 errors=0，与直出图一致。
  - 真实浏览器发现并已修复一个页面级 bug：`<script id="frag">` 标签后的换行会让 `#version 300 es` 落到第 2 行导致编译失败；现在模板让 `{{FRAG}}` 紧贴标签，`player.js` 也 `replace(/^\s+/,'')` 兜底（`glsl/act3.frag` / 构建产物本身不受影响；若有人另写内联 shader 请同样处理）。
  - SwiftShader/CPU 下首帧加载+编译约 20–30s、桌面 high 约 3fps（无 GPU 的测试环境限制，不代表真实 GPU）；`q=low` 明显更快。共享 Chrome 被 QA 批量占用时，带面板+guides 的单次截图曾因工具超时失败（`JOB_ERROR`，非页面报错）；拆开重跑 `guides` 截图即成功。
  - 另：QA 的 `tools/scenarios/shader-protos.json` 中 `JSON.stringify(...c.renderer.slice...)` 的 eval 在原型页上会因 `window.__qa.ctx` 里的 `renderer` 缺失而抛错（与我的页面无关；qa 修正 eval 即可批量跑）。

### 7.8 已知问题 / 限制（补充 §5）

1. **反向 `smoothstep(hi, lo, x)`**：约 26 处，用于 `1 − smoothstep(lo, hi, x)` 语义。ANGLE/SwiftShader/Chrome 与 Mesa 按标准公式计算，已实测通过；GLSL ES 规范在 edge0>edge1 时为未定义，若未来 Safari/Metal 回归出现异常，把这些调用改为 `1.0 - smoothstep(lo, hi, x)` 即可（语义等价）。
2. **第四幕轨道**：为保证两圈始终在龛两侧可读，采用 ±~0.2rad 的小幅反向进动 + 环上叶瓣游走 + 0.72–0.90 减速到停，而非绕中心整圈 360° 旋转；若必须整圈，改 `tilt1/tilt2` 为 `0.10+ang1` / `-0.12-ang2` 并接受内圈部分时段被龛遮住。环上"亮点"已全部去掉。
3. **第四幕无 `quality` 分级**；第三幕 low 只减少落滴条数（不改变结构）。
4. **蜡像为程序化 SDF**：无五官卵形头、简化手足/布褶；更高雕塑细节需改走 canvas 形体纹理（未做）。
5. **太阳在最小时**（g≈0.49）为暗红小盘（约 12vh，位于 (92%,42%)），刻意低亮；如嫌不醒目可调 `sunLayer` 的 `intro` 或 `sunRamp`。
6. **第三幕 g0.775 仍保留月/死日灰烬烟/池面余烬**（AD 要求），由 local 0.955–1.0 收黑；整站另由 lead 的 `uMaster` 在 g0.936–0.951 收黑。
7. **直出图不含 DOM 巨字/粒子/UI/音频**；整帧见 `qa/shots/`。`shots/` 中 `g0.950/0.960` 两张为 p=1.0 的纯黑帧（校验用，文件仅数 KB）。
8. **安全区/留空坐标与排版耦合**：终版 DOM 已对齐（type-designer 核对 `docs/type-system.md` §4.4/§4.5）；若后续改排版需同步 `layout3().safe0/safe1`、`player.js` 的 `buildGuides()` 并复测。
9. **独立预览页 UI** 仅由 shader-artist 做语法/构建校验；真实浏览器交互以 qa/lead 为准（`src/player.js` 修改后需 `node build.mjs` 重建）。
10. **性能**：第三幕像素成本显著高于第四幕；离屏 SwiftShader 下 1440×900 单帧约 0.05–0.1s（CPU），真实 GPU 未由我测；最终整站在 SwiftShader 下以 `q=low` 验证（见 §5/§6）。

### 7.9 关键审片节点（快照）

- Act III：`shots/act3_desktop_g0.490/0.530/0.600/0.670/0.680/0.700/0.720/0.745/0.765/0.770/0.775/0.790_*.png`；重点 0.67（日~39vh、蜡像半冷半熟）、0.70（胸裂空腔+焦芯）、0.72（塌落前）、0.745（重滴落水/空索）、0.77（空索/浮线/余烬/无空中蜡块）、0.775（余烬将尽）。
- Act IV：`shots/act4_desktop_g0.800/0.840/0.860/0.875/0.900/0.920/0.925/0.940/0.950/0.960_*.png`；重点 0.84（脂体+瘦线）、0.86（供品退）、0.875（龛初现）、0.90（龛+杯+双轨）、0.925（中心几乎亮一下）、0.94（渐隐）、0.95（纯黑）。
- 手机：`overview_act3_mobile.png`、`overview_act4_mobile.png`（390×844）。

### 7.10 维护指南（常见改动）

| 想改什么 | 改哪里 |
|---|---|
| 太阳更大/更小/更早胀 | `act3.glsl` → `sunGrow()`（或用 `L.sunR1`） |
| 太阳更暗/更红/去橙 | `SUN_*` 色板；`sunLayer` 中 `e` 权重、`SUN_GOLD` 项、`rim`/`corona` 系数、`decay` 系数 |
| 月亮更亮/更大/坑更明显 | `MOON_LIT`；`layout3().moonR`；`moonLayer` 的 `crater` 系数与 `mar` 区间 |
| 蜡像更苍白/更暖 | `WAX_*`、`litWarm/litCool` 系数、`body *= 0.88` |
| 熔得快/慢 | `frontBase()`、`cookAmt/oilAmt` 的 `mix(...)` 区间、`cutLine` 里 `0.13*hs` 的右倾幅度 |
| 空腔更早/更大 | `cov = smoothstep(0.685,0.745,p)`；`cc` 与 `vec2(0.066,0.090)` |
| 红线/落滴收尾时间 | `threadSlip/threadRem`、落滴 `actv` 的 `(1−smoothstep(0.875,0.925,p))`、`embGate` |
| 池面/余烬亮度（保护巨字） | 水面 `refl/ripples` 系数、`EMBER_HOT·0.23`、`mix(1.0,0.14,safe)` |
| 第三幕收黑时间 | `fade = 1 - smoothstep(0.955, 1.0, p)` |
| Act IV 龛/杯/轨/脂/线位置或尺寸 | `layout4()`（桌面/手机两套） |
| Act IV 龛边光/轨道亮度/中心微亮/收黑 | `rimCol` 系数、轨道 `0.255/0.245`、`glim` 窗口与幅度、`fade` |
| 安全区/辅助线 | `layout3().safe0/safe1`、`player.js → buildGuides()` |
| 颗粒/暗角 | `finish(...)` 参数；宿主统一颗粒用 `#define ACT_NO_GRAIN` |
