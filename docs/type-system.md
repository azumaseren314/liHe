# 《苦昼短》排版系统 · 巨型「煎人寿」灼烙叠层 · 交互与无障碍规范

> 负责人：type-designer（字体与交互设计师 / 空间诗学排版师）
> 版本：v2（2026-12-26，已并入 art-director 定稿与审片 01 的 P0/P1 修改）
> 范围：`prototype/type/`、`docs/type-system.md`。最终页面以 lead 的 `src/styles.css` + `src/app.js` + `src/kuzhou-mega.js` 为准；本文档是排版规格、可移植片段与已测结论。

---

## 0. TL;DR（给 lead / QA / art-director 的 10 条）

1. **巨字正式视觉** = `prototype/type/js/kuzhou-mega.js`（由 lead 复制为 `src/kuzhou-mega.js`）：透明 WebGL2 叠加层 + Canvas2D 余烬 + DOM 回退，**不画**日/月/池/蜡像，**不带**任何占位底图。
2. 视觉：**平涂苍白热金 `#E7D3A7`**（同色相、明度差 ≤8%）+ 窄而不规则的焦黑边（0.010–0.030em）+ 极轻接触影；**无描边、无外发光、无渐变字、无金滴、无金线勾边**。
3. 时间轴（全局进度 `p`）：点燃 **煎 0.600 / 人 0.628 / 寿 0.655**（各 0.021 → 寿在 0.675 已 100%）；可读窗 **0.675–0.715**；炭化 **0.715–0.768**（寿→人→煎，由右缘/上缘向内吃，哑光炭黑 `#141110–#2A1D14` + 稀疏断续暗红灼缝）；字身 **0.760–0.771** 熄灭；**4 粒灬小余烬 0.754–0.790**（暗红芯 + 暗金边，10–18px，无 bloom）；0.775–0.790 近黑。
4. 几何：横屏 `fs=min(20vw,26vh)`、字面中心 `(50vw,79vh)` → 1440×900 字面约 **x 26–74%、y 67–91%**；竖屏 `fs=min(23vw,13vh)`、中心 `(50vw,82vh)` → 390×844 约 **x 16–84%、y 77–87%**。**不改** shader-artist 场景布局；字底 ≤93%。
5. 接入三步：① 页面 `<canvas id="mega-gl" aria-hidden="true">` 放在场景 canvas 之上、HUD 之下（z-index 大于场景、小于 HUD+控件）；② 引入 `kuzhou-mega.js`；③ 在进度/暂停变化时调用 `setProgress(p)` / `setPaused(bool)`。**几何/纹理构建全自动**。
6. 字体：`@font-face "KZSerifHeavy"` → `assets/SourceHanSerifSC-Heavy.ttf`（lead 已复制；最终 base64 内嵌由 lead 做）；正文用系统宋体栈 + 等宽小标。**不内嵌 Noto Serif SC VF（25MB）**；细字（青天高/食蛙则瘦/来）在 Windows 用 Noto Serif SC VF 200–300，Mac 回退 Songti SC Light，其他回退 STSong/SimSun Regular（字形变粗时靠字距与透明度保「瘦」）。
7. 读序：不设整联字幕；第三幕是「唯见 / 月寒 / 日暖 / 来」分散为空间事件 + 巨字；完整诗仅在**释文**。第二幕青天高与黄地厚不同时在场，以「滚动才能读完」承担「不识」。
8. 控件：右上「声 · / 暂停·续行 / 重历 / 释文」四个真 `<button>`（≥44px、focus-visible）；**底部细横线燃芯**（非右侧竖线，lead + art-director 最终口径）；0.60–0.79 降为 40% 不透明度、0.95 熄灭。
9. 无障碍：`aria-pressed` / `aria-label` / `aria-keyshortcuts`、原生 `<dialog>` 释文、sr-only progressbar + 全诗、键盘 Space/P、R、G、M、Esc、`prefers-reduced-motion`、暂停锁滚、无 WebGL2 时巨字自动 DOM 回退。
10. 已测：`charred.html`（WebGL2/SDF/4 点识别/无 console error/1440·390·1920·360；QA 重跑 v2 16 张全部通过）；`index.html`（1440×900 / 390×844 / 360×800 关键帧 + 暂停/恢复/释文/终章/重历交互冒烟，无 error）；**art-director 已通过巨字叠层收尾（0.70 / 0.77 / 0.675）**。截图存 `prototype/type/shots/` 与 QA `qa/shots/proto/type/`。**已知问题见 §11。**

---

## 1. 交付物与文件树

```
prototype/type/
├─ index.html              # 全片空间化排版原型（序/一/二/三/四/尾声 + 控件 + 释文 + 移动端）；参考实现，非最终页
├─ charred.html            # 第三幕巨型「煎人寿」专项测试页（纯黑底、透明叠层、滑杆/播放/?p=&still=1&guides=1）
├─ css/type.css            # 原型样式（参考；最终以 lead src/styles.css 为准）
├─ js/kuzhou-mega.js       # ★ 可嵌入的巨字叠层模块（单文件、IIFE、无依赖、UMD 导出 window.KuzhouMega）
├─ js/app.js               # 原型的滚动时间轴/控件/释文/场景占位（参考）
├─ shots/                  # 实测截图（桌面 / 手机 / 巨字专项 / 交互）
├─ _lab/                   # 离线材质研究脚本（Python/Pillow+numpy，不随页面发布）；out3/ 为平涂 A/B 研究帧
└─ _test/                  # 早期字体/截图探测（可删）
docs/type-system.md        # 本文件
```

**不做什么**：不改 `index.html`、`src/*`、shader/sound/qa 目录；`_lab` 不参与最终构建；原型里的日/月/池/蜡像只是排版占位（`?scene=off` 可关），正式画面由 shader-artist 场景提供。

---

## 2. 如何运行与调试

```powershell
# 静态服务（QA 已起 127.0.0.1:4173 → D:\dhs）；或直接 file:// 双击 index.html / charred.html
# 桌面/手机确定性帧（截图、审片用）
http://127.0.0.1:4173/prototype/type/index.html?p=0.695&still=1
http://127.0.0.1:4173/prototype/type/index.html?p=0.985&still=1
http://127.0.0.1:4173/prototype/type/charred.html?p=0.695&still=1
```

| URL 参数 | 适用 | 含义 |
|---|---|---|
| `p=0..1` | 两页 | 全局进度；`charred.html` 只对 0.59–0.80 有意义 |
| `still=1` | 两页 | 确定性冻结：忽略滚动/指针、时间=0、CSS 动画与过渡关闭；`charred` 隐藏底部控制条 |
| `guides=1` | 两页 | 开发参考线：巨字 quad、字面安全区（x 25–75%、y 67–91%）；正常访问不出现 |
| `q=low|high` | 两页 | 巨字质量：low=纹理 cell 480、DPR≤1、粒子约减半、~30fps 上限 |
| `scene=off` | index | 关闭占位场景（只留排版+巨字叠层） |
| `motion=0` | index | 强制关闭视差/指针光/漂移（等同 reduced-motion） |
| `dom=1` | 两页 | 强制巨字走 DOM 回退（跳过 WebGL；测无 WebGL 降级/读屏回退） |
| `?p=` 不带 `still` | index | 载入后滚到该进度并继续可滚动 |

**就绪标志**：`document.documentElement.dataset.ready === '1'`（字体 + 巨字 SDF 构建 + 两帧渲染之后）；同时挂 `window.__ready = true`。
调试 API：`window.__type.getState()`（index）、`window.__megaState`（charred 快照）、`window.__mega` / `window.KuzhouMega.state`。
`index.html` 的 `data-act`、`data-progress`、`data-mega`（`webgl|dom`）、`data-mega-state`（`loading|ready|fallback`）可供自动化断言。

---

## 3. 设计原则（排版如何成为空间与物质）

1. **字是物，不是字幕**：每句诗按句读拆成空间事件——第一幕飞光是「光到字显」、第二幕天地是「阶梯上行/下沉」、第三幕「月寒/日暖」分居月下日侧、第四幕「肥/瘦」用字重字距方向对立。整联不整屏出现；完整诗在释文与 sr-only。
2. **一个拍一个焦点**：同一时刻最多一个最亮点、一个字组；辅助元素（弧、刻度、准星、英文小标）退后。
3. **黑是主角**：大面积近黑；文字只靠位置、字距、颜色与出现时机，不用卡片/边框/毛玻璃/渐变字/发光描边。
4. **不对称与尺度对比**：月左小、日右大；人 ≤8vh vs 天地满屏；神问比肥瘦小 2–4 倍。
5. **读序靠时间与运动**：`来` 是唯一会移动的字；巨字逐字点燃；滚动即读序。
6. **克制动效**：淡入 0.4–0.9s 等效用（本原型用 p 区间控制，约 0.01–0.03p）、位移 ≤8px（大字 ≤16px）、无弹跳/旋转/3D/故障/打字机。指针只做提灯与视差（≤10px）。

---

## 4. 全片时间轴（全局进度 p；对应 lead `app.js` BOUNDS）

| 幕 | 区间 | 说明 |
|---|---|---|
| 序 · 入昼 | 0.000–0.060 | 黑 ≥85%；标题、作者、英文、余烬、滚动提示 |
| I · 飞光 | 0.060–0.260 | 双「飞光」+ 弧线「劝尔一杯酒」+ 飞光入杯 |
| II · 天地 | 0.260–0.470 | 黑海提灯人；青天高阶梯上行；黄地厚阶梯下沉；断裂弧/准星 |
| III · 煎人寿 | 0.470–0.790 | 月出→月寒→日暖→来→巨字点燃→可读窗→炭化→灬小余烬→近黑 |
| IV · 命运 | 0.790–0.950 | 食熊则肥（横/重/左/沉）vs 食蛙则瘦（竖/细/右/浮）；空龛/空杯/轨道；两问；归黑 |
| 尾声 | 0.950–1.000 | 0.950–0.965 纯黑（仅声/释文）；终章卡 0.965 或停留 1.2s 后淡入；`再斟一杯` |

滚动行程：**1100vh**（`.scroll-space { height: 1100vh }`）。`p = scrollY / (scrollHeight - innerHeight)`；rAF 中用 `1-exp(-dt·6.5)` 阻尼（约 150ms 时间常数；reduced-motion 时直接吸附）。`?stll=1` 时忽略滚动。

### 4.1 序 · 入昼（0–0.06）

- 标题 `苦昼短`：**横排居中**，`clamp(48px, 7vw, 96px)`，`#DDD7CA`（实际呈现 `#E8E0CE` @0.94），字距 0.22em，`--font-display`（KZSerifHeavy→系统粗宋）。`y≈43vh`。载入后逐字淡入（0.12s + i·0.09s，0.95s，blur 8px→0，上移 0.1em）；重历后重播。
- 上 `李贺 · 790—816`（等宽 11px / 0.2em / 56%）；下 `BITTER DAYLIGHT`（等宽 10px / 0.38em / 56%）；位置由 `.prologue` 居中列控制（约 35% / 53.5%）。
- 余烬：`(50%, 60%)` 3px 暗金呼吸（4.2s 循环，opacity .42–.68）；`p 0.018–0.060` 向右上飘到 `(68%, 32%)`，成为第一幕「飞光（远）」，`0.052–0.064` 淡出。
- 滚动提示（fixed，`top: 78vh`，居中）：`慢慢向下 · 为光斟酒`（手机 `慢慢上滑 · 为光斟酒`）+ `SCROLL · MOVE · LISTEN` + 26px 细竖线/下移 2px 余烬（3.5s）；`p > 0.022` 淡出；`still` 时保留显示但动画冻结。
- 标题组整体：`p 0.030–0.058` 淡出并上移 ≤1.4vh；`p ≥ 0.064` 容器隐藏。
- 顶部：品牌/幕标常驻低对比；右上 4 控件。无卡片/无按钮/无 logo。

### 4.2 第一幕 · 飞光（0.06–0.26）

| 元素 | 桌面位置/尺寸 | 手机 | 颜色 | 出现 → 退场（p） |
|---|---|---|---|---|
| 飞光（远） | 中心 (62%, 32%)；`clamp(14px,1.1vw,16px)`，weight 300，字距 .4em | (62%, 29%) 13px | `#B8B7B1` | 0.066 / 错 0.018 / 0.020 → 0.186–0.212 |
| 飞光， （近） | 中心 (40%, 34%)；`clamp(30px,3.6vw,52px)`，weight 500，字距 .3em | (27%, 31%) `clamp(26px,8vw,34px)` | `#DDD7CA` | 0.100 / 0.022 / 0.026 → 0.184–0.212 |
| 劝尔一杯酒。 | 沿浅弧：劝(22,60) 尔(27,61.5) 一(31,63) 杯(35,64.5) 酒(39,66) 。(42.6,67.6)；`clamp(20px,2.4vw,34px)`，各字旋转 −8…+8°，字距由位置承担 | 劝(14,58) 尔(24,60) 一(33,62) 杯(40,64) 酒(46,66) 。(52,67.5)；`clamp(18px,5vw,24px)` | `#DAD5C8` | 0.152 / 错 0.009 / 0.012 → 0.228–0.255 |
| 飞光（光点） | 路径 (82,40)→(72,37.5)→(58,41.5)→(50,48)→(45.5,60)→(43,70) 悬停 0.222–0.232 → (40,75.5)；暖核 `#F0C27E` + 8px 晕 + 短尾 | (86,34)→(76,35)→(62,42)→(54,50)→(50,60)→(46,68)→(44,75) | 暖金 | 0.062–0.074 淡入；0.236–0.248 没入酒面；尾 0.218 后收 |
| 黑漆杯 | 中心 (40%, 76%)，宽 `clamp(122px,16vw,210px)`，椭圆口 + 暗红内壁 `#5A1F18` + 黑镜酒面 | (46%, 75%)，宽 38vw | 暗红/黑 | 杯 0.095–0.165；杯沿反光随光接近增强；酒面 0.228–0.240 闪亮（`#B8894A` 暗金）、之后余 0.36；涟漪 0.234–0.272 循环（`--cup-rip`）；整幕 0.252–0.270 淡出 |
| 台沿 | y=72%，4%–96% 冷灰 1px 渐隐线 | 同 | 冷灰 22–30% | 随场景 0.058–0.072 → 0.252–0.270 |

- 视差（`--px/--py` 最大 ±10/±8px）：远 0.35/0.25；近 0.7/0.45；弧由位置承担；杯/光点见 JS 位移。`reduced`/`still` 时归零。
- 指针灯：40vw 径向冷光（中心 ≈10% + 暖 5.5%），滞后约 130ms，指针静止 2.4s 淡出；触屏隐藏。
- 手机：远(62,29)、近(27,31) 同屏；杯 (46,75) 宽 38vw；弧 14–52vw；顶部 12vh 内无诗字。

### 4.3 第二幕 · 天地（0.26–0.47）

- 场景（占位）：天空 `#070C0E→#121A1C`、12 粒不闪远点、地平线（海面顶）`y=0.70 → 0.66`（0.300–0.355）→ `0.60`（0.400–0.445）；黑镜海；提灯人 (42%, 地平线) 高 8vh（手机 40%）；灯焰 2.6s 轻颤，0.446–0.456 熄灭；灯光/倒影随之收敛；岸沿冷灰。
- 提灯人/海面/地平线用 CSS 变量 `--horizonY`、`--humanX` 共享；`吾不识` 顶随 `calc(var(--horizonY) - 14.5vh)` 移动。
- 测量（占位）：以人为圆心的 140vmin 断裂弧（两圈 + 5° 刻度；`currentColor #8E8F8C`，不发光）；`p 0.285–0.318` 淡入；`0.30–0.355` 缓慢正转（≈460°/p），`0.355` 后失步（再转 900°/p、位移 +700/−520px、放大 1+2.2·(p−0.355)），内圈反向 1.35×；`0.384–0.402` 碎裂淡出；铅垂线自顶垂至人的 62% 处（0.30–0.335 入、0.438–0.458 出）；测深线 0.404–0.432 从脚边落 26vh；土层 0.400–0.446 浮现。
- 文字：

| 元素 | 桌面位置/尺寸 | 手机 | 颜色 | 出现 → 退场（p） |
|---|---|---|---|---|
| 吾不识 | **终版**（lead CSS）：left 23.5vw、top 55.2vh；`clamp(17px, 1.55vw, 26px)`，w300，字距 .58em。原型：左 36%、地平线−14.5vh、`clamp(22px,2.4vw,32px)`、.24em | **终版**：left 8vw、top 57.5vh、14px、字距 .38em。原型 左 38%、18–24px | `#D9D4C8` | 0.268 / 0.010 / 0.022 → 0.448–0.462（终版以 lead app.js 为准） |
| 青天高 | **终版**（lead CSS）：`clamp(60px, 8.2vw, 142px)`，w300；阶梯左上角定位：青(12vw, 29vh)、天(37vw, 17vh)、高(61vw, −1.2vh)（高顶微出画）；「高」上接出画细线。原型：`clamp(76px,10.2vw,158px)`、中心定位 青(57%,36%)/天(66%,24%)/高(75%,12%)、0.335–0.350 上移 5vh | **终版**：`clamp(54px, 19vw, 84px)`；青(5vw, 20.5vh)、天(35vw, 15.5vh)、高(64vw, 8.8vh) | `#C6CAC8` @ 90/78/66% | 0.302 / 0.010 / 0.016 → 0.372–0.392（**与黄地厚不同时在场**） |
| 黄地厚 | **终版**（lead CSS）：`clamp(56px, 7.6vw, 132px)`，w700，色 `#8f7c5e`；黄(9vw, 72vh)、地(35vw, 79vh)、厚(61vw, 86vh)；土层/暗角吞没。原型：`clamp(96px,12.6vw,190px)`、`#C8B89C`、中心定位 黄(50%,62%)/地(59%,74%)/厚(68%,86%)、0.432–0.446 下沉 4.2vh | **终版**：黄(4vw, 71.5vh)、地(33vw, 78.5vh)、厚(62vw, 85.5vh)（手机不裁切） | 终版 `#8f7c5e`；原型 `#C8B89C` @ 88/76/66% | 0.402 / 0.010 / 0.016 → 0.452–0.468 |
| 准星（光标） | 26px 环 + 84px 十字丝 + 2px 点 + 读数 `天高/地厚/人寿 —` + `UNMEASURED`；跟随指针（约 0.25 滞后） | 同（触屏按住/拖动出现） | 冷灰 `#A9AAA5`，读数 `—` 暗金 `#D8B680` | 0.295–0.464 且指针活动；静止 1.8s 后淡出；**永不出现数字** |

- 读序：先「吾不识」→ 滚动见「青天高」上移出画 → 退场 → 滚动见「黄地厚」沉入土中；全程「吾不识」在场，任何时刻都读不全这一联。
- **终版定稿（art-director 2026-12-26 收尾确认）**：青天高/黄地厚「天地满屏」大字**批准保留**；以 lead 终版 CSS 为准：**sky `clamp(60px, 8.2vw, 142px)`、earth `clamp(56px, 7.6vw, 132px)`、吾不识 `clamp(17px, 1.55vw, 26px)`**；底线：不再提亮/加 glow（当前已够）。art-direction §6.2 的 32/30/27px 小字表值作废。`src/styles.css` 为终版唯一来源；本原型的大字（10.2vw/12.6vw）仅作参考台，数值与终版不同。
- 手机不裁切、阶梯 x 0.20–0.86 内；与顶栏/燃芯不重叠。

### 4.4 第三幕 · 煎人寿（0.47–0.79）— 文字部分

| 元素 | 位置/尺寸 | 颜色 | 出现 → 退场（p） |
|---|---|---|---|
| 唯见 | 中心 (14%, 64%)；`clamp(14px,1.45vw,19px)`，w400，字距 .26em | (12%, 65.5%) 13px | `#B8B6AE`@86% | 0.474 / 0.008 / 0.020 → 0.600–0.612 |
| 月寒 | 中心 (20%, 32%)，月在 (20%,22%) 正下方；`clamp(20px,2.4vw,32px)`，w300，字距 .24em | (18%, 25.5%) `clamp(16px,4.4vw,22px)` | `#CDD2D0`@92% | 0.497 / 0.009 / 0.020 → 0.635–0.665（月 0.555 才起步，不追字） |
| 日暖 | 中心 (76%, 33.5%)，日侧偏左上暗处；同字号 | (70%, 29%) | `#D8B680`@92% | 0.528 / 0.009 / 0.018 → 0.580–0.600（太阳胀大前退场） |
| 来 | 中心 x 0.74→0.61、y 0.44→0.445（smoothstep 0.555–0.600）；`clamp(34px,4.6vw,68px)`，w300，字距 .2em；手机 x 0.76→0.60、y 0.44–0.45、`clamp(28px,8vw,38px)` | 暖白 `#E6C894`@94%，下带暗影 | 0.553–0.568 淡入；0.598–0.610 淡出；滚动驱动、带阻尼；**全片唯一移动的字** |
| 煎人寿（巨字） | 见 §6；桌面字面 x 26–74%、y 67–91%；手机 x 16–84%、y 77–87% | 见 §6 | 点燃 0.600/0.628/0.655；可读 0.675–0.715；炭化 0.715–0.768；灬小余烬 0.754–0.790 |

- 读序：唯见 → 月寒（月下）→ 日暖（日侧）→ 来（随热锋由右往左，停在巨字上方 0.61）→ 煎（0.600）→ 人（0.628）→ 寿（0.655）→ 0.675 整句可读。**没有整联小字**；完整诗在释文。
- 场景（原型占位，正式由 shader 提供）：月直径 10vh（手机 14vw）冷银灰，0.555–0.78 由 (20,22)→(30,28)；太阳右缘 (92,42) 直径 12vh→42vh（0.525–0.69 胀大，0.69–0.775 衰变，0.775 熄，手机 x 86%、y 40%、13→25vh）；黑水线 79–80%；不设蜡像实体（原型里为抽象淡影+吊索+暗红线，明确非最终画面）。**正式整合时删除 `#scThree` 占位层，只保留文字+巨字叠层。**
- **终版 shader 收尾（shader-artist 最终同步）**：g≈0.766 后空中不再有落滴；g≈0.75 后红线不再从顶垂到水（滑落入水，水面留一小段暗红浮线约 1 秒，被冷月勾一下即沉）；细索空钩保留；池面余烬 g≈0.70 后渐显（≤约 0.23 亮度）；「煎」底部四点余烬归巨字叠层（模块 4 粒小余烬）。因此**不需要**再为「落滴在字前」补粒子。
- shader-artist 最终安全区：y 0.60–0.93 压暗；巨字顶 0.67、底 0.91 均在安全区；池面反光在字区建议 ≤L 0.10（见 §9 对比度；终版整帧已由 art-director 复核通过，0.70 后池面余烬可略亮，但请保持可读窗 0.675–0.715 的对比）。

### 4.5 第四幕 · 命运（0.79–0.95）

**文字设计：字重 / 字距 / 方向 = 肥瘦。**

| 元素 | 桌面 | 手机 | 出现 → 退场（p） |
|---|---|---|---|
| 食熊则肥 | **终版**（lead CSS）：横排、left 7vw、top 62.5vh；`clamp(46px,6.1vw,104px)`，w900，字距 .05em，`#d3b179`；无逗号；逐字 0.790 / 错 0.006 / 0.026 → **肥 0.834 全显**，out 0.856–0.880；0.852 起形态先归寂（变暗/下沉/脂体沉没）。原型：left 8vw、top 35vh、`clamp(40px,6vw,92px)`、带逗号，食/熊/则/肥 ×1/1.02/1.05/1.13 且逐字下沉，0.792–0.826 入、out 0.852–0.874 | 终版：top 64vh、`clamp(26px,7vh,44px)`；原型 top 25vh、`clamp(30px,10vw,46px)` | **终版：0.790 / 错 0.006 / 0.026 → 0.856–0.880** |
| 食蛙则瘦 | **终版**（lead CSS）：**竖列**（全片唯一竖排诗行）、right 7.8vw、top 20.5vh；`clamp(32px,4.2vw,74px)`，w200，字距 .3em，`#cdd4d2`；无句号；in 0.800 / 错 0.005 / 0.022 → **4 字 0.835 全显**，out 0.858–0.882；0.852 后止颤、渐退。原型：x≈82%、top 16vh、`clamp(28px,3.8vw,56px)`，逐字 ×1/.95/.90/.84 + scaleX .95/.87/.74、字距递增、带「。」，0.818–0.850 全显、out 0.858–0.878 | 终版：top 22vh、`clamp(24px,6.5vh,38px)`；原型 top 31vh、`clamp(21px,5.6vw,28px)` | **终版：0.800 / 错 0.005 / 0.022 → 0.858–0.882** |
| 神君何在？ | 绝对居中，y=19vh；`clamp(20px,2.4vw,36px)`，w300，字距 0.36em（含 `？`）；冷灰白 `#D5D1C7` | y≈19vh；`clamp(20px,5.4vw,28px)` | **终版**：in 0.880 / 错 0.003 / 0.016 → out 0.934–0.946（art-director 口径 0.885 出；取 lead app.js 终版） |
| 太一安有？ | y=82vh；同上 | y≈82vh | **终版**：in 0.898 / 错 0.0025 / 0.014 → out 0.936–0.948（art-director 口径 0.905 出；取 lead app.js 终版） |
| 冷白细线 | x=86%、y 10–72vh，1px，`#CFCBC2`@50%→；7.5Hz ±1.7px 轻颤（0.852 后收敛）；0.818–0.836 入、0.860–0.878 出；`reduced` 时静止（原型）。**终版 shader**：x=90%、y 10–80%，穿过「食蛙则瘦」竖排，g≈0.86 前退场 | x=87%，y 16–74vh（原型）；终版 shader x=88%、y 10–80% | 随场景 |
| 脂体/空龛/空杯/轨道（原型占位） | 脂体中心 (22%,71%)（手机 (24%,56%)），0.79–0.832 涨出、0.852–0.876 沉没；空龛心 (50%,27–73vh) 宽 14vw（手机 30–70vh 宽 42vw），0.876–0.892 冷光勾边、0.938–0.950 收光；空杯在龛底；两圈轨道 rx≈0.30W/ry≈6.6vh 与 rx≈0.17W/ry≈3.7vh，0.885–0.900 入、0.934–0.947 出；**中心 0.918–0.930 闪一下失败**；空吊环龛顶 | 龛 30–70vh 宽 42vw；轨道随龛缩放 | 场景 0.788–0.802 入、0.942–0.950 出 |

- **终版时间轴（art-director 定稿，`src/app.js` 为准）**：`fourHeavy` in 0.790 / stagger .006 / dur .026 → `肥` 0.834 全显；`fourThin` in 0.800 / stagger .005 / dur .022 → 4 字 0.835 全显（`瘦` 0.837）；`out`：肥 0.856–0.880、瘦 0.858–0.882；**两味同屏全亮 ≈0.835–0.856（肥）/ 0.858（瘦）**；0.852 起「形态先归寂」（脂体/细线停颤、变暗），文字到 0.856–0.882 渐退——这是有意的重叠，不冲突。`fourQ1` 0.880 / .003 / .016，`fourQ2` 0.898 / .0025 / .014，out 0.934–0.946 / 0.936–0.948。**原型的 0.850–0.858 仅原型，终版按 app.js，不冲突、不用改原型。**（art-director 原话）
- **终版场景坐标（shader-artist 2026-12-26 最终同步，供 DOM 排布核对）**：
  - 桌面 1440×900：空龛 x=50%、宽≈19%W（x 40.5–59.5%）、y 26–74%，内 `#050505`，冷边光只勾左缘/下沿，g≈0.868 显形、0.90 全显；空黑漆杯中心 (50%, 0.675)，杯沿 y≈0.634–0.682、杯脚落龛底 0.738，宽≈8.5%W，内壁暗红 `#5A1F18`、冷光勾边；轨道绕 (50%, 52%)，外圈 rx 30%W / ry 7.5%H、内圈 rx 17%W / ry 4.5%H，反向慢进动，g≈0.87 起显形、0.905–0.934 减速到停，中心只在 g≈0.925 有一下很淡的「几乎亮」；肥体 x 2–44%、y 68–100%；瘦线 x=90%、y 10–80%（穿过「食蛙则瘦」竖排），g≈0.86 前退场；**神君何在 y≈0.19 与 太一安有 y≈0.82 两行区域纯黑无遮挡**；0.79 以下除杯脚/轨道弧外为黑，文字可读；0.95 黑。
  - 手机 390×844：龛 x=50%、y 25–66%、宽 30%W；杯中心 (50%, ≈0.611)、杯沿 y≈0.58–0.63；轨道中心 (50%, 46%)，外圈 rx 36%W / ry 5.5%H、内圈 21%W / 3.5%H；肥体 x 2–46%、y 72–100%；瘦线 x=88%、y 10–80%；问句留空 y≈0.16 与 0.80。
  - 结论：lead 终版的 `食熊则肥`（left 7vw, top 62.5vh）在肥体上方、`食蛙则瘦`（right 7.8vw, top 20.5vh）沿瘦线右侧，均不与龛/轨道冲突；神问 19/82vh 落在纯黑区。
- 手机排布（原型）：食熊则肥 上半左侧、脂体 (24%,56%)；食蛙则瘦 右上、细线 x 87%；空龛居中 30–70vh；神问 19/82vh；顶 12vh / 底 10vh 留白；无横向溢出。终版手机以 lead CSS + shader 手机坐标为准（见上）。
- `？` 保留；`神君/太一` 两问夹空龛；中心永远不亮。

### 4.6 尾声（0.95–1.0）

- 0.950–0.965：黑场，DOM 文字/scene 全部收；`html.is-blackout` 只留右上 `声` 与 `释文`；燃芯 0.95 熄灭。
- 终章卡（`p ≥ 0.965` 或 `p ≥ 0.955` 并停留 1.2s；`still` 时 `p ≥ 0.958` 立即显示；回到 `<0.94` 收起）：
  - `杯空，昼尽。` 居中 y=40%，`clamp(22px,2.4vw,34px)`，字距 0.18em，`#DDD7CA`@90%；
  - 40px 细线 y=46.5%；`苦昼短` 19px + `李贺 790—816` 等宽 11px + `BITTER DAYLIGHT` 等宽 9.5px 组（y≈51.5–56%）；
  - `再斟一杯` 按钮（真 `<button>`，1px 边 rgba(107,101,90,.55)，min-height 46px，`aria-label="再斟一杯：重新体验"`，内含小字 `REPLAY`）y=66%；
  - 顶部只保留 `声`、`释文`；`R` 可重历；`再斟一杯` → 黑幕 480ms → 回顶部并重播序；若声景开着则 `reset()`。
  - 终章卡可向后滚回：`p < 0.94` 收起。

---

## 5. 字体系统

### 5.1 字族与声明

```css
/* 展示/巨字/标题：思源宋体 Heavy（lead 已放 assets/SourceHanSerifSC-Heavy.ttf，2.4MB） */
@font-face {
  font-family: "KZSerifHeavy";
  src: local("Source Han Serif SC Heavy"), local("SourceHanSerifSC-Heavy"),
       url("assets/SourceHanSerifSC-Heavy.ttf") format("truetype"); /* 原型里相对路径为 ../../assets/... */
  font-weight: 900; font-style: normal; font-display: swap;
}
:root {
  /* 诗：克制的系统宋/明体栈；不加载 25MB 的 NotoSerifSC-VF */
  --font-poem: "Noto Serif SC", "Songti SC", "STSong", "Source Han Serif SC", "Source Han Serif CN",
               "SimSun", "Songti TC", "Noto Serif CJK SC", serif;
  --font-display: "KZSerifHeavy", "Source Han Serif SC Heavy", "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif;
  --font-mono: ui-monospace, "SFMono-Regular", "Cascadia Mono", "Consolas", "Menlo", "Liberation Mono", monospace;
}
```

- **为什么用 Noto Serif SC（系统可变字体）**：Windows 上 `NotoSerifSC-VF.ttf` 提供 200–900 连续字重，是「食蛙则瘦 / 青天高 / 来」的细体来源；Mac 回退 `Songti SC`（Light/Regular/Bold/Black）；Linux 回退 `Noto Serif CJK SC`；早期 Windows 回退 `STSong/SimSun`（仅 Regular：细字会变粗，但字距、字宽缩放、透明度与「瘦」的右移仍能读出肥瘦对比）。
- **为什么内嵌 Source Han Heavy**：巨字必须跨机一致、锐利、可离线；2.4MB 仅 3 个字用得上，lead 最终决定单文件 base64 内嵌（+约 3.3MB）或保留外部字体文件；**不内嵌 Noto VF**。
- 禁用：楷体、行书、草书、隶书、瘦金、书法体、斜体中文、3 种以上中文字体。英文全大写等宽、字距 0.24–0.38em、9–12px，不做翻译字幕。
- 日期统一 `790—816`。
- 英文小标只用于：题名 `BITTER DAYLIGHT`、幕标、序提示 `SCROLL · MOVE · LISTEN`、终章 `THE CUP IS EMPTY. THE DAY IS SPENT.`、`REPLAY`、释文五句英译；其余英文（如 `UNMEASURED`）仅作仪表装饰且 `aria-hidden`。
- 加载：`document.fonts.ready` + `document.fonts.load('900 100px "KZSerifHeavy"', '煎人寿')` 等；巨字模块在字体就绪后才建 SDF（最多等 1.8s，超时用当前可用字体）。字体失败时栈自动回退，不会空白。

### 5.2 字号/字重/字距总表（桌面 / 手机）

| 文本 | 桌面 | 手机 | 字重 | 字距 | 颜色（不透明度） |
|---|---|---|---|---|---|
| 序标题 苦昼短 | clamp(48px,7vw,96px) | clamp(44px,13.5vw,60px) | 900 | .22em | #E8E0CE (.94) |
| 序作者 | 11px | 11px | 400 mono | .2em | rgba(180,176,164,.56) |
| 序英文 | 10px | 9–10px | 400 mono | .38em | rgba(190,186,174,.56) |
| 序提示 | 13px | 13px | 400 | .14em | rgba(217,212,200,.7) |
| 幕标 中/英 | 12.5 / 8.5px | 11 / 隐藏 | 400 | .2em / .3em | rgba(201,198,189,.72) / rgba(142,143,140,.62) |
| 飞光（远） | clamp(14px,1.1vw,16px) | 13px | 300 | .4em | #B8B7B1 |
| 飞光（近） | clamp(30px,3.6vw,52px) | clamp(26px,8vw,34px) | 500 | .3em | #DDD7CA |
| 劝尔一杯酒 | clamp(20px,2.4vw,34px) | clamp(18px,5vw,24px) | 400 | .16em（位置） | #DAD5C8 |
| 吾不识 | **终版** clamp(17px,1.55vw,26px)（原型 22–32px） | **终版** 14px（原型 18–24px） | 300 | **终版 .58em**（手机 .38em；原型 .24em） | #D9D4C8 |
| 青天高 | **终版** clamp(60px,8.2vw,142px)（原型 clamp(76px,10.2vw,158px)） | **终版** clamp(54px,19vw,84px) | 300 | 位置阶梯 | **终版** #C6CAC8 90/78/66% |
| 黄地厚 | **终版** clamp(56px,7.6vw,132px)（原型 clamp(96px,12.6vw,190px)） | **终版** 同 19vw 系 | 700 | 位置阶梯 | **终版** #8f7c5e @≈.88（原型 #C8B89C 88/76/66%） |
| 唯见 | clamp(14px,1.45vw,19px) | 13px | 400 | .26em | rgba(184,182,174,.86) |
| 月寒 / 日暖 | clamp(20px,2.4vw,32px) | clamp(16px,4.4vw,22px) | 300 | .24em | #CDD2D0@.92 / #D8B680@.92 |
| 来 | clamp(34px,4.6vw,68px) | clamp(28px,8vw,38px) | 300 | .2em | #E6C894@.94 |
| 煎人寿 | min(20vw,26vh) | min(23vw,13vh) | 900 | 0.02em 内（SDF 排版 0.04em 字距） | #E7D3A7 / 炭 / 灼缝 |
| 食熊则肥 | **终版** clamp(46px,6.1vw,104px)（原型 40–92px ×1/1.02/1.05/1.13） | **终版** clamp(26px,7vh,44px)（原型 30–46px） | 900 | **终版 .05em** | **终版** #d3b179（原型 #D2AE72） |
| 食蛙则瘦 | **终版** clamp(32px,4.2vw,74px)（原型 28–56px ×1/.95/.9/.84） | **终版** clamp(24px,6.5vh,38px)（原型 21–28px） | 200 | **终版 .3em**（原型 0/.42/.58/.78em） | **终版** #cdd4d2（原型 #CFD3D1 .92→.66） |
| 神君何在？/太一安有？ | clamp(20px,2.4vw,36px)；y=19vh / 82vh | y≈19vh / 82vh；clamp(20px,5.4vw,28px) | 300 | 以 lead 终版 CSS 为准 | #D5D1C7@.88 |
| 终章 杯空，昼尽。 | clamp(22px,2.4vw,34px) | clamp(22px,6vw,28px) | 400 | .18em | #DDD7CA@.9 |
| 按钮/控件 | 12–13px | 12px | 400 | .1–.18em | 冷灰 64% → hover 金 |
| 释文正文 | 15px / 1.95 | 15px / 1.9 | 400 | .02em | #D8D3C7 |
| 释文诗 | 19px / 2.0 | 17px / 2.0 | 400 | .05em | #DED8CB |
| 释文注/英译 | 13.5px | 13.5px | 300–400 | .02em | 86% |

> **终版口径（art-director 2026-12-26 收尾确认）**：以 lead `src/styles.css` 为唯一来源。青天高/黄地厚「天地满屏」大字批准保留：**青天高 `clamp(60px, 8.2vw, 142px)`、黄地厚 `clamp(56px, 7.6vw, 132px)`、吾不识 `clamp(17px, 1.55vw, 26px)`**，不再提亮/加 glow；art-direction §6.2 的 32/30/27px 小字表值作废。表中「原型」列仅用于本参考台对照，与终版不同不影响交付。

### 5.3 逐字出现/退场规则（实现）

- 每个 `.ch` 由 JS 设置 `--a`（0..1）：`opacity: var(--a)`；`transform: translateY((1−a)·0.32em)`；`filter: blur((1−a)·0.10em)`；`p` 决定 `a = smoothstep(start, start+dur, p) · (1 − smoothstep(out0, out1, p))`。
- 标点 `.ch--dot` 额外 0.82 透明度；arc 的 `。` 为 0.7em 并略偏右下。
- 四幕「肥/瘦」用逐字内联 `--a`，另由 JS 对整组施加位移/缩放/亮度（见 §4.5）。
- `still` 时所有 CSS 动画/过渡关闭，`--a` 仍按 `p` 计算 → 任何 p 都是唯一确定帧。
- 对比度：`ch` 不应在可读窗口内低于有效对比度；见 §9。

---

## 6. 第三幕巨型「煎人寿」实现（核心）

### 6.1 方案结论：透明叠加 WebGL2 + Canvas2D + DOM 回退（不是纯 DOM，也不是把字合并进 shader）

| 方案 | 结论 | 原因 |
|---|---|---|
| A. 独立透明 WebGL2 叠层（采用） | ✅ | 与 shader 场景解耦：只画字+焦边+灼缝+余烬；共用 `p`；不重画日/月/池/蜡；透明叠加、无占位底图；性能只覆盖 1 个 quad（约 800×320 CSS px）+ ≤~110 个 2D 粒子；可单独测试（`charred.html`） |
| B. 把 glyph SDF 传入 shader-artist 的 fragment shader | 备选 | 融合最深（日珥透进字里），但需改对方 shader/纹理/uniform，排期与回归风险高；当前无必要 |
| C. 纯 DOM + CSS 渐变/文字遮罩 | 回退 | 可读、可达、零依赖；但无法做不规则炭化/灼缝/碎屑/连通域灬；仅作无 WebGL2 与首帧回退 |

**层序**：shader 场景 canvas（z 0–1）→ 文本 DOM（z 2）→ `#mega-gl`（z 11，透明）→ 粒子的 `.kuzhou-mega-fx`（z = 计算值+1 = 12）→ 燃芯/提示（3x）→ 终章卡（40）→ 暂停浮层（46）→ HUD/控件（50）→ 释文 dialog（top layer）→ 幕布/loader。
**请保证 HUD 与控件 z-index > 12**（lead 现稿已满足）。

### 6.2 像素几何

```
横屏 (H ≤ W·1.15)： fs = min(0.20W, 0.26H)；字面中心 cx=0.50W, cy=0.79H
竖屏 (H >  W·1.15)： fs = min(0.23W, 0.13H)；字面中心 cx=0.50W, cy=0.82H
quad（含 0.16em pad）：x = cx − 1.66·fs, y = cy − 0.66·fs, w = 3.32·fs, h = 1.32·fs
```

| 视口 | fs | 字面 bbox（实测/理论） | 备注 |
|---|---|---|---|
| 1440×900 | 234px | x 26.1–73.9%，y 67.3–90.7%；alphabetic baseline ≈ 88.1%H（CJK 字盒底 ≈ 90%） | art-director 定稿；与 lead DOM 版（x 25.3–74.7%，y 67–90.3%）几乎重合 |
| 1920×1080 | 280.8px | x ≈ 27.4–72.6%，y ≈ 67.3–90.4% | `w-p0.695` 验证 |
| 390×844 | 89.7px | x 15.6–84.4%，y 77.2–86.8% | 单行、不裁切；底部远离燃芯 |
| 360×800 | 82.8px | x ≈ 15.5–84.5%，y ≈ 77–87% | 320px 仍可放下（约 73.6px/字，222px 宽） |

- 三字**共用基线**：用 Canvas `actualBoundingBoxAscent/Descent` 求三字并集墨迹框，整体在 em 格内垂直居中；「人」做 −3.5% 光学校正（1.0 / 0.965 / 1.0）以免显大（墨迹高度差从 0.8%→3.5% 以内，视觉均衡）。
- 与 lead 现有 `.mega` DOM（`left:50%; bottom:9vh; font-size:clamp(96px,min(20vw,26vh),300px)`）在 1440×900 几乎完全重合；整合时 DOM 仅回退/读屏，WebGL 就绪后模块把它隐藏（`visibility:hidden`），销毁时恢复。
- 不改 shader-artist 画面；字底 91% ≤ 93% 安全线。

### 6.3 时间轴（全局 p；`TIMELINE` 导出）

| 事件 | p | 说明 |
|---|---|---|
| 叠层淡入 | 0.598–0.604 | galpha 0→1 |
| 煎 点燃 | **0.600–0.621** | 焦黑轮廓+灼缝先显，随后字面亮起（非金线描边→填金） |
| 人 点燃 | **0.628–0.649** | 同上 |
| 寿 点燃 | **0.655–0.676** | 0.675 时点燃进度 95.2%，字面已达 99.7%（可读）→ 0.676 完全 |
| **可读窗** | **0.675–0.715** | 三字完整、平涂、窄焦边；不移动/不抖/不换行；无新字 |
| 炭化 寿 | 0.715–0.743 | 由右缘/上缘向中心吃；哑光炭黑+稀疏灼缝 |
| 炭化 人 | 0.728–0.756 | 反向顺序：寿→人→煎 |
| 炭化 煎 | 0.742–0.768 | 左端最后 |
| 字身熄灭（含灬笔画） | 0.760–0.771 | `lifeFade = 1 − smoothstep(0.760,0.771,p)` |
| 灬小余烬 | 0.754–0.790 | 4 粒 Canvas2D 小余烬（见下）；0.778–0.790 渐熄 |
| 整层淡出 | 0.774–0.790 | 与上重叠；0.775 后仅 4 粒余烬，0.790 全黑 |
| 灰化侵蚀 | 0.756–0.790 | 边缘噪声侵蚀；灰边自 0.730 起 |

- 逐字点燃：`I_i = smoothstep(0,1, clamp((p−T_i)/0.021))`；字面 `paleReveal = smoothstep(0.25, 0.92, I − 0.10(n1−0.5) + 0.04(n2−0.5))`；焦边 `charReveal = smoothstep(0, 0.26, I − 0.10(1−gy) − 0.10(n1−0.5))`。→ 低 I 时只见焦黑边/灼缝，I≈0.5 时字心亮起、I→1 全亮。
- 逐字炭化：`C_i = smoothstep(0,1, clamp((p−C_i)/dur_i))`，`charDepth = baseDepth + C·(0.21 + 0.045·localX + 0.02·(1−gy)) + noise`；`charred = 1 − smoothstep(−0.010, 0.010, sd − charDepth)`。localX/gy 使右侧与上方先吃。
- 0.77 只有四点：字身已由 `lifeFade` 收掉；Canvas2D 画 4 粒 **暗红芯 (#a83818) + 暗金边 (#c48240)** 的小余烬，锚点 = SDF 构建时对「煎」字格做连通域分析得到的 4 个底部点笔画质心（`dotsFound=4`；按 x 排序）；每粒半径约 3.7–4.5px（desktop，含柔边视觉 10–18px；手机按 fs/234 缩放），`dcTimes=[1.0,0.74,0.88,0.6]` 让其中两粒更暗；0.760 后随年龄上浮 4.5–8.4px、轻微横摆；alpha：外晕 0.16、煤体 0.62、芯 0.62（均乘 life 与明灭），**无 bloom、无矩形光块、无整圈亮描边**；0.778–0.790 消失。
- `?still=1`：时间冻结（`u_time` 常数、粒子只由 p 决定）；`setPaused(true)` 后 `setProgress` 同步重绘；`setPaused(false)` 模块自走 rAF，做极慢的灼缝/明灭漂移（漂移幅度很小）。

### 6.4 生成流程（Canvas2D → SDF → WebGL2）

1. 离屏 Canvas 画 `煎人寿`（`900 600px KZSerifHeavy`；`cell=600`，`pad=96`，2× 超采样后缩回 1992×792；字体栈回退见 §5）。
2. 取 alpha，阈值 128 得二值 mask。
3. **精确欧氏距离变换**（Felzenszwalb–Huttenlocher 两遍 1D，行+列；O(N)）；`sd = inside ? +distToBG : −distToInk`，按 `/cell` 归一到 em 并夹到 ±0.35。
4. 「煎」字格内做 4-连通域标记，取质心 `cy > 0.80` 的最多 4 个连通域 → 真实 `灬` 四点（膨胀 1px）→ 另存质心给二维余烬作锚点；同批采样字缘/字内点，作粒子锚点池。
5. 打包 `RG8` 纹理：`R = 0.5 + sd/(2·0.35)`（0–255）；`G = 灬 mask`。`UNPACK_ALIGNMENT=1`、`FLIP_Y=false`、`LINEAR`、无 mipmap。
6. 每帧只画一个 quad；片元着色器用 `fwidth(sd)` 做解析抗锯齿；最终以**预乘 alpha** `ONE, ONE_MINUS_SRC_ALPHA` 输出透明叠加。

**Canvas 字形遮罩 / SDF 生成（取自模块 `buildGlyphData`；完整实现见源码，可直接搬运）**：

```js
// 1) 共享基线 + 并集墨迹居中；「人」−3.5% 光学校正；2× 超采样后缩到 W×H
const CELL = 600, PAD = 96, W = 3*CELL + 2*PAD, H = CELL + 2*PAD;
const big = document.createElement('canvas'); big.width = W*2; big.height = H*2;
const bx = big.getContext('2d'); bx.scale(2, 2); bx.textAlign = 'center'; bx.textBaseline = 'alphabetic';
bx.font = `900 ${CELL}px "KZSerifHeavy", "Source Han Serif SC Heavy", "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif`;
let asc = 0, desc = 0;
for (const ch of '煎人寿') { const m = bx.measureText(ch); asc = Math.max(asc, m.actualBoundingBoxAscent); desc = Math.max(desc, m.actualBoundingBoxDescent); }
const baseline = (CELL - (asc + desc)) / 2 + asc;                 // 三字共用
const oscale = [1.0, 0.965, 1.0];
for (let i = 0; i < 3; i++) { bx.font = fontAt(CELL * oscale[i]); bx.fillText('煎人寿'[i], PAD + (i + 0.5) * CELL, PAD + baseline); }
const small = document.createElement('canvas'); small.width = W; small.height = H;
const sx = small.getContext('2d', { willReadFrequently: true }); sx.imageSmoothingQuality = 'high';
sx.drawImage(big, 0, 0, W, H);
const alpha = sx.getImageData(0, 0, W, H).data;                   // 取 alpha，阈值 128 → mask

// 2) 精确欧氏距离变换（Felzenszwalb 两遍 1D；行→列），语义：inside?+到背景:-到墨迹
const dOut = new Float32Array(W*H), dIn = new Float32Array(W*H);
edt2d(notMask, W, H, dOut); edt2d(mask, W, H, dIn);
const sd = (i) => clamp((mask[i] ? dOut[i] : -dIn[i]) / CELL, -0.35, 0.35);
// 3) 煎字格 4-连通域（BFS）→ cy>0.80 的 4 个连通域 = 灬 四点（膨胀 1px），同时记录质心给 2D 余烬
// 4) RG8：R = 0.5 + sd/0.7 → 0..255；G = 灬 mask；上传 LINEAR（无 mipmap）
```

**性能**：SDF 构建在共享 headless SwiftShader CPU 上实测 **约 0.6–2.2s**（与其它 agent 抢 CPU 时更高；chunk 间有 `setTimeout(0)`）；真实 GPU/机器预期 0.1–0.4s，但**仍应把首帧遮挡交给 lead 的 DOM 回退或 loader**（本原型用 loader；lead 集成时 WebGL 就绪前保留 DOM `.mega` 可见即可）。每帧 GPU 成本：1 个 quad × 片元（约 20 次噪声采样 + 约 10 次纹理/运算）；粒子：high 84 余烬 + 26 灰屑 + 4 灬余烬，low 44 + 12 + 4；Canvas2D 每帧重绘。首帧后帧率取决于 shader 场景；叠层本身开销极小（headless 下无掉帧迹象）。
`setQuality('low')`：DPR≤1、粒子减半、~30fps 上限、漂移减半；**纹理由 init 时的 quality 决定**（若要 low 纹理 480，请用 `KuzhouMega.init(canvas,{quality:'low'})` 或在初始化前设）。`resize()` 自动监听 window resize / orientationchange。

### 6.5 模块 API（`window.KuzhouMega` 单例）

```js
KuzhouMega.init(canvasOrSelector, {
  dom: '#mega',        // 可读/回退 DOM（[data-ch] 或 .mega__ch 子元素，按 DOM 顺序 煎/人/寿）
  layoutDom: false,    // true：回退时模块把 DOM 摆到与 WebGL 相同几何（原型/独立页用）；lead 已有 DOM 布局时保持 false
  hideDom: true,       // WebGL 就绪后隐藏 DOM（保留读屏文本）；destroy() 恢复
  fx: true,            // Canvas2D 余烬/灰屑/灬小余烬；false 关闭
  quality: 'high',     // 'low' 时降低纹理/粒子/DPR
  paused: true,        // 初始暂停（仍会在 setProgress 时重绘）
  fontStack: undefined,// 默认 '"KZSerifHeavy","Source Han Serif SC Heavy","Noto Serif SC","Songti SC","STSong","SimSun",serif'
  forceDom: false,     // true：跳过 WebGL，强制 DOM 回退（测试 / 无 WebGL；我的页面用 ?dom=1）
  onState: undefined
}) -> KuzhouMega
await KuzhouMega.whenReady()       // {mode:'webgl'|'dom', buildMs, dots?}
KuzhouMega.setProgress(p)          // 0..1 全局进度；p 不变时直接返回（廉价）
KuzhouMega.setPaused(bool)         // 暂停冻结时间漂移/明灭；仍可 setProgress 重绘
KuzhouMega.resize()                // 可省略（自动监听）；手动调用立即重算
KuzhouMega.setQuality('high'|'low')
KuzhouMega.destroy()
KuzhouMega.getLayout()             // {portrait, fs, cx, cy, x, y, w, h} CSS px
KuzhouMega.state                   // {mode, ready, quality, paused, p, buildMs, frames, dotsFound, layout}
KuzhouMega.TIMELINE / COLORS
```

**lead 集成片段（最小改动）**：

```html
<!-- 1) shell：场景 canvas 之后、HUD 之前 -->
<canvas id="mega-gl" aria-hidden="true"></canvas>
<!-- 2) 脚本：kuzhou-mega.js 在 app.js 之前 -->
<script src="src/kuzhou-mega.js"></script>
```

```js
// 3) app.js：progress / pause 变化时同步（其余无需改）
const mega = window.KuzhouMega;
mega.init('#mega-gl', { dom: '#mega', layoutDom: false, hideDom: true, fx: true, quality: qualityName === 'low' ? 'low' : 'high' });
mega.whenReady().then(() => { /* 可选：去掉 DOM 金色装饰 / 触发一次 setProgress */ });

// 在现有 updateScene / setProgress 里：
mega.setProgress(currentP);
mega.setPaused(isFrozen());        // 与 paused / modal / STILL 同步
// replay：mega.setProgress(0);
```

- `#mega-gl` 的 z-index 必须**大于 shader 场景 canvas、小于 HUD/控件**（lead 用 11 → 粒子自动为 12 → HUD 50，正确）。
- 透明叠加，**不要**给 canvas 加背景色；`charred.html`/`index.html` 里的日、月、池、蜡像、空龛等全部是原型占位，整合时不要带入。
- 若 lead 保留 `.mega__halo` / `.mega__drips`：建议删除或 `display:none`（正式视觉只留一套：DOM=回退/读屏；WebGL=正式）。
- 打开 `?guides=1` 可核对 quad 与安全区；`?q=low` 看降级。
- 若页面 `@font-face` 用的 family 名不是 `KZSerifHeavy`，请传 `fontStack`，或在 init 前确保字体已加载。

### 6.6 片元着色器核心（与模块一致；可直接移植）

```glsl
// 采样与坐标
vec4 tx = texture(u_tex, v_uv);
float sd = (tx.r - 0.5) * 2.0 * 0.35;                      // em，内正外负
vec2 em = vec2(v_uv.x*(3.0+2.0*0.16) - 0.16, v_uv.y*(1.0+2.0*0.16) - 0.16); // 0..3 × 0..1
float gi = clamp(floor(em.x), 0.0, 2.0);
float lx = clamp(em.x - gi, 0.0, 1.0);
float gy = clamp(em.y, 0.0, 1.0);
float I  = gi < 0.5 ? u_ign.x : (gi < 1.5 ? u_ign.y : u_ign.z);
float C  = gi < 0.5 ? u_char.x : (gi < 1.5 ? u_char.y : u_char.z);
float aa = max(0.0009, 0.68 * fwidth(sd));

// 焦边 / 炭化场（右缘、上缘先吃；各字独立 C）
float baseDepth = 0.010 + 0.020 * sstep(0.30, 0.76, n1);
float charDepth = baseDepth + C * (0.21 + 0.045*lx + 0.02*(1.0-gy)) + (n2-0.5)*(0.014 + 0.028*C);
float charred   = 1.0 - sstep(-0.010, 0.010, sd - charDepth);
float charFront = exp(-pow((sd - charDepth)/0.014, 2.0)) * sstep(0.05, 0.32, C) * (1.0 - sstep(0.86, 0.99, C));
float ero = 0.008 * sstep(0.55,0.85,n3) * sstep(0.15,0.6,C) * (0.4 + 0.6*sstep(0.3,0.7,n2));
ero += sstep(0.756,0.790,u_p) * (0.07 + 0.30*sstep(0.30,0.82,n2) + 0.06*(1.0-gy));
float inside = sstep(-aa, aa, sd - ero);

// 点燃：先焦黑边+灼缝，再亮起字面
float charReveal = sstep(0.0, 0.26, I - 0.10*(1.0-gy) - 0.10*(n1-0.5));
float paleReveal = sstep(0.25, 0.92, I - 0.10*(n1-0.5) + 0.04*(n2-0.5));
float lifeFade   = 1.0 - sstep(0.760, 0.771, u_p);         // 字身（含灬）整体熄灭

// 平涂苍白热金（同色相、≤8% 明度差）；不乘光照、不做渐变
vec3 pale = vec3(0.906, 0.827, 0.655) * (0.965 + 0.045*n3 + 0.018*(n1-0.5));
float flash = sstep(0.30,0.62,I) * (1.0 - sstep(0.68,0.98,I)) * (1.0 - C);
pale = mix(pale, vec3(1.0, 0.941, 0.812), 0.42*flash);

// 哑光炭黑 + 灰边
vec3 charC = mix(vec3(0.078,0.067,0.063), vec3(0.145,0.106,0.078), clamp(0.28 + 0.44*n3 + 0.26*(n1-0.5), 0.0, 1.0));
float ashAmt = sstep(0.730, 0.776, u_p) * (0.34 + 0.38*n2);
charC = mix(charC, vec3(0.435, 0.384, 0.330), clamp(ashAmt, 0.0, 1.0));

// 稀疏、断续的暗红灼缝（细，不铺满）
float sn = fbm4(vec2(em.x*3.6 + 0.5*n1, em.y*3.6 - 0.4*n2) + vec2(0.006,-0.010)*drift);
float ridge = 1.0 - abs(sn*2.0 - 1.0);
float gap   = sstep(0.54, 0.78, fbm3(em*7.8 + vec2(3.0, 1.0)));
float seam  = sstep(0.92, 0.99, ridge + 0.06*(n3-0.5)) * gap;
float seamI = charred * (0.08 + 0.66*sstep(0.06,0.36,C)) * (0.22 + 0.78*max(charFront, sstep(0.45,0.85,C)*0.32));
seam *= seamI * 0.68;
vec3 seamCol = mix(vec3(0.368,0.157,0.086), vec3(0.549,0.231,0.114), clamp(0.20 + 0.50*charFront + 0.30*sstep(0.6,1.0,C), 0.0, 1.0));
float edgeBurn = exp(-pow((sd - charDepth)/0.0040, 2.0)) * sstep(0.02, 0.22, C) * 0.30;
vec3 body = mix(pale, charC, charred) + seamCol * clamp(seam + edgeBurn*0.50, 0.0, 1.0);

// 透明度：字面/炭体 + 很窄的接触影 + 仅在灼缝燃烧时的极弱余烬光
float charA = inside * charred * charReveal;
float paleA = inside * (1.0 - charred) * paleReveal * charReveal;
float bodyA = (charA + paleA) * u_galpha * lifeFade;
float seamA = inside * seam * sstep(0.0, 0.15, I) * u_galpha * lifeFade;
float outside = max(-sd, 0.0);
float sockA   = exp(-outside/0.016) * 0.10 * u_galpha * (0.35 + 0.65*paleReveal) * lifeFade;  // 窄/轻接触影
float emberA  = exp(-outside/0.020) * 0.10 * charFront * u_galpha * lifeFade;
vec3  prem = body*bodyA + seamCol*(seamA*0.50) + vec3(0.549,0.231,0.114)*emberA;
float aTotal = clamp(bodyA + seamA*0.34 + sockA + emberA, 0.0, 1.0);
fragColor = vec4(max(prem + dither*aTotal, 0.0), aTotal);  // 预乘 alpha
```

JS 端时间轴/逐字 uniform：

```js
const IGNITE_T=[0.600,0.628,0.655], IGNITE_D=0.021;
const CHAR_T  =[0.742,0.728,0.715], CHAR_D=[0.026,0.028,0.028];
const galpha = sstep(0.598,0.604,p) * (1 - sstep(0.774,0.790,p));
u_ign[i]  = sstep(0,1, clamp((p - IGNITE_T[i]) / IGNITE_D, 0, 1));
u_char[i] = sstep(0,1, clamp((p - CHAR_T[i])  / CHAR_D[i], 0, 1));
```

### 6.7 为什么是这些数值（审片 01 的 P0 对应）

| 审片意见 | 处理 | 结果 |
|---|---|---|
| 像金色浮雕 logo：白→金→橙渐变+均匀橙描边+外发光+bevel | 平涂 `#E7D3A7`（明度差 ≤8%）；删除 rim、渐变、外发光、多层 drop-shadow；glow 仅保留在「灼缝正在燃烧」时 0.10–0.16 alpha、2–3px 宽 | p0.695 读作「骨白烙进黑里」 |
| 暗边/接触影偏重（像褐色贴纸） | 焦边 0.020–0.062 → **0.010–0.030em**；接触影 0.20/0.022 → **0.10/0.016em**；AA 收紧；去掉 mipmap；字面颗粒减半 | 0.695 干净平涂+细焦边 |
| 三字基线/字盒不统一，「人」偏大偏高 | 共用基线 + 并集墨迹居中；人对 −3.5% 光学校正；不做逐字放大 | 三字墨迹高差 ≤3.5%，基线一致 |
| 炭化像棕金虎纹/迷彩 + 细橙线 | 灼缝阈值 0.92–0.99、gap 0.54–0.78、强度 ×0.68、色压到 #5e2816–#8c3b1d；哑光炭黑/灰边面积增大；方向由右/上向内；灰边提前到 0.730 | 0.725–0.762 哑光炭黑+细灼缝 |
| 0.77 四片大橙滴/矩形光块 | 字身 0.760–0.771 全熄（含灬笔画）；改 4 粒 10–18px 小余烬（连通域质心、暗红芯+暗金边、无 bloom、0.778–0.790 渐熄）；删除 shader 的 afterglow 与 G 通道矩形带 | 0.77 仅 4 粒小余烬 |
| 金线勾边→填金像 logo 动画 | 焦黑轮廓+灼缝先显（`charReveal`），再亮起热金字面（`paleReveal`），无勾边动画 | 点燃像「烙」 |
| 0.665 寿半显 | IGNITE_D 0.027→0.021；0.675 时寿已 100% | 可读窗干净 |
| 透明叠加，别带占位日月/黑底 | 模块只画字/焦边/余烬；占位全在原型页面层 | 可直接叠 shader |
| 字体 A/B：Heavy vs SemiBold | 平涂 A/B 研究见 `_lab/out3/`；art-director 选 **Heavy**（更像烙进黑里的碑字） | 只用 Heavy |

### 6.8 DOM 回退（无 WebGL2 / 建 SDF 失败 / 用户关闭）

- `KuzhouMega` 自动 `mode='dom'`：`data-mega="dom"`、`data-mega-state="fallback"`，不会隐藏 DOM；由模块逐字写 `style.opacity/color/textShadow` 与 CSS 变量 `--gi/--gc/--mega-p/--mega-ga`，保持可读、随时间轴炭化/熄灭。
- 回退视觉：平涂 `#E7D3A7` → 炭黑 `#141110–#2A1D14`，`text-shadow` 较弱；**不能**隔离真实灬四点：回退时「煎」整字在 0.756–0.790 保留淡影并以余烬色收起（0.776 淡出），其余两字 0.760–0.771 熄灭。属于有意的降级妥协。
- 已用 `?dom=1` 强制回退实测（1440×900，p=0.695）：`prototype/type/shots/dom-fallback-index-0.695.png`、`prototype/type/shots/mega/dom-fallback-charred-0.695.png`；三字完整可读，无空白。`?dom=1` 对 QA/无 WebGL 验证开放。
- 不依赖本模块的兜底：lead 现稿已有 `.mega` DOM/CSS 版（`--ma/--burn` 变量）。即使不引入模块，DOM 版仍可读。
- 无 JS：`<noscript>` 应给出全诗（lead shell 已有）；我的 index.html 有 sr-only 全诗 + 释文。

---

## 7. 交互模型与参数

| 交互 | 规范（原型实现） |
|---|---|
| 滚动 | 原生滚动，不劫持；1100vh 轨道；阻尼 6.5/s；反向滚动场景倒放；`overscroll-behavior-y: contain`；隐藏滚动条但保留键盘滚动。首屏不自动滚动、不自动播放。 |
| 指针 / 触摸 = 提灯 | 40vw 径向冷光（≈10% + 暖 5.5%），约 130ms 滞后；静止 2.4s 淡出；`hover:none`/reduced 隐藏；永在文字之下。 |
| 视差 | 指针归一化 (-1..1)；全局 `--px = x·10px`、`--py = y·8px`；各元素乘 0.2–0.7（见 §4 各幕）。reduced：0；still：0。 |
| 准星（第二幕） | 0.295–0.464 且指针活动；跟随（0.25 滞后）；静止 1.8s 淡出；读数按 `y vs 地平线` 与「提灯人 ±10vw & 视平线 ±5vh」切换 `天高/地厚/人寿`，值恒为 `—`；触屏按住/拖动触发。 |
| 暂停 | `暂停 ↔ 续行`（按钮/空格/P）；`html.is-paused` 使 `overflow:hidden` 锁滚；冻结世界时间、rAF 时间漂移、巨字模块、声景、CSS 动画（我的原型中暂停时不读取滚动；恢复后继续）。浮层「已止 / PAUSED / 轻触继续 / 空格·P」z=46，HUD 仍可点；打开时焦点移到 `轻触继续`；恢复后焦点回原控件（或暂停按钮）；`aria-pressed`。终章卡显示时禁止暂停。 |
| 重历 | `R` 或 `重历` 按钮：黑幕 0.48s → `scrollTo(0)` + 重置 p/时间/终章卡 → 标题动画重播；声景若开则 reset；焦点不留在旧按钮。终章卡 `再斟一杯` 同。 |
| 释文 | 原生 `<dialog>` + `showModal()`（焦点陷阱/ESC/返回焦点由浏览器保证）；按钮 `aria-haspopup="dialog"` `aria-expanded` `aria-controls`；打开时 `html.is-modal` 锁滚、世界冻结、声景暂停；点遮罩或 `合上释文 ×` 或 Esc 关闭；关闭后恢复焦点与滚动；触屏全屏 sheet（100dvh，内部滚动，`env(safe-area-inset-*)`）。 |
| 声景 | 可选，默认关；`#btn-sound` 真实按钮（aria-pressed + 点状指示）；原型检测 `window.KuzhouAudio`（`../../src/audio.js`）：`init()` → `toggle()`，并同步 `setProgress(p)` / `setPaused(...)`；重历调用 `reset()`；模块缺失时 toast「声景模块未随此原型加载」。最终版以 lead/sound 接线为准。 |
| 键盘 | Space：暂停/继续（焦点在按钮/链接/输入时不拦截；原生激活优先）；P：暂停；R：重历；G：释文；M：声景；Esc：合上释文 / 暂停时恢复；方向键/PageUp/Down 用原生滚动。`aria-keyshortcuts` 标注于按钮。 |
| 空闲 UI | 指针/键盘/滚动静止 2.6s 后 HUD 降不透明度（controls .5 / brand & 幕标 .55）；交互即恢复；`still` / 暂停 / 终章卡不降。 |
| 触屏 | 原生惯性滚动；无 hover-only 信息；按钮 ≥44px；手机竖屏排版见各幕；无横向滚动；safe-area 用于 HUD/燃芯/终章/释文。 |
| 暂停/静帧审计 | `still` 时：滚动忽略、指针光/准星隐藏、时间=0、CSS 动画/过渡关闭、`p` 唯一决定帧。 |

---

## 8. 控件、燃芯与 UI 规范

### 8.1 顶栏（HUD，z=50）

- 左：`苦昼短`（15px/0.32em/86%）+ `李贺 · 790—816`（等宽 9.5px/0.16em/78%）；其下幕标：`序 — 入昼 PROLOGUE` / `I — 飞光 FLYING LIGHT` / `II — 天地 HEAVEN AND EARTH` / `III — 煎人寿 FRYING A LIFE` / `IV — 命运 FATE` / `终 — 昼尽 DAYLIGHT'S END`。幕切换时 0.6s 淡入上移 3px。
- 右：`声 ·`（圆点 5px，开=暗金 #C97A3E 实心+微光）、`暂停`↔`续行`、`重历`、`释文`。真 `<button>`，`min-width/min-height 44px`，12.5px/0.18em，冷灰 64% → hover 金；`focus-visible` 1px 金边 offset 1px；`aria-pressed`（声/暂停）、`aria-label`、`aria-keyshortcuts`、`title`。
- 移动：左 `苦昼短` 13px；作者隐藏（空间不足）；幕标只留 `序/入昼` 等（英文隐藏）；右 4 键 42px 宽×44px 高；整行不换行（390px 实测正常）。
- 终章/黑场：`html.at-end`/`is-blackout` 隐藏品牌、幕标、暂停、重历；只留 `声`、`释文`。

### 8.2 底部燃芯（进度）

```
宽 clamp(120px, 16vw, 200px)；水平居中；bottom: calc(14px + env(safe-area-inset-bottom))；z=32
轨道 1px：未燃 #5A5852 @26%；已燃 linear-gradient(#4E1C16 → #7A2E22)（宽 = p）；火点 3px #C97A3E + 6px 柔光；
幕界刻点 0.06 / 0.26 / 0.47 / 0.79 / 0.95（1×5px，金 30%）；无数字/无百分比；
0.60 ≤ p < 0.79 整条 opacity 0.40；p ≥ 0.95 淡出；p ≥ 0.955 或终章隐藏；
独立 sr-only `role="progressbar"` aria-valuenow 0–100（每 1% 更新，节流）。
```

- 结论：**最终只用底部横线**（lead 与 art-director 最终口径）；右侧竖线变体不做。
- 燃芯不是全宽网站进度条；不遮挡巨字（字底 91%，燃芯在 ~98%）。

### 8.3 滚动提示

- 仅 `p ≤ 0.022` 显示；`top: 78vh`；`慢慢向下 · 为光斟酒` / 手机 `慢慢上滑 · 为光斟酒`；英文 `SCROLL · MOVE · LISTEN`；下方 26px 细线 + 2px 下行余烬（3.5s）；`still` 显示但不动画。

### 8.4 暂停浮层

- 全屏轻微压暗（非整屏盖黑；径向 0.32–0.52）；`已止`（17px/0.42em）+ `PAUSED`（等宽 9px）；`轻触继续 →` 按钮（min-height 48px，1px 金边 34%）；`空格 / P 也可继续`。点击按钮/浮层/空格/P/Esc 恢复。`inert`/`aria-hidden` 随状态切换。

### 8.5 终章卡

见 §4.6。`#endCard`：初始 `inert aria-hidden="true"`；显示时去掉、`aria-hidden="false"`；`#end-replay` 有 `aria-label`。`html.at-end` 控制 HUD。

### 8.6 释文（定稿文案，逐字落版）

- 标题 `释文 / NOTE`；关闭按钮 `合上释文 ×`（≥44px）；桌面双栏（左：诗+作者小传；右：读、操作、注、五句英译、版权行），`max-height: min(88vh, 900px)` 内部滚动；手机全屏单栏、100dvh 内部滚动；背景 `#080808`、1px 金 16% 边、遮罩 rgba(2,2,3,.86)。
- 正文（与 art-director 定稿一致；我的 `index.html#glossary` 已逐字落版，lead 的 shell 可照此合并）：

**释文 · NOTE**

苦昼短
李贺（790—816）

飞光飞光，劝尔一杯酒。
吾不识青天高，黄地厚。
唯见月寒日暖，来煎人寿。
食熊则肥，食蛙则瘦。
神君何在？太一安有？
天东有若木，下置衔烛龙。
吾将斩龙足，嚼龙肉，使之朝不得回，夜不得伏。
自然老者不死，少者不哭。
何为服黄金、吞白玉？
谁似任公子，云中骑碧驴？
刘彻茂陵多滞骨，嬴政梓棺费鲍鱼。

李贺（790—816），字长吉，唐代诗人，河南昌谷人，唐宗室后裔。

白昼太短，短得让人想跟时间讨价还价。李贺先敬了飞光一杯酒——不是求它慢些，倒像招待一位迟早要来的客人。他不知天有多高、地有多厚，只知道月冷日暖，一天天把人煎干。食熊则肥，食蛙则瘦：吃得不同，养出的肉身不同，可肥瘦都留不住。至于神君与太一，问出去，没有回音。

诗的后半，他索性要斩断衔烛龙的脚，让白天不再回来、黑夜不再降临，老者不死、少者不哭；又何必服黄金、吞白玉，学任公子骑驴升天？可刘彻的茂陵里留着枯骨，嬴政的棺车要用鲍鱼盖住臭味。

滚动，是替白昼添柴；停下，白昼暂歇；你手中的光，只是一盏灯。可以往回拨动白昼，却改不了它的结局。

操作
滚动 / 上滑　推移白昼
光标 / 触摸　提灯
空格　暂停 / 继续
R　重历
Esc　合上释文
声音可选，建议佩戴耳机。

注
太一：最高神，亦为北极星名。神君：汉武帝所祠之神。
若木：神话中的神树。衔烛龙：口衔烛火、照亮幽暗的神龙。
刘彻：汉武帝，葬茂陵。嬴政：秦始皇；棺车以鲍鱼掩臭。

五句英译
I know not the height of heaven, nor the depth of the yellow earth.
I only see the cold moon and the warm sun come to fry a human life.
Eat bear, and you grow fat; eat frog, and you grow thin.
Where is the Lord of Spirits? Where is Taiyi, the Supreme One?
Fly, light, fly — let me pour you a cup of wine.

数字装置 · 单屏 · 交互 · 约 3–4 分钟
文本：李贺《苦昼短》
制作：〔lead 填〕

### 8.7 微文案表（定稿；与 art-director 一致）

| 位置 | 文案 |
|---|---|
| 页标题 `<title>` | 苦昼短 · 李贺 — 一炉以人寿为薪的昼（lead 已定） |
| 品牌 / 作者 | 苦昼短 / 李贺 · 790—816 |
| 幕标 | 序·入昼 PROLOGUE；I·飞光 FLYING LIGHT；II·天地 HEAVEN AND EARTH；III·煎人寿 FRYING A LIFE；IV·命运 FATE；终·昼尽 DAYLIGHT'S END |
| 序 | 李贺 · 790—816；BITTER DAYLIGHT；慢慢向下 · 为光斟酒（手机 慢慢上滑 · 为光斟酒）；SCROLL · MOVE · LISTEN |
| 控件 | 声（开/关，圆点）；暂停 ↔ 续行；重历；释文 |
| 暂停浮层 | 已止 / PAUSED；轻触继续 →；空格 / P 也可继续 |
| 终章卡 | 杯空，昼尽。；THE CUP IS EMPTY. THE DAY IS SPENT.；苦昼短；李贺 790—816；BITTER DAYLIGHT；再斟一杯 / REPLAY（aria-label 重历：再斟一杯） |
| 释文 | 见 §8.6 |
| 提示 toast | 声景模块未随此原型加载；声景启动失败 |
| 准星 | 天高 — / 地厚 — / 人寿 —；UNMEASURED |

- 禁止：古风腔、翻译腔、「进入」「开始体验」「谢谢观看」、自动循环、分享/评分、白闪、标题堆砌。

---

## 9. 无障碍、对比度与降级

- **语义**：`lang="zh-Hans"`；`<main aria-label>`；每个诗行 / 幕为真实文本（`.ch` 逐字 span 在 DOM 顺序中仍是诗序）；`<h1>` 仅序标题，释文 `<h2>`；装饰（场景、弧、准星、英文小标、巨字叠层）`aria-hidden="true"`；sr-only 全诗 + 观看说明（`#transcript`，6 行摘句 + 指向释文；lead shell 已有更完整版）。
- **控件**：全部真 `<button type="button">`；`aria-pressed`（声/暂停）、`aria-label`、`aria-keyshortcuts`、`title`；释文按钮 `aria-haspopup="dialog"` `aria-expanded` `aria-controls`；`skip-link` 跳至释文；焦点 `focus-visible` 1px 金边；触控目标 ≥44px；`inert` 用于隐藏的暂停浮层/终章卡；`aria-live` toast。
- **释文 dialog**：原生 `<dialog>` + `showModal()` → 焦点陷阱、Esc 关闭、返回触发按钮；关闭恢复滚动。
- **键盘**：见 §7；不劫持方向键/PageUp/PageDown；Space 在按钮上遵循原生激活。
- **动效**：`prefers-reduced-motion` → 关闭视差/指针光/灯颤/余烬漂移/呼吸/滑行；保留淡入淡出与所有文字/进度；`still` 帧等价于确定性冻结。`?motion=0` 可强测。媒体查询变化实时生效（`motion-reduced` 类）。
- **对比度（实测/计算）**：
  - 巨字可读窗 `#E7D3A7`（L≈0.663）对 `#050404`（L≈0.0015）≈ **13.6:1**；对最亮池面反光（L=0.10）≈ **4.75:1**；对 L=0.15 ≈ 3.56:1。→ **请 shader 侧把巨字区（x 25–75%、y 67–91%）池面反光峰值控制在 L ≤ 0.10**（或仅留窄高光带 ≤0.13 且避开字面），模块另有 0.10 alpha 的窄暗影兜底。已在给 shader-artist 的消息里同步。
  - 序标题 #E8E0CE on #030304 ≈ 15:1；飞光远 #B8B7B1 on #050404 ≈ 10.5:1；吾不识约 11:1；月光/日暖/唯见 ≥ 6:1（含透明度后）；HUD 控件 64% 时 ≈ 6.5:1；idle 50% 时约 4.4:1（HUD 为常驻 UI，不重要内容；若严格审计可把 idle 调至 0.55，或保持 art-direction 的 0.35 设计意图——由 lead 取舍）。
  - 炭化段（0.715–0.768）本质是低对比材质；0.675–0.715 已满足 4.5:1；炭化后依靠细灼缝 + 池面暗红反光 + 灰边维持轮廓可辨（不再要求 4.5:1 正文对比）。
  - 手机字号：min 12px（标签/提示/按钮 12–13px；诗字 ≥13px；正文/释文 15–17px）；正文类均 ≥15px。
- **降级**：
  - 无 WebGL2：巨字自动 DOM 回退（§6.8）；场景占位为纯 CSS（shader 场景由 lead 的 fallback 层承担）；所有文字、进度、控件、释文可用。
  - WebGL 上下文丢失：模块 `webglcontextlost` 未特殊处理——建议 lead 在 `#gl` 丢失时切 fallback 并 `KuzhouMega.destroy()`（或重载）；已知项（见 §11）。
  - 字体缺失：回退系统宋体；巨字 SDF 用回退字体；不会空白。
  - `file://`：相对路径 `@font-face`、`src/audio.js`、模块均可加载（lead 实测 + 我的页面自测）。
  - 横向溢出：1440/1920/390/360 实测无 `scrollWidth > innerWidth`（待 QA 360 复核）。
- **触控/安全区**：`viewport-fit=cover`；`env(safe-area-inset-*)` 用于 HUD/燃芯/终章/释文；顶部 12vh / 底部 10vh 留白。

---

## 10. 与 lead 的最终整合建议（要点）

1. **结构/交互/时间轴/释文/控件以 lead 为准**；本原型的 `index.html` 仅作参考与验证台（可直接对比字体/位置/文案）。
2. **巨字只留一套**：WebGL v2 为正式视觉；DOM `.mega` 保留为回退/读屏；删除/隐藏 `.mega__halo`、`.mega__drips`；`html[data-mega="webgl"] .mega` 隐藏（模块已做，也可加 CSS 兜底）。
3. 把 `src/kuzhou-mega.js` 更新为 v2（与 `prototype/type/js/kuzhou-mega.js` 一致）；`#mega-gl` z-index 11，粒子 canvas 自动 12，HUD > 12。
4. `TIMELINE` 变化：IGNITE_D **0.021**、NON_DOTS [0.760,0.771]、AFTERGLOW [0.754,0.764,0.778,0.790]；lead 的 DOM 回退 `MEGA` 常量可同步（寿 burn/fade 时间）或直接交给模块的 DOM 回退，避免两套时序。
5. 第三幕 DOM 小字位置：沿用 lead 现稿（`threeSee` 14%,64%；`threeCold` 20%,32%；`threeWarm` 76%,33.5%；`lai` 74%→61% y=44%；`threeCold` 退场 0.635–0.665，`threeWarm` 0.580–0.600，`threeSee` 0.600–0.612）。`来` 结束 0.61、巨字顶 0.67，不叠；`来` 与巨字并不同层（来在 DOM，巨字在叠层）。
6. 巨字区反光 ≤ L 0.10（见 §9）；蜡泪可从字前经过但不遮笔画中心；0.675–0.715 不要滴蜡盖巨字。
7. `?guides=1` 仅 dev；发布版不要默认参考线。
8. 终章卡与黑场：`html.is-blackout`（p≥0.95）/`at-end`（终章显示）隐藏品牌/幕标/暂停/重历；只留 `声`、`释文`；燃芯 0.95 熄灭。
9. 释文：采用 art-director 定稿全文（含后半首 7 联、读、注、英译、版权行）；lead shell 当前若仍是短版/旧制作说明，请按 §8.6 更新。
10. 手机 `煎人寿` 用 `min(23vw,13vh)`（390 → 89.7px；320 → 约 73.6px），不换行；如 art-director 最终要求更大，改 `computeLayout()` 中 0.23/0.13 与 lead DOM `--mega` clamp 两处，并回归 320/360 宽度。

---

## 11. 已测截图与已知问题

### 11.1 截图索引

- 巨字专项（v2，1440×900，纯黑底）：
  - 我自截：`prototype/type/shots/mega/charred-p0.665.png`（寿半亮，正常）、`-p0.675.png`、`-p0.695.png`（可读窗：干净平涂+细焦边）、`-p0.73`、`-p0.74`、`-p0.752`、`-p0.762`、`-p0.77.png`（仅 4 粒小余烬）、`-p0.78`、`-p0.786`。
  - QA v2 全量（16 张，含手机/1920，0 error）：`qa/shots/proto/type/charred/charred-{d,m,w}-p*.png`（manifest `qa/logs/shots-20261226-133755.json`）。
  - lead 集成帧：`fin-t70`（0.70）、`fin-t77`（0.77）已由 art-director 审片通过；`qa/shots/tmp/k-k-p0.77.png` 为 P0 修改前对照。
- 全片原型（我自截，1440×900）`prototype/type/shots/`：
  - `index-p0.png`（序；余烬在 p=0 已显示修复后以新截为准）、`index-p0.03`、`-p0.085`、`-p0.13`、`-p0.19`、`-p0.225`（光入杯）、`-p0.248`、`-p0.30`、`-p0.34`（青天高+提灯人+弧）、`-p0.38`、`-p0.42`（黄地厚起）、`-p0.445`、`-p0.46`、`-p0.50`、`-p0.53`、`-p0.55`（月寒/日暖/唯见）、`-p0.59`（来）、`-p0.61`、`-p0.64`、`-p0.665`、`-p0.675`、`-p0.695`（巨字可读）、`-p0.715`、`-p0.73`、`-p0.75`、`-p0.762`、`-p0.77`、`-p0.785`、`-p0.80`、`-p0.83`、`-p0.85`（肥瘦同屏）、`-p0.87`、`-p0.89`、`-p0.91`（空龛）、`-p0.93`、`-p0.945`、`-p0.955`、`-p0.985`（终章卡）。
  - 手机 390×844：`prototype/type/shots/mobile/m-p0.png`、`-p0.19`、`-p0.34`、`-p0.42`、`-p0.55`、`-p0.59`、`-p0.695`、`-p0.77`、`-p0.85`、`-p0.91`、`-p0.985`；360×800：`m360-p0.695.png`、`m360-p0.77.png`（已验证单行不裁切）。
  - 交互：`prototype/type/shots/interaction/pause-p0.34.png`、`resume-p0.34.png`、`glossary-open.png`、`glossary-closed.png`、`endcard.png`、`after-replay.png`、`m-pause-p0.34.png`、`end-by-scroll.png`。
  - DOM 回退（`?dom=1`）：`prototype/type/shots/dom-fallback-index-0.695.png`、`shots/mega/dom-fallback-charred-0.695.png`。
  - QA 全量：`qa/shots/proto/type/index/`（QA 正在产出；以 QA 最新为准）。
- 离线材质研究：`prototype/type/_lab/out3/`（heavy/semibold/bold A/B 与 v3 研究帧；非页面截图）。

### 11.2 已知问题 / 限制

1. **SDF 首建耗时**：headless SwiftShader 0.6–2.2s（抢占时更高）；真机预期更低。集成时请保留 DOM 回退/loader 直到 `whenReady()`；`?still=1` 的 QA 截图需等 `dataset.ready=1`。
2. **`setQuality('low')` 不重建纹理**：纹理 cell 在 init 时按 quality 决定；运行中切换只改 DPR/粒子/取整帧率。需要 low 纹理请在 init 传 `quality:'low'`。
3. **WebGL 上下文丢失**未自动重建：建议 lead 在场景丢失时走 fallback/销毁重载；模块销毁后 DOM 恢复。
4. **DOM 回退不能隔离灬四点**：以「煎」整字淡出 + 余烬色近似（见 §6.8）。
5. **池面反光对比度依赖 shader**：需 ≤0.10 亮度；目前 shader-artist 说 ≤0.15（0.80–0.93 区），请以 0.10 为上限回归。
6. **原型占位场景非最终**：日/月/水/蜡（抽象淡影）/龛/脂体/轨道/杯均为排版占位，需被 shader 场景替换；不要把占位层带入最终页。
7. **原型交互冒烟**：已自测（`_lab/interaction.json`、`_lab/endscroll.json`，结果见 §11.3）；键盘 Space/P/R/G/M、触屏、无 WebGL、reduced-motion、360px 全量矩阵仍以 QA 的 audit 为准（QA 在进行）。如 QA 发现 bug，我按回报修 `js/app.js`（参考实现）并在本节追加。
8. **低帧率下 `p` 平滑滞后**：SwiftShader 无头环境跑完整 shader 场景时 rAF 帧率很低，`__type.getState().p` 是阻尼后的 `currentP`，会落后于滚动目标（滚到底时读数可能只有 0.95，但终章卡已用 `targetP` 正确触发）。**截图/断言请用 `?p=&still=1`**；交互测试以「滚动到目标后多等一会」或读 `endShown`/DOM 状态为准。真实 GPU 60fps 下滞后约 150ms，不影响体验；终章卡始终跟随滚动目标（`pe = max(currentP, targetP)`）。
9. **QA 的小观察（不阻塞）**：0.77 的四粒小余烬目前仍略偏「2×2 四连灯」；模块已用 `dcTimes=[1.0,0.74,0.88,0.6]` 让两粒更暗、并给不同上浮速度；若 lead/AD 还要更不规则，可在 `drawFx` 的「灬小余烬」块调整 `dcTimes/dcSway/R`（art-director 已确认收尾通过，默认不再动）。
10. **`sound` 按钮**：原型只有在 `../../src/audio.js` 成功加载且暴露 `KuzhouAudio` 时才有声；否则 toast。最终以 lead/sound 接线为准。
11. **手机 390 巨字 89.7px**：QA 觉得略小但完整；符合 art-director 的 `min(23vw,13vh)` 与 x 15–85%。若要更压迫，需同步调大并回归 320/360 宽（见 §10.10）。
12. **`高` 顶裁**：终版以 lead CSS 为准（sky `clamp(60px, 8.2vw, 142px)`；高 top −1.2vh 微出画，≤15% 字高）；手机不裁。art-direction §6.2 的 32px 小字表值已由 art-director 作废（大字批准保留）。
13. **四幕「瘦」的 fully-lit 窗口（终版已定）**：按 lead 终版 `app.js`：`fourHeavy` in 0.790 / 错 0.006 / 0.026 → `肥` 0.834 全显；`fourThin` in 0.800 / 错 0.005 / 0.022 → 4 字 0.835 全显；out 肥 0.856–0.880、瘦 0.858–0.882；**两味同屏全亮 ≈0.835–0.856（肥）/ 0.858（瘦）**，0.852 起形态先归寂、文字渐退（有意重叠）。**原型的 0.818–0.850 / 0.858–0.878 仅原型，终版按 app.js，不冲突、不用改原型。**
14. **`art-direction.md` 与 lead 终版的坐标差**：lead 终版采用 `oneFar 左上方`、`青天高 8.2vw / 黄地厚 7.6vw`、`食熊则肥 top 62.5vh`、`食蛙则瘦 top 20.5vh` 等（见 §4.3/§4.5 终版列与 shader-artist 最终坐标）；原型按 art-director 分镜与自定占位排版，**仅供对照**，终版以 `src/styles.css` + `src/app.js` 为准。
15. **`index.html` 的 `?p=` 不带 `still`** 时会在 boot 时 `scrollTo`，平滑滚动可能与页面加载竞争；建议截图一律带 `still=1`。
16. **占位场景的日/月亮度** 为原型审美调低值，与 shader 最终画面无关。
17. **最终页收尾核对（art-director 要求）**：模块只包含 `#mega-gl`（透明 canvas）+ 自动插入的 `.kuzhou-mega-fx`（2D 粒子）+ DOM 回退驱动，不含任何 debug 标签/参考线/滑杆；`guides`/`charred.html` 的调试 UI 只在开发页。lead 最终页需确认：`?guides=1` 不默认出现、`#mega`（DOM 回退/读屏）仍在 DOM 中且对读屏可用、`0.77` 后无大尺寸灬（模块在 0.760–0.771 熄灭字身、仅 4 粒小余烬）、移动端 390/360 单行不裁切（已验证 360×800）。**art-director 2026-12-26 已确认全部通过**（叠层无 debug、DOM 回退可读、0.77 后仅 8–14px 小余烬且 0.790 全黑、390/360 单行、文档落盘；终版 `index.html` 3.7MB、file:// 冒烟通过、QA 最终审计进行中）。
18. **巨字无待办**：art-director 收尾确认后巨字侧无待办；`src/kuzhou-mega.js` 为 lead 集成的 v2（无 `forceDom` 的等价版本即可）；`prototype/type/js/kuzhou-mega.js` 多一个可选 `forceDom`（默认路径不变），无需再同步。最终交付物对账由 lead/QA 完成。

### 11.3 交互冒烟结果（1440×900；共享 headless Chrome + SwiftShader；自测 2026-12-26 13:39–13:40）

| 场景 | 断言结果 |
|---|---|
| 暂停（`#btn-pause`，p≈0.34） | `paused=true`、`html.is-ready.is-paused`、`#pauseVeil.is-open`、焦点 `#btn-resume`；暂停时背景不滚动 |
| 恢复（`#btn-resume`） | `paused=false`、浮层关闭、焦点回 `#btn-pause` |
| 释文（`#btn-glossary`） | `dialog.open=true`、`glossaryOpen=true`、焦点 `#btn-close-glossary`、`html overflow=hidden`；Esc 关闭后 `open=false`、焦点回 `#btn-glossary` |
| 终章（滚动到底） | `scrollY=9000/9000` 后 `endShown=true`、`html.is-ready.at-end`、终章卡显示（`end-by-scroll.png`）；`#end-replay` 点击后 `p=0`、`endShown=false`、`act=0` |
| 手机暂停（390×844） | `m-pause-p0.34.png`，浮层正常 |
| 360×800 巨字 | `m360-p0.695.png`、`m360-p0.77.png`：单行、不裁切、不遮控件/燃芯 |

> 说明：SwiftShader 下完整 shader 场景帧率低，`currentP` 会滞后（见 §11.2-8）；以上断言读取 DOM/目标状态，不仅看 `p`。`?still=1` 可绕过平滑。

---

## 12. 离线研究记录（`_lab/`，不随页面发布）

- `_lab/fontcheck.py`：Pillow 检查 Source Han Heavy / NotoSerifSC-VF（weight 200–900）/ STSong / SimSun 可用性。
- `_lab/proto.py`：v1/v2 材质研究（EDT SDF、品牌化、逐字时序）。
- `_lab/proto_flat.py`：v3 平涂 A/B（Heavy vs Noto 600/700/900），确定 `#E7D3A7`、焦边、灼缝、四粒余烬；`_lab/out3/` 为审片 01 所看的帧。
- `_lab/interaction.json` / `_lab/endscroll.json`：原型交互冒烟场景（tools/shot.mjs）。
- 结论：Heavy 平涂胜出；A/B 数据与截图见 `_lab/out3/`。

---

## 13. 版本记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1 | 2026-12-26 13:10 | 完成 SDF + WebGL 叠层 + 粒子 + DOM 回退 + charred/index 原型；首轮 QA 截图 |
| v2 | 2026-12-26 13:35 | 审片 01 P0：平涂化、窄焦边/轻接触影、共用基线+人 −3.5%、哑光炭黑+稀疏灼缝、0.77 改为 4 粒小余烬（字身 0.760–0.771 熄灭）、IGNITE_D 0.021（0.675 寿全亮）、LINEAR 纹理；原型修四幕瘦的 fully-lit 窗口、空龛造型、占位蜡像抽象化、日/月压暗、终章/黑场 HUD 规则 |
| v2.1 | 2026-12-26 13:45 | QA v2 重跑 16 张通过；art-director 通过巨字叠层收尾（0.70/0.77/0.675）；补交互冒烟（暂停聚焦修复、终章跟随滚动目标、释文/Esc、重历）与 360px 验证；补截图索引与差异/待办 |
| v2.2 | 2026-12-26 14:05 | art-director 收尾确认全部通过；按终版记录 lead CSS 终值（sky 8.2vw/142px、earth 7.6vw/132px、吾不识 1.55vw/26px）与终版时间轴（fourHeavy 0.834 全显 / out 0.856–0.880；fourThin 0.835 全显 / out 0.858–0.882；两味同屏全亮 0.835–0.856/0.858）；补 shader-artist 终版 Act IV 坐标与 Act III 收尾（g0.75 后红线入水、g0.766 后无落滴、空钩保留、池面余烬 g0.70 起）；明确原型数值仅参考 |

---

*本文档与 `prototype/type/` 同步演进；如遇冲突，最终页面以 lead 的 `src/*` 与 art-director 的 `docs/art-direction.md` 为准。*
