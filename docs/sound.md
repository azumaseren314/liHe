# 《苦昼短》声景设计文档 · KuzhouAudio v1.0.0

> 声音设计师 / 声景作曲交付：`src/audio.js`（可内联经典脚本）、`prototype/audio/index.html`（离线测试页）、`prototype/audio/tools/`（验证工具）、`prototype/audio/verify/`（验证产物）。
> 本文件：设计概念、幕映射、API 与接线、性能/兼容/自动播放策略、量化验证、已知限制。
> 对应任务：`task-5`。最近更新：2026-12-26（v1.0.0 定稿；含可选 `cue()` 单次事件与 IV 的“瘦”声部）。

---

## 0. 一页速览（TL;DR）

| 项目 | 结果 |
|---|---|
| 交付物 | `src/audio.js`（74.3 KB / 1782 行，IIFE，暴露 `window.KuzhouAudio`，无网络/无素材/无模块）；`prototype/audio/index.html`；验证产物 14 段 WAV（24.5 MB）+ `analysis.md` + `report.json` + 3 张截图；工具 `prototype/audio/tools/` |
| 气质 | 空间本身在呼吸：D 轴低频 drone、程序化卷积混响里的玻璃/酒液、地鸣与空气、炉火/热噪/暗红低频/蜡泪、金属受热簇、空五度与空钟、归于寂静。**无旋律、无节拍、无采样、无人声吟唱、无古琴/笛/鼓/五声音阶、无 riser/whoosh/提示音** |
| 默认状态 | **静音、无 autoplay**；`init()` 不创建 `AudioContext`；首次开启（用户手势内）才 `new AudioContext()` + `resume()` |
| 首次开启 | 2.0 s 线性淡入（实测 +0.13 s 主增益 0.031、+0.88 s 0.202、最终 0.45） |
| 关闭 / 暂停 | 0.65 s / 0.55 s 淡出，随后 `AudioContext.suspend()`；暂停恢复 0.9 s 淡入；重开 0.9 s 淡入 |
| 页面隐藏 | `visibilitychange` → 0.55 s 淡出 → suspend；回到可见自动恢复 + 0.9 s 淡入；`pagehide/pageshow` 同样处理 |
| 电平（实测） | 峰值全部 **≤ −7.99 dBFS**（0 削波）；RMS：序 −32.1 / I −23.0 / II −20.5 / III 高潮 −17.3 / IV −21.6 dBFS；I–IV 平均 **−20.6 dBFS**、**−20.1 LUFS**；20 s 全程扫掠 −20.2 LUFS |
| 高频安全 | 2–6 kHz 能量占比：I 7.9%（绝对电平低）、II 0.46%、III 高潮 1.91%、IV 0.43%；>6 kHz 全段 ≤ 0.1%；36 Hz 二阶高通后 <30 Hz 能量 ≤ 1.3% |
| 手机/单声道 | 120–250 Hz 支撑：I 9.1%、II 17.9%、III 18.4%、IV 17.9–38.3%（空钟/空五度参与时更高）；单声道下混损失 I–IV ≤ 1.33 dB；低频 drone/earth 严格居中 |
| 节点 | 常驻 **39** 个；实时瞬态并发峰值实测 **15–24** 个（高潮；短命声部，0.05–0.17 s；`cue` 连发时可达约 36）；离线 `onended` 延迟导致离线统计偏高，以 `liveStats()` 为准 |
| 验证 | 共享 headless Chrome 159 / CDP 9222，真实鼠标点击；`issues=0`、`consoleErrors=0`、`pageErrors=0`；15 次离线渲染；生命周期 30+ 项全部通过；无声环境降级通过；重历 1.4 s 内新增声部 0；`cue` 防抖/电平通过 |
| 可选加分项 | 已加 `KuzhouAudio.cue('sear'\|'ash'\|'ember')`（供 lead 按 0.600/0.628/0.655、0.715–0.768、0.775 边沿触发；不接也完全正常）与 IV 的极轻“瘦”声部（短玻璃/金属细颤，右侧，−30 dB 级；20 s 跨 8 seeds 无爆音） |
| 已知限制 | 未在真实 Safari/iOS 设备上实听验证（代码按 Safari 兼容子集编写并带特性回退）；未能由人耳在展厅环境试听（headless 无法真实聆听）；除 `sear/ash/ember` 外的逐点事件（光入杯 0.238、斟酒、0.852 停住、供品落、轨道刻度、落杯等）未做，见 §3.5 / §8.1 |

---

## 1. 声音哲学与总体概念

### 1.1 一句话

> 不是“网页有背景音乐”，而是**空间活了**：观众打开声音之后，像是在一间巨大的暗室里听见空气、地、玻璃、金属、火与蜡各自发出极轻的物理声；滚动进度不是切歌，而是像搅动一片有重量的声场。

### 1.2 原则（少即是多）

1. **声音是空间与物质，不是配乐。** 没有任何可辨识的旋律、和声进行、节拍或音序。音高材料只有两类：
   - 持续低频：以 **D** 为轴的空五度/小六度堆叠（D1 36.71 Hz、A1 55.00 Hz、Bb1 58.27 Hz、D2 73.42 Hz 的泛音体），**不出现三度**，因此没有“大调/小调”的情绪指向，只有重量与未解决感；
   - 非谐泛音事件：玻璃杯（1 : 2.32 : 4.25）、远处共鸣、空钟（0.5 : 1 : 1.19 : 1.5 : 2.0）、受热金属簇（55 Hz 的 11/13/17/19/23/29/31 次谐波 → 605–1705 Hz 非谐音簇）。这些音只在随机稀疏的时刻出现、每次微失谐、基频在固定集合中随机选择，**不成旋律、不成节拍**。
2. **铺底不是目的，留白比铺底贵。** 序与尾声分别留出近乎静默的深空与真静音；II 的“测绘嗒/咔”与远处的共鸣稀疏到不成节奏；IV 用空五度与空钟制造“神不在场”的空，而不是用宏大和弦；终章不出现任何提示音/“叮”。
3. **滚动是在搅动声音，不是在换文件。** 所有层权重、滤波截止、音高微移、事件密度都是进度 `p` 的连续函数；`p` 的突变会被 0.30 s 的内部跟随 + 各参数 `setTargetAtTime` 平滑成约 1 s 的交叉淡化，没有档位、没有“按幕循环”。
4. **克制、保守、不疲劳。** 混音以低频为主、高频只留极细的玻璃/空气；长衰减只给稀有事件；主链上限幅 + 软削波；I–IV 平均 −20.6 dBFS RMS；所有高频经过 5.6 kHz Butterworth 低通和逐事件带通约束；长时间聆听不刺耳、不轰头（<30 Hz 被压掉）、不抢戏。
5. **物理性的声像。** 月左、日右：玻璃杯/远处共鸣/金属簇偏左（−0.28），炉火/火裂/蜡泪/热噪偏右（+0.24）；低频 drone/earth 严格居中；空五度/空钟居中（混响给空间）。手机单扬声器听到的是 120–250 Hz 的“身体”与所有中高频事件，不会只剩听不见的 sub。
6. **不制造恐怖片效果。** 没有 jump-scare、没有突然的巨响、没有反向 riser、没有心跳式节拍；III 的压迫感来自“暗红低频逐渐逼近 + 炉火颗粒变密 + 金属受热簇变亮”，是缓慢累积而不是惊吓。
7. **没有 autoplay。** 默认静音；用户主动开启后才创建音频上下文并渐入。

### 1.3 反俗套自检

| 俗套 | 本作品的做法 |
|---|---|
| 古风 BGM / 五声音阶旋律 | 无旋律；D 轴 drone + 非谐泛音；无三度 |
| 古琴/笛/箫/鼓/编钟 | 全部合成源：sine/自定义周期波/噪声/模态非谐泛音/金属簇；无任何采样 |
| 史诗鼓点 / 心跳节拍 | 无节拍；事件为泊松稀疏随机；crackle 有最小间隔 0.13 s，但率随 p 连续变化，不形成规律 |
| 恐怖 jump-scare / riser / whoosh | 无；III 的火/压力缓慢逼近；无转场音效 |
| 提示音 / “叮” / 完成音 | 无；终章与重历都没有提示音 |
| 一直铺满的“宇宙嗡鸣” | 序/尾声接近无声→真静音；IV 空钟/空五度留下大段空 |
| 高频刺耳 | 2–6 kHz 占比 ≤ 1.9%（II–IV）；>6 kHz ≤ 0.1%；玻璃第 3 泛音只在 4.25× 基频且幅度 ≤ 0.075× |
| 低频轰头 / 驻波 | 36 Hz 二阶高通（Q −2 dB）压掉 <30 Hz；实测 <30 Hz 能量 ≤ 1.3% |

---

## 2. 声景分层与信号图

### 2.1 信号图

```
                         ┌─────────────── reverb (programmatic IR 5.8 s, RT60 5.0 s) ───────────────┐
                         │   wet ──► send(0.72) ──► convolver(normalize=false) ──► return(0.60) ─┐     │
                         │                                                                        ▼     │
air/pink ─► BP 450 ─┐    │                                                                    ┌──────────┐
air/pink ─► BP 1800 ┴─► wet ─────────────────────────────────────────────────────────────────► │          │
fire/pink ─► BP 600 ─► flutter(±0.22 LFO) ─► gain ─► sunPan(+0.24) ─► wet ──────────────────► │          │
glass / resonance / bell / tick / drip / crackle (瞬态声部) ─► wet 或 sunPan / moonPan ──────► │          │
void (D2 空五度×2 周期波) ───────────────────────────────────────────────► wet ────────────► │   HP 36   │
metal (55 Hz 非谐簇) ─► moonPan(−0.28) ─► wet ───────────────────────────────────────────────► │  (Q −2dB) │
                                                                                              │   │       │
D1/D2/A1/Bb1 sine + body 周期波 ─► bodyLP ───────────────────────────────────────────────────► │   ▼       │
brown ─► earthLP ────────────────────────────────────────────────────────────────────────────► │ LP 5.6k   │
                                                                                              │ (Q −3dB)  │
                                                                                              │   ▼       │
                                                                                              │ limiter   │  DynamicsCompressor: threshold −3 dBFS, knee 2, ratio 12:1,
                                                                                              │ (comp)    │  attack 4 ms, release 220 ms
                                                                                              │   ▼       │
                                                                                              │ soft clip │  4097 点曲线：|x|≤0.6 线性；上限 0.885（−1.06 dBFS）
                                                                                              │   ▼       │
                                                                                              │ master    │  gain = volume × 0.45 × fade(0..1)
                                                                                              │   ▼       │
                                                                                              └► destination
```

> 所有层直接汇入主高通（不再有独立 mix 节点，省 1 个常驻节点）；wet 干路直接进主高通，湿路经卷积混响回到主高通。`moonPan`/`sunPan` 用 `StereoPannerNode`，不可用时退化为居中 gain。

### 2.2 分层表

| 层 | 合成方法 | 主要频段 | 声像 | 出现幕 | 备注 |
|---|---|---|---|---|---|
| **drone.low** | D1 36.708 Hz 正弦 + 慢 LFO 幅度/失谐 | 30–60 Hz | 中 | 全片（序极轻） | 核心重量；高潮权重 0.80、IV 0.72→0；Epilogue 归零 |
| **drone.fifth** | A1 55.0 Hz 正弦，轻微失谐漂移（±7 cents） | 50–60 Hz | 中 | 全片 | 与 D1/D2 形成空五度；与 Bb1 在 III 产生慢拍 |
| **drone.minor** | Bb1 58.27 Hz 正弦 | 55–62 Hz | 中 | 仅 III（0.43 后渐入）→ IV 残响 | 与 A1 差 3.27 Hz 的慢拍 = 暗红压迫；小六度色彩 |
| **drone.body** | D2 73.416 Hz **自定义周期波**（1:0.32, 2:0.58, 3:0.60, 4:0.26, 5:0.18, 6:0.13, 7:0.09, 8:0.07）→ bodyLP；`detune` 0→+22 cents（III） | 73/147/220/294 Hz | 中 | I 渐入，II–IV 主体 | 自定义波（非锯齿）强化 146.8/220.2 Hz，给手机 120–250 Hz 支撑；LP 120→470→80 Hz；20–120 Hz 之外最重要“身体” |
| **earth** | 程序化棕噪（单声道循环 4 s）→ lowpass 70–135 Hz | 30–120 Hz | 中 | II 起，III 增厚，IV 渐隐 | 地鸣；LFO 幅度 ±26% + 0.34 Hz 慢脉动；噪声 RMS 0.28 |
| **air** | 程序化粉噪（立体声 5 s，左右去相关循环）→ bandpass 220–520 Hz，Q 0.75 | 200–600 Hz | 立体声 | 全片 | 冷风/空室；截止随 p 与 LFO 移动；幅度 ±24% |
| **airHi** | 同一粉噪源 → bandpass 1100–2000 Hz，Q 1.6 | 1.1–2.4 kHz | 立体声 | 全片（I 最多，III 增亮） | 酒液/玻璃微光、干冷空气；幅度 ±32%；增益极低 |
| **fire** | 粉噪 → bandpass 420–760 Hz，Q 0.7 → 不规则 LFO 颤动 (±0.22) → 炉火包络 | 300–900 Hz | 右 (+0.24) | III（约 0.475 起，0.73 最盛，0.79 前熄） | LFO = 0.7 Hz 基频 + 3–16 次谐波（2.1–11.2 Hz）随机相位，避免机械 flutter |
| **void** | 两个微失谐（+9 cents）D2 自定义周期波：A 含 2,3,4,6,8,9,10,12 次；B 含 2,3,4,6,7,8,9,11 次（**故意缺 5 次=大三度**，含 9 次=九度） | 147–880 Hz | 中（混响扩展） | IV（0.807 渐入，约 0.874 最满，0.93 后快速退净，0.952 归零） | “圣咏式泛音缺失”：空五度+九度、无三度、无基频；两振荡器差 0.38 Hz 慢拍；不是人声/合唱 |
| **metal** | 55 Hz 的 11/13/17/19/23/29/31 次谐波（605/715/935/1045/1265/1595/1705 Hz）自定义周期波，detune 慢摆 ±9 cents | 600–1700 Hz | 左 (−0.28) | III（约 0.50 起，0.75 最亮，约 0.82 散尽） | 受热金属张力/月之冷光；与 glass 同属“月侧” |
| **事件：glass** | 模态合成：基频（D5 587.33 / F5 698.46 / A5 880，±14 cents 抖动）+ 2.32× + 4.25× 非谐泛音；慢起音 0.10–0.38 s；指数衰减 2.4–4.0 s（高泛音更短） | 0.6–3.7 kHz | 左 | I（0.06–0.26，入口提示 0.8–2.0 s；延续到约 0.31） | “向光敬一杯酒/光入杯”：圆润、稀疏（约 0.2–0.3 次/s）；25% 只发 2 个泛音 |
| **事件：resonance** | 模态：A2/D3/F3 ±5 cents + 2.32× + 4.25×；起音 0.45–0.9 s；衰减 4.2–6.0 s | 0.11–0.75 kHz | 中（混响） | II（入口提示 2.2–4.2 s；约 0.08–0.10 次/s） | 远处的“天地共鸣”；与 II 的干嗒形成远近对比 |
| **事件：tick** | 极短带通噪声 7–18 ms（1.15–2.45 kHz，Q 2.2–5）+ 38% 概率正弦“木质/陶瓷体”240–420 Hz；26% 概率“卡住”式 1–2 声连嗒（仅一层） | 1.1–2.5 kHz 为主 | 中 | II（0.285–0.475；入口提示 1.4–3.0 s；约 0.36–0.42 次/s） | 测绘仪器的干嗒/咔：不成节奏；连嗒模拟读数卡住；2–6k 能量因此仍仅 0.46% |
| **事件：bell** | 模态：A2/C3/D3 ±4 cents 的 0.5×/1.0×/1.19×/1.5×/2.0×（hum/prime/tierce/quint/nominal）；起音 0.45–0.95 s；衰减 2.0–9.1 s | 0.055–0.30 kHz | 中（混响） | IV（约 0.794–0.942；入口提示 1.0–2.4 s；约 0.076–0.085 次/s，约 12 s 一次） | 孤零零的空钟；5 个泛音、长尾；不规律但最小间隔 3 s；“空五度 + 钟”共同构成“神不在场”的空 |
| **事件：lean（瘦）** | 极轻、干涩的短玻璃/金属泛音：D5/F5/A5 基频（±10 cents）+ 1.59× + 2.76× 非谐泛音；起音 12–30 ms；一次微颤（峰 → 22% → 68% → 衰减）；寿命 0.35–0.75 s；约 30% 只发 2 个泛音 | 0.59–2.4 kHz（以 0.6–1.4 kHz 为主） | 右 +0.24 | IV（约 0.80–0.94；入口提示 1.8–3.2 s；约 0.36–0.42 次/s） | 与重低“肥”相对的“瘦”：细、干、不定速、−30 dB 级；不做 2–5 kHz 神经质颤音（尊重“限制 2–6 kHz”）；实测 IV 2–6 kHz 仅占 0.43% |
| **事件：crackle** | 白噪短脉冲 12–67 ms → bandpass 520–2120 Hz（Q 0.7–2.5）→ 1.5–4.5 ms 起音 + 指数衰减；18% 低频“噗”（85–155 Hz）；至多一层 1–2 声连簇（16%） | 0.5–2.2 kHz + 低频体 | 右 | II 极轻提灯余烬（38% 幅度，约 0.16–0.20 次/s）；III 炉火（约 0.52 起，0.71–0.74 峰值 4.5 次/s；约 0.83 前归零） | 火裂颗粒；与炉火层（平滑呼吸）互补 |
| **事件：drip** | 下滑正弦“plip”：400–780 Hz → ×0.42–0.58，75–150 ms；指数衰减；35% 概率伴随 50–120 ms 白噪“嘶”声（1.1–2.0 kHz BP） | 0.2–0.8 kHz（嘶声 1–2 kHz） | 右 | III（约 0.50 渐入；0.71 附近约 0.40 次/s；约 0.81 前归零） | 蜡泪/油滴；约 6–10 声/幕（按 60 s 停留估计）；峰值 0.085–0.14×level |
| **混响** | 程序化 IR：立体声 5.8 s，RT60 5.0 s，预延迟 30 ms，扩散起音 45 ms，高频随时间变暗（截止 3600 Hz→700 Hz），7 个早期反射；每声道能量归一，`normalize=false`；send 0.72 / return 0.60 | 全频 | 立体声尾 | 全片 | 一个 5.8 s 立体声卷积 = “巨大空间”；玻璃/钟/共鸣/空五度/金属/火/空气/滴落全部过它 |

### 2.3 程序化缓冲区（全部运行时生成，无素材）

| 缓冲 | 时长/声道 | 生成方式 | 用途 | 约占用 @48 kHz |
|---|---|---|---|---|
| pink | 5.0 s × 立体声 | Paul Kellet 粉噪滤波 + 0.35 s 等功率接缝交叉淡化 + RMS 0.22 | air / airHi / fire | 1.92 MB |
| white | 1.6 s × 立体声 | 白噪 + 0.08 s 接缝淡化 + RMS 0.25 | tick / crackle / drip 嘶声 | 0.61 MB |
| brown | 4.0 s × 单声道 | 泄漏积分（0.998）+ 0.8 s 接缝淡化 + RMS 0.28 | earth 地鸣 | 0.77 MB |
| IR | 5.8 s × 立体声 | 指数衰减噪声 + 时变低通 + 早期反射，每声道能量归一 | 卷积混响 | 2.23 MB |
| 周期波 | 4 个 PeriodicWave | body / metal / void A / void B / fire LFO（共 5 个） | 振荡器音色 | 可忽略 |

合计约 5.5 MB（48 kHz）；首次开启时生成（约几十毫秒，随设备浮动）。

### 2.4 常驻节点清单（39 个 + destination）

| 组 | 节点 | 数量 |
|---|---|---|
| 主链 | highpass(36 Hz, Q −2 dB)、lowpass(5.6 kHz, Q −3 dB)、DynamicsCompressor、WaveShaper（软削波）、master Gain | 5 |
| 混响/总线 | wet、send、convolver、return | 4 |
| 声像 | moonPan(−0.28)、sunPan(+0.24)（无 StereoPanner 时退化为 gain） | 2 |
| drone | oLow, oFifth, oMinor, oBody, gLow, gFifth, gMinor, gBody, bodyLP | 9 |
| earth | earthSrc, earthLP, gEarth | 3 |
| air | airSrc, airBP, gAir, airHiBP, gAirHi | 5 |
| fire | fireSrc, fireBP, fireFlut, gFire, fireLfo | 5 |
| void | voidA, voidB, gVoidA, gVoidB | 4 |
| metal | metalOsc, gMetal | 2 |
| **合计** | | **39**（+ destination） |

> Web Audio 的 lowpass/highpass 的 `Q` 以 **dB** 计（已用 `filtertest` 在 Chrome 159 实测确认：Q=0 dB 时截止点增益 0 dB，Q=−3.01 dB 为 Butterworth）。因此高通 Q=−2 dB、低通 Q=−3 dB 都按 Butterworth 附近设置，无谐振峰。初始版本用 Q≈0（Q_lin=1）会在 36.7 Hz 处抬升约 2.4 dB 并让 20–30 Hz 漏过，已修正。

**瞬态声部（节点预算的大头，但都短命）**

| 事件 | 每次节点数 | 生命周期 | 备注 |
|---|---|---|---|
| glass | 4–6（2–3 个 osc+gain） | 单泛音 0.5–4.4 s；各泛音独立 disconnect | 稀疏，通常 0–1 个并发 |
| resonance | 6 | 2.2–6.1 s | 稀疏 |
| bell | 10 | 2.4–9.1 s | 最小间隔 3 s，通常 1–2 个并发 |
| lean（瘦） | 4–6 | 0.35–0.75 s | 最小间隔 0.5 s；约 0.4 次/s |
| tick | 3 + 0–2 + 连嗒（≤2×3） | 0.05–0.35 s | 实时并发峰值的主要来源之一 |
| crackle | 3 + 0–2 + 连簇（≤2×~4） | 0.05–0.17 s | 同上；递归已限制为一层 |
| drip | 2 + 0–3 | 0.20–0.32 s | 很小 |
| cue（仅当 lead 调用 `cue()`） | sear 8；ash 12–18；ember 5 | sear ~1.0 s；ash ~0.6 s；ember ~0.15 s | 确定性单次事件；受防抖与“仅在响时生效”约束 |

实测（`KuzhouAudio.__test.liveStats()`，p=0.70 高潮连续播放）：`persistent=39`，`voicePeak` 在多次运行中为 **15–24**，多数时刻 `voiceActive` 为 2–17；`cue` 连发时 `voicePeak` 可到约 36（`report.json` 的 `cueChecks`/`resetCheck`）。即最坏并发约 39+36 ≈ 75 个节点，其中绝大多数是短命瞬态（cue 仅由页面显式调用，常态不出现）。离线渲染里 `voicePeak` 会虚高（OfflineAudioContext 的 `onended` 在主线程延迟派发），**请以实时 `liveStats()` 为准**。

---

## 3. 幕映射与时间

### 3.1 定稿时间轴（与 lead / art-director 同步）

| 幕 | id | p 区间 | 新坐标下的状态 |
|---|---|---|---|
| 序 · 深空 | `prologue` | 0 – 0.06 | 近乎无声：极轻空气 + 一丝 D1（空气权重 0.30→0.28）；无事件。RMS ≈ −32 dBFS。开始滚动时 drone 渐起 |
| 第一幕 · 飞光 | `act1` | 0.06 – 0.26 | 冷空气/风渐强；玻璃杯/酒液泛音（入口 0.8–2.0 s 一记，之后约 0.2–0.3 次/s）；D1/A1/body 渐起；分幕电平 1.26。RMS ≈ −23.0 dBFS |
| 第二幕 · 天地 | `act2` | 0.26 – 0.47 | D1/A1/body 加厚、earth 地鸣（LP 75→105 Hz）；干嗒/咔（约 0.4 次/s，随机、偶发卡住连嗒）+ 远处共鸣（约 0.09 次/s）+ 极轻提灯余烬噼啪（38%）；air 变宽变低。RMS ≈ −20.5 dBFS；120–250 Hz 17.9% |
| 第三幕 · 煎人寿 | `act3` | 0.47 – 0.79 | 炉火渐入（约 0.475 起）、火裂约 0.52 起（入口提示 0.47+0.25–0.55 s 一记）、暗红低频 Bb1 渐入、body LP 开到 300→470 Hz 并失谐 +22 cents、金属受热簇渐亮、蜡泪 plip 约 0.50 起渐入。**火裂在 0.71–0.74 最密（4.5 次/s）；0.665 附近炉火已达约 86%、火裂约 83%，0.73 附近达到峰值（满幅），与 art-director “0.665 最盛”吻合**；0.75 后火与金属退，0.79 时只剩余烬与月侧金属残响（约 0.82 散尽），0.79 起进入 IV。RMS：初 −20.0 → 高潮 **−17.3** dBFS（LUFS −16.6） |
| 第四幕 · 命运 | `act4` | 0.79 – 0.95 | 分幕电平 0.84；沉重低频（D1/A1/body/地鸣）先强后弱；空五度（无三度、含九度）自 0.807 渐入、约 0.874 最满、0.93 后快速退净（0.952 归零）；空钟入口 1.0–2.4 s 一记，之后约 12 s 一记；右侧极轻“瘦”短玻璃/金属细颤（入口 1.8–3.2 s，约 0.4 次/s，−30 dB 级）；0.90 后整体渐静，0.95 前只剩极低空气。RMS ≈ −21.6（0.86，10 s；20 s 跨 8 seeds 为 −21.2…−22.1）→ −24 dBFS（0.87–0.955） |
| 尾声 | `epilogue` | 0.95 – 1.0 | 只余空气 + 一丝 D1，随 p→1.0 归零；**末 2 s RMS −93.6 dBFS、末 1 s −110 dBFS、末 0.25 s 数字静音** |

> **设计坐标**：权重/密度表在旧边界（0.0525 / 0.265 / 0.475 / 0.77 / 0.96）下书写，运行时 `toDesignP(p)` 按当前幕区间做分段线性映射。因此定稿把幕边界改成 0.06 / 0.26 / 0.47 / 0.79 / 0.95 后，各幕内部弧线自动跟随；表内关键帧语义保持不变。对外只暴露定稿边界（`getState().scene`、`__test.scenes`）。

### 3.2 连续演化与平滑

- **进度跟随**：`pFollow` 以 0.30 s 时间常数跟随目标（每 tick 0.25 s；`setProgress` 直接下发最多 8 次/s，节流 0.12 s）。`p` 瞬跳 → 约 0.7 s 到 90%、1.0 s 到 97%。
- **参数平滑**：所有层增益/滤波/失谐用 `setTargetAtTime(now, value, τ)`（τ 0.30–0.42 s；失谐 0.55–0.8 s），绝不直接改 `.value`；每 tick 只更新约 30 个 AudioParam，不做长队列调度。
- **幕交叉淡化**：由 `pFollow` + 层 `τ=0.30` 叠加，等效 0.9–1.3 s，满足 0.6–1.5 s；无任何“硬切”。`reset()` 走 `rewind()`：层权重从当前值直接淡回“序”（≈1 s），不穿过中间幕。
- **入口提示（entry cue）**：每次进入某幕，即使该幕的密度表尚未升起，也会在延迟后送出一次标志声：玻璃 0.8–2.0 s、共鸣 2.2–4.2 s、干嗒 1.4–3.0 s、空钟 1.0–2.4 s、火裂 0.25–0.55 s、滴落 0.9–1.8 s。若用户快速滚过该幕，尚未触发的提示会被取消（避免在后面的幕里堆叠残响）。
- **事件节奏**：泊松间隔 + 族级最小/最大间隔（玻璃 0.8–14 s、共鸣 2.0–16 s、干嗒 0.32–6 s、空钟 3.0–16 s、火裂 0.13–14 s、滴落 0.35–14 s）；密度随 `pFollow` 连续变化（率表）。率突然上升时按新率重排下一次；密度为 0 时不再触发。火裂幅度随炉火权重（38%→100%），所以 II 的提灯噼啪很轻，III 才满幅。
- **无爆音**：事件起音最短 1.2 ms（tick）/1.5 ms（crackle），均为线性 ramp；衰减用 exponential ramp 到极小值后停止；每次事件共享的 cleanup 在 `onended` 时 disconnect；主增益淡入淡出用 `cancelScheduledValues + setValueAtTime(当前值) + linearRampToValueAtTime`，保证无跳变。

### 3.3 主链与电平

- 校准常数 `CAL = 0.45`（`master.gain = volume × 0.45 × fade`）。`setVolume(v)` 0..1；1.0 为默认校准电平（0.45）。
- 限幅链：`DynamicsCompressor`（threshold −3 dBFS、knee 2、ratio 12、attack 4 ms、release 220 ms）→ 软削波曲线（4097 点；|x|≤0.6 线性，上限 0.885）→ master。实测所有段峰值 ≤ −7.99 dBFS（0.885×0.45 ≈ 0.398，即 −8.0 dBFS），**无削波采样**；瞬态峰值被平滑压住，没有硬削波。
- 分幕响度校准 `W.level`（乘在全部持续层与点状事件上，设计坐标）：I 1.26（+2.0 dB）、II 1.04、III 0.95–1.0、IV 0.84（−1.5 dB）、尾声回归 1.0。目的：让 I–IV 都在 −24…−18 dBFS RMS 区间内，同时高潮是明确的“最饱满”，IV 退下来。
- **取舍说明**：用户原始要求给了“平均 −24…−18 dBFS”，art-director 给了“感知 −20…−16 LUFS、峰值 ≤ −6 dBFS”。两者对低频很重的素材无法同时逐段满足；当前选择：I–IV **平均 RMS −20.6 dBFS**（在区间中部）、**平均 LUFS −20.1**（贴近 −20 边界）、高潮 −16.6 LUFS、峰值 ≤ −8.0 dBFS；序/尾声远低于此（−29 / −42 LUFS）。若需整体再降/再升 1–2 dB，改 `CAL` 一个常数即可（或由 lead 用 `setVolume(0.9)`）。
- 低音安全：`HP 36 Hz (Q −2 dB)`；`<30 Hz` 能量占比：I–IV ≤ 1.3%（I 0.29%、II 1.26%、III 1.06%、IV 0.62%）；`<20 Hz` ≤ 0.26%。D1 36.71 Hz 经该高通约 −1.8 dB，已计入校准。

### 3.4 分幕事件与画面提示的对应（声音自身）

| 画面/诗境线索 | 声音实现 | 位置 |
|---|---|---|
| 飞光飞光 / 敬一杯酒 | 冷空气 + 玻璃杯/酒液泛音（左）+ 极轻风；低频缓起 | I（0.06–0.26，玻璃入口 0.8–2.0 s） |
| 吾不识青天高，黄地厚 | 风变宽变低 + D1/earth 地鸣加厚 + 远处共鸣 + 测绘干嗒 | II（0.26–0.47） |
| 唯见月寒日暖，来煎人寿 | 月：冷玻璃/空气/金属簇（左）；日：炉火呼吸/颗粒火裂/蜡泪（右）；暗红低频 Bb1 慢拍渐近；0.70–0.75 最饱满，0.75 后熄成余烬 | III（0.47–0.79） |
| 食熊则肥，食蛙则瘦 | 重低频“肥”体量（35–60 Hz + 147/220 Hz）居中；右侧极轻“瘦”短玻璃/金属细颤（0.80–0.94，−30 dB 级）；不做 2–5 kHz 颤音（见 §3.5） | IV（0.79–0.95） |
| 神君何在？太一安有？ | 空五度（无三度、缺基频）+ 九度 + 空钟 + 巨大混响的空；0.90 后渐静 | IV（0.79–0.95） |
| 归于黑暗与寂静 | 只有极低空气 → 真静音 | 尾声（0.95–1.0） |

### 3.5 与 art-director §12 的对照与有意取舍

| art-director 建议 | 本作品 | 说明 |
|---|---|---|
| 序/尾声近无声、开始滚动起吸气式 drone、终章不配“叮” | ✅ | 序只有空气+极轻 D1；尾声真静音；终章无提示音 |
| I 冷风 + 极细高频微光 + 斟酒/玻璃泛音 | ✅ 玻璃/空气/风；微光/斟酒由 airHi 与玻璃泛音承担 | 玻璃随机出现（入口 0.8–2.0 s + 0.2–0.3 次/s），不绑定“0.238”精确点 |
| II 极低 sub + 手机 120 Hz 层 + 提灯余烬 + 测绘干嗒/咔 + 远处共鸣 | ✅ sub/120–250 支撑（17.9%）、干嗒/咔（随机、偶发卡住连嗒）、余烬噼啪（38% 幅度）、远处共鸣 | 电子测绘声没有“滑动声”与“读数失效”的专门事件；用连嗒近似卡住 |
| III 月冷玻璃 + 日炉火呼吸（0.525 起、0.665 最盛）+ 蜡/油 6–10 滴 + 烙/炭化/余烬嗒 + 日衰 | ◐/✅（可选 cue）炉火/火裂约 0.52 起、0.66–0.74 高峰；滴落约 6–10 声/幕；日衰→余烬→月冷金属；0.60–0.675“烙/烫”、0.715–0.768 炭化、0.775 余烬嗒改由**可选** `cue('sear'|'ash'|'ember')` 由 lead 按阈值边沿触发（不接则由随机火裂 + 炉火/热噪承担） | 已提供 `cue()`（见 §4.2 / §5.3）；需要 lead 在滚动时调用；不硬性要求，不接不影响 |
| IV 肥/瘦左右对峙、0.852 压力停住、供品两声落、轨道刻度、中心空呼吸、0.935 全灭 | ◐/✅ 重低“肥”+ 空五度/空钟 + 右侧极轻“瘦”短玻璃/金属细颤（−30 dB 级）+ 渐静；**未做** 2–5 kHz“瘦”颤音、0.852 停住、落物声、轨道刻度、空呼吸 | 2–5 kHz 高频颤音与用户原始“避免高频尖锐、限制 2–6 kHz”冲突；改以 0.6–1.4 kHz 的干涩短泛音（lean，右侧）给“瘦”听觉存在；实测 IV 2–6 kHz 仍仅 0.43% |
| 释文打开降 6–10 dB | 接口支持：`setVolume(0.4)` / `setVolume(1)`（0.25 s 平滑）；lead 现方案用 `setPaused(true)` | 两者不要叠加；见 §5 |
| 暂停 250 ms 淡出 + 针落；继续淡入 | 0.55 s 淡出 + suspend；无“针落”；继续 0.9 s 淡入 | 用户原始要求 0.3–0.8 s 淡出优先；“针落”是极短高频事件，略偏离“克制/无提示音”的哲学，故未加 |
| 月左、日右、肥左、瘦右、低频居中 | 月（玻璃/金属）−0.28；日（火/裂/滴/蜡）＋0.24；低频居中；无独立“瘦”声部 | 见上 |
| 无古琴/笛/鼓/五声音阶/旋律/riser/whoosh/提示音/自动播放 | ✅ | 全部合成；无采样/人声；无 autoplay |
| 默认关、用户点开渐入 1–2 s、visibilitychange suspend | ✅ | 首次 2.0 s；隐藏 0.55 s 淡出后 suspend |
| 整体 −20…−16 LUFS、峰值 ≤ −6 dBFS | ◐ I–IV 平均 −20.1 LUFS（高潮 −16.6）；I–IV 平均 RMS −20.6 dBFS；峰值 ≤ −8.0 dBFS | 受用户“−24…−18 dBFS 平均/保守/不疲劳”约束；见 §3.3 |
| 逐点事件（烙/炭化/余烬嗒） | ✅ 可选 `KuzhouAudio.cue('sear'\|'ash'\|'ember')` | 确定性单次事件，防抖 0.45/0.35/0.25 s；仅在“正在响”时生效；lead 可按 0.600/0.628/0.655、0.715–0.768、0.775 边沿触发；不接则由随机事件与炉火/热噪承担 |

---

## 4. 公共 API

### 4.1 引入

```html
<!-- 经典脚本，无模块；内联或 <script src="src/audio.js"></script> 均可 -->
<script>/* 把 src/audio.js 全文原样放这里（不含 </script> 字符串，可直接内联） */</script>
<script>
  // 之后可直接使用 window.KuzhouAudio
  KuzhouAudio.init();
</script>
```

- 全局名：`window.KuzhouAudio`（同时兼容 `module.exports`，方便打包/测试）。
- 无外部字体、图片、音频、网络请求；`file://` 直接打开有效。
- 版本：`KuzhouAudio.version === '1.0.0'`。
- 代码为 ES5 风格（只用 `var`/function）+ 少量 ES6 数学函数（`Math.tanh`/`Math.imul`），未使用 `const/let/箭头函数/模板字符串/async`，便于老 Safari 解析。
- 可内联性：全文不含 `</script` 与 `<!--`；测试页/验证脚本已验证 `file://` 加载。

### 4.2 方法

| 方法 | 签名 | 返回 | 说明 |
|---|---|---|---|
| `init()` | `init()` | `Promise<boolean>` | 探测支持、绑定全局监听、初始化状态。**不创建 `AudioContext`、不出声**。已初始化则直接返回 `supported`。`destroy()` 后可再次调用。 |
| `toggle()` | `toggle()` | `Promise<boolean>` | 翻转 enabled 并解析为**切换后的 enabled 状态**。首次开启（或在 iOS 上恢复）时，**必须在点击/触摸回调里同步直接调用**；内部同步执行 `new AudioContext()`、`resume()`、静音 buffer 解锁，再开始淡入。 |
| `setEnabled(v)` | `setEnabled(boolean)` | `Promise<boolean>` | 显式开/关，解析为 enabled。`true` 时若未初始化会自动 `init`；不支持 Web Audio 时解析 `false`。`false`：0.65 s 淡出 → suspend。 |
| `setProgress(p, opts?)` | `setProgress(number, {scene?})` | `undefined` | `p` clamp 到 0–1（非数值忽略）。**可高频调用**：内部最多每 0.12 s 直接下发一次，层参数平滑 0.30 s，无爆音/阶跃。`opts.scene` 可选，等价于同时 `setScene(opts.scene)`。 |
| `setScene(id)` | `setScene(string\|number\|null)` | `string`（当前生效幕 id） | 手动钉住某幕；`null`/`'auto'` 解除。接受 id、别名、`'0'..'5'`、数字 0..5，中文 `'序'/'飞光'/'天地'/'煎人寿'/'命运'/'尾声'`；非法值忽略。钉住后，层权重按该幕范围取 `p`（即 `effectiveProgress = clamp(p, 幕起, 幕止)`）；**仍请继续用全片 0–1 的 p 调 `setProgress`**，幕内强度照常随 p 变化。 |
| `setPaused(v)` | `setPaused(boolean)` | `undefined` | 暂停：0.55 s 淡出 → suspend（时钟冻结，省电）；继续：resume → 0.9 s 淡入，从当前 p 续播。若声音未开启，仅记录 paused 状态（再开启后仍保持暂停，直到 `setPaused(false)`）。 |
| `setVolume(v)` | `setVolume(0..1)` | `undefined` | 用户音量/压低（如释文 ducking）；0.25 s 平滑；`1` = 校准默认值。`getState().volume` 同步。 |
| `reset()` | `reset()` | `undefined` | “重历”：`progress=0`、清除 scene 覆盖、引擎 `rewind()`（直接淡回“序”、清空待触发事件、不穿过中间幕），保持 enabled/paused 状态与主增益不变。之后再 `setProgress(0)` 亦无副作用。 |
| `cue(name)` | `cue('sear'\|'ash'\|'ember')` | `boolean` | **可选**确定性单次事件（art-director §12 的逐点同步）。`true` = 已触发；`false` = 未触发（声音未开启/暂停/隐藏、名字未知、或过快重复被防抖合并）。仅在 `enabled && !paused && !hidden && contextState==='running'` 时发声；不改变 `p`、不排队、不依赖场景。建议由 lead 在滚动时做“边沿触发”（见 §5.3）。 |
| `getState()` | `getState()` | 快照对象 | 见 §4.4。适合按需读取（如 rAF 里取 progress），不要每帧调用 `onStateChange` 之外的重活。 |
| `onStateChange(cb)` | `onStateChange(function(snapshot))` | `unsubscribe()` | 仅在 enabled / paused / scene（含 sceneOverride）/ audible / contextState / hidden / volume 变化时回调；**不随滚动高频触发**。回调异常被捕获。`destroy()` 后监听保留（方便重建后 UI 继续同步）；不需要时调用返回的 unsubscribe。 |
| `destroy()` | `destroy()` | `Promise<boolean>` | 停定时器、解除全局监听、停止并断开全部节点、`close()` AudioContext，状态复位（enabled false / initialized false / progress 0 / scene prologue）；若正在运行先 0.12 s 淡出（约 170–225 ms 完成）。可再次 `init()`/`toggle()` 重建（实测 `contextsCreated=2, contextsClosed=1`）。 |

> 所有改变状态的 Promise **不会 reject**（失败时解析 `false`）；不支持 Web Audio 的环境下 `init/toggle/setEnabled` 都解析 `false` 且不发异常。

**`cue()` 的三种事件与实测电平**（在近乎无声的序 p=0.035 中单独测得，见 §7.5-E）：

| cue | 声音构成 | 声像 | 实测峰值 / RMS（含序底噪，底噪峰值 −21.9） | 防抖最小间隔 |
|---|---|---|---|---|
| `'sear'` | 低沉干涩 thud（84→47 Hz，0.24 幅度，0.62 s 衰减）+ 干木/石触击（BP 390 Hz，0.5 幅度）+ 热嘶（BP 1180 Hz，0.95 幅度，0.93 s） | thud 中置；触击/热嘶右 +0.24 | **−14.66 / −14.91 dBFS 峰值**；窗口 RMS −27.5 dBFS | 0.45 s |
| `'ash'` | 3–5 粒干脆剥落（白噪短脉冲 → BP 1.3–2.8 kHz，Q 1.4–3.0，每粒 14–44 ms）+ 一声轻粉状气流（BP 640 Hz，0.16 s） | 右 +0.24 | **−16.78 / −19.05 dBFS 峰值**；窗口 RMS −30.9 dBFS | 0.35 s |
| `'ember'` | 一记极轻干嗒（白噪 13 ms → BP 0.98–1.36 kHz，Q 2–3.2）+ 一点暖体（正弦 300–360→240–300 Hz，0.06–0.09 幅度） | 右 +0.24 | **−19.55 / −19.34 dBFS 峰值**；窗口 RMS −31.3 dBFS | 0.25 s |

> 三者峰值都明显低于主链上限（−7.99 dBFS）与高潮峰值，sear 是“一记低沉干涩的烙 + 热嘶，不宏大”；ash/ember 更轻。名字大小写不敏感；未知名字返回 `false`；声音关闭/暂停/隐藏时调用返回 `false` 且不出声（不会排队到开启后补发）。

### 4.3 幕 id / 别名

| id | 别名（大小写不敏感） | 数字 | p 区间 |
|---|---|---|---|
| `prologue` | `intro`, `prelude`, `序` | `0` | 0–0.06 |
| `act1` | `light`, `feiguang`, `飞光` | `1` | 0.06–0.26 |
| `act2` | `heaven-earth`, `tiandi`, `天地` | `2` | 0.26–0.47 |
| `act3` | `frying`, `jian`, `煎人寿` | `3` | 0.47–0.79 |
| `act4` | `fate`, `mingyun`, `命运` | `4` | 0.79–0.95 |
| `epilogue` | `end`, `coda`, `outro`, `尾声` | `5` | 0.95–1.0 |
| 自动 | `auto`, `''`, `null`, `-1` | — | 由 p 自动推导 |

`sceneFromP` 边界：`<0.06` 序；`<0.26` I；`<0.47` II；`<0.79` III；`<0.95` IV；否则尾声。

### 4.4 `getState()` 快照

```js
{
  version: '1.0.0',
  supported: true,            // 存在 AudioContext / webkitAudioContext
  initialized: true,          // init() 或首次 toggle 后
  enabled: false,             // 用户意图：开/关
  paused: false,              // 暂停（transport）
  audible: false,             // enabled && !paused && !hidden && contextState==='running'
  hidden: false,              // 页面是否隐藏
  contextState: 'none',       // 'none'（未创建）| 'suspended' | 'running' | 'closed' | 'interrupted'（iOS）
  scene: 'prologue',          // 当前生效幕 id（override 优先，否则由 p 推导）
  sceneIndex: 0,
  sceneLabel: '序 · 深空',
  sceneOverride: null,        // null 或钉住的幕 id
  progress: 0,                // 外部传入的 0–1
  effectiveProgress: 0,       // 实际驱动形状的 p（override 时被 clamp 到幕区间）
  volume: 1
}
```

**状态语义提示**：
- `enabled` 是用户意图；点击开启到 `ctx.resume()` 完成之间 `enabled=true` 而 `audible=false`（通常 <100 ms）。
- 暂停/关闭的淡出期间 `audible` 会立即变 `false`（因为 `paused`/`enabled` 已变），但声音还在 0.55–0.65 s 内渐弱；`contextState` 随后变 `suspended`。
- 页面隐藏时 `hidden=true`，`audible=false`；`contextState` 在约 0.6 s 后 `suspended`；恢复可见后自动回到 `running` 并淡入，`onStateChange` 会通知。

### 4.5 时间常数速查

| 动作 | 淡出/淡入 | 之后 |
|---|---|---|
| 首次开启 | 淡入 **2.0 s**（线性） | — |
| 关闭（`setEnabled(false)` / `toggle()`） | 淡出 0.65 s | 0.72 s 后 `suspend()` |
| 暂停（`setPaused(true)`） | 淡出 0.55 s | 0.62 s 后 `suspend()` |
| 恢复/继续/重开/可见 | 淡入 0.9 s | — |
| 页面隐藏 | 淡出 0.55 s | 0.62 s 后 `suspend()` |
| `pagehide` | 淡出 0.25 s | 0.32 s 后 `suspend()` |
| 手势唤醒（上下文意外 suspend 时） | 淡入 0.9 s | — |
| `setVolume` | 0.25 s 线性 | — |
| 滚动/进度变化 | pFollow τ 0.30 s；层参数 τ 0.30–0.42 s（≈1 s 到 95%） | — |
| 事件进入 | `setTargetAtTime` τ 0.30 s，事件起音 1.2–950 ms | — |
| `cue()` | 立即触发（+25 ms 起音对齐），约 0.15–1.0 s 自然收尾 | 防抖：sear 0.45 s / ash 0.35 s / ember 0.25 s |

### 4.6 自动播放、iOS 与手势

- `init()` **不**创建 `AudioContext`；`new AudioContext()` 只在 `setEnabled`/`toggle`（→ `applyIntent` → `ensureContext`）里发生。因此在用户点击前 `contextState === 'none'`、无任何音频上下文（QA 独立冒烟 `__qa.audio.contexts=0` 已验证）。
- 首次开启回调里，`ensureContext()` → `ensureEngine()`（生成缓冲/图，约 30–80 ms）→ `resumeContext()`（先播放 1 帧静音 buffer 解锁，再 `ctx.resume()`）→ 安排 2.0 s 淡入。**整条同步链在点击调用栈内**，满足 iOS/Safari 手势要求。
- 若浏览器仍把上下文留在 `suspended`（如策略更严、或用户先点了别处）：文档级 `pointerdown`/`touchend`/`keydown`/`click` 捕获监听会在任一下一次手势里 `resume()` 并 0.9 s 淡入；`onGesture` 只在 `enabled && !paused && !hidden` 时动作。
- 若上下文被系统/外部挂起或中断（iOS `interrupted`）：`onstatechange` 更新状态；下一次手势/可见性恢复时自动 `resume()` 并淡入。
- 不依赖 `navigator.userActivation` 等新 API；不写 localStorage；无 Service Worker。
- 兼容性：使用 `window.AudioContext || window.webkitAudioContext`；`OfflineAudioContext` 仅用于测试钩子。

---

## 5. 给 lead 的最短接线

> lead 已确认：暂停 = `setPaused(true)`；继续 = `setPaused(false)`；释文打开 = `setPaused(true)`，关闭后仅当未处于用户暂停时 `setPaused(false)`；重历 = `reset()` + `setProgress(0)`；不额外 `setEnabled(false)`；按钮用短标签「声」+ `aria-pressed`/状态点。下面示例与之一致。

### 5.1 完整可抄版本（初始化 / 滚动 / 声音按钮 / 暂停+释文 / 重历 / 可选逐点 cue / 卸载）

```html
<!-- 1) 把 src/audio.js 全文内联进一个 <script>（放在你的主脚本之前；不要带 </script> 之外的改动） -->
<script>/* ---- src/audio.js 全文 ---- */</script>
<script>
(function () {
  'use strict';
  var A = window.KuzhouAudio;
  if (!A) return;

  var soundBtn = document.getElementById('sound-btn');   // 短标签「声」+ aria-pressed
  var soundDot = document.getElementById('sound-dot');   // 可选：状态点
  var pauseBtn = document.getElementById('pause-btn');   // 若你的暂停按钮也走这里
  var userPaused = false;   // 用户主动暂停（或全局 transport 暂停）
  var noteOpen = false;     // 释文面板打开

  // ---- 声音按钮 UI 同步（只处理 aria 与视觉，不改文案） ----
  function syncSound(s) {
    soundBtn.setAttribute('aria-pressed', s.enabled ? 'true' : 'false');
    soundBtn.classList.toggle('is-on', s.enabled);
    soundBtn.setAttribute('aria-label', s.enabled ? '关闭声景' : '开启声景');
    if (soundDot) {
      soundDot.dataset.state = !s.enabled ? 'off' : (s.paused ? 'paused' : (s.audible ? 'on' : 'waiting'));
    }
  }

  // init 只探测支持 + 绑监听；不创建 AudioContext、不出声
  A.init().then(function (ok) {
    if (!ok) {
      soundBtn.disabled = true;
      soundBtn.title = '此浏览器不支持 Web Audio';
    }
    syncSound(A.getState());
  });
  A.onStateChange(syncSound);

  // ---- 声音按钮：首次开启必须在 click 回调里同步直接调用（iOS 解锁 / autoplay） ----
  soundBtn.addEventListener('click', function () {
    var s = A.getState();
    if (s.enabled) { A.toggle(); return; }        // 关：0.65s 淡出 → suspend
    if (s.paused) A.setPaused(false);             // 若全局处于暂停，先解除（可选；也可保持暂停只开引擎）
    A.toggle();                                   // 开：2s 淡入
  });

  // ---- 滚动：可任意频率调用 setProgress(p)；内部节流 0.12s + 平滑 0.3s ----
  function progress() {
    var doc = document.documentElement;
    var max = Math.max(1, doc.scrollHeight - window.innerHeight);
    return Math.min(1, Math.max(0, (window.scrollY || doc.scrollTop || 0) / max));
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var p = progress();
      A.setProgress(p);
      fireCues(p);                                // 可选：逐点 cue（不接可删；见下方 fireCues）
    });
  }, { passive: true });
  A.setProgress(progress());                      // 首屏可能在非顶部（刷新恢复滚动位置）

  // ---- 暂停 / 释文：统一走 setPaused；不要额外 setEnabled(false) ----
  function syncTransport() {
    A.setPaused(userPaused || noteOpen);          // true: 0.55s 淡出+suspend；false: 0.9s 淡入续播
  }
  if (pauseBtn) pauseBtn.addEventListener('click', function () {
    userPaused = !userPaused;
    syncTransport();
  });
  function openNote()  { noteOpen = true;  syncTransport(); }
  function closeNote() { noteOpen = false; syncTransport(); }

  // 可选：若想让释文“只压低 6–10 dB 而不停声”，改用 setVolume，别和 setPaused 混用：
  // function openNote()  { A.setVolume(0.4); }
  // function closeNote() { A.setVolume(1.0); }

  // ---- 重历（“再斟一杯”）：scrollTo(0,0) + reset() [+ setProgress(0)] ----
  function replay() {
    window.scrollTo(0, 0);
    cueFired = {};                                // 重新武装逐点 cue
    A.reset();                                    // 内部回到 p=0、清 scene 覆盖、rewind 直接淡回序
    A.setProgress(0);                             // 幂等；把外部进度显式归零
  }
  // 例：replayBtn.addEventListener('click', replay);

  // ---- 可选：art-director 的逐点事件（烙 / 炭化 / 余烬嗒）----
  // 不接也完全正常：III 的火裂/炉火/热噪与滴水会承担这些时刻；接上则声画逐点同步。
  // 边沿触发：每个阈值只响一次；回滚超过 0.02 才重新武装（避免滚动抖动连发）；重历时清空。
  var cueMarks = [
    { key: 'sear-a', p: 0.600, cue: 'sear'  },
    { key: 'sear-b', p: 0.628, cue: 'sear'  },
    { key: 'sear-c', p: 0.655, cue: 'sear'  },
    { key: 'ash-a',  p: 0.715, cue: 'ash'   },
    { key: 'ash-b',  p: 0.742, cue: 'ash'   },
    { key: 'ash-c',  p: 0.768, cue: 'ash'   },
    { key: 'ember',  p: 0.775, cue: 'ember' }
  ];
  var cueFired = {};
  function fireCues(p) {
    for (var i = 0; i < cueMarks.length; i++) {
      var m = cueMarks[i];
      if (!cueFired[m.key]) {
        if (p >= m.p) { cueFired[m.key] = true; A.cue(m.cue); }  // 声音未开启/暂停时静默返回 false
      } else if (p < m.p - 0.02) {
        cueFired[m.key] = false;
      }
    }
  }

  // 可选：页面从 bfcache 返回 / 卸载时释放；audio.js 自身已处理 pagehide 的淡出+suspend
  window.addEventListener('pagehide', function (e) { if (!e.persisted) A.destroy(); });
})();
</script>
```

> 如果 lead 的主脚本是模块化/事件总线结构，只需保留这几条调用：`init()`、`onStateChange(sync)`、按钮 `toggle()`、滚动 `setProgress(p)`、暂停/释文 `setPaused(flag)`、重历 `reset()`+`setProgress(0)`、卸载 `destroy()`；逐点 `cue()` 完全可选（不接不影响任何功能）。`fireCues` 的阈值/数量可按 art-director 最终分镜改；防抖由 `cue()` 内部再兜底（sear 0.45 s / ash 0.35 s / ember 0.25 s）。

### 5.2 片段（如果你已有框架）

```js
// 初始化（页面加载后即可）
KuzhouAudio.init();
KuzhouAudio.onStateChange(function (s) {
  soundBtn.setAttribute('aria-pressed', s.enabled ? 'true' : 'false');
  soundBtn.classList.toggle('is-on', s.enabled);
  // 可选：s.audible / s.paused / s.scene / s.contextState
});

// 声音按钮（同步调用，别放在 await 之后）
soundBtn.addEventListener('click', function () { KuzhouAudio.toggle(); });

// 滚动（rAF 或每次 scroll 都行；直接 setProgress 即可）
KuzhouAudio.setProgress(p);

// 暂停/继续（也用于释文、灯箱、Tab 切走等）
KuzhouAudio.setPaused(true);   // 0.55s 淡出 + suspend
KuzhouAudio.setPaused(false);  // 0.9s 淡入续播

// 重历
KuzhouAudio.setProgress(0);
KuzhouAudio.reset();

// 若某幕不想由 p 自动推导（例如你的滚动映射与 0–1 时间轴不一致）
KuzhouAudio.setScene('act3');                 // 钉住第三幕，直到 setScene(null)
KuzhouAudio.setProgress(0.62);                // 仍用全片 0–1 的 p 搅动幕内强度
KuzhouAudio.setScene(null);                   // 恢复自动推导
// 或在一次调用里带上：
KuzhouAudio.setProgress(0.62, { scene: 'act3' });

// 可选：逐点事件（只在滚动阈值处调用一次，避免每帧调用）
if (p >= 0.600 && !fired.searA) { fired.searA = true; KuzhouAudio.cue('sear'); }   // 0.628 / 0.655 同理
if (p >= 0.715 && !fired.ashA)  { fired.ashA = true;  KuzhouAudio.cue('ash');  }   // 0.742 / 0.768 同理（可选）
if (p >= 0.775 && !fired.ember) { fired.ember = true; KuzhouAudio.cue('ember'); }
// 声音未开启/暂停/隐藏时 cue() 返回 false 且无声；重历时把 fired 清空。
```

### 5.3 与 lead 现有约定的对应

| lead 的行为 | 调用 | 预期状态变化 |
|---|---|---|
| 点「声」开启 | `toggle()`（在 click 内同步） | `enabled:true` → `contextState:'running'` → `audible:true`；主增益 0→0.45（2.0 s）；`onStateChange` 通知（按钮 `aria-pressed=true`） |
| 点「声」关闭 | `toggle()` / `setEnabled(false)` | `enabled:false`；0.65 s 淡出；约 0.75 s 后 `contextState:'suspended'` |
| 点击暂停 / 继续 | `setPaused(true)` / `setPaused(false)` | 0.55 s 淡出 → suspend；恢复 running + 0.9 s 淡入 |
| 打开/关闭释文 | `setPaused(true)` / `setPaused(false)`（仅当非用户暂停） | 同上；与用户暂停状态由 lead 的 `userPaused || noteOpen` 合并即可 |
| 滚动 | `setProgress(p)` | 层权重/滤波/密度连续变化；scene 在 0.06/0.26/0.47/0.79/0.95 处变化并通知（通常约 4 次/全片，不随滚动高频触发） |
| 重历 | `reset()` + `setProgress(0)` | `progress:0`、`scene:'prologue'`；层从当前直接淡回序（≈1 s），不穿过中间幕、不触发过场声部 |
| （可选）III 逐点事件：烙/炭化/余烬嗒 | `cue('sear')` @0.600/0.628/0.655；`cue('ash')` @0.715–0.768；`cue('ember')` @0.775 | 返回 true=已响、false=未响（声音未开/暂停/太快重复/名字未知）；不改变任何状态；峰值 −14.7…−19.6 dBFS，不触碰限幅上限 |
| 页面隐藏/显示 | 无需调用 | 自动 0.55 s 淡出 → suspend；可见后自动恢复 + 0.9 s 淡入；`onStateChange` 通知 |
| 页面卸载 | 可选 `destroy()` | 约 170–225 ms 内关闭 context（实测 224 ms）、释放节点与定时器；监听保留（如重建） |

### 5.4 状态点建议（可选）

若 lead 用短标签「声」+ 状态点，可映射：`off`（灰）→ `on`（暖金，呼吸）→ `paused`（空心/暗金）→ `waiting`（暗金，罕见：enabled 但上下文尚未 running）→ `unsupported`（灰，禁用）。`getState().audible` 是“真正在响”的可靠信号。

---

## 6. 性能、兼容性与自动播放策略

### 6.1 性能

- **常驻节点 39 个 + destination**；瞬态声部短命（0.05–9 s，通常 <0.2 s），实时并发峰值实测 15–24 个（cue 连发时约 36）。无 AudioWorklet、无 ScriptProcessor、无大数组逐样本 JS 循环（只在开启时生成约 5.5 MB 噪声/IR 缓冲，之后全在音频线程）。`cue()` 只在被调用时创建 3（ember）–18（ash）个短命节点，常态零开销。
- **调度器**：`setInterval(…, 250 ms)`，每 tick 做约 30 次 `setTargetAtTime` + 6 个事件族的泊松判定；`setProgress` 高频调用最多每 0.12 s 触发一次同样的更新；没有 rAF 循环、没有长队列调度。暂停/关闭/隐藏后定时器停止、上下文 suspend，CPU 归零；恢复时重建少量调度。
- **离线渲染速度**（共享 headless Chrome 159，负载波动）：8 s 音频的 48k 立体声渲染约 2.2–5.8 s；20 s 扫掠（44.1k）约 5.8–9 s；即约 2–4× 实时。实时播放时主线程每 250 ms 的工作量估计 <1–2 ms（主要为参数设置与少量事件节点创建）。全量验证（15 次离线 + 生命周期 + 降级 + 截图）在共享 Chrome 上约 2 分钟。
- **移动端**：单卷积 5.8 s 立体声 + 39 节点是保守规模；卷积混响是相对最重的环节（移动端 UI 线程不受影响，走音频线程）；若需要更省，可把 IR 降到 3.5 s / RT60 3.5 s（音色会更“小房间”，不建议）。
- **省电**：默认不创建 AudioContext；关闭/暂停/隐藏即 suspend 并停表；销毁时停表、断开、close。

### 6.2 兼容性

| 环境 | 状态 | 说明 |
|---|---|---|
| Chrome / Edge 桌面（Chromium 159） | ✅ 实测（真实点位点击、OfflineAudioContext、无 console/page error） | 验证环境：headless Chrome 159（共享 CDP 9222） |
| Chrome Android / 移动 Chromium | 预期可用（同一引擎）；未实机验证 | 需用户手势；`latencyHint:'playback'` |
| Safari macOS 14+ / iOS 15+ | 按兼容子集编写，**未实机验证** | 使用 `webkitAudioContext` 回退、`createStereoPanner` 缺失时退化为居中 gain、`createPeriodicWave(..., {disableNormalization:true})` 失败时退化为默认归一化（音量会不同但不会崩）、`onstatechange` 处理 `interrupted`；`visibilitychange`/`pagehide/pageshow` 均绑定；手势内同步 `resume()` + 1 帧静音 buffer 解锁 |
| iOS 硬件静音键 | 系统层：部分 iOS 版本会静音 Web Audio（除非使用特定 AudioSession 类别）；`latencyHint:'playback'` 在部分版本可绕过 | **需真机确认**；若被静音，界面仍可正常操作，不报错 |
| 无 Web Audio 环境 | ✅ 已自动验证（移除 `AudioContext`/`webkitAudioContext`） | `init/toggle/setEnabled` 均解析 `false`，按钮禁用 + 状态文案，无异常、无 console error |
| 老浏览器（无 Promise） | 未支持（现代目标；iOS 8+ 均有 Promise） | — |
| `file://` 离线 | ✅ 实测（测试页与验证页均以 `file://` 打开） | 无外部请求；字体只用系统字体 |
| 多标签/后台标签 | 页面隐藏即 suspend；恢复自动淡入 | Chrome 后台定时器节流会让 suspend 略晚（淡出仍按时完成） |

### 6.3 自动播放策略与生命周期细节

- **零自动播放**：页面加载后不会创建 AudioContext，不会调用 `resume()`，不会发任何声音；`init()` 只检测 `window.AudioContext || window.webkitAudioContext`。
- **首次开启**：必须由用户手势触发 `toggle()`/`setEnabled(true)`。实现把 `ensureContext → ensureEngine → unlockSilent → resume → 淡入` 全部放在同步调用栈（`resume()` 在任何 `await` 之前调用），因此即使调用方用 `await` 也能在同一次手势里完成解锁。
- **上下文被外部暂停**（iOS 中断、系统回收、策略延迟）：`onstatechange` 通知 UI；下一次 pointer/touch/key/click 手势或页面可见时自动 `resume()` + 0.9 s 淡入；`onGesture` 只在 `enabled && !paused && !hidden` 时动作，不会在关闭状态偷偷发声。
- **隐藏/可见**：`visibilitychange` → 隐藏：`hidden=true`，0.55 s 淡出 + 0.62 s 后 suspend，停表；显示：`hidden=false`，若 `enabled && !paused` 则 resume + 0.9 s 淡入。模拟测试已验证（隐藏后 suspended、master 0；恢复后 running、master 0.45）。
- **pagehide / pageshow**：`pagehide` 0.25 s 淡出 + 0.32 s 后 suspend（不改变 enabled/paused 状态）；`pageshow` 若应发声则恢复。
- **快速连点/竞态**：所有淡入淡出用 `cancelScheduledValues + setValueAtTime(当前值) + linearRamp` 重新排程；挂起定时器有 token，防止旧定时器把新开的上下文关掉；实测同步 `off→on`、`on→off→on→off`、`toggle × 2`、`await toggle` 均收敛到正确状态（见 §7.4）。
- **重历**：`reset()` 调用 `rewind()`，直接对齐 p=0 的层权重并清空待触发事件；`resetCheck` 显示 1.4 s 内新增声部 0、主增益不变。
- **销毁**：`destroy()` 停止定时器、解除 document/window 监听、停止/断开所有节点、`close()` 上下文；运行中先 0.12 s 淡出；保留 `onStateChange` 监听（重建后 UI 仍同步）；实测关闭计数与创建计数一致。

---

## 7. 量化验证

### 7.1 环境与方法

- 环境：Windows；Node v24.21.0；Python 3.12.14 + numpy 2.3.5；Chrome 159.0.8154.113 headless（leads 提供的共享 CDP 9222，`--autoplay-policy=no-user-gesture-required`，非静音）。
- 方法：
  1. **离线渲染**：`prototype/audio/tools/verify.mjs` 通过 CDP 打开 `prototype/audio/index.html`，调用 `KuzhouAudio.__test.renderOffline({seconds, progress|from/to|stepAt, sampleRate, seed, fadeIn, cues})`。渲染使用**同一个 `buildEngine` 与同一调度器**，通过 `OfflineAudioContext.suspend()` 按 128 帧对齐步进 0.25 s（与实时 tick 同逻辑）；每段 16-bit PCM 立体声 WAV 传回落盘到 `prototype/audio/verify/wav/`。共 15 次离线渲染（14 段存 WAV，约 24.5 MB；`12_act2_44k_check` 仅页内检查不落盘）。为防共享 Chrome 内存压力导致标签被回收，脚本每 4 段换一个新标签页，单段失败会自动重开标签重试（最多 3 次）。
  2. **频谱/响度分析**：`analyze.py` 对每段 WAV 计算峰值、RMS、削波采样、最大采样步进、DC、声道相关、单声道下混损失、BS.1770-4 K-加权门限积分响度（LUFS）、Welch PSD 的十段频带能量、频谱重心与 85% 滚降；对扫掠/淡入/尾声/突跳做专门窗口统计。
  3. **实时生命周期**：用 CDP `Input.dispatchMouseEvent` 做真实鼠标点击（#sound-toggle、#pause-toggle），读取 `KuzhouAudio.getState()`、`__test.runtime()`（当前主增益、上下文状态、页面隐藏）与 `__test.liveStats()`（常驻/瞬态节点统计）及 UI 的 aria/状态文本；对暂停/恢复/隐藏等异步过渡用**轮询等待**（避免共享 Chrome 负载造成的抖动）。
  4. **降级**：新开标签页用 `Page.addScriptToEvaluateOnNewDocument` 把 `AudioContext`/`webkitAudioContext` 置为 `undefined` 后加载测试页。
  5. **截图**：`Page.captureScreenshot`（桌面 1440×900 关/开，移动 390×844@2x 开）。
- 命令：

```powershell
node prototype/audio/tools/verify.mjs --port 9222 --out prototype/audio/verify
python prototype/audio/tools/analyze.py prototype/audio/verify
```

（最近一次完整运行：约 124 s；`issues=0`、`consoleErrors=0`、`pageErrors=0`。共享 Chrome 负载高时离线渲染/快照会变慢；断言已用轮询/时间守卫，离线渲染与生命周期标签页均带自动重试/重开；验证运行时其它代理若同时开关标签页，可能看到一次重试日志，属正常。）

### 7.2 各段总览（`verify/analysis.md` 摘录）

| 段 | 内容 | 峰值 dBFS | RMS dBFS | LUFS (BS.1770-4) | 2–6 kHz 能量 | <30 Hz 能量 | 120–250 Hz | 单声道损失 | 削波采样 |
|---|---|---|---|---|---|---|---|---|---|
| 01_prologue | 固定 p=0.035，6 s | −18.50 | −32.10 | −29.21 | 12.30% | 0.03% | 8.45% | −2.26 dB | 0 |
| 02_act1 | 固定 p=0.16，8 s | −9.57 | −23.04 | −21.18 | 7.87% | 0.29% | 9.07% | −1.33 dB | 0 |
| 03_act2 | 固定 p=0.36，8 s | −8.69 | −20.47 | −20.58 | 0.46% | 1.26% | 17.85% | −0.71 dB | 0 |
| 04_act3_early | 固定 p=0.56，6 s | −8.27 | −19.99 | −20.09 | 0.75% | 1.10% | 16.15% | −0.43 dB | 0 |
| 05_act3_climax | 固定 p=0.70，10 s | **−7.99** | **−17.32** | **−16.61** | 1.91% | 1.06% | 18.41% | −0.58 dB | 0 |
| 06_act3_to_act4 | p 0.72→0.86 / 12 s | −7.99 | −19.08 | −18.67 | 1.47% | 0.99% | 16.51% | −0.59 dB | 0 |
| 07_act4 | 固定 p=0.86，10 s | −9.09 | −21.64 | −22.03 | 0.43% | 0.77% | 17.91% | −0.60 dB | 0 |
| 08_act4_fade | p 0.87→0.955 / 10 s | −8.74 | −24.05 | −23.32 | 0.26% | 0.51% | 38.27% | −0.67 dB | 0 |
| 09_epilogue | p 0.96→1.0（3.5 s）后保持 / 8 s | −29.79 | −46.77 | −42.45 | 1.38% | 0.32% | 21.12% | −1.56 dB | 0 |
| 10_scroll_sweep | p 0→1 / 20 s @44.1k | −7.99 | −20.89 | −20.22 | 1.71% | 0.70% | 19.30% | −0.76 dB | 0 |
| 11_fadein | 固定 p=0.16，fadeIn=2.0 s，6 s | −8.52 | −23.53 | −21.08 | 7.28% | 0.26% | 8.39% | −1.18 dB | 0 |
| 12_act2_44k_check | 固定 p=0.36 @44.1k，5 s（不存 WAV） | −8.50* | −20.81 | — | — | — | — | — | 0 |
| 13_progress_jump | p 0.10→0.75 @4.0 s（向前跳幕），8 s | −7.99 | −19.96 | −18.83 | 3.31% | 0.74% | 20.69% | −0.79 dB | 0 |
| 14_replay_jump | p 0.92→0.00 @4.0 s（裸跳回顶部），8 s | −9.56 | −24.62 | −23.09 | 1.43% | 0.27% | 32.96% | −1.51 dB | 0 |
| 15_cues | 固定 p=0.035（序），9 s，含 sear/ash/ember 各两次 + 防抖 + 未知名字 | −14.66 | −30.53 | −27.91 | 10.98% | 0.02% | 6.20% | −2.19 dB | 0 |

\* 12 号段未编码 WAV，仅验证 44.1 kHz 下渲染无错且电平与 48 kHz 一致（页内 JS 指标：峰值 −8.50 dBFS、RMS −20.81 dBFS；对应 48 kHz `03_act2` 为 −8.69 / −20.47，差 0.2–0.3 dB 属于事件随机性）。

**读表要点**
- 峰值天花板 −7.99 dBFS 来自限幅链（0.885×0.45）；所有段 0 削波。`15_cues` 在序的底噪上触发 cue，峰值 −14.66 dBFS，远低于上限。
- 2–6 kHz：I 幕 7.87% 看似较高，但该段 RMS 仅 −23.04 dBFS，2–6k 绝对 RMS 约 −34.1 dBFS；其余幕 ≤1.91%，>6 kHz ≤0.06%。玻璃第 3 泛音（4.25×）在 0.055–0.075 幅度，未造成刺耳高频；IV 新增 lean 后 2–6 kHz 仅 0.43%。
- <30 Hz ≤1.26%；序/尾声 <0.35%。
- 120–250 Hz 支撑：I 9.07%、II 17.85%、III 18.41%（高潮）、IV 17.91%（固定 p=0.86 的 10 s 窗口）→ 38.27%（p 0.87→0.955，空钟/空五度参与更多）。空钟的 prime/tierce/quint（约 110–220 Hz）会明显抬高 IV 的 120–250 Hz 占比，因此 IV 的 10 s 指标随空钟落点有 ±15–20 个百分点波动；20 s 跨 8 seeds 的 0.86 实测 RMS 为 −21.2…−22.1 dBFS、峰值 −8.6…−9.1 dBFS（见 §7.8）。手机单扬声器在 II–IV 都能听到 120–250 Hz 的身体。
- 单声道损失：I −1.33 dB、II −0.71、III −0.58、IV −0.60～−0.67；序/尾声因空气/混响立体声占比高为 −2.26/−1.56 dB，仍远好于 −3 dB 的完全去相关最坏值。低频层（drone/earth）严格居中，因此单声道下混不塌。
- 声道相关 0.70–0.81（II–III），IV 0.71–0.74，立体声宽度主要来自粉噪空气与卷积混响尾。
- `14_replay_jump` 的 120–250 Hz 偏高（32.96%）是因为前半段位于 p=0.92（IV 的 body/空五度区域）；该段只是“裸跳回”的平滑性测试，不是影片段落。

### 7.3 频带能量占比（Welch PSD；节选）

| 段 | <30 Hz | 30–60 | 60–120 | 120–250 | 250–500 | 500–1k | 1–2k | 2–6k | >6k |
|---|---|---|---|---|---|---|---|---|---|
| 01_prologue | 0.03% | 17.55% | 2.07% | 8.45% | 22.23% | 20.86% | 16.41% | 12.30% | 0.10% |
| 02_act1 | 0.30% | 37.74% | 2.41% | 9.07% | 12.44% | 19.46% | 10.65% | 7.87% | 0.06% |
| 03_act2 | 1.26% | 53.87% | 14.01% | 17.85% | 8.74% | 2.51% | 1.28% | 0.46% | 0.01% |
| 04_act3_early | 1.10% | 60.19% | 5.15% | 16.15% | 8.56% | 5.73% | 2.36% | 0.75% | 0.01% |
| 05_act3_climax | 1.06% | 47.03% | 5.93% | 18.40% | 8.85% | 11.89% | 4.90% | 1.91% | 0.02% |
| 06_act3_to_act4 | 0.99% | 51.53% | 7.82% | 16.51% | 7.91% | 9.82% | 3.93% | 1.47% | 0.02% |
| 07_act4 | 0.78% | 59.41% | 11.44% | 17.91% | 7.02% | 2.16% | 0.85% | 0.43% | 0.00% |
| 08_act4_fade | 0.51% | 42.51% | 9.52% | 38.27% | 6.35% | 1.89% | 0.69% | 0.26% | 0.00% |
| 09_epilogue | 0.32% | 38.06% | 6.53% | 21.12% | 20.98% | 6.51% | 5.09% | 1.38% | 0.01% |
| 10_scroll_sweep | 0.71% | 50.02% | 6.58% | 19.29% | 9.90% | 8.29% | 3.48% | 1.71% | 0.02% |
| 14_replay_jump | 0.27% | 19.00% | 29.38% | 32.96% | 6.08% | 8.63% | 2.23% | 1.43% | 0.01% |
| 15_cues | 0.02% | 12.95% | 21.90% | 6.20% | 16.93% | 16.49% | 14.41% | 10.98% | 0.12% |

（完整十频带见 `prototype/audio/verify/analysis.md` §2。）

**设计解读**：II–IV 的能量主体在 30–120 Hz（约 55–71%），这是“重量”的来源；120–250 Hz 在 16–38% 之间提供手机/小音箱可闻的身体（空钟/空五度参与时更高）；250 Hz–2 kHz 主要是空气、干嗒、火裂、lean 与玻璃低泛音；2 kHz 以上始终是比例很小的“光”。I 幕更“冷、空、细”，能量分布偏 30–60 Hz + 0.3–2 kHz 的空气/玻璃；序几乎是空气（250 Hz–2 kHz 占 59%）+ 一丝 30–60 Hz；`15_cues` 的能量集中在 250 Hz–2 kHz（sear 的干触击/热嘶 + 序底噪空气），用于测 cue 电平。

### 7.4 实时生命周期与状态机（`verify/report.json`）

最近一次运行（issues=0；consoleErrors=0；pageErrors=0）：

| 步骤 | 结果 |
|---|---|
| 初始（未交互） | `enabled=false`、`paused=false`、`contextState='none'`、`contextsCreated=0`、`audible=false`；`#sound-toggle` aria-pressed=false，文本「开启声景」 |
| 未开启时移动进度到 0.70 | 仍 `contextState='none'`、`enabled=false`；scene 自动推导为 `act3`；无 AudioContext 创建 |
| 真实点击开启（+0.13 s） | `enabled=true`、`contextState='running'`、`audible=true`；master gain 0.031（目标 0.45）；UI「静音」/ aria-pressed=true / 状态「鸣响中」 |
| +0.88 s | master 0.202（仍在 2 s 淡入中） |
| 淡入完成（轮询） | master 0.4500 = target；`audible=true`；截图 `desktop_on_p070.png` |
| 进度 0.36 → 0.70 | scene `act2` → `act3`；上下文 running；`liveStats` 在 p=0.70 期间两次读取：`persistent=39`，`voicesCreated 197→256`，`voicePeak 20→24`，`voiceActive=5`（此前几次 `voicePeak` 为 15–24） |
| 确定性 `cue()`（可选接口） | p=0.66 时：`cue('sear')/('ash')/('ember')` 均返回 `true`；紧接着再次 `cue('sear')` 返回 `false`（防抖）；`cue('does-not-exist')` 返回 `false`；0.9 s 内新增瞬态声部 40 个；上下文 running；无异常。未开启时 `cue('sear')` 返回 `false`（`cueWhileSilent=false`） |
| 幕锁定 | `setScene('act4')` → scene act4 / override act4 / effectiveProgress 0.790001；`setScene('auto')` → act3 / null；`setScene('2')`（字符串数字）→ act2；`setScene('not-a-scene')` 被忽略；`setProgress(0.5,{scene:'act3'})` → act3+override；`auto` 后非法 setScene 保持 auto |
| 音量 | `setVolume(0.5)` → target 0.225、master 0.2250；`setVolume(1)` → target 0.45、master 0.4500 |
| 真实点击暂停 | +0.14 s：paused=true、ctx 仍 running（淡出中）、master 0.27；轮询到 suspend：ctx=suspended、master 0.0000、audible=false；UI「已暂停」 |
| 真实点击继续 | 轮询到 running + audible；master 0.4500；UI「鸣响中」 |
| 隐藏（模拟 document.hidden / visibilitychange） | `hidden=true`；0.16 s 时 ctx 仍 running、master 0.27（淡出中）；轮询到 suspend 后 ctx=suspended、master 0.0000 |
| 恢复可见 | 轮询到 hidden=false、running、master 0.4500 |
| 重历（p=0.90 → `reset()`） | 1.4 s 后：progress=0、scene=prologue、override=null、enabled=true、ctx running、master 0.4500；`resetCheck`：`voicesCreated 319→319`，**newVoicesDuringRewind=0**（不触发过场声部）；`voicePeak=36`（含此前 cue 测试的瞬态） |
| 高频进度（90 次 setProgress，12 ms 间隔，p 0.10→0.85） | 0 次异常；最终 p=0.85、scene=act4、ctx running |
| 快速连点/竞态 | 同步 `off→on`（+1.6 s）→ enabled true / running / master 0.450；同步 `on→off→on→off` → disabled + suspended + master 0；再开 → running / master 0.450；`toggle×2` 解析 `[false,true]`、最终 enabled true/running/master 0.450；`await toggle` 两次回到 true/running/master 0.450 |
| 销毁 / 重建 | `destroy()` 224 ms 完成，`contextsCreated=1, contextsClosed=1`，enabled=false、initialized=false、contextState='none'；`init()`→true、`toggle()`→true，重建后 running（created=2, closed=1）；再关闭 → suspended |
| 无 AudioContext 环境 | 新标签页注入删除 `AudioContext`/`webkitAudioContext` 后：`init()→false`、`toggle()→false`、`setEnabled(true)→false`；state.supported=false、enabled=false；按钮 disabled；状态「此浏览器不支持 Web Audio —— 声景将保持静默。」；无异常、无 console error |
| 最终 | `lifecycle` 17 个快照、`rapidToggle` 5 个步骤、`resetCheck`、`cueChecks`、`offline` 15 段、`screenshots` 3 张；`issues=0`、`consoleErrors=0`、`pageErrors=0` |

> 说明：早期两次运行中 `+0.88 s` 淡入中间态断言在共享 Chrome 负载高时曾因快照被推迟而误报；现在的断言带 elapsed 守卫，暂停/恢复/隐藏/淡入完成等用轮询等待，离线渲染每 4 段换新标签、失败自动重开重试，最终运行 0 issue。`liveStats.voicePeak` 随随机事件簇波动（近期运行 15–24；cue 连发时约 36）。

### 7.5 平滑性专项

**A. 20 s 全程扫掠（p 0→1 线性，44.1 kHz）**：整段 0 削波、0 次采样步进 >0.1、最大采样步进 0.0490；相邻 0.5 s 窗口 RMS 最大跳变 **5.51 dB**（仅发生在开场 0→0.5 s 的淡入起音段）；后半段相邻窗口跳变 ≤ 2.7 dB。0.5 s RMS 序列（dBFS）：

`-39.2 -33.7 -32.1 -27.8 -26.4 -24.9 -24.2 -23.7 -23.7 -23.4 -22.9 -23.3 -20.6 -20.0 -20.4 -20.7 -20.4 -20.4 -20.8 -21.1 -22.0 -20.8 -20.6 -20.0 -19.1 -18.0 -18.5 -17.9 -17.4 -17.6 -17.5 -18.0 -19.1 -20.2 -18.3 -19.6 -21.8 -24.7 -28.8 -33.6`

分幕窗口：序 −34.9 RMS；I −24.8；II −20.85；III −18.92；IV −20.01；尾声（末 1 s）−30.5；对应 LUFS（ungated）：−32.1 / −23.2 / −20.9 / −18.65 / −19.53 / −29.9。

**B. 首次开启淡入（fadeIn=2.0 s，固定 p=0.16）**：0–0.25 s −54.0 dBFS → 0.5 s −35.3 → 1.0 s −28.9 → 1.5 s −25.2 → 2.0 s −22.7 → 稳定后 −21.5…−22.9 dBFS（层内 LFO 自然起伏）。确认 ≥1.5 s 渐入且无“突然出现”。

**C. 突跳/重历**

| 场景 | 3.5–6.0 s 最大采样步进 | >0.1 步进次数 | 观测 |
|---|---|---|---|
| p 0.10→0.75 @4.0 s（向前跳幕） | 0.0455 | 0 | RMS 从 −24.8 经 4.40 s −19.5、4.70 s −16.6 dBFS 平滑过渡到高潮约 −17；约 0.6–0.8 s 完成；无爆音 |
| p 0.92→0.00 @4.0 s（裸跳回顶部） | 0.0297 | 0 | 无采样阶跃；RMS 轨迹（80 ms 窗）：3.0 s −21.9 → 3.9 s −26.3 → 4.4 s −20.8（Act IV 残留钟声/尾音 + 内部 pFollow 快速越过各幕）→ 5.2 s −22.1 → 6.5 s −30.5 dBFS；**公共 `reset()` 走 `rewind()` 不穿过各幕**（`resetCheck.newVoicesDuringRewind=0`） |

**D. 尾声（p 0.96→1.0 用 3.5 s，之后保持 1.0，共 8 s）**：首 2 s −41.7 dBFS → 2–3.5 s −46.8 → 3.5–5.5 s −60.7 → 末 2 s **−93.6** → 末 1 s **−110.1** → 末 0.25 s **−240（数字静音）**。证实结尾真正归于寂静，而非一直留底噪。

**E. 确定性单次事件 `cue()`（15_cues：在序 p=0.035 中触发）**

| 事件 | 观察窗 | 峰值 dBFS | RMS dBFS |
|---|---|---|---|
| 序底噪（无 cue） | 0.20–0.90 s | −21.90 | −34.77 |
| sear @1.0 s / @4.0 s | 0.95–1.70 / 3.95–4.70 s | **−14.66 / −14.91** | −27.47 / −27.47 |
| ash @2.0 s / @5.0 s | 1.95–2.70 / 4.95–5.70 s | −16.78 / −19.05 | −30.86 / −30.86 |
| ember @3.0 s / @6.0 s | 2.95–3.70 / 5.95–6.70 s | −19.55 / −19.34 | −31.43 / −31.30 |

- 4.03 s 的第二次 `sear`（距 4.0 s 仅 0.03 s）被防抖合并；7.0 s 的未知名字被忽略；两者窗口内没有额外声部。
- 在正常高潮（p=0.66）里触发时，9 s 内叠 7 个 cue 也只把窗口 RMS 从约 −19.4 抬到约 −17.4…−17.7 dBFS，峰值仍被主链钳在 −7.99 dBFS（`15_cues` 早期版本测试过；最终版为单独测电平放在序里）。
- 实时：`cue('sear'/'ash'/'ember')` 返回 true、重复 sear 与未知名字返回 false、0.9 s 新增 40 个瞬态节点、无异常（`report.json` 的 `cueChecks`）。

### 7.6 截图

| 文件 | 说明 |
|---|---|
| `prototype/audio/verify/desktop_on_p070.png` | 1440×900，声音开启，p=0.70，第三幕「煎人寿」高亮，状态「鸣响中 · AudioContext running」 |
| `prototype/audio/verify/desktop_off_p070.png` | 1440×900，默认静音，p=0.70，状态「静默 · AudioContext 未创建」 |
| `prototype/audio/verify/mobile_on_p085.png` | 390×844 @2x，声音开启，p=0.85，第四幕「命运」高亮；移动端排版（按钮换行、幕标签完整、状态三行） |

设计：漆黑底 + 骨白宋体标题 + 暗金强调 + 等宽小字；细金线圆环（月/日意象）；呼吸状态点仅在 `audible` 时呼吸；`prefers-reduced-motion` 关闭动画；无外部字体/图片。截图已由我目视检查（桌面/移动端排版、幕标签不截断、状态文本正确）。

### 7.7 QA 独立冒烟（qa-engineer 提供）

qa-engineer 用同一台共享 Chrome、CDP 真实点击独立复测测试页（1440×900 + 390×844）：

- 加载无 console error / 无 pageerror；字体正常。
- 默认 `enabled:false, contextState:'none'`，`__qa.audio.contexts=0`（无自动播放/无预创建 AudioContext）。
- 点击 `#sound-toggle` 后：`enabled:true, audible:true, contextState:'running'`；`__qa.audio.contexts=1, states=['running','resume()']`；手机同样 running。
- 截图/日志：`qa/shots/proto/audio/audio-d-load.png`、`audio-d-sound-on.png`、`audio-m-sound-on.png`；`qa/logs/audio-smoke.log`。
- 已知工具侧注意：其移动端截图工具对 `EmitTouchEventsForMouse` 会挂死，已移除；与本引擎无关。

**终版集成审计（qa-engineer，2026-12-26 13:51，终版 index 构建 82CCEA2D，`file://` q=low 干净 URL）——声音接线基础项全部通过：**

| 编号 | 结果 |
|---|---|
| SOUND-01 | 默认 `soundOn=false`、`data-sound=off`、**AudioContext contexts=0**、`#btn-sound` aria-pressed=false（无自动播放/无预创建上下文） |
| SOUND-02 | 真实鼠标点击 `#btn-sound` → `soundOn=true`、aria-pressed=true、contexts=1、states=`['running','resume()']`、liveStates=`['running']` |
| SOUND-03 | 再点一次 → `soundOn=false`、aria-pressed=false、liveStates=`['suspended']` |
| SOUND-04 | 0 console error |

证据：`qa/audit-final/merged-final.json`（SOUND-01..04）、`qa/audit/audit2` 日志；QA 最终报告 §10 记录了本声景与原型的独立冒烟。

**QA 未在集成页独立复测、以 §7 原型（同一引擎）验证为准的项**：各幕交叉淡化（§7.5-A 扫掠/两处突跳）、重历后声景重置（§7.4 `reset()` 行 + `resetCheck.newVoicesDuringRewind=0` + §7.5-C）、页面隐藏→suspend/恢复（§7.4 `hidden settled`/`visible settled`，模拟 `document.hidden` + `visibilitychange`）、`cue` 防抖（§7.4 `cueChecks`；index 未接 cue，按 art-director 审阅为可选）、index 手机端真实 touch 开启（原型的手机点击 running 已由 QA 冒烟，集成页由 lead 自测覆盖）。集成页内嵌的 `audio.js` 与 `src/audio.js` 逐字节一致（sha256 前 16 位 `ac596832f2726b4e`，70472 字符）；lead 的接线（`toggleSound`/`updateFreeze`/`replay`/`bindAudio`）经我方只读复核与 QA SOUND-01..04 通过；隐藏/恢复与重历的引擎逻辑由 `src/audio.js` 自身绑定，与 lead 接线无关。

### 7.8 验证的边界

- **非人耳试听**：以上为量化与自动化验证；headless Chrome 无法真实“听”。音色/审美（尤其是 II 的干嗒密度、III 的火裂“颗粒感”、IV 空钟的“孤零零”程度、新增 lean 的“瘦”是否合适、cue 的 sear 是否太像“咚”）建议由 lead/art-director 在真实耳机/音箱上抽听 `verify/wav/*.wav`（重点 05、06、07、10、15）后再决定是否微调（率表/电平常量/`cue` 幅度均可快速调，重跑约 2 分钟）。
- **16-bit 采样峰值 ≠ 真峰值**：未做 4× 过采样真峰值；考虑峰值仅 −8 dBFS、上限被软削波钳在 0.885，真峰值超出 1.0 的风险可忽略。
- **LUFS 为短段门限积分**：6–14 s 段的 BS.1770 门限值对短素材比长节目略不稳；20 s 扫掠值（−20.22）更接近整体感知。
- **IV 的随机方差**：空钟（10 个节点、5–9 s 衰减，RMS 可达约 −22 dBFS）是 IV 的主要随机能量来源；10 s 的 `07_act4` 可能落在 1–4 记空钟之间。为量化其范围，额外用 20 s、p=0.86、seeds 1–8 实测：RMS −21.18…−22.12 dBFS、峰值 −8.56…−9.12 dBFS（`analyze.py` 不包含该临时探测；结论已复核）。`08_act4_fade`（p 0.87→0.955）为 −24.05 dBFS RMS，不受此影响太大。
- **`cue()` 的上下文**：`15_cues` 在序中测电平是为了排除高潮床干扰；在真实 III 高潮中调用时，cue 叠加在 −17…−18 dBFS RMS 的床上，峰值仍被主链限制在 −7.99 dBFS 内，不会产生“跳吓”。
- **离线与实时差异**：离线渲染走同一引擎/调度器，但 DynamicsCompressor 在 OfflineAudioContext 与实时输出可能有些微电平差；实时不落盘，无法做实时频谱分析，故量化以离线为准、生命周期以实时为准。
- **过滤 Q 语义**：`filtertest` 已确认 Chrome 159 中 lowpass/highpass 的 Q 以 dB 计；若其他浏览器实现不同（Safari 历史上也按 dB），HP/LP 的截止形状会略变，但仍是 2 阶滤波，不改变安全边界。

---

## 8. 已知问题、限制与未做事项

### 8.1 已知限制

1. **未在真实 Safari / iOS 设备上运行验证**（本机只能用 Chrome）。代码使用了 Safari 支持的核心节点 + 回退；风险点：`createPeriodicWave` 的 `disableNormalization` 选项（失败会退化为默认归一化，各层相对音量会变，可能需在 Safari 上重新校准 CAL/事件电平）、`AudioParam.value` 在自动化为负时的读数（用于淡入淡出起点）、iOS 硬件静音键、以及 Safari 对 `OfflineAudioContext` 无需求。上线前请至少在真机 iPhone Safari 上做一次“开启/暂停/隐藏/切后台再回来”的手动测试。
2. **未能真实聆听**：本环境 headless，无法评价主观音色与混音平衡；§7 的数据只证明电平/频带/平滑/生命周期正确性。建议 lead / art-director 试听 `prototype/audio/verify/wav/` 的 05、06、07、10 四段。
3. **逐点事件只做了可选 `cue()` 三种**：已提供 `sear`（烙/烫 + 热嘶）、`ash`（炭化剥落）、`ember`（余烬嗒），由 lead 按阈值边沿触发（§5.3）。**未做**：光入杯 0.238 的指定玻璃泛音（现为随机玻璃）、斟酒/气息、0.852 压力停住、供品两声落、轨道刻度越来越慢、中心空呼吸、再斟一杯落杯声、终章“木/瓷触碰”等；这些要么需要页面精确触发、要么超出“克制/无提示音”的取舍。若需要，可按同一 `cue()` 模式再加（每个约 20–40 行）。
4. **IV 的“瘦”只做到“极轻短玻璃/金属细颤”，未做 2–5 kHz 神经质颤音**：新增 `lean` 事件（右侧 +0.24、0.6–1.4 kHz 为主、−30 dB 级、0.4 次/s、不尖）给“瘦”一点听觉存在；更亮/更神经质的高频颤音与用户“避免高频尖锐、限制 2–6 kHz 能量”冲突，故不做。IV 的“空”仍由空五度、空钟、重低体量与渐静承担。
5. **暂停 0.55 s 而非 250 ms、“针落”未做**：按用户“暂停/关闭 0.3–0.8 s 淡出”优先；无“针落”提示音（与无提示音/克制原则一致）。
6. **事件随机性**：同一进度每次听到的玻璃/钟/干嗒/lean/火裂/滴落序列不同（在线用 `Math.random`，离线/验证用固定 seed 可复现）。入口提示保证每幕至少有一个标志声，但精确落点不固定；`07_act4` 在不同 seed 下 10 s 内会有 1–4 记空钟（最小间隔 3 s；平均约 12 s 一记），导致 IV 10 s 窗口 RMS 在 −20.7…−22.1 dBFS 之间波动（近期 10 s 样本为 −21.64；20 s×8 seeds 均值为 −21.7 左右）。`cue()` 是确定的（不受随机性影响，仅随机的基频/颗粒细节略有变化）。
7. **快速反向滚动/裸 `setProgress` 跳回**：内部 `pFollow` 会用约 0.6–0.9 s 平滑退出各幕，期间可能触发少量过场事件（如干嗒/玻璃/共鸣）并留下短尾；这是“滚动搅动声音”的副产品。使用 `reset()` 可避免（`rewind` 直接回序、清空待触发事件；已经开始的钟声/混响尾音仍会自然衰减）。
8. **节点计数**：常驻 39，高潮瞬态并发实测 15–24（cue 连发时约 36；总并发最坏约 39+36 ≈ 75，均为短命瞬态且 cue 默认不启用），略高于“<40 节点”的保守建议，但常驻部分 <40 且暂停/关闭/隐藏即挂起停表；离线 `voicePeak` 因 `onended` 派发延迟而虚高（曾记录到 105），不能当真实并发。若硬性要求总节点始终 <40，可削减 airHi/metal 层或把瞬态事件改为预分配声部池（会增加常驻节点与复杂度，不推荐）。
9. **Safari 上 `AudioParam.value` 读取**：淡入淡出依赖读取当前值；Chrome 实测正确。若某浏览器 `.value` 不反映自动化，淡入淡出会从错误起点开始（可能产生一次小凹陷），但不会破音；真机需确认。
10. **`__test` 测试钩子**内嵌在 `src/audio.js`（约 130 行，含 `renderOffline`、`runtime`、`liveStats`、`trace` 支持），不影响公开 API；如需要更小体积可在内联前删除 `__test` 属性块（但测试页/验证脚本将无法运行离线渲染与 `runtime()`）。`trace` 回调仅用于调度调试，默认不启用、无开销。
11. **多标签/共享 Chrome 对验证的影响**：验证脚本使用共享的 CDP 9222，其它代理同时开关标签/占 CPU 时，离线渲染可能变慢或标签被回收。脚本已做：每段前 `Page.bringToFront`、每 4 段换新标签、离线/生命周期失败自动重开重试；若仍见“重试”日志，重跑即可，不影响最终产物。`verify.mjs` 运行期间请尽量不要让别的自动化清理所有标签页。

### 8.2 后续可加（按成本排序）

1. **试听后调参**：`W.*` 率表/权重、`A_*` 层幅度、`CAL`、`level` 是关键旋钮；改动后重跑 `verify.mjs` + `analyze.py` 约 2 分钟即可复核。
2. **更多确定性 `cue()`**：已支持 `sear/ash/ember`；如需“落杯 / 轨道刻度 / 供品落 / 0.238 光入杯玻璃”等可照同一模式加（每个约 20–40 行；注意声像与不高于 −14 dBFS 的峰值）。
3. **可选 ducking 预设**：如 `duck(true)`（0.4×）与释文面板联动；当前用 `setVolume` 即可。
4. **更省电的移动端模式**：把卷积混响换成 4 抽头反馈延迟网络，或降低 IR 到 3.5 s；换取样率到 44.1k 无影响（已验证）。
5. **实时 Analyser / 可视化**：若 lead 想让画面随声音呼吸，可暴露只读 `AnalyserNode` 数据（会增加 1 个节点与一点 CPU）。

---

## 9. 版本与验证记录

| 版本 / 运行 | 时间 | 说明 |
|---|---|---|
| v1.0.0 首版（run 1） | 12:56 | 引擎 + 测试页；smoke 通过；离线 6 s @0.70：峰值 −9.46 dBFS / RMS −18.15 dBFS |
| 幕边界更新 | 13:00 | 按 lead 定稿改为 0.06 / 0.26 / 0.47 / 0.79 / 0.95；引入设计坐标映射；声像月左/日右；入口提示/取消机制 |
| run 2–4 | 13:05–13:15 | 增 120–250 Hz body 泛音体、36 Hz 高通、分幕电平校准、Q 语义实测、Crackle 级联限深、空钟最小间隔、`reset()` rewind、保留监听等；修复 `f.next=0` 导致入场提示立即触发的问题 |
| run 5 | 13:20–13:29 | 加入 II 的干嗒/咔 + 提灯余烬、极限事件测试（13/14）、轮询式断言；`verify.mjs` 全绿（issues=0 / console 0 / page 0）；`analyze.py` 生成数据；`CAL=0.45`、I–IV 平均 −20.4 dBFS RMS / −19.8 LUFS、峰值 ≤ −7.99 dBFS |
| **v1.0.0 定稿（cue + lean）** | 13:30–13:47 | 应用 art-director 审阅意见：加 `cue('sear'\|'ash'\|'ember')`（防抖、仅响时生效、离线 `cues` 测试）、IV 的 `lean` 声部（右侧 −30 dB 级短玻璃/金属细颤）、`filtertest` 结论已并入；验证脚本加每 4 段换新标签 + 失败重开重试、`cdp.mjs` 关闭处理。**最终运行 13:44，123.6 s**：15 次离线渲染、`issues=0`、`consoleErrors=0`、`pageErrors=0`；wav 14 段 24.5 MB；I–IV 平均 **−20.6 dBFS RMS / −20.1 LUFS**；峰值全部 ≤ **−7.99 dBFS**；`cue` 电平 sear −14.7、ash −16.8/−19.1、ember −19.6/−19.3 dBFS；`resetCheck.newVoicesDuringRewind=0`；`cueChecks` 返回与防抖正确 |

**复跑**：见 `prototype/audio/tools/README.md`。验证产物：

- `prototype/audio/verify/report.json`（55.2 KB：生命周期 17 快照 + `rapidToggle` 5 步 + 离线 15 段 + 降级 + 实时统计 + `resetCheck` + `cueChecks`）
- `prototype/audio/verify/analysis.json` / `analysis.md`（27.5 KB / 8.3 KB）
- `prototype/audio/verify/wav/*.wav`（14 段，共 24.5 MB）
- `prototype/audio/verify/desktop_off_p070.png`、`desktop_on_p070.png`、`mobile_on_p085.png`

---

## 10. 文件清单

| 路径 | 说明 |
|---|---|
| `src/audio.js` | **交付引擎**（v1.0.0，74.3 KB，1782 行，IIFE，`window.KuzhouAudio`；含可选 `cue()` 与 `__test` 测试钩子） |
| `prototype/audio/index.html` | 离线独立测试页（暗色极简，宋体 + 等宽；开启/静音、暂停/继续、重历、释放音频、进度滑杆 + 幕刻度、音量、幕锁定、状态、呼吸点；`window.__audioPage` 调试接口） |
| `prototype/audio/tools/verify.mjs` | CDP 自动化验证（离线 15 段 + 生命周期 + 降级 + 截图；多标签分批 + 自动重试） |
| `prototype/audio/tools/analyze.py` | numpy 频谱/响度/峰值/单声道/平滑性分析 |
| `prototype/audio/tools/cdp.mjs` | 最小 CDP 客户端（无依赖） |
| `prototype/audio/tools/inpage-verify.js` | 注入页面的离线渲染 + WAV 编码辅助 |
| `prototype/audio/tools/README.md` | 复跑说明与工具限制 |
| `prototype/audio/verify/` | 验证产物（见 §9） |
| `docs/sound.md` | 本文件 |

### 测试页操作说明

- 打开 `prototype/audio/index.html`（`file://` 或静态服务）：默认静音、无 AudioContext。
- 「开启声景」→ 首次 2 s 淡入；按钮变「静音」并高亮；呼吸点开始呼吸；状态行显示「鸣响中 · AudioContext running · 当前幕 …」。
- 拖动进度滑杆：幕刻度（0 序 / I 飞光 / II 天地 / III 煎人寿 / IV 命运 / — 尾声）随之高亮；声音连续变化；可反复来回拖。
- 「暂停」→ 按钮变「继续」；约 0.6 s 后 AudioContext suspended；「继续」→ 0.9 s 淡入续播。
- 「重历」→ 进度归 0、平滑回序。
- 「幕锁定」下拉：自动（由进度推导）或手动钉住某一幕；钉住后拖动进度仍会搅动该幕内强度（`effectiveProgress` 被 clamp 到幕区间）。
- 「释放音频」→ `destroy()` 后自动 `init()`，用来验证销毁/重建；状态行随后显示「静默 · AudioContext 未创建」（销毁会关闭旧上下文，下次开启时新建）。
- 音量滑杆 0–100%（默认 100% = 校准后的保守电平）。
- 测试页没有为 `cue()` 单独放按钮；验证时在控制台调用 `KuzhouAudio.cue('sear')` 即可（先开启声音）。

---

*文档结束。若试听/评审后需要任何调参或新增事件接口，请直接告知；我保留 `CAL`、`W.*`、`A_*`、`FAMILIES` 这几个集中旋钮，并可在 2 分钟内重跑全套验证。*
