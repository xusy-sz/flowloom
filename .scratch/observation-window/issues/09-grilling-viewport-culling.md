Status: resolved
Type: grilling
Claimed by: deepseek/deepseek-flash @ 2026-10-30
Resolved: 2026-10-30
Blocked by: 02, 04, 05

# 视口剔除策略

## Question

定剔除 API 与口径（吃 02 号研究 + 04/05 落地形状）。要定死的面：

1. **开关与参数**：`CanvasView` `cull` prop（`false | { overscan?: number }`）？默认关（存量零变化）；overscan 单位=屏幕 px 还是图 px。
2. **剔除口径**：节点按矩形与视口图矩形相交；边按任一端点可见 / 两端可见 / 路径包围盒；组按相交；选中/聚焦节点是否强制挂载（避免点选后消失）。
3. **筛选时机**：视口变化时纯函数筛选（`visibleNodes(viewport, source, nodes, overscan)`）vs 每帧；与 `nodeStates` / 锁 / 动画的交互。
4. **动画冲突**：剔除=卸载时 out 动画是否播；重新进入是否重播 enter；「新事件才动画」如何不被剔除破坏。
5. **子图**：当前容器视图内剔除（子图导航不特殊化）；组框/面包屑不受影响。
6. **验收面**：几千节点假数据下的 DOM 计数读数；jsdom 单测纯函数口径；playground 压力页（可选）。

产出写进 `## Answer`：API 类型签名 + 剔除口径表 + 边界清单。

## Answer（2026-10-30 用户逐题裁定）

> 已核 02 研究、04/05 定稿与本仓工作树（2026-10-30）。七道题逐题裁定，口径完整可实施；
> 低缩放低配层**不在本票**，转 19 号票（见 §9）。

### 0. 裁定记录

| # | 问题 | 裁定 |
|---|---|---|
| A1 | 选中但离屏 | **卸**：圈外卸载；选区住 kernel，回来重挂，选中态照旧 |
| A2 | 保留圈档位 | **实心**：圈内完整节点（02 的 overscan 形状），低配圈转 19 |
| A3 | focus 集合 | **不钉**：按空间规则走；宿主需常驻用 `pinnedIds` 点名 |
| A4 | 钉住集 | **只为正确性钉**：读屏锚点、编辑中、连线/reroute 手势、动画 run、`pinnedIds`；无按状态钉的口子 |
| B | 边剔除顺序 | **粗筛先行 + id→node 索引**：先算包围盒、候选边才算锚点与路径；`PortWorld` 加可选索引字段消 O(E×N) |
| C | 动画身份 | **不建 knownIds 账本**：05 的 run 门逐条覆盖 |
| D | 对外面 | **完整档**：`cull?: boolean \| CullOptions`（`overscanPx` 缺省 200、`pinnedIds` 宿主可配）+ 两个挂载计数属性 + `playground/cull.html` 压力页 |
| E | 低缩放低配层 | **单独立票、进本版**：19（grilling）+ 20（实装）；15 只做剔除 |

「开放世界加载逻辑」的落点四条：近处全量、外圈预挂、圈外卸载；不做分帧加载队列；
不做迟滞/停留（出圈即卸）；不做 LOD（v1 实心圈，低配见 19）。

### 1. API（全部住渲染层，kernel 零 DOM 红线不破）

```ts
// CanvasView props（视觉旁挂面先例：edgeShape / edgeJump / nodeStates 同款）
cull?: boolean | CullOptions;   // 缺省/不传 = 关；true = 全套缺省

export interface CullOptions {
  /** 视口外保留圈，**屏幕 px**，缺省 200；clamp [0, 2000]。 */
  overscanPx?: number;
  /** 宿主强制挂载的节点/边 id（常驻项——宿主自管语义）。 */
  pinnedIds?: readonly string[];
}
```

- **默认关**：不传 `cull` 时 DOM 与今天逐字相同（存量测试零变化）。
- **宿主可配**：`cull: true` 走全套缺省；对象档可改圈大小 `overscanPx` 与常驻项
  `pinnedIds`。缺省值只是起点，不是写死的观感——库是组件，不是成品。
- **screen px 不是图 px**：LiteGraph 用图单位，scale=0.1 时 20 图单位只剩 2 屏幕 px，
  是 02 §5 记档的反面教材；视觉缓冲必须在所有缩放档一致。
- **没有 controller 面**：不加 `setCull`/`isCulled`——剔除是纯声明式渲染旁挂面（`edgeJump`
  同款），不进图数据、undo、序列化、`semanticHash`，也不进 `getState()`。
- `pinnedIds` 同时匹配节点与边 id（同名 id 不冲突：节点 id 与边 id 各自命名空间，交集
  无害——两处都钉）。

### 2. 内核纯函数（`src/kernel/cull.ts`，零 DOM / 零 Svelte / 零依赖）

```ts
/** 视口图矩形；size 非正或 scale 非正 → undefined（不可判定＝调用方 fail-open）。 */
export function visibleGraphRect(
  viewport: CanvasViewport,
  size: Size,
  overscanPx: number,
): Bounds | undefined;

/** 闭区间相交（含贴边——LiteGraph overlapBounding 同向，避免贴边闪一下）。 */
export function rectsIntersect(a: Bounds, b: Bounds): boolean;

/** 输入序子序列（keyed each 键稳定）；pinned 恒收入。 */
export function visibleNodes(
  source: DefSource,
  nodes: readonly CanvasNode[],
  rect: Bounds,
  pinned?: ReadonlySet<string>,
): CanvasNode[];

export function visibleGroups(groups: readonly CanvasGroup[], rect: Bounds): CanvasGroup[];

export interface EdgeCullOptions {
  /** 箭头/描边/桥弧的屏幕恒定余量，缺省 EDGE_CULL_PAD_PX=20；内部 /scale 折图单位。 */
  padPx?: number;
  scale: number;
  /** 节点矩形表（`visibleNodes` 同趟可产——省第二遍 nodeSize；缺省内部自建）。 */
  nodeRects?: ReadonlyMap<string, Rect>;
  pinnedEdgeIds?: ReadonlySet<string>;
}

export function visibleEdges(
  world: PortWorld,
  edges: readonly CanvasEdge[],
  rect: Bounds,
  opts: EdgeCullOptions,
): CanvasEdge[];
```

- 公式与 `viewport.ts` 文件头同一约定（`screen = (graph − offset) × scale`）：
  `minX = offsetX − overscanPx/scale`，`maxX = offsetX + size.width/scale + overscanPx/scale`，
  y 同式。**不在节点循环里做 `screenToGraph`/`graphToScreen`**——直接比较图坐标。
- **节点索引（裁定 B）**：`PortWorld` 增可选 `nodeIndex?: ReadonlyMap<string, CanvasNode>`；
  `portAnchor` 命中索引即 O(1)、未传回退线性 `find`（内核加法、向后兼容）；
  `linkRenderModel` 每趟建一次，粗筛与锚点查找共用——全可见时不再付 O(E×N)。
- 结果内容不变时返回同一数组引用（tldraw Set 复用先例，02 §5）——可选优化，15 视实测。
- 纯函数不碰：选区、锁、校验单、`nodeStates`、只读——全部与剔除正交（§8）。

### 3. 剔除口径表

| 对象 | 口径 | 备注 |
|---|---|---|
| 节点 | `nodeSize(source,node)` 矩形 ∩ 剔除矩形（闭区间）；pinned 恒在 | 折叠 / content 档 / 未注册型全走 `nodeSize` 单一源，第一帧即精确（不需要测量兜底） |
| 边 | `bbox(两端节点矩形 ∪ reroute 点)` 外扩 `padPx/scale` ∩ 剔除矩形 | **先于** `edgeWaypoints`/路径串；不按「任一端点可见」或「两端可见」——两种都会漏掉横穿视口的长边（02 §0.2）；节点查找走 §2 的索引（裁定 B） |
| 端口点 | 只给可见节点 | 被剔除节点的端口点不可能在视口内 |
| 中继点 | 只给可见边；拖拽中的 reroute 边 pin | 跟边可见性 |
| 组框 | `group` 矩形 ∩ 剔除矩形 | 不看成员可见性；面包屑在 `.fl-world` 外，不受影响 |
| 拖线预览 / 框选矩形 | 恒渲染 | 手势面不进剔除 |
| 跨线桥 | 只对可见边两两检测 | O(E²) 只吃可见集，语义也正确（不可见交叉不需要桥） |

**边余量修正（对 02 §3.2 的 `7.55/scale`）**：箭头底边从输入锚点向上游延伸满
`ARROW_LENGTH=11`（`link-render.ts:135-154`），竖边或右→左的边会越出「两端节点矩形并集」；
再叠跨线桥弧半径 7（`edge-jump-path.ts:13`）与描边半宽 1.5，取
`EDGE_CULL_PAD_PX = 20`（屏幕 px，`= 11 + 7 + 1.5 + 余量`）。`7.55` 只覆盖了箭头半高+描边，
贴边时会漏箭头。

### 4. 钉住集（裁定：只为正确性钉）

| 来源 | 为什么 |
|---|---|
| `aria-activedescendant` 锚点节点 | a11y 硬要求：引用的 DOM id 必须存在（02 §1） |
| 标题编辑目标（`titleEdit.open.nodeId`） | 浮层编辑器还在，节点不该消失 |
| 连线手势起点节点（`link.gesture.origin.nodeId`） | 拖线中 |
| reroute 拖拽边（`reroute.edgeId`） | 拖点中 |
| 动画 run 的 `nodes` / `edges` / `removedNodes` / `removedEdges` | 05 §7 接缝；run 结束解除 |
| 宿主 `pinnedIds` | 逃逸口（宿主自己的常驻语义） |

**不钉**：选区（kernel 状态，离屏不需要 DOM；Ctrl+A 会让剔除退化为全量）、07 的 focus
集合（纯呈现覆盖，离屏成员无视觉）、`nodeLocks`、`readOnly`。宿主确需「选中即保留」时用
`pinnedIds` 显式表达——这是它存在的理由。

### 5. 与其它票的接缝

1. **04 富节点**：内容组件随节点卸载/重挂，库不给信号（04 §5）；重挂＝新组件实例，图片
   加载/占位/缓存归宿主。`nodeStates` 袋按 id 常驻，重挂读最新袋，剔除层不缓存状态。
2. **05 动画（裁定：不建账本）**：入场只对「本批 run 的 id」非零——
   - 剔除导致卸载：id 不在 `run.nodes` 也不在 `run.removedNodes` → `duration: 0`，零 outro；
   - 重进视口：id 不在当前 run → 零 intro；
   - 图删除且可见：在 `removedNodes` → 恰一次 outro；删除但已剔除 → 零 outro；
   - run 期间被剔除：05 已裁定 run 的 id 一律 pin。
   02 §4.3 的 `knownIds` 账本因此多余：它要防的三件事（重进重播、剔除播退场、历史瞬现）
   05 的 run 门逐条覆盖，再叠一层只会多一套要同步的身份判据。
3. **07 focus/dim**：逐元素查表，只作用于已挂载元素；不 pin、不改变剔除集合。
4. **08 只读**：正交。只读不 pin、不关剔除；剔除不改任何写权限。
5. **10 增量布局**：布局改图不改视口，剔除集合随图变自重算；不触发动画（05 §7）。
6. **12 实装**：15 读 12 的 run 状态做 pin——渲染层内部读口，不加公共 API。
7. **导出**：`export-image`/`export-node` 从图模型拼 SVG（全仓零 `getComputedStyle` 纪律，
   已核），不经节点 DOM——**剔除不影响导出**。

### 6. 渲染接线

- **新模块 `src/svelte/cull.svelte.ts`**（`placement.svelte.ts` / `title-edit.svelte.ts`
  先例）：`CanvasView.svelte` 现 399 行贴 400 红线，接线必须外置。输入＝`cull` prop、
  graph、viewport、viewSize、钉住集读取器；输出＝`nodes` / `groups` / `edgeCull`。
- `CanvasView` 新增 `viewSize` 镜像（Minimap 先例：`$state(controller.viewSize.get())` +
  `$effect` 订阅——发布/订阅时序无关，订阅即现值校正）。
- `CanvasNodes` 新 prop `nodes: readonly CanvasNode[]`（each 迭代它；`graph` 仍供
  registry 源与 subgraphs）。
- `CanvasLinks` 新 prop `cull?: EdgeCullOptions & { rect: Bounds }`；`link-render` 的
  `extras.cull` 在其中过滤边与端口点、跨线桥只吃可见集。
- 计数属性：`data-fl-node-count` **语义不变**（图总数）；新增
  `data-fl-mounted-node-count`（`.fl-canvas` 根）与 `data-fl-mounted-edge-count`
  （`.fl-edges` svg 上读 `links.edges.length`——不必把边视图提到 CanvasView）。
- 筛选时机：`$derived`，依赖 viewport / graph / viewSize / cull / pinned 任一变化；
  **无 rAF 循环**。平移即每 pointer 事件重算，O(N)（02 §2.2 量级参照）。

### 7. 验收面（15 号的实装验收）

1. **纯函数**：闭区间贴边；四向 overscan 扩张；负坐标 / 零尺寸 / 折叠 / content 型 /
   未注册型；空图；scale 取 min/max 不炸；size 0×0 → `visibleGraphRect` 返回 undefined。
2. **边**：两端都在视口外但路径横穿 → 挂载；reroute 在视口内、两端在外 → 挂载；
   整条在 overscan 外 → 不挂载；pad 边界（贴边 1px）不漏箭头与桥弧。
3. **组**：相交即挂载；组内无可见节点但组框在视口内 → 挂载；面包屑不受影响。
4. **jsdom**：5000 节点、1280×800、scale=1、overscan=200；`data-fl-mounted-node-count`
   ≪ 5000 且 === 纯函数结果；平移到另一区域再移回 → 计数回基线（无泄漏/无累积）；
   `cull` 不传 → 挂载数 === 图总数、既有测试零变化。
5. **性能**：10k 节点纯筛选 p95 ≤ 2ms（先以 5k ≤ 2ms 为门槛）；cull 路径零
   `getBoundingClientRect`、零 `IntersectionObserver`；`edgeJump` 开启时跨线桥只吃可见集。
6. **动画**：cull 卸载零 outro；重进零 intro；图删除且可见恰一次 outro；删除但已剔除
   零 outro；历史首屏零 intro（测试切分沿用 05 §8 的 jsdom 面）。
7. **a11y/交互**：`aria-activedescendant` 目标恒有 DOM；编辑/连线/reroute 手势目标不消失。
8. **压力页 `playground/cull.html`（裁定 D）**：4k–6k 假数据 + 剔除开关 + overscan 滑杆
   + total / mounted / visible-edges / 帧耗时读数；喂 15 的实测与 18 的手册截图。

### 8. 边界清单

- **默认关**：不传 `cull` → 零变化（DOM 逐字同今天）。
- **fail-open**：`viewSize` 未发布或 0×0 → 全量挂载（jsdom/首帧/嵌入晚布局不炸）；
  尺寸发布后收窄。超大图首帧全量成本由宿主控制（先给尺寸或先小图）。
- **无停留窗口**：出 overscan 立即卸载，无 linger/无迟滞；200px 吸收边界震荡。
- **只压 DOM**：图模型、`nodeStates` 袋、图片解码缓存不降；长流内存上限归宿主
  （map 的 Not yet specified「图片解码复用与内存上限」不变）。
- **子树**：按当前容器图剔除；子图导航天然按新容器重算；无跨容器身份账本。
- **事件/命中/选区/锁/校验/只读/undo/序列化**：全在 kernel 全图面，剔除不可见；
  Ctrl+A 仍选全图（含剔除项），框选只能选到看得见的——都是既有语义。
- **多 CanvasView 共享 controller**：各自 `cull` prop、各自 viewSize 镜像，无共享模块态。
- **SSR/jsdom**：不依赖 `ResizeObserver`/`IntersectionObserver`/`getBoundingClientRect`
  （view-size 既有容错覆盖 RO）。
- **低缩放全见**：scale=0.1 时几乎全图可见，剔除收益自然下降；裁定 B 的节点索引把
  锚点查找从 O(E×N) 降到 O(E)，但**仍会挂载全量完整节点**（3000 个内容组件，含图片）——
  这是 19 号票（缩放档低配）要补的口子，本票不承诺。

### 9. 不做（本版划出）

- 空间索引（quadtree/网格）——千级 O(N) 够用，实测超预算另立。
- **缩放档低配渲染（LOD / 低配圈）——转 19 号票，进本版；15 不背。**
- `display:none` 兼容档（tldraw 档：DOM 不降，违背长流目标）。
- IntersectionObserver 哨兵档、独立的图片预热回调（圈内实心挂载已覆盖预挂，预热归宿主）。
- 剔除调试可视化面板、per-node 剔除策略、子图特殊化。

### 10. 术语（已写进 `GLOSSARY.md`，2026-10-30）

**视口剔除**、**剔除矩形**、**保留圈**、**挂载数**、**钉住**——五条已落表（「渲染与视口」节）。
低配相关术语（低配档 / 缩放档）归 19 号票定案时写，不预支。
