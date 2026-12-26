# 性能采集（相对参考）

- Target: `http://127.0.0.1:4173/tools/fixtures/fixture.html`
- 时间: 2026-12-26T05:10:07.838Z → 2026-12-26T05:10:58.933Z
- 环境: headless Chrome 159 / SwiftShader (CPU)；`--headless=new --use-angle=swiftshader --enable-unsafe-swiftshader`；采样 2000ms/配置（暂停配置 1500ms）
- ⚠️ 软件光栅帧率不代表真实 GPU；仅用于相对比较。

| 配置 | fps | 帧间隔 p50/p95/p99 (ms) | 掉帧>25ms | draw/s | draw/帧 | canvas px（过绘） | 主线程任务占比 | 长任务(max) |
|---|---|---|---|---|---|---|---|---|
| desktop-1440x900-dpr1-p0.65 | 9.4 | 100/133/133 | 18/19 (100%) | 9.4 | 1 | 1296000（1×） | 1% | 0 (0ms) |
| wide-1920x1080-dpr1-p0.65 | 13 | 67/133/134 | 24/26 (96%) | 13 | 1 | 2073600（1×） | 1.2% | 0 (0ms) |
| desktop-1440x900-dpr2-p0.65 | 2.5 | 250/250/250 | 4/5 (100%) | 2.5 | 1 | 5184000（1×） | 0.3% | 0 (0ms) |
| mobile-390x844-dpr1-p0.65 | 16 | 66/83/83 | 31/32 (100%) | 16 | 1 | 329160（1×） | 1.6% | 0 (0ms) |
| mobile-390x844-dpr2-p0.65 | 11.5 | 84/100/100 | 22/23 (100%) | 11.5 | 1 | 1316640（1×） | 0.7% | 0 (0ms) |
| mobile-390x844-dpr3-p0.65 | 11 | 84/100/116 | 21/22 (100%) | 11 | 1 | 1316640（0.44×） | 0.8% | 0 (0ms) |
| desktop-1440x900-dpr1-p0.65-PAUSED (暂停) | 59.9 | 17/17/17 | 0/90 (0%) | 0 | 0 | 1296000（1×） | 1.3% | 0 (0ms) |

## 自动建议 / 观察

- DPR1→DPR2（1440×900, p0.65）: fps=9.4, p95帧间隔=133ms, draws/s=9.4, canvas=1296000px(overdraw 1×), 主线程任务占比=1% → fps=2.5, p95帧间隔=250ms, draws/s=2.5, canvas=5184000px(overdraw 1×), 主线程任务占比=0.3%；fps 比=0.27
- DPR=2 时帧率明显下降：建议默认在 DPR>1 设备上把内部渲染分辨率限制为 DPR≤1.5 或按画质档降采样（画布 CSS 仍可 2× 锐利，但像素预算减半以上）。
- 手机 390×844（p0.65）: DPR1 fps=16, p95帧间隔=83ms, draws/s=16, canvas=329160px(overdraw 1×), 主线程任务占比=1.6%；DPR2 fps=11.5, p95帧间隔=100ms, draws/s=11.5, canvas=1316640px(overdraw 1×), 主线程任务占比=0.7%；DPR3 fps=11, p95帧间隔=100ms, draws/s=11, canvas=1316640px(overdraw 0.44×), 主线程任务占比=0.8%
- 手机 DPR2→DPR3 fps 比=0.96。若 DPR3 无明显收益且帧率/绘制成本上升，建议内部像素上限 DPR=2。
- 1920×1080 vs 1440×900（DPR1, p0.65）: fps=13, p95帧间隔=133ms, draws/s=13, canvas=2073600px(overdraw 1×), 主线程任务占比=1.2% vs fps=9.4, p95帧间隔=133ms, draws/s=9.4, canvas=1296000px(overdraw 1×), 主线程任务占比=1%。宽屏像素数约为 1.6×，若帧率下降明显建议对 1920+ 视口启用 0.8–0.9 分辨率缩放或低画质档。
- 最低帧率配置: desktop-1440x900-dpr2-p0.65 (fps=2.5, p95=250ms, overdraw=1×); desktop-1440x900-dpr1-p0.65 (fps=9.4, p95=133ms, overdraw=1×); mobile-390x844-dpr3-p0.65 (fps=11, p95=100ms, overdraw=0.44×)
- 暂停空闲: draws/s=0, draws/frame=0, rAF 回调=90/1.5s, 主线程任务占比=1.3%。
- 所有数据来自 headless Chrome + SwiftShader（CPU 软件光栅）。真实 GPU 上帧率通常显著更高；请用相对关系（DPR/视口/幕/暂停前后）作决策，并在实机复核。

## 各配置细节

### desktop-1440x900-dpr1-p0.65

- requested p=0.65, actual p=0.6501; state={"p":0.6501,"act":3,"paused":false,"webgl":"ok"}; pausedAfterClick=—
- sampleSec=2.01; frames=19; fps=9.4; rafCallbacks=19; draws=19; frame gaps p50/p95/p99/max=100/133/133/133ms; dropped>25ms=18, >50ms=18
- canvas: 1 个, 1296000px vs 视口 1296000px, overdraw=1×; list=[{"id":"gl","w":1440,"h":900}]
- gl: draws=56, drawArrays=56, drawElements=0, instanced=0, texUploads=0, clear=0
- metrics: {"JSHeapUsedSize":15216,"Nodes":0,"Documents":0,"TaskDuration":0.0193,"ScriptDuration":0.0026,"LayoutDuration":0,"RecalcStyleDuration":0,"LayoutCount":0,"RecalcStyleCount":0,"jsHeapMB":0.8,"taskCpuPct":1}
- longtasks: {"count":0,"maxMs":0,"totalMs":0}; hidden=undefined; webgl=[{"type":"webgl2","ok":true,"renderer":"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)"}]; errors=[]; pageErrors=[]

### wide-1920x1080-dpr1-p0.65

- requested p=0.65, actual p=0.6501; state={"p":0.6501,"act":3,"paused":false,"webgl":"ok"}; pausedAfterClick=—
- sampleSec=2; frames=26; fps=13; rafCallbacks=26; draws=26; frame gaps p50/p95/p99/max=67/133/134/134ms; dropped>25ms=24, >50ms=18
- canvas: 1 个, 2073600px vs 视口 2073600px, overdraw=1×; list=[{"id":"gl","w":1920,"h":1080}]
- gl: draws=57, drawArrays=57, drawElements=0, instanced=0, texUploads=0, clear=0
- metrics: {"JSHeapUsedSize":16528,"Nodes":0,"Documents":0,"TaskDuration":0.0231,"ScriptDuration":0.0057,"LayoutDuration":0,"RecalcStyleDuration":0,"LayoutCount":0,"RecalcStyleCount":0,"jsHeapMB":0.8,"taskCpuPct":1.2}
- longtasks: {"count":0,"maxMs":0,"totalMs":0}; hidden=undefined; webgl=[{"type":"webgl2","ok":true,"renderer":"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)"}]; errors=[]; pageErrors=[]

### desktop-1440x900-dpr2-p0.65

- requested p=0.65, actual p=0.6501; state={"p":0.6501,"act":3,"paused":false,"webgl":"ok"}; pausedAfterClick=—
- sampleSec=2.01; frames=5; fps=2.5; rafCallbacks=5; draws=5; frame gaps p50/p95/p99/max=250/250/250/250ms; dropped>25ms=4, >50ms=4
- canvas: 1 个, 5184000px vs 视口 5184000px, overdraw=1×; list=[{"id":"gl","w":2880,"h":1800}]
- gl: draws=25, drawArrays=25, drawElements=0, instanced=0, texUploads=0, clear=0
- metrics: {"JSHeapUsedSize":11388,"Nodes":0,"Documents":0,"TaskDuration":0.0056,"ScriptDuration":0.0006,"LayoutDuration":0,"RecalcStyleDuration":0,"LayoutCount":0,"RecalcStyleCount":0,"jsHeapMB":0.7,"taskCpuPct":0.3}
- longtasks: {"count":0,"maxMs":0,"totalMs":0}; hidden=undefined; webgl=[{"type":"webgl2","ok":true,"renderer":"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)"}]; errors=[]; pageErrors=[]

### mobile-390x844-dpr1-p0.65

- requested p=0.65, actual p=0.6501; state={"p":0.6501,"act":3,"paused":false,"webgl":"ok"}; pausedAfterClick=—
- sampleSec=2; frames=32; fps=16; rafCallbacks=32; draws=32; frame gaps p50/p95/p99/max=66/83/83/83ms; dropped>25ms=31, >50ms=20
- canvas: 1 个, 329160px vs 视口 329160px, overdraw=1×; list=[{"id":"gl","w":390,"h":844}]
- gl: draws=89, drawArrays=89, drawElements=0, instanced=0, texUploads=0, clear=0
- metrics: {"JSHeapUsedSize":17856,"Nodes":0,"Documents":0,"TaskDuration":0.0321,"ScriptDuration":0.0082,"LayoutDuration":0,"RecalcStyleDuration":0,"LayoutCount":0,"RecalcStyleCount":0,"jsHeapMB":1.4,"taskCpuPct":1.6}
- longtasks: {"count":0,"maxMs":0,"totalMs":0}; hidden=undefined; webgl=[{"type":"webgl2","ok":true,"renderer":"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)"}]; errors=[]; pageErrors=[]

### mobile-390x844-dpr2-p0.65

- requested p=0.65, actual p=0.6501; state={"p":0.6501,"act":3,"paused":false,"webgl":"ok"}; pausedAfterClick=—
- sampleSec=2; frames=23; fps=11.5; rafCallbacks=23; draws=23; frame gaps p50/p95/p99/max=84/100/100/100ms; dropped>25ms=22, >50ms=22
- canvas: 1 个, 1316640px vs 视口 1316640px, overdraw=1×; list=[{"id":"gl","w":780,"h":1688}]
- gl: draws=65, drawArrays=65, drawElements=0, instanced=0, texUploads=0, clear=0
- metrics: {"JSHeapUsedSize":15960,"Nodes":0,"Documents":0,"TaskDuration":0.0146,"ScriptDuration":0.0027,"LayoutDuration":0,"RecalcStyleDuration":0,"LayoutCount":0,"RecalcStyleCount":0,"jsHeapMB":0.8,"taskCpuPct":0.7}
- longtasks: {"count":0,"maxMs":0,"totalMs":0}; hidden=undefined; webgl=[{"type":"webgl2","ok":true,"renderer":"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)"}]; errors=[]; pageErrors=[]

### mobile-390x844-dpr3-p0.65

- requested p=0.65, actual p=0.6501; state={"p":0.6501,"act":3,"paused":false,"webgl":"ok"}; pausedAfterClick=—
- sampleSec=2; frames=22; fps=11; rafCallbacks=22; draws=22; frame gaps p50/p95/p99/max=84/100/116/116ms; dropped>25ms=21, >50ms=21
- canvas: 1 个, 1316640px vs 视口 2962440px, overdraw=0.44×; list=[{"id":"gl","w":780,"h":1688}]
- gl: draws=65, drawArrays=65, drawElements=0, instanced=0, texUploads=0, clear=0
- metrics: {"JSHeapUsedSize":16068,"Nodes":0,"Documents":0,"TaskDuration":0.0158,"ScriptDuration":0.003,"LayoutDuration":0,"RecalcStyleDuration":0,"LayoutCount":0,"RecalcStyleCount":0,"jsHeapMB":0.8,"taskCpuPct":0.8}
- longtasks: {"count":0,"maxMs":0,"totalMs":0}; hidden=undefined; webgl=[{"type":"webgl2","ok":true,"renderer":"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)"}]; errors=[]; pageErrors=[]

### desktop-1440x900-dpr1-p0.65-PAUSED

- requested p=0.65, actual p=0.6501; state={"p":0.6501,"act":3,"paused":false,"webgl":"ok"}; pausedAfterClick=true
- sampleSec=1.5; frames=90; fps=59.9; rafCallbacks=90; draws=0; frame gaps p50/p95/p99/max=17/17/17/17ms; dropped>25ms=0, >50ms=0
- canvas: 1 个, 1296000px vs 视口 1296000px, overdraw=1×; list=[{"id":"gl","w":1440,"h":900}]
- gl: draws=30, drawArrays=30, drawElements=0, instanced=0, texUploads=0, clear=0
- metrics: {"JSHeapUsedSize":24800,"Nodes":0,"Documents":0,"TaskDuration":0.0196,"ScriptDuration":0.0026,"LayoutDuration":0,"RecalcStyleDuration":0,"LayoutCount":0,"RecalcStyleCount":0,"jsHeapMB":0.8,"taskCpuPct":1.3}
- longtasks: {"count":0,"maxMs":0,"totalMs":0}; hidden=undefined; webgl=[{"type":"webgl2","ok":true,"renderer":"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)"}]; errors=[]; pageErrors=[]

