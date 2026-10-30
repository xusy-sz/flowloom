Status: resolved
Type: research
Blocked by: （无）

# 画布视口剔除的成熟做法

## Question

flowloom 要支持「只挂载视口内节点」，长直播流不爆 DOM/内存。调查并以一手来源核实：

1. 纯数学剔除（viewport → graph rect，含 overscan，节点矩形来自 `nodeSize` 纯函数）vs `IntersectionObserver` 的取舍：节点绝对定位在经 CSS `transform: scale()` 的 `fl-world` 容器内，IO 的 `root` / `rootMargin` / `threshold` 在这种结构下是否可靠、是否受缩放影响；两者在「只在视口变化时筛选」与「每帧筛选」上的成本。
2. 边与组的剔除口径：按任一端点可见、按两端都可见、按路径包围盒（仓库已有 `shapePolyline` / `stepCorners` 几何）；组框按矩形相交。各库默认怎么做。
3. 与进场/退场动画的冲突：节点被剔除=卸载时 out 动画是否还播；重新进入视口时是否重播 enter；如何保证「新事件才动画」（上游 G9）。
4. 大规模实测证据（React Flow `onlyRenderVisibleElements`、LiteGraph、tldraw、Excalidraw 等）与它们的默认值/坑。
5. 结论面：给 09 号票（剔除策略）的候选与推荐，含默认值（opt-in / overscan 量级）与可验收指标。

产出写进本票 `## Answer`，逐条带来源链接/源码位置；不要改 `map.md`，不要改库源码。

## Answer

核实日期：2026-10-29。标记：【文档】= 官方文档/规范原文；【源码】= 一手源码；【推断】= 由前两者推导但未直接成文。本仓行号按当前工作树。

### 0. 结论摘要

1. **用纯数学剔除，不用 `IntersectionObserver`。** 本仓的 `nodeSize` 是纯函数、视口变换是纯算术，筛选可以在一次同步渲染里完成；IO 只能观察 Element，卸载后无法在重新挂载前感知它；回调发生在渲染步骤之后、配置不可变。核查的五个库（React Flow / Svelte Flow / LiteGraph / tldraw / Excalidraw）的剔除路径全部是几何计算，没有用 IO 做节点剔除。
2. **口径：节点=矩形相交；边=路径包围盒相交（含 reroute）；组=矩形相交。** 不要用“任一端点可见”或“两端都可见”作为边的口径——两者都会漏掉“两端在视口外、路径横穿视口”的边。本仓四种边形状的路径都在 waypoints 包围盒内，包围盒可直接复用 `edgeWaypoints`，只需为箭头/描边加屏幕恒定的 padding。
3. **剔除必须与动画身份解耦。** “被剔除而卸载”不能触发 out 动画，“重新进入视口”不能重播 enter；动画的判据应是“图里新出现的 id”，不是“DOM 新挂载”。否则直接违反上游 G9（历史一次性瞬现，只有新事件做进场动画）。
4. **成本的大头不是筛选，而是挂载/卸载。** xyflow 维护者实测 2500 节点剔除约 0.25ms，而全量重渲染约 80ms，瓶颈在 mounting/unmounting/updating 组件；剔除本身很便宜，过度剔除导致来回挂载才是性能坑。
5. **给 09 的推荐：opt-in `cull`，默认关；overscan 用屏幕 px，默认约 200；纯函数筛选 + 渲染层按 keyed each 过滤；只钉住 active/focused/animating 的少数节点，不钉整个选区。** 另外要明确：视口剔除只压 DOM/布局/绘制，不压图模型和图片解码缓存；长直播流的内存上限仍需宿主侧 LRU/裁剪。

### 1. 本仓现状（只读核对，决定了方案形状）

- 变换链：`.fl-canvas` 是裁剪容器（`overflow: hidden`），`.fl-world` 是 `transform: translate(...) scale(...)` 且 `transform-origin: 0 0`；节点/组是 `.fl-world` 内 `position: absolute` 的 DOM 盒。见 `src/svelte/CanvasView.svelte:205-209`（worldTransform）、`:265`（fl-world）、`:266-277`（组）、`src/svelte/CanvasNodes.svelte:95-111`（节点绝对定位）。这与 `src/kernel/viewport.ts:23-35` 的约定一致：`screen = (graph − offset) × scale`。
- 节点尺寸是纯函数 `nodeSize(source, node)`，由 widgets/端口/折叠态派生，不依赖 DOM 测量；见 `src/kernel/geometry.ts:104-123`。因此 culling 矩形从第一帧起就是精确的，不需要 React Flow 那种 `handleBounds`/首次测量兜底。
- 边的几何单源是 `edgeWaypoints`（from 锚点 + reroutes + to 锚点）与 `shapePolyline`/`stepCorners`；见 `src/kernel/reroute.ts:109-115`、`src/kernel/edge-shape.ts:59-65, 88-99`。`linkRenderModel` 目前对**全部**边算 waypoints/路径串，并给**全部**节点展开端口点；`edgeJump` 开启时还有 O(E²) 的两两检测。见 `src/svelte/link-render.ts:269-307, 351-365`、`src/svelte/edge-jump.ts:44-46`。这意味着剔除应尽量在 `linkRenderModel` 内部、在路径串与跨线桥检测之前完成，收益最大。
- 容器尺寸已有旁挂槽 `controller.viewSize`（`src/svelte/view-size.ts:12-23, 57-77`），由 CanvasView 用 `clientWidth/clientHeight` 发布；剔除不应在循环里读 DOM。
- a11y 面：`CanvasView` 的 `aria-activedescendant` 指向 `${idPrefix}-${node.id}`（`src/svelte/CanvasView.svelte:118-120`，节点 id 见 `CanvasNodes.svelte:102`）。如果活动节点被剔除，引用会指向不存在的 DOM id——这是“必须钉住 active 节点”的硬理由。
- `data-fl-node-count` 目前是**图节点总数**（`CanvasView.svelte:246`），剔除后不能改成挂载数；测试/宿主需要另加 `data-fl-mounted-node-count`。

### 2. Q1：纯数学 vs IntersectionObserver

#### 2.1 IO 在这个 transform 容器里的语义（文档/规范）

- `root` 必须是 target 的祖先；`root` 有 `overflow` 裁剪时，root 相交矩形取 root 的 padding 区（MDN 写作 content area），否则取 root 的 bounding client rect。`.fl-canvas` 是祖先且有 `overflow: hidden`，所以 root 就是画布可视区；`.fl-world` 没有裁剪，不影响。来源：IO 规范“root intersection rectangle”段 https://w3c.github.io/IntersectionObserver/ ；MDN https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API 。
- target 在 `scale()` 子树内不会让 IO 失效：IO 的相交计算从 target 的 bounding box 开始，沿包含块逐层映射；CSSOM View 明确 `getClientRects()` 要“Apply the transforms that apply to the element and its ancestors”。来源：IO 规范 3.2.7 https://w3c.github.io/IntersectionObserver/ ；CSSOM View `getBoundingClientRect` 定义 https://drafts.csswg.org/cssom-view/#dom-element-getboundingclientrect 。【推断】等比缩放同时放大 target 面积与交集面积，`intersectionRatio` 在“完全可见”时仍为 1，阈值语义不因缩放改变。
- `rootMargin` 是“加到 root 边界上的偏移”，只作用于 intersection root；target 被其他祖先裁剪的部分不受它影响。规范原文还说“Percentages are resolved relative to the width of the undilated rectangle”——百分比按未扩张矩形的**宽度**解析，不是按各轴；本仓应只用 px。本仓 `.fl-canvas` 自身不缩放（缩放发生在 `.fl-world`），所以 rootMargin 的 px 等价于屏幕 px；若要按图单位表达 overscan，需要自己除以 scale。来源：IO 规范同上；MDN rootMargin https://developer.mozilla.org/en-US/docs/Web/API/IntersectionObserver/rootMargin 。
- `threshold` 是“交集面积 / target 包围盒面积”的比值，0 表示“一个像素也算”；它表达不了“距视口 200px”，要扩边只能用 `rootMargin`。来源：MDN 构造函数 https://developer.mozilla.org/en-US/docs/Web/API/IntersectionObserver/IntersectionObserver 。
- `rootMargin`/`threshold` 是只读配置；“configuration cannot be changed once the IntersectionObserver is created”，改 overscan 必须 disconnect 重建。来源：MDN IO 页 https://developer.mozilla.org/en-US/docs/Web/API/IntersectionObserver 。
- IO 是异步的；其处理是 HTML 事件循环 “Update the rendering” 里的一个子步骤，回调经 task 派发。首次 observe 也要等下一轮渲染更新，不能同步决定“首帧该挂哪些节点”。来源：MDN “asynchronously” https://developer.mozilla.org/en-US/docs/Web/API/IntersectionObserver ；IO 规范 3.4.1 https://w3c.github.io/IntersectionObserver/ 。
- 【推断】最关键的矛盾：IO 观察的是 Element。剔除=卸载后，该 Element 被销毁（或脱离文档被保留）；IO 无法在它重新挂载之前告诉你“它该回来了”。若坚持 IO，只能给每个节点保留常驻哨兵（N 个 DOM，仍占内存）或保留全部节点——两者都违背“长直播流不爆 DOM/内存”的目标。tldraw 用 `display:none` 保留 DOM，也仍是全量 DOM，只是不绘制；见第 5 节。

#### 2.2 成本对比

- 纯数学：对 N 个节点做矩形相交，O(N)，无布局读取、无跨任务回调；`nodeSize` 是纯函数，结果可缓存。xyflow 维护者的实测可作为量级参照：2500 节点剔除约 0.25ms，全量重渲染约 80ms；他的结论是“最大瓶颈是 mounting/unmounting/updating React components”，并认为虚拟化比更快的相交算法更有价值。来源：https://github.com/xyflow/xyflow/issues/4239 。
- IO：内部仍要逐 target 计算相交（规范 3.2.10 的 update intersection observations），只是把计算搬进浏览器并异步派发；在“我们已经知道所有节点矩形和视口”的前提下，它没有算法优势，反而多了观察者注册、回调、配置不可变和卸载后无法观察的问题。【推断，规范依据同上】
- “只在视口变化时筛选”vs“每帧筛选”：纯数学可以在 `viewport`/`graph`/`viewSize` 任一变化时重算，Svelte 的 derived 会按依赖变更合并更新；平移时每个 pointer 事件都会改 `viewport`，所以实际上接近每帧，但 0.25ms/2500 量级完全在预算内。IO 是“跨阈值才回调”，静态时更省，但拿不到“当前完整可见集”，也不适合首帧。React Flow 用 zustand selector（store 更新即算，`useVisibleNodeIds.ts:8-24`），Svelte Flow 用 `$derived` 且只在启用时订阅 viewport/width/height（`initial-store.svelte.ts:228-280`），都不是 rAF 轮询。
- 结论：**用数学；不要用 IO 做挂载/卸载剔除。** IO 若要用，只适合“可见节点的图片懒加载/解码预热”这类不决定挂载的动作。边/组更不适合 IO：本仓所有边在单个 `<svg>` 内是 `<path>`（`CanvasLinks.svelte:64-105`），IO 只能给元素级矩形，拿不到“waypoints + reroute + 箭头 padding”的路径包围盒；组虽然可以观察，但用同一个视口矩形做一次相交更便宜。【推断】

### 3. Q2：节点/边/组的剔除口径

#### 3.1 同类库的默认口径

| 库 | 开关/默认 | 节点 | 边 | 组 | 实现与备注 |
|---|---|---|---|---|---|
| React Flow / xyflow | `onlyRenderVisibleElements`，默认 `false` | `getNodesInside(..., partially=true)`：节点矩形与视口矩形有任何重叠即可见；`handleBounds` 未测量时强制先渲染；`dragging` 节点恒渲染 | `isEdgeVisible`：两端节点包围盒的并集与视口相交；不是路径包围盒，也不是“两端都可见” | 组通常就是节点，随节点口径 | 可见节点 id 与可见边 id 分开算；边可以在两端节点都被剔除时仍渲染（节点几何在 store 里） |
| Svelte Flow | `onlyRenderVisibleElements`，默认 `false` | 同 `getNodesInside(..., true)` | 同 `isEdgeVisible`，但会把可见边的两个端点**塞回 visibleNodes**，保证端点节点挂载 | 组通常就是节点 | `$derived` 重算；启用时才订阅 viewport/width/height |
| LiteGraph.js | 无开关，draw 时总剔除 | `overlapBounding(visible_area, node.getBounding())` | 端点 slot 位置的包围盒与 `visible_area` 扩 20/40 图单位后相交；不是路径包围盒 | `_groups` 独立按 `_bounding` 相交 | canvas 绘制，无 DOM；`visible_nodes` 还参与命中测试；20/40 是图单位，缩放时屏幕余量会变 |
| tldraw | 默认开启；文档只给 per-shape `canCull`，未见全局关闭开关 | 空间索引查询与 viewport page bounds 相交的 shape；`canCull` 默认 true | 箭头也是 shape，按 shape bounds | shape 体系 | 剔除=DOM `display: none`，shape 仍在 store/DOM；选中/编辑中的 shape 不剔除；10,000 shapes 可能只渲染 50 |
| Excalidraw | 默认开启，无开关 | `isElementInViewport`：把视口角点转成 scene 坐标，与元素 bounds 做 AABB 相交 | 箭头是元素，按元素 bounds | frame 是元素；group 只是元素上的 `groupIds`，没有独立组框 | canvas 绘制；每帧 O(N)；函数本身无 overscan；内存不因剔除下降 |

来源（按行拆分，避免合并锚点失效）：

- React Flow 文档 https://reactflow.dev/api-reference/react-flow ；默认值与说明 https://github.com/xyflow/xyflow/blob/main/packages/react/src/types/component-props.ts#L381-L387 ；节点筛选 https://github.com/xyflow/xyflow/blob/main/packages/react/src/hooks/useVisibleNodeIds.ts#L8-L24 ；`getNodesInside` https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/graph.ts#L264-L303 ；边筛选 https://github.com/xyflow/xyflow/blob/main/packages/react/src/hooks/useVisibleEdgeIds.ts#L19-L46 与 https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/edges/general.ts#L61-L88 。
- Svelte Flow 文档 https://svelteflow.dev/api-reference/svelte-flow ；类型/默认 https://github.com/xyflow/xyflow/blob/main/packages/svelte/src/lib/container/SvelteFlow/types.ts#L341-L346 ；可见集 L20-L33 与 L96-L112 https://github.com/xyflow/xyflow/blob/main/packages/svelte/src/lib/store/visibleElements.ts ；重算 https://github.com/xyflow/xyflow/blob/main/packages/svelte/src/lib/store/initial-store.svelte.ts#L228-L280 。
- LiteGraph `computeVisibleNodes` L7789-L7807、`computeVisibleArea` L5131-L5153、`drawConnections` L9360-L9432、组 L10305-L10310 https://github.com/jagenjo/litegraph.js/blob/master/src/litegraph.js 。
- tldraw https://tldraw.dev/sdk-features/culling 、https://tldraw.dev/sdk-features/performance ；`notVisibleShapes` https://github.com/tldraw/tldraw/blob/main/packages/editor/src/lib/editor/derivations/notVisibleShapes.ts#L12-L71 ；`getCulledShapes` L5794-L5820 与渲染过滤 L6305-L6309 https://github.com/tldraw/tldraw/blob/main/packages/editor/src/lib/editor/Editor.ts 。
- Excalidraw `Renderer` https://github.com/excalidraw/excalidraw/blob/master/packages/excalidraw/scene/Renderer.ts#L200-L239 ；`isElementInViewport` https://github.com/excalidraw/excalidraw/blob/master/packages/element/src/sizeHelpers.ts#L80-L115 。

#### 3.2 本仓推荐口径

- **视口图矩形**：`screen` 的原点在画布左上角，所以
  `minX = viewport.offsetX - overscanPx/scale`，`minY = viewport.offsetY - overscanPx/scale`，
  `maxX = viewport.offsetX + viewSize.width/scale + overscanPx/scale`，
  `maxY = viewport.offsetY + viewSize.height/scale + overscanPx/scale`。
  与 `src/kernel/viewport.ts:23-35` 的约定同源；`overscanPx` 除以 scale 后是图单位。**不要**在节点循环里做 `screenToGraph`/`graphToScreen`，直接比较图坐标矩形。
- **节点**：`nodeRect` 与上述矩形相交即挂载；建议包含贴边（`<=`/`>=`），与 LiteGraph 的 `overlapBounding` 同向，避免恰好贴边时闪一下。`nodeSize` 是精确值（不是测量值），第一帧即可用。节点选中环/阴影有约 2px 的视觉外溢（`CanvasNodes.svelte:209-212`），默认 200px overscan 已覆盖；若宿主把 overscan 设为 0，严格口径还要再加 2/scale 的视觉 pad。【推断】
- **边**：建议用**路径包围盒**，而不是端点可见性：
  - 本仓 `bezier` 的控制点由 `linkControlPoints` 给出，x 在两端之间、y 取端点 y；`step/smoothstep` 的拐点由 `stepCorners` 给出，也在两端包围盒内；圆角是这些点的凸包内。因此 `bbox(edgeWaypoints)` 是四种形状的**安全上界**，不需要逐边采样 `shapePolyline`。见 `src/kernel/link.ts:153-159`、`src/kernel/edge-shape.ts:59-65`。
  - `edgeWaypoints` 已包含 reroutes（`src/kernel/reroute.ts:109-115`），所以“端点都在视口外、但 reroute 拖进视口”的边也会被保留，这是端点 AABB 口径会漏掉的情况。
  - 包围盒要加屏幕恒定的 padding：`(11×0.55 + 3/2) / scale` 约 `7.55/scale` 图单位（箭头半高 `ARROW_LENGTH*ARROW_HEIGHT_RATIO` 与描边半宽；常量见 `src/svelte/link-render.ts:123-128` 与 `CanvasLinks.svelte` 的 `stroke-width: 3`）。不加 padding 会在边刚好贴边时漏掉箭头/描边。
  - 边与节点解耦：本仓端口锚点来自 kernel，不依赖节点 DOM，所以**端点节点被剔除时边仍可渲染**（React Flow 同款能力）；不需要像 Svelte Flow 那样把可见边端点塞回节点集。Svelte Flow 这么做更像是为了它的 NodeWrapper/手柄测量，本仓没有这个约束。【推断】
  - 备选：先用“两端节点矩形并集 + reroutes 的包围盒”做 O(E) 粗筛，再对候选边算 waypoints 精筛。当前 `portAnchor` 内部是 `world.nodes.find`（`src/kernel/hittest.ts:170-177`），逐边调用是 O(E·N)；如果剔除在 `linkRenderModel` 之外另起一遍，会重复这笔开销。改动最小的做法是在 `edgeViews` 里 waypoints 算完后、`edgePathD` 之前过滤（仍付 waypoints 成本）；E 很大时再加粗筛。
- **端口点**：只给可见节点生成（`portDotViews` 当前遍历全部节点，`link-render.ts:351-365`）；被剔除节点的端口点不可能在视口内，保留只是浪费。
- **中继点**：跟随边的可见性；可见边才产出 `reroutes`。拖拽中的 reroute 手势目标应强制保留（否则拖到视口外会丢点）。
- **组**：组矩形与视口矩形相交即渲染；组是背景框，不需要“成员可见”。组框很大、视口在其内部时必然相交，恒渲染一个元素，成本可忽略。面包屑在 `.fl-world` 之外（`CanvasView.svelte:262-264`），不受剔除影响。
- **边形状与跨线桥**：先剔除再跑 `detectEdgeJumps`。它现在是 O(E²)（`edge-jump.ts:44-46`），全量边跑一遍在长图上是浪费；剔除后只对可见边两两检测，语义也正确（不可见边的交叉不需要桥）。
- **预览/手势**：`linkRenderModel` 的 `preview`、拖拽中的 reroute 点、`selection-box` 不属于剔除面，恒渲染。

### 4. Q3：与进场/退场动画的冲突

#### 4.1 Svelte 的行为（文档）

- `transition:` 在“元素因状态变化进入或离开 DOM”时播放；块退场时，块内所有元素（包括没有自己 transition 的）都会保留在 DOM 中，直到所有 transition 完成。来源：https://svelte.dev/docs/svelte/transition 。
- `in:`/`out:` 与 `transition:` 相同，但**不是双向的**；out 进行中被中止时，transition 会从头开始。来源：https://svelte.dev/docs/svelte/in-and-out 。
- `animate:` 只在 keyed each **重排**时触发，元素新增/删除不触发。来源：https://svelte.dev/docs/svelte/animate 。
- 【推断】剔除导致 key 从 keyed each 的数组里消失时，块被销毁：若挂了 `out:`，out 会播，DOM 会延迟移除（而此时节点已经在视口外，动画不可见，纯浪费）；若之后重新进入视口，key 重新出现，Svelte 会创建新的块/元素，`in:`/`transition:` 会重新播——看起来就是“旧节点又进场了一次”。这与 G9“只有新事件才动画”直接冲突。Svelte 文档没有承诺“同一 key 在 outro 期间重新加入会复用旧元素”，所以不能依赖这个行为；动画层应显式避免。

#### 4.2 同类库的教训

- React Flow 维护者明确说过：`onlyRenderVisibleElements` 本意是加速，但“at the moment it does the opposite”；节点重新进入视口要“expensively reinitialized”。来源：https://github.com/xyflow/xyflow/issues/967 。
- 同一维护者在 RFC 里说：移动视口时节点/边不断 mount/unmount 会卡；虚拟化的收益大于更快的相交算法；并建议在移动时用占位符、停下后再挂真节点。来源：https://github.com/xyflow/xyflow/issues/4239 。
- tldraw 的文档把冲突写得很直白：culled shapes 用 `display:none` 留在 DOM；如果某个 shape “running animations that should continue off-screen”，应让 `canCull` 返回 false。来源：https://tldraw.dev/sdk-features/culling 、https://tldraw.dev/sdk-features/performance 。

#### 4.3 推荐：把“挂载身份”和“事件身份”分开

- 渲染层维护一个**跨剔除的 `knownIds` 账本**（按当前容器/子图路径分桶）：
  - 首次加载/导航进入容器：把当时图里的全部 id 记为 known，且**不播 enter**（G9 历史瞬现）。
  - 之后每次图快照：`newIds = 当前 ids − knownIds`，只对 `newIds` 播 enter；然后把它们加入 known。
  - 节点被剔除/重新进入视口：id 早已在 known 里，**不播 enter**。
  - 节点被图删除：从 known 移除；若删除时它当前可见，播 out；若已被剔除（不在可见集），不播 out。
- 因而剔除导致的卸载必须**绕过 out 动画**：不要给“因为 cull 而从可见数组消失”的节点播 out。实现上可以让动画层只对“图删除”事件驱动 out，而不是对 keyed each 的销毁无差别挂 `out:`；或者在 cull 过滤时给节点打 `cull: true`，动画层跳过。具体 API 归 05 号票，但 09 的剔除契约要明确这一点。
- **新节点出生在视口外**：建议在创建时就消耗掉 enter（加入 known），之后平移进入视口不再播。若产品希望“第一次真正看到时才播”，那要维护 `pendingEnter`，但它只对“图里新出现的 id”生效，不能按“首次挂载”判断；这是 05 的选项，不是 09 的默认。
- **钉住正在动画的节点**：enter/out 进行中的 id 必须暂时加入 pinned 集，动画结束后再按剔除规则处理；否则用户快速平移会把正在淡入的节点卸载，动画直接消失。
- **宿主 CSS 动画/过渡**：节点卸载会重置所有 DOM 局部状态（CSS transition、`<img>` 解码/滚动位置、textarea 光标等）。如果宿主依赖“离屏也要继续”的动画，只能像 tldraw 那样 `canCull=false` 或使用 `display:none` 档；库默认不应假装卸载后还能保持。
- **可验收**：cull 导致的卸载不产生 transitionstart/outro；重新进入不产生 intro；图删除且可见时恰好一次 out；图删除但已 cull 时不播；历史首屏零 intro。

### 5. Q4：大规模证据、默认值与坑

- React Flow：默认 `false`；文档说能提升大图性能但“也增加开销”。源码里 `getNodesInside` 有 `forceInitialRender = !node.internals.handleBounds`（新节点未测尺寸时即使离屏也先渲染）和 `node.dragging` 恒渲染（`graph.ts:285-301`），所以它的剔除不是“严格只渲染可见”。历史坑（部分已在后续版本修复，但都暴露了口径耦合）：节点显式 `width/height` + 离屏端点时边不渲染（https://github.com/xyflow/xyflow/issues/4516 ）；持久化状态 + `onlyRenderVisibleElements` 时边消失（https://github.com/xyflow/xyflow/issues/3816 ）；`useNodesInitialized` 在离屏节点存在时可能一直 false（https://github.com/xyflow/xyflow/issues/3573 ）。这些都是“用 DOM 测量尺寸/句柄”带来的，不是纯数学剔除本身的问题；本仓 `nodeSize` 精确，可避开这一类坑。
- Svelte Flow：默认 `false`；复用同一套 `getNodesInside`/`isEdgeVisible`；可见边端点会被塞回 `visibleNodes`（`visibleElements.ts:107-108`），所以跨视口长边的两个端点即使离屏也会挂载，挂载数可能高于“可见节点数”。没有 overscan 参数。
- LiteGraph：无开关，draw 时总 `computeVisibleNodes`；节点按 `overlapBounding`，链接按端点 slot 包围盒 + 20/40 图单位，组按 `_bounding`。它的 20/40 是图单位，不是屏幕 px：scale=0.1 时只有 2/4 屏幕 px 的余量，scale=4 时是 80/160 屏幕 px——这是 overscan 单位选择的反面教材。README 自述“Optimized to support hundreds of nodes per graph”（https://github.com/jagenjo/litegraph.js/blob/master/README.md#L14 ）。
- tldraw：culling 默认开启；空间索引查询 + `canCull` + 选中/编辑豁免；`display:none` 保留 DOM，所以“10,000 shapes might only render 50”指绘制/布局成本，不是 DOM 数或内存。文档明确提醒：需要在离屏继续动画的 shape 要关掉 culling。它用增量派生并复用同一个 Set 实例来避免无谓重渲染（`notVisibleShapes.ts:53-70`、`Editor.ts:5822-5826`），这一点值得本仓借鉴：筛选结果内容不变时返回同一数组/集合引用。
- Excalidraw：canvas 渲染，每帧 O(N) 扫全部元素做 `isElementInViewport`；没有 overscan；剔除只省绘制，元素和内存都还在。其空间索引 PR 描述“O(n) → O(log n)”“1000+ 元素 5-10x”（https://github.com/excalidraw/excalidraw/pull/10069 ，该 PR 最终未合并），说明 O(N) 在更大规模会成为瓶颈，但千级规模先不必上空间索引。
- 共同点：**没有一个库用 IntersectionObserver 做节点挂载剔除**；有 DOM 的库要么 unmount+数学（xyflow），要么 display:none+数学（tldraw）。【源码核对范围：上述库的剔除路径】

### 6. Q5：给 09 号票的候选与推荐

#### 6.1 候选

- **A. 纯数学 + 过滤 keyed each + 卸载（推荐）**：kernel 出 `visibleRect`/`visibleNodes`/`visibleEdges`/`visibleGroups`；渲染层用 derived 过滤数组；节点/边/组真正卸载。内存/DOM 都下降；需要动画账本和 pin 规则。
- **B. 纯数学 + `display:none`（tldraw 档）**：DOM 全保留，只跳过绘制/布局；动画和组件局部状态不丢，但 DOM/内存不降，不符合“长直播流”的主要目标；可作为宿主可选的兼容档，不作为默认。
- **C. IO + 哨兵 + 卸载**：为每个节点保留常驻哨兵才能知道何时回来；N 个哨兵仍是 N 个 DOM，且回调异步、配置不可变、首帧不可用。**不推荐**。
- **D. 混合**：数学决定挂载；IO 只用于可见节点内的图片懒加载/解码预热。可选，但不是剔除本身。

#### 6.2 API 与默认值建议

```ts
// CanvasView props（09 定稿）
cull?: false | {
  /** 屏幕 px；内部按 /scale 转为图坐标。缺省 200。 */
  overscanPx?: number;
  /** 可选强制挂载；active/focused/animating 由渲染层自动并入。 */
  pinnedIds?: readonly string[];
};
```

- 默认 `false`，存量零变化；与 React Flow / Svelte Flow 的 opt-in 默认一致。宿主观察窗显式开启。
- `overscanPx` 默认 **200 屏幕 px**。理由：约等于 1x 下默认节点宽（160）加一档间隙，能在节点进入视口前完成挂载/图片解码；同时不会像“一屏 overscan”那样把常驻 DOM 翻几倍。可配 0–600；若宿主节点组件很重、平移很快，300–400 更稳，但常驻 DOM 增加。
- 用屏幕 px 而不是图 px：视觉缓冲在所有缩放档一致；代价是 scale=0.1 时 200px = 2000 图单位，低缩放档可能多挂很多节点——但低缩放档本来就有大量节点可见，剔除收益本就下降。若 09 担心极端值，可把图坐标扩张 clamp 到“视口图宽/高的一倍”以内。
- 只自动 pin：`activeDescendant` 对应节点、`document.activeElement` 所在节点、打开中的标题编辑/右键菜单目标、正在 enter/out 的节点、拖拽中的 reroute/连线起点。**不默认 pin 整个选区**：选区是 kernel 状态，完全离屏的选中节点不需要 DOM；否则 Ctrl+A 会让剔除失效。若宿主需要“选中即保留”，用 `pinnedIds` 显式表达。

#### 6.3 纯函数形状（kernel，零 DOM）

```ts
visibleGraphRect(viewport: CanvasViewport, size: Size, overscanPx: number): Bounds;
visibleNodes(source: DefSource, nodes: readonly CanvasNode[], rect: Bounds): CanvasNode[];
visibleEdges(
  world: PortWorld,
  edges: readonly CanvasEdge[],
  rect: Bounds,
  opts: { padPx: number; scale: number },
): CanvasEdge[];
visibleGroups(groups: readonly CanvasGroup[], rect: Bounds): CanvasGroup[];
```

- 全部是 O(N) 矩形/包围盒判断；返回输入顺序的子序列，保证 keyed each 的键稳定。
- 选择/锁/校验/`nodeStates` 不进纯函数；它们与剔除正交。
- 结果内容不变时返回同一引用（tldraw 的 Set 复用先例），避免 Svelte derived 触发无谓更新。

#### 6.4 可验收指标（09 定稿时写进验收面）

1. 纯函数：矩形相交含贴边；overscan 四向扩张；负坐标/零尺寸/折叠节点/未注册型；空图；`scale` 为 min/max 时公式不炸。
2. 边：两端都在视口外但路径横穿 → 挂载；reroute 在视口内、两端在外 → 挂载；整条路径在 overscan 外 → 不挂载；箭头 padding 边界（贴边 1px）不漏。
3. 组：相交即挂载；组内无可见节点但组框在视口内 → 挂载；面包屑不受影响。
4. jsdom DOM 计数：5000 节点假数据、1280×800、scale=1、overscan=200；断言 `data-fl-mounted-node-count` 远小于 5000 且等于纯函数结果；移到另一区域再移回，挂载数回到基线（无泄漏/无累积）。
5. 性能预算：10k 节点纯筛选 p95 ≤ 2ms（`nodeSize` 缓存后；未缓存先以 5k/≤2ms 为门槛）；平移/缩放时无 `getBoundingClientRect` 调用；`edgeJump` 开启时剔除先于 O(E²) 检测。
6. 动画：cull 卸载零 outro；重新进入零 intro；图删除且可见恰一次 outro；历史首屏零 intro；`prefers-reduced-motion` 不影响剔除集合（只影响动画）。
7. a11y/交互：`aria-activedescendant` 目标始终有 DOM；聚焦控件所在节点不被剔除；打开中的标题编辑/右键菜单目标不被剔除。
8. 默认关：cull 关闭时挂载数 = `graph.nodes.length`，既有测试零变化；`data-fl-node-count` 语义保持“图总数”。

#### 6.5 09 需要一并定死的边界

- 首帧容器尺寸未知或 0×0：**fail-open 渲染全部**，避免空画布/既有 jsdom 测试崩；尺寸发布后再收窄。超大图首帧全量挂载的成本要单列（必要时宿主传初始尺寸）。
- `viewSize` 的订阅：`controller.viewSize.subscribe` 是旁挂通道，不进 `controller.subscribe`；derived 必须同时依赖它，否则 resize 后剔除集合不更新。
- 选中但完全离屏：默认不 pin；只在 a11y/编辑/动画需要时 pin。
- `nodeStates`：剔除期间的状态更新不落到 DOM，重新挂载时 action 读最新袋；不要在剔除层缓存状态。
- 子图导航：按当前容器图剔除；`knownIds` 按导航路径分桶，进入新容器视为历史（全量 known、零 intro）。
- 只读/锁/连接规则：kernel 面，不受剔除影响；剔除不能改变 `getState()`、undo、序列化。
- 内存：剔除只压 DOM；图模型、`nodeStates` 袋、图片解码缓存仍会增长。长直播流需要宿主侧 LRU/裁剪；这与 map 的 “Not yet specified / 图片解码复用与内存上限” 一致。
- SSR/jsdom：`ResizeObserver` 可能不存在（`view-size.ts:66-67` 已容错）；cull 路径不得依赖 `IntersectionObserver`/`getBoundingClientRect`。

### 7. 主要来源

- React Flow: https://reactflow.dev/api-reference/react-flow ；源码 `packages/react/src/types/component-props.ts`、`hooks/useVisibleNodeIds.ts`、`hooks/useVisibleEdgeIds.ts`、`packages/system/src/utils/graph.ts`、`packages/system/src/utils/edges/general.ts`（GitHub `xyflow/xyflow@main`）。
- Svelte Flow: https://svelteflow.dev/api-reference/svelte-flow ；源码 `packages/svelte/src/lib/store/visibleElements.ts`、`store/initial-store.svelte.ts`、`container/SvelteFlow/types.ts`。
- LiteGraph.js: https://github.com/jagenjo/litegraph.js/blob/master/src/litegraph.js （`computeVisibleNodes`、`drawConnections`、`computeVisibleArea`、group 绘制）。
- tldraw: https://tldraw.dev/sdk-features/culling 、https://tldraw.dev/sdk-features/performance ；源码 `packages/editor/src/lib/editor/derivations/notVisibleShapes.ts`、`editor/Editor.ts`。
- Excalidraw: https://github.com/excalidraw/excalidraw/blob/master/packages/excalidraw/scene/Renderer.ts 、`packages/element/src/sizeHelpers.ts`；https://github.com/excalidraw/excalidraw/pull/10069 。
- IntersectionObserver: https://developer.mozilla.org/en-US/docs/Web/API/IntersectionObserver 、https://developer.mozilla.org/en-US/docs/Web/API/IntersectionObserver/rootMargin 、https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API 、https://w3c.github.io/IntersectionObserver/ 。
- CSS transforms 与 bounding box: https://drafts.csswg.org/cssom-view/#dom-element-getboundingclientrect 。
- Svelte 动画: https://svelte.dev/docs/svelte/transition 、https://svelte.dev/docs/svelte/in-and-out 、https://svelte.dev/docs/svelte/animate 、https://svelte.dev/docs/svelte/each 。
