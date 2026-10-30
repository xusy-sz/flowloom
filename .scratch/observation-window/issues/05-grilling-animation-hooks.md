Status: resolved
Type: grilling
Blocked by: 01
Claimed: xusy-sz 2026-10-29
Resolved: 2026-10-29

# 动画钩子

## Question

定动画 API（吃 01 号研究与 06 号手感原型）。要定死的面：

1. **形态**：`CanvasView` 声明式 `animation` 配置 vs `controller.animate(plan): Promise` vs 两者；哪些归渲染层（DOM 过渡）、哪些归内核（纯几何计划）。
2. **新增/退场识别**：库如何判定「新增节点」（前后图 id 差集）与「退场节点」（keyed each 删除）；`applyExternal` 整包替换下是否可靠；历史冷启动（G9）如何一次性瞬现。
3. **序列化**：`await` / 回调的形状；宿主如何编排「边生长 → 节点淡入 → 镜头跟随」；单步失败/中断（用户接管）怎么收口。
4. **边生长**：`stroke-dasharray` 揭示 vs 端点插值；只对新增边还是可点名；与四型边形状/跨线桥/箭头的兼容。
5. **镜头缓动**：`centerViewportOn` + tween；时长/缓动/缩放目标可配；是否与节点动画同时间线；用户滚轮/拖拽是否立即接管（打断动画）。
6. **关闭档**：`animation: none`、`prefers-reduced-motion`、只读/剔除下的行为；默认值保证存量零变化。
7. **验收面**：jsdom 可测的是「计划生成/状态机」，真动画手感归 06；给出测试切分。

产出写进 `## Answer`：API 类型签名 + 语义 + 时序图（文字版）+ 边界清单。

## Notes（2026-10-29 用户裁定）

配置面是一等公民，不是写死的成品观感：本票必须给出覆盖 06 原型全部三段参数（边 / 节点 / 镜头 + 关档 / 减动）的公开配置面，可序列化（能整包从调参台复制进 `CanvasView`），并带版本化默认值。06 原型保留为调参台种子；「调参台产品化 + 一键回贴」是发布后 DX，不阻塞本票。

**06 已定稿（2026-10-29）**：默认值见 06 的 `## Answer`——端点 600ms / 节点 opacity 340ms linear、重叠 35% / stagger 0 / 镜头 1000ms·ease-out·与边同步 / zoom 0.86·落点 50%。本票直接消费这组默认值，不重开手感；API 需保留 dash、stagger、offset、关档等选项。语义钉子（overlap 口径、focus/飞行时长）也在 06 的 Answer 里。

## Answer（2026-10-29 用户定稿）

八问拍板：**Q1 门带糖 + 自由飞行 / Q2 分组嵌套 / Q3 `camera.focusDuration` 独立 460ms /
Q4 退场淡出不 await / Q5 offset 从入边邻居质心 / Q6 `camera.when` 缺省 `always` /
Q7 飞行参数走 plan 显式 / Q8 给了配置即开**。

术语（已写进 `GLOSSARY.md`）：**动画配置**、**入场动画**、**动画运行**、**镜头飞行**、
**揭示方式**、**重叠**、**错峰**、**关档**、**入场延迟**。

### 1. 形态与挂载点

三层，和 01 §5.1 的推荐 C 一致，但入口收敛成两条：

- **配置面（声明式）**：`CanvasView` 新 prop `animation?: AnimationConfig`——纯数据、可序列化、
  带 `version`；视觉旁挂面先例（`edgeShape` / `edgeJump` / `labels` / `nodeStates` 同款）。
  改 prop 即时生效，但**只影响下一次 run**（Svelte 过渡参数在过渡开始那刻求值并被缓存，
  01 §1.1）——这与调参台的预期一致，不需要热重启当前动画。
- **触发面（命令式，两个入口）**：
  - 入场：`applyExternal(g, { animate: true })` / `applyExternalGraph(g, { animate: true })`
    ——**唯一的入场触发点**，同步武装 run 并返回 `Promise<AnimationResult>`；不传即历史灌入/静默。
  - 飞行：`controller.animate(plan, opts?)`——只做镜头飞行（点节点、逐列、回最新），不动图。
- **不做**自动档（config `auto`）：库分不清历史与直播，漏关一次就是整段历史全场淡入（Q1）。
- **不做**公开变更回执（receipt）：入场目标由外部门在应用同一批变更时自己算出，
  宿主不需要拿到 id 名单；少一个公共类型。回执若日后有独立需求再立票。
- **不做**「点名重播入场」：重播的 DOM 已是挂载态，是另一条渲染路径，v1 不背（见边界清单）。

内核 / 渲染层分工（红线：kernel 零 DOM 零 Svelte）：

| 面 | 归属 | 内容 |
|---|---|---|
| 配置归一 | kernel | `resolveAnimationConfig`（缺省合并、枚举守卫、clamp） |
| 时间线编译 | kernel | `compileEntryTimeline`（纯算术：三段绝对起止） |
| 镜头目标与插值 | kernel | `entryCameraViewport`、`tweenViewport`、`viewportFocus` |
| 位移向量 / 边前缀 | kernel | `entryOffsetVector`、`partialEdgePoints`、`ANIM_EASING` |
| 入场/退场 | 渲染层 | keyed `{#each}` 的 `transition:`（唯一能延后摘 DOM 的机制） |
| 边生长 / 箭头 | 渲染层 | 自有 rAF 按弧长改写 `d`（端点档）或 `stroke-dashoffset`（dash 档） |
| 镜头缓动 | 渲染层 | rAF 时钟 → 每帧 `controller.setViewport(...)`（零快照，不进 undo） |
| 驱动缝 | controller | `animationDriver` 单槽（`onLinkEmptyDrop` 先例：渲染层挂/卸时赋值/清空） |

`controller.animate` 与门糖都经 `animationDriver` 落到渲染层；**未挂 `CanvasView` 时**
改动照常应用、Promise 立即 resolve `{ completed: true, instant: true }`（无头/测试环境可跑）。

### 2. API 类型签名

```ts
// src/kernel/animation.ts（新模块：纯数据 + 纯函数，零 DOM / 零 Svelte / 零依赖）
export type EaseName = 'linear' | 'outCubic' | 'inOutCubic' | 'spring';
export type AnimationMode = 'full' | 'none' | 'system';
export type EdgeReveal = 'endpoint' | 'dash';
export type NodeEntryStyle = 'opacity' | 'offset';
export type CameraDelay = 'parallel' | 'afterEdges' | 'afterNodes';
export type CameraWhen = 'always' | 'ifNeeded';

export interface AnimationConfig {
  version?: 1;
  /** 缺省 'full'；'none' = 宿主总开关，'system' = 跟系统减动。零变化不靠这里——
   *  不传 `{ animate }` 就没有 run（§3/§9）。 */
  mode?: AnimationMode;
  /** 入场预备拍（ms），缺省 320（06 时间线的 edgeStart）。 */
  entryDelay?: number;
  edge?: {
    duration?: number; // 600
    reveal?: EdgeReveal; // 'endpoint'
    easing?: EaseName; // 'outCubic'
    /** 箭头在边轨道末段的淡入窗口（视觉进度比例），缺省 0.12。 */
    arrowFade?: number;
  };
  node?: {
    duration?: number; // 340
    style?: NodeEntryStyle; // 'opacity'
    /** offset 档的起始位移量（px），缺省 14；opacity 档不生效。 */
    offset?: number;
    easing?: EaseName; // 'linear'
    /** 相对 edge.duration 的比例，缺省 0.35（口径见 §4）。 */
    overlap?: number;
    /** 同批新增节点逐个延迟（ms），缺省 0。 */
    stagger?: number;
    /** 退场淡出时长（ms），缺省 = duration；**不计入入场 Promise**。 */
    exitDuration?: number;
  };
  camera?: {
    enabled?: boolean; // true
    when?: CameraWhen; // 'always'
    mode?: 'pan' | 'zoom'; // 'zoom'
    /** **绝对**目标缩放（不是倍数），缺省 0.86。 */
    scale?: number;
    /** 目标中心落在屏幕宽度的比例，缺省 0.5；y 恒居中。 */
    anchor?: number;
    duration?: number; // 1000
    easing?: EaseName; // 'outCubic'
    delay?: CameraDelay; // 'parallel'
    /** animate 飞行的缺省时长（ms），缺省 460。 */
    focusDuration?: number;
  };
}

/** 归一后的配置：三段嵌套皆必填、段内字段全必填（resolve 缺省填满）。 */
export interface ResolvedAnimationConfig { /* 三段全展开，无可选键 */ }

export const ANIMATION_CONFIG_VERSION = 1;
/** 缺省 == 06 定稿 params（逐字，見 §4 映射表）。 */
export const ANIMATION_DEFAULTS: ResolvedAnimationConfig;

/** 缺省合并 + 枚举守卫（坏字面量回落缺省——词表宿主数据不设信先例）+ 数值 clamp。
 *  不读 matchMedia（'system' 在 run 开始时惰性探针，见 §6）。 */
export function resolveAnimationConfig(config?: AnimationConfig): ResolvedAnimationConfig;

export interface AnimationTimeline {
  edgeStart: number;
  edgeEnd: number;
  nodeStart: number;
  nodeSpacing: number; // = stagger
  nodeEnd: number;
  camStart: number;
  camEnd: number;
  total: number; // max(edgeEnd, nodeEnd, camEnd)——不含调参台的 500ms 停住
}
export function compileEntryTimeline(
  config: ResolvedAnimationConfig,
  nodeCount: number,
): AnimationTimeline;

/** 镜头目标：anchor 落点 + 绝对缩放 + y 居中；'ifNeeded' 且目标已完整可见 → undefined。 */
export interface CameraTargetInput {
  rect: Bounds;
  size: Size;
  current: CanvasViewport;
  config: ResolvedAnimationConfig;
  limits: ViewportLimits;
}
export function entryCameraViewport(input: CameraTargetInput): CanvasViewport | undefined;

/** 任意飞行的目标视口（点/矩形/并集矩形同一条路）。 */
export function viewportFocus(input: CameraTargetInput & { scale?: number; anchor?: number }):
  | CanvasViewport
  | undefined;

/** 屏幕平移空间（cam = -offset × scale，d3-zoom 口径）线性插值——与 06 原型同一条路径；
 *  **不是** offset 空间插值（那个会走出弧线）。 */
export function tweenViewport(from: CanvasViewport, to: CanvasViewport, t: number): CanvasViewport;

/** offset 档出发方向：入边邻居质心 → 节点中心的单位向量；无入边 → (-1, 0)。 */
export function entryOffsetVector(
  node: CanvasNode,
  graph: CanvasGraphState,
  source: DefSource,
): Point;

/** 边生长端点档：按弧长取折线前缀（bezier 采样 64 段）。t=0 单点、t=1 全点。 */
export function partialEdgePoints(a: Point, b: Point, shape: EdgeShape, t: number): Point[];

export const ANIM_EASING: Record<EaseName, (t: number) => number>;
```

```ts
// src/svelte/controller-types.ts —— 新增公共面
export type FlyTarget =
  | { kind: 'ids'; ids: readonly string[] } // 节点并集包围盒
  | { kind: 'point'; x: number; y: number } // 图坐标
  | { kind: 'rect'; x: number; y: number; width: number; height: number };

export interface FlyPlan {
  to: FlyTarget;
  /** 绝对目标缩放；缺省=保持当前（纯平移，Q7）。 */
  scale?: number;
  /** 落点比例（屏幕宽度），缺省 camera.anchor；y 恒居中。 */
  anchor?: number;
  /** 缺省 camera.focusDuration（460）。 */
  duration?: number;
  /** 缺省 camera.easing。 */
  easing?: EaseName;
}

export interface AnimationResult {
  /** 所有视觉轨道到达终点。用户接管镜头也算 true（内容轨没被打断）。 */
  completed: boolean;
  /** completed=false 时：aborted（signal）/ superseded（新 run 顶替）/ disposed（视图卸载）。 */
  reason?: 'aborted' | 'superseded' | 'disposed';
  /** 镜头轨被用户手势接管（视口保持用户值，内容轨照常走完）。 */
  cameraInterrupted?: boolean;
  /** 关档 / 减动 / 空目标 / 无渲染层：0ms 收尾。 */
  instant?: boolean;
}

export interface EntryRunOptions {
  /** 本批是否跟镜头，缺省 true。 */
  camera?: boolean;
}

export interface AnimatedApplyOptions {
  animate: true | EntryRunOptions;
  /** 取消本批动画（图照常应用，Promise resolve reason:'aborted'）。 */
  signal?: AbortSignal;
}

// CanvasController 新增方法（重载：不带 animate 的调用保持 void——存量零变化）
applyExternal(changes: ExternalChangeSet): void;
applyExternal(changes: ExternalChangeSet, options: AnimatedApplyOptions): Promise<AnimationResult>;
applyExternalGraph(graph: ExternalGraph): void;
applyExternalGraph(graph: ExternalGraph, options: AnimatedApplyOptions): Promise<AnimationResult>;

animate(plan: FlyPlan, opts?: { signal?: AbortSignal }): Promise<AnimationResult>;

/** 视口缩放上下限（镜头目标夹取用；impl 已有 limits 字段，开放只读面）。 */
readonly viewportLimits: ViewportLimits;

/** 驱动缝（渲染层内部面，onLinkEmptyDrop 先例）：CanvasView 挂载时赋值、卸载时清空。 */
animationDriver: AnimationDriver | undefined;

export interface AnimationDriver {
  entry(targets: EntryTargets, options: EntryRunOptions): Promise<AnimationResult>;
  fly(plan: FlyPlan): Promise<AnimationResult>;
  abort(reason: 'aborted' | 'superseded' | 'disposed'): void;
}

export interface EntryTargets {
  nodes: readonly string[]; // 新增节点（不含保留型）
  edges: readonly string[]; // 新增边
  removedNodes: readonly string[]; // 退场淡出用（不计入 Promise）
  removedEdges: readonly string[];
  rect?: Bounds; // 新增节点并集包围盒（无新增节点 → undefined）
}
```

```ts
// CanvasView 新 prop
animation?: AnimationConfig;
```

### 3. 识别与触发

- **新增**：外部门在应用同一批变更时按 id 集求差——`after.nodes \ before.nodes`、
  `after.edges \ before.edges`；**退场**同理取反集。基准是**吸收后**的根态（含级联 prune），
  不是入口的变更单——被 prune 掉的 id 不进名单。
- **保留型**节点（子图占位等机器面）与任一端挂它的边一律不进名单（`isReservedNode` 先例）。
- **整包替换可靠**：`applyExternalGraph` 进门先 `diffExternalGraph` 再走变更单同一条执行路
  （01 §1.3 已核：key 是 id 不是对象引用；同批删掉又加回同 id = keyed reconcile 复用，
  不播进出场——这是要的语义，宿主换型应删旧加新两张单）。
- **历史冷启动（G9）**：不传 `{ animate }` 就没有 run，任何挂载/删除都是 0ms——
  与 Svelte「局部 intro 只在 block 已跑过时启动」的天然瞬现叠加（01 §1.2），首屏恒静默。
- **本地编辑不播**：`addNode` / `placeNode` / 粘贴 / 成组 / 转转子图都不触发动画
  （用户手势要即时；动画是直播流能力）。宿主若真要，得自己改图后调飞行——
  不留 `addNode({animate})` 这种口子。
- **零变化批**：`{ animate: true }` 但差集为空 → 不立 run，直接
  `{ completed: true, instant: true }`。

### 4. 时间线（文字版）与 06 映射

```
edgeStart = entryDelay                                  // 320
edgeEnd   = edgeStart + edge.duration                   // 920
nodeStart = edgeStart + edge.duration × node.overlap     // 530   ← 按「边时长」比例
lastStart = nodeStart + node.stagger × (n − 1)          // n = 本批新增节点数
nodeEnd   = lastStart + node.duration                   // 870
camStart  = parallel→edgeStart | afterEdges→edgeEnd | afterNodes→nodeEnd
camEnd    = camStart + camera.duration                  // 1320
total     = max(edgeEnd, nodeEnd, camEnd)               // 1320（Promise 在此 resolve）
```

- 第 i 个新增节点的进场窗口 = `[nodeStart + i × stagger, + node.duration]`；
  **错峰次序 = (y, x, id) 升序**（视觉上从上到下，确定性排序不依赖图数组序）。
- 箭头：边轨道视觉进度 `p ≥ 1 − edge.arrowFade` 起淡入（原型 0.88 → 12% 尾巴）。
- 6 的**重叠口径保留原样并写进文档**：`overlap` 乘的是**边生长时长**，不是视觉进度；
  边是 ease-out，0.35 时视觉上边已长出约 `1−(1−0.35)³ ≈ 72%`。库不改成视觉口径——
  改了等于把已定稿的默认值偷偷挪位。
- 06 的 500ms 停住只是调参台重播的尾巴，**不进库时间线**。

**06 params → 配置路径（一套词表，只做结构重排）**：

| 06 导出 | 库面 |
|---|---|
| `edgeDur` / `reveal` / `edgeEase` | `edge.duration` / `edge.reveal` / `edge.easing` |
| `nodeDur` / `nodeStyle` / `nodeOffset` / `nodeEase` | `node.duration` / `node.style` / `node.offset` / `node.easing` |
| `overlap` / `stagger` | `node.overlap` / `node.stagger` |
| `camMode` / `camScale` / `camAnchor` | `camera.mode` / `camera.scale` / `camera.anchor` |
| `camDur` / `camEase` / `camDelay` | `camera.duration` / `camera.easing` / `camera.delay` |
| （新增）`arrowFade` / `entryDelay` / `focusDuration` / `exitDuration` / `when` | 同名路径 |

### 5. 三条轨道的语义

**节点（入场）**：keyed each 上**无条件**挂一个库内 `transition:`（01 §1.1：指令不能条件挂），
params thunk 在过渡开始那刻读当前 run：

- 节点 id 在 `run.nodes` 里 → `{ duration: node.duration, delay: 该节点窗口起点 − 现在,
  easing: node.easing }`，`opacity` 0→1；`style:'offset'` 时另加 `transform` 位移
  （起点 = `entryOffsetVector × node.offset`，终点 0）。
- 不在 run 里 → `{ duration: 0 }`（同步收尾，DOM 结果与今天逐字相同）。

**节点（退场）**：删除项同一条 `transition:` 的 out 腿，**id 在 `run.removedNodes` 里才非零**
（`duration = node.exitDuration`）；run 期间与其无关的删除照旧 0ms——**不计入 Promise**
（Q4：不把宿主拖进「DOM 比状态多活一段」的时序）。`mode:'none'` 时 duration 0——退场也同步。

**边（生长）**：每条边是单 `<path>` 单 `d`（四型形状 + 跨线桥都在一个串里）。

- 端点档（默认）：rAF 按 eased 进度 `partialEdgePoints(...)` 取弧长前缀，重写 `d`；
  终态写回整条 `d`。与 `d` 的响应式重算**不打架**：真源仍挂在 `d` 属性上，动画帧覆盖它，
  真源变了下一帧按新几何重算前缀（镜头/剔除都不会在图变时插入）。
- dash 档：`pathLength="1"` + `stroke-dasharray="1 1"` + `stroke-dashoffset: 1→0`。
  06 标定（Chrome 148，五缩放比）：A 法（保留 `vector-effect`）**无需 ×scale**，直接用。
- **跨线桥开启时端点档退化为 dash**：桥的半圆弧由整条路径的交叉点决定，前缀会破桥形；
  dash 只动 dashoffset、路径本身不变。文档记档（`edgeJump` 与 `reveal:'endpoint'` 的组合）。
- 箭头是独立 `<path>`：按 `p ≥ 1 − arrowFade` 淡入（屏幕恒定三角形不受影响）。

**镜头**：rAF 时钟，`t = elapsed / camera.duration`，`tweenViewport(camFrom, camTo, ease(t))`，
每帧 `controller.setViewport(...)`——**状态驱动**：视口是唯一真源，剔除/focus/小地图
在飞行途中都读对值；`setViewport` 零快照，不污染 undo。

- `camFrom` = run 武装那一刻的视口；`camTo` = `entryCameraViewport(...)`。
- `camera.enabled:false` 或 `when:'ifNeeded'` 判为已可见 → 镜头轨不立（不为单条轨道等）。
- `scale` 夹在 `controller.viewportLimits` 内。
- **接管检测**：每帧写之前比对「上一帧我写入的视口 == 当前 `getViewport()`」；
  不等即视为外部写入（滚轮/拖拽/`fitView`/`navigateTo` 全覆盖）→ 停止镜头轨，
  视口留给用户值。比监听 wheel 更严：任何来源的接管都算。

### 6. Promise 与中断收口

- 只有一条 Promise，语义是「本批视觉轨道走完」（`total` 处 resolve）——宿主不编排分段，
  三段是同一条时间线的三个 offset（01 §5.1 的结论；06 的「三步」实际是镜头领跑）。
- **永不 reject**（01 §5.2：xyflow 把 resolve 绑在 d3 `'end'` 上，用户一滚轮就永久悬空——
  反面教材）。所有失败路径都是 resolve + `reason`。
- 新 run 顶替旧 run：旧 run 立刻 resolve `{ completed:false, reason:'superseded' }`，
  元素与视口就地停在当前值（新 run 从其当前值继续，不跳）。
- `signal.abort()`：所有轨道收尾到终态，resolve `{ completed:false, reason:'aborted' }`。
- `CanvasView` 卸载：rAF 停、视口保持、resolve `{ completed:false, reason:'disposed' }`。
- 用户接管镜头：resolve `{ completed:true, cameraInterrupted:true }`（内容轨没断）。
- `mode` 关档 / `'system'` 命中减动 / 目标 id 全不存在 / 无驱动层：`{ completed:true, instant:true }`。
- **`mode:'system'`**：run 开始时惰性探针 `globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches`
  （假值=不减动）；模块顶层不 import `svelte/motion`/不在模块求值期读 `matchMedia`（01 §3，
  jsdom 无实现）。命中 → 等同 `none`。`'full'` 不探针（宿主显式要动）。

### 7. 与其它票的接缝

- **09 视口剔除**：run 期间 `run.nodes` / 退场名单里的 id 一律 **pin**（不剔），
  动画结束解除；两端同在渲染层，共享 run 状态即可，不加公共 API。
- **07 focus/dim**：动画结束必须撤光 inline `opacity`/`transform`（Svelte 过渡自带收尾；
  自写 style 的要还原），否则压过宿主的 dim class。动画飞行途中压过 dim 是可接受的（文档记）。
- **08 只读**：动画与写操作无关——只读画布照常可播（宿主调 `{animate}` 即可）；不加开关。
- **10 增量布局**：重排不是外部门摄入，不触发动画（要动镜头请宿主自己调飞行）。
- **04 富节点**：透明度挂在节点根上，内容组件自然跟随；内容自身的加载/占位动画归宿主。
- **快照/undo**：动画零快照、零 `node.data` 写入、不进 `semanticHash`；`setViewport` 门已零快照。

### 8. 验收面（jsdom 可测 / 手感归 06）

**kernel 单测**

- `resolveAnimationConfig`：`undefined` 全等 `ANIMATION_DEFAULTS`（逐字段钉 06 值）；
  坏枚举（`mode:'blur'`、`easing:'bounce'`）回落缺省；负数时长→0、`overlap`/`anchor` clamp [0,1]。
- `compileEntryTimeline`：缺省 + n=1 → `edge 320–920 / node 530–870 / cam 320–1320 / total 1320`
  （钉 06 的文字时间线）；`camDelay` 三档；`stagger` n=3；`overlap` 0 与 1 两端。
- `tweenViewport`：t=0/1 端点精确；t=0.5 与 cam 空间线性一致（**钉「不是 offset 空间」**）；单调。
- `entryCameraViewport`：包围盒中心 → `anchor` 落点、`scale` 绝对、y 居中、limits 夹取；
  `when:'ifNeeded'` 已完整可见 → `undefined`；容器 0×0 → `undefined`。
- `entryOffsetVector`：单入边 → 指向连接方向；多入边 → 质心；无入边 → `(-1,0)`。
- `partialEdgePoints`：t=0 → 首点（或空）、t=1 → 全点、点数/长度随 t 单调；四型形状齐。

**svelte/jsdom**

- 无 `CanvasView` 的 `applyExternalGraph(g,{animate:true})` → resolve `instant`，图已变。
- 配置 `mode:'none'`：DOM 同步增删、不调 `element.animate`、resolve `instant`。
- 全部时长置 0 的配置：run 同步收尾、新增元素在 DOM、退场元素 flush 后移除。
- supersede / `signal.abort` / 卸载 三种 resolve 的 `reason`。
- 用户改视口（dispatch wheel）→ `cameraInterrupted:true` 且视口停在用户值。
- 退场不 await：删节点后 Promise 立刻 resolve（不等 out 走完）。
- 本地编辑（`addNode`/`placeNode`）不产生 run（无 transition 非零求值）。

**手感**（缓动观感、dash vs 端点、镜头速度、offset 幅度）→ 06 原型，不在单测假装。

### 9. 边界清单

- **存量零变化**：不传 `animation` prop 且不调用触发面 → 无 run；`transition:` 指令恒在但
  thunk 返回 `duration: 0`（源码级同步收尾，01 §1.1），DOM 结果与今天逐字相同
  （用「首挂+增删后 DOM 断言」钉）。
- **`animation` prop 缺省**：不传 = 06 全套缺省（用户可直接 `applyExternal(g,{animate:true})`
  就跑起来）；关是 `mode:'none'`，不是「不传 prop」。
- 入场只在两个外部门；**本地编辑、导航、布局、子图转换都不播**。
- 同 id 删 + 加同批 = keyed reconcile 复用、不播（要换型走删旧加新两张单）。
- 保留型节点/机器边不参与；组框不参与（v1 不播组）。
- 多 `CanvasView` 挂同一 controller：`animationDriver` 单槽，最后挂载者生效
  （多实例隔离沿用现约定；不做广播）。
- 同批新增节点 n 很大时 `total` 只受 `stagger` 影响；`stagger` 超大不做保护（宿主参数）。
- 导出 SVG/PNG 取终态（动画不影响导出；导出发生在飞行途中时取当前视口——既有语义）。
- **不做**：动画时间轴编辑器、点名重播入场、入场期间的图变重排动画、内容组件内部加载动画。

### 10. 术语与文档

- `GLOSSARY.md` 新建（本票 + 04 已定术语一并落地；domain-modeling 纪律「定一个写一个」）。
- 使用手册 `docs/usage.md` + `docs/usage.en.md` 新节（配置表、两个入口、时序、关档/减动、
  边界）+ `CHANGELOG.md` 条目归 **12 号票**，不在本票。
- 本票只出契约；实装、测试、dist 重建全归 12 号票。
