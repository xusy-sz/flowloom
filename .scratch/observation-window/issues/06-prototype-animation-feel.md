Status: resolved
Type: prototype
Blocked by: （无）
HITL
Claimed: xusy-sz 2026-10-29

# 动画手感原型（可弃）

## Question

在 `playground/` 做一张可弃原型页（单命令跑起来，页面标记 PROTOTYPE），用假数据把观察窗的三步节奏走一遍：**边生长 → 节点淡入 → 镜头跟随**。要回答的手感问题：

1. 边生长 200 / 300 / 400ms 哪个不拖沓；dash 揭示 vs 端点插值哪个更像「长出来」。
2. 节点淡入的时长/位移（纯 opacity vs 从父节点方向轻微位移）与边生长的重叠比例。
3. 镜头跟随：新列到达时「镜头左移」用 pan 还是 pan+zoom；缓动曲线（ease-out cubic vs spring）；时长与节点动画的先后。
4. 多节点同列扇出时，逐个错峰（stagger 40 / 60 / 80ms）还是整列一起进场。
5. 历史瞬现 vs 新事件动画的切换在观感上是否成立（上游 G9）。
6. 点节点置中放大（click-to-focus）与「右箭头 → 最新」的镜头飞行手感。

原型只验节奏与参数，不定 API；结论回填 `## Answer` 并给 05 号票参数默认值。可弃代码放 `playground/observation-proto.html` + `observation-proto.js`（不进 dist、不进单测），票收口后留档或删。

## Prototype（2026-10-29 · 产物就绪，手感结论待用户上手；票保持 claimed）

### 跑起来

- 单命令：`npm run play:proto`（playground vite，自动打开 `/observation-proto.html`）
- 零依赖备选：`python3 -m http.server 5199 --directory playground` → http://127.0.0.1:5199/observation-proto.html

### 资产

`playground/` 下 9 个文件（均未提交，留在工作树；不进 dist、不进单测）：

- `observation-proto.html` / `.css` / `observation-proto.js`（入口、8 个问题场景、快捷键、快速对照按钮）
- `observation-proto-scene.js`（10 列假事件、节点/边世界几何、弧长采样）
- `observation-proto-timeline.js`（纯函数时间线编译 + linear/outCubic/inOut/spring 缓动）
- `observation-proto-render.js`（节点卡/边/镜头，边用 B 法：去 vector-effect + 1/scale 描边）
- `observation-proto-stage.js`（一条 rAF 时间线驱动三层；replay/showHistory/focus/flyBy/flyLatest）
- `observation-proto-panel.js`（调参、甘特、读数、导出判定模板）
- `observation-proto-calibrate.js`（⑧ dash 单位标定台）

页面标记：标题 + 顶栏 `PROTOTYPE · 可弃` + 舞台水印 + 各文件头注释。

### 操作

- `Space` 重放；`1–8` 切问题；`←`/`→` 逐列飞；点节点置中放大 1.7×；`⇥ 最新` 一次飞远。
- 右栏改动即时生效（下一帧就按新参数画）；「重放」重新走三步节奏。
- 每个场景的说明卡带 A/B 快速按钮（200/300/400、dash/端点、opacity/8/16/28px、pan/zoom/spring/落点、0/40/60/80ms…）。
- 右栏「复制参数」导出当前参数 + 时间线 + 标定结果 + `verdict` 空字段模板（贴回本票）。

### 已测（客观面，不代替手感判定）

**dash 单位标定（接 01 §5.4）**：⑧ 标定台在 Chrome 148
（`Mozilla/5.0 (X11; Linux x86_64) … HeadlessChrome/148.0.0.0 Safari/537.36`）实测，
祖先 `.cal-scale` CSS transform 取 0.5 / 0.75 / 1 / 1.25 / 1.4×，四法对照：

| 法 | 配置 | 5 个缩放比的最大偏差 |
|---|---|---|
| A | `vector-effect` + `pathLength=1` | 1.7pp |
| B | `pathLength=1`（去 vector-effect） | 0.8pp |
| C | `vector-effect` + 实际长度换算 | 0.8pp |
| D | 实际长度（对照） | 0.8pp |

测量：沿路径取 120 个中心点，按 `getScreenCTM` 投到屏幕，用 `elementFromPoint`
判是否命中该 path（dash、vector-effect、祖先 transform 均由浏览器真实计算）；
另用元素截图按颜色计数做像素复核，五个缩放下 p=0.5 的已画比例四法均为 **0.494–0.499**。
→ **Chrome 下祖先 CSS scale 不改 dash 单位；A 法（保留 vector-effect + `pathLength=1` +
`dashoffset 1→0`）可直接用，无需 `dasharray = scale` 换算。** 01 推断的 host space
问题在本引擎未复现；去 vector-effect 的 B 法不是 dash 单位所必需（跨引擎保险另说）。
仅 Chromium 实测，Firefox / Safari 未测（标定台可直接复跑）。

**默认参数**：2026-10-29 用户定稿，见 `## Answer`（原型已按此重跑）。

### 用户判定（2026-10-29）

用户直接以原型导出的 `params` 拍定默认值，6 个手感问题以数值作答（见 `## Answer`）。

### 用户反馈（2026-10-29）

- 观感/形态通过（「很好看」）。
- **参数不应写死在组件里**：库是 kit/组件，动画节奏要作为一等可配置面；06 原型的滑杆即 05 的候选词表。
- **处置改为保留**：原型不作「收口后删」，作为常驻调参台的种子；「用户先在台里调好参数 → 一键导出 config → 贴进正式 CanvasView」列为发布后 DX（见地图 Out of scope）。本 effort 只保留资产与词表，studio 实装等 05 / 12 之后。

用户 2026-10-29 直接给出 params（见 `## Answer`）；默认值已落进原型，05 的阻塞解除。

## Answer（2026-10-29 用户定稿）

用户以原型导出的 `params` 直接拍定默认值（原样）：

```json
{
  "edgeDur": 600,
  "reveal": "endpoint",
  "edgeEase": "outCubic",
  "nodeDur": 340,
  "nodeStyle": "opacity",
  "nodeOffset": 14,
  "nodeEase": "linear",
  "overlap": 0.35,
  "stagger": 0,
  "camMode": "zoom",
  "camScale": 0.86,
  "camAnchor": 0.5,
  "camDur": 1000,
  "camEase": "outCubic",
  "camDelay": "parallel"
}
```

时间线（原型编译器）：边 320–920 / 节点 530–870 / 镜头 320–1320 /
总 1820ms（含 320 预备 + 500 停住）。历史瞬现保持 0ms 关闭档（G9）。

### 给 05 的语义钉子

- **默认揭示是端点插值**，不是 dash；dash 仍保留为选项。边生长实现需支持按弧长重算 `d`
  （原型用 96 点等距折线）。`overlap` 按「边生长时长」的比例算：因边 ease-out，0.35 时
  视觉上边已约 72% 长出（`1-(1-0.35)^3`）——05 要么写明这个口径，要么改成视觉进度口径。
- **镜头与边并行**（`parallel`）：camStart = edgeStart，1000ms，比边/节点都长；
  「三步」实际是镜头领跑、内容跟随，不是串行三段。
- **同列不交错**（stagger 0）：整列一起淡入；stagger 保留为选项。
- **节点纯 opacity + linear**：无位移；`nodeOffset: 14` 只在切到位移档时生效。
- 点节点置中在原型里是 460ms 短飞，事件跟随是 1000ms；05 需决定 focus / 逐列飞行
  是否共用 `camera.duration` 还是单独设（本轮未判）。
- dash 单位（接 01 §5.4）：Chrome 148 下 A 法（vector-effect + pathLength）无需 ×scale，
  四法覆盖率都跟进度；记录见 Prototype 节。

原型已按此默认值重跑；页面保留为调参台种子（用户 2026-10-29 裁定）。05 解阻塞。
