Status: resolved
Type: grilling
Claimed by: deepseek/deepseek-flash @ 2026-10-30
Resolved: 2026-10-30
Blocked by: 19

# 抬升查看浮层

## Question

19 号票定的是低配档的挂载框架：低配块只剩根、选中节点回全量。但全貌档下即使回全量，
节点在屏幕上仍只有几十像素，内容图还是看不清。用户 2026-10-30 提出「捞起来看」：
选中节点扩大并浮到图层之上——底下一层缩略图，浮层里是全量细节，带 3D 景深感。
用户同日裁定：作为第八项能力进本版，开本票（形态决策）+ 22（实装）；地图目的地
同步从七项改为八项，17/18 顺延。

要定死的面：

1. **触发面**：选中即抬升 / 双击或长按 / 显式 API（如 `controller.lift(id)`）；
   与拖动的关系——可编辑画布里选中是拖动的前置动作，一选中就浮起会打架。
2. **归属与层**：库内卫星面（`.fl-world` 之外第二层）还是宿主自绘。若库内，
   是最小结构（浮层壳 + 属性钩、视觉全宿主 CSS）还是内建视觉；与「库不内建卫星件」
   的既有纪律如何划界（本票是用户裁定的唯一例外）。
3. **位置与尺寸**：从节点屏幕矩形 FLIP 放大到固定尺寸（如 420×300）还是按比例；
   锚点（节点中心 / 视口中心）；与 pan/zoom 的关系——跟随、冻结、还是开始平移即收起。
4. **收起规则**：点空白 / Esc / 开始平移 / 选中变化；是否有「钉住」态（连续看几张）。
5. **与 19 的接缝**：底层节点保持低配块还是临时回全量；`selectionFull` 开关
   （避免底层块和浮层各挂一份内容组件）；抬升时是否强制改档。
6. **与 04/05/07 的接缝**：内容组件第二次挂载（`NodeContentProps` 的 `lod`/尺寸/id）；
   抬升过渡是否走 05 的动画驱动与配置（05 的时间线没覆盖「抬升」这一段）；
   focus/dim 属性怎么落，浮层是否自动成为 focus。
7. **与 08/09 的接缝**：只读下是否可用（可能是主要使用场景）；浮层是否参与剔除/钉住；
   DOM id 唯一与 `aria-activedescendant`（浮层需要独立 id 前缀，读屏不能读成两个节点）。
8. **编辑态**：可编辑画布是否允许（拖动冲突）；不允许的话，是只在只读或低配档启用，
   还是由宿主显式打开。
9. **验收面**：往返无泄漏（内容组件挂载/卸载次数）、浮层 DOM id 唯一、键盘可达与 Esc、
   平移/缩放中的行为、导出不受影响、只读档。
10. **术语**：抬升查看 / 浮层细节卡 → 定案写 `GLOSSARY.md`。

产出写进 `## Answer`：形态定稿 + API/属性钩 + 与各票接缝 + 边界清单；实装归 22。

## Answer（2026-10-30 用户逐题裁定）

> 已核 04/05/07/08/09/19 定稿、本仓渲染层现状（`CanvasView` 399 行贴线、TitleEditor /
> NodeSearchBox 屏幕坐标浮层先例、`satelliteIsolation`、选区机按下即选中并进拖动），
> 并按用户要求做了 `playground/lift-proto.*` 手感原型。用户逐题裁定，原型定稿为
> **B · 真 FLIP / 上限框 560×420 / 640ms / spring**；「选中 ≠ 打开」口径贯穿全票。

### 0. 裁定记录

| # | 面 | 裁定 |
|---|---|---|
| A | 触发 | **激活触发**（双击 / Enter），不是选中；只读画布内建，可编辑走显式 API |
| B | 归属 | 库内卫星面（用户裁定的唯一例外）；中性皮 + 宿主 CSS 景深；不缩放底图 |
| C | 内容 | **content 档专属**；细节卡 = 标题条 + 内容区，不搬端口/widget/徽章 |
| D | 几何 | 按内容区比例装进 **560×420 上限框**，视口居中；窗口变化重算，不重播 |
| E | 动画 | 05 配置 v2 + **lift 独立频道**；B 真 FLIP、640ms、spring；退场 160ms |
| F | 收起 | 模态预览契约：Esc / 点背板 / 用户视口手势关；数据与程序化镜头不关；无钉住 |
| G | 低配 | 底层保持当前档；抬升节点豁免选中回全量；新增 `selectionFull` 开关 |
| H | 接缝 | 内容组件第二次挂载；focus/dim 不落卡片；只读/剔除正交；读屏=模态对话框 |
| I | 编辑态 | 内建手势只读；可编辑画布只能 `controller.lift(id)` 显式打开 |
| J | 术语 | 选中 / 激活 / 抬升查看 / 细节卡（已进 `GLOSSARY.md`） |

### 1. 触发与激活

**选中不是打开。** 选中 = 选区状态 + 选中视觉（边框/光晕），不承诺内容语义；
**激活** = 对选中节点执行打开（双击 / Enter），它才是抬升查看的内建触发。

- `CanvasView` 新增 `lift?: boolean | LiftOptions`（缺省/`false` = 关，DOM 零变化）。
- **内建手势只在只读画布**（`controller.isReadOnly()` 为 true）且 `lift` 开启时生效：
  双击节点 / Enter（`fl:activate-selection`）→ 若 `onNodeDoubleClick` 钩子返回 true
  （宿主吃掉）则不开卡；否则 content 档节点开卡。可编辑画布不劫持双击——那里双击
  仍归原位改名 / 宿主钩子；抬升走 `controller.lift(id)`（右键菜单、工具条、宿主自定）。
- **只有 content 档**（`NodeTypeDef.chrome === 'content'`）：default 档双击照旧（可编辑
  改名、只读无动作），不开卡；子图占位双击照旧导航；保留型节点忽略。
- 单击 / Tab / 框选多选 / Ctrl 增选 / 子图导航的程序化选中都**不**开卡。
- 触摸：双击由浏览器 `dblclick` 决定（双触）；不做长按（与平移抢手势）；触摸宿主可
  用显式 API 接自己的入口。
- 内建触发不改选区（双击第一下已选中；Enter 要求已有选中）；`lift(id)` API 也不改选区。

### 2. 归属、层与视觉

- **库内卫星面**（地图 Notes 的用户裁定例外）：细节卡与背板住在 `.fl-canvas` 内、
  `.fl-world` 之外，屏幕空间定位；不随视口缩放/平移。
- **中性皮 + 宿主 CSS**：卡片自带可用默认表面（背景、边框、圆角、阴影、标题条），
  走 `--fl-lift-*` / `--fl-panel-*` token 可覆写；**底图压暗/模糊/景深全归宿主 CSS**，
  库侧只提供 `data-fl-lift-active` 根属性 + `data-fl-lift-backdrop` 背板元素。
- **库不做底图微缩/透视**：`.fl-world` 的 `transform` 是内联视口真源，宿主 CSS 覆写
  会把平移缩放弄坏；「3D 景深」= 背板 dim/blur + 卡片大阴影，文档给配方。
- 卡片结构：标题条（32px，类别色带 + 标题 + 类型 label）+ 内容区；**不**渲染端口行、
  widget 行、折叠 chevron、状态徽章、进度条。标题走 `displayNodeTitle`，类别色走
  `nodeCategoryColor`；内容区无 padding，内容组件填满。
- 属性钩（公共契约）：卡片根 `data-fl-lift`、`data-fl-lift-node`（节点 id）、
  `data-fl-lift-type`（typeId）、`data-fl-satellite`；背板 `data-fl-lift-backdrop`；
  画布根 `data-fl-lift-active="true"`（覆盖退场窗口）。
- z 层：新增 `--fl-lift-z`（缺省 20）与 `--fl-lift-backdrop-z`（缺省 19）；背板在
  世界层之上、卡片之下；宿主其他浮层可自行压过。卡片阴影/圆角/背景新增
  `--fl-lift-shadow` / `--fl-lift-radius` / `--fl-lift-bg` / `--fl-lift-border`，
  缺省接 `--fl-panel-*` 与中性值，浅深两套随 tokens。

### 3. 几何

- **上限框**：`LiftOptions.maxSize` 缺省 `{ width: 560, height: 420 }`（含标题条）；
  `margin` 缺省 24（屏 px）。卡片永远**视口居中**，不做节点锚定、不做可拖动/可缩放。
- **按内容区比例**：内容区 = `nodeSize(source, node)` 去掉 `NODE_HEADER_HEIGHT`（content
  档精确尺寸）；卡片内容区保持该比例，装进上限框与视口（`viewW/H − 2×margin`）：
  ```
  contentH = min(availH − LIFT_HEADER_HEIGHT, availW / aspect)
  contentW = contentH × aspect
  cardW = contentW, cardH = contentH + LIFT_HEADER_HEIGHT
  ```
  `LIFT_HEADER_HEIGHT = 32`。16:9 内容 → 卡 560×347 / 内容 560×315；3:4 → 291×420 /
  291×388；21:9 → 560×272 / 560×240；1:1 → 388×420 / 388×388。
- 视口夹取：`availW = max(0, viewW − 2×margin)`、`availH` 同；不读
  `getBoundingClientRect`——纯图坐标/尺寸计算（`graphToScreen` + `nodeSize` + `viewSize`）。
- 窗口尺寸变化：卡片在，重新居中/重夹取，不关、不重播；节点尺寸变化（content 档显式
  宽高经 `applyExternal`）同样重算几何并更新内容组件 props。
- `LiftOptions` 变更即时重算；`AnimationConfig.lift` 变更只影响下一次 run（05 规则）。
- FLIP 起点 = 节点**整块**屏幕矩形（`graphToScreen` + `nodeSize`，含低配块）；节点
  完全出视口时起点矩形按中心夹到视口内，不从屏幕外飞入。

### 4. 动画：05 扩展 + lift 频道

**配置（05 扩到 version 2）**

```ts
export type LiftShape = 'flip' | 'grow' | 'center';

export interface LiftAnimationConfig {
  /** 缺省 'flip'（整卡真 FLIP）。 */
  shape?: LiftShape;
  /** 缺省 640（= 原型 320ms @ 0.5× 的墙钟节奏）。 */
  duration?: number;
  /** 缺省 'spring'（05 的 ANIM_EASING.spring，06 原型约 4% 过冲）。 */
  easing?: EaseName;
  /** 退场淡出（ms），缺省 160；不计入开场 Promise。 */
  exitDuration?: number;
  /** 'center' 档起始缩放，缺省 0.94；其它档不生效。 */
  fromScale?: number;
}

export interface AnimationConfig {
  version?: 1 | 2;
  // …05 既有 edge / node / camera…
  lift?: LiftAnimationConfig;
}
export const ANIMATION_CONFIG_VERSION = 2;
// ANIMATION_DEFAULTS.lift = { shape:'flip', duration:640, easing:'spring',
//                             exitDuration:160, fromScale:0.94 }
```

- **B / `'flip'`（缺省）**：整卡矩形逐边映射到节点屏幕矩形——`sx = fromW/toW`、
  `sy = fromH/toH`、`from` 顶左到 `to` 顶左，`transform-origin: 0 0`，opacity 1→1；
  非等比，半程标题/内容会轻微拉扁，这是真 FLIP 的代价（原型已确认手感）。
- **A / `'grow'`**：整卡从节点中心等比长出，起始缩放 `clamp(fromW/toW, 0.05, 1)`，
  opacity 0.35→1，飞到视口中心。
- **D / `'center'`**：卡在屏幕中心 `fromScale`（0.94）→1 淡入，不做位移。
- **C 不单独出**：它是 B 的「内容先飞、标题后淡入」实现细节，原型里的 C 只作对照；
  库不新增第四种 shape。easing 的 `spring` 用 05/06 的 `ANIM_EASING.spring` 公式；
  原型里的 cubic-bezier 是近似，实装以 05 为准。
- `mode:'none'` / `'system'` 命中减动 / 无驱动层 / 时长为 0 → 卡片直接到终态，
  Promise `{ completed:true, instant:true }`；关档不退场动画。

**频道 / 统一 run 核心（05/12 扩展）**

- 频道 `AnimationChannel = 'graph' | 'lift' | 'tier'`；**每频道至多一个 run，频道间并行**。
  `graph` = 入场 + 镜头飞行（互斥，沿用 05）；`lift` = 细节卡（互斥）；`tier` 预留给
  未来换档/视图过渡（本票不实装）。
- 所有效果返回同一个 `AnimationRun { channel; finished: Promise<AnimationResult>;
  abort(reason) }`；driver 按频道持 run，新的同频道 run 顶替旧 run（`superseded`），
  不同频道互不打断。`abort(reason, channel?)` 无频道=全部（视图卸载），有频道=该频道。
- 每效果一个模块（入场 / 镜头 / 抬升 / 未来 tier），共享配置合并、run 生命周期、
  减动、inline 样式清理；渲染机制保留各自差异（Svelte transition / rAF / WAAPI），
  **不做**通用 keyframe/时间轴引擎。
- `AnimationResult.reason` 增 `'noop'`：无效 lift（id 不存在 / 非 content 档 / 不在
  当前容器）→ `{ completed:false, reason:'noop' }`，零状态变化零通知。05 零目标
  入场的 `instant` 口径不变。

**lift run 语义**

- 抬升动画只在**关 → 开**时跑；卡片开着时 `lift(id2)` 直接换内容、不再 FLIP（瞬时）；
  重激活同一节点 no-op（有在途开场 run 则返回它的 `finished`，否则 instant）。
- `lift(id)` 返回开场 run 的 `finished`；`completed:true` = 卡片到终态；中途
  `closeLift()` → `aborted`；同频道被新 lift 顶替 → `superseded`；视图卸载 → `disposed`；
  关档/无驱动 → `instant`。永不 reject（05 口径）。
- 退场**不 await**：`closeLift()` 返回 void，状态立即关闭；卡片与背板以**当前视觉为
  起点**淡出 160ms，`pointer-events:none`、焦点立即归还画布根；新 lift 顶掉退场。
- 数据更新/程序化视口变化不打断开场 run；节点被删/切容器则立刻失效关闭（不播退场）。

### 5. 收起契约

`lift` 模态预览契约（原型已验证；用户逐项确认）：

| 事件 | 行为 |
|---|---|
| Esc | 关卡片、**保留选中**、焦点还画布根；第二次 Esc 才清选区 |
| 点/按背板（pointerdown/click） | 关卡片、保留选中；事件被吞，不穿透到画布选中/拖动 |
| 滚轮 / 拖拽平移 / 缩放（在背板上） | 关卡片并**吞掉该次手势**；不缩放、不平移 |
| 卡片内容区手势 | 归宿主内容组件；不关卡片（卡片根隔离七事件，画布不收） |
| 选中变化（Tab / 程序化 / 子图导航） | 关卡片 |
| 节点数据更新 / 节点尺寸变化 | **不关**；内容组件实时更新，尺寸重算几何 |
| 程序化视口变化（`animate` / `setViewport` / `fitView`） | **不关**（用户手势才关） |
| 节点被删 / 切容器 / undo 移除 | **瞬时**关（不播退场），焦点还画布根 |
| 再按 Enter / 双击同一节点 | no-op（已开） |
| 开着时 `lift(id2)` | 换内容，瞬时，不 FLIP；旧开场 run `superseded` |
| 视口尺寸变化（窗口 resize） | 不关；重新居中/重夹取 |
| 只读翻转 | 卡片在；内容组件 `readOnly` 跟随；内建触发随姿态开关 |
| 视图卸载 | 开场 run `disposed`；控制器 lift 侧车保留（05 多视图驱动缝边界） |

- **无钉住**（v1）：一次只预览一个；连续看几张 = 关掉再激活下一张。不做多卡、可拖动、
  可缩放、z 序管理、同屏对比。
- 卡片根/背板走 `satelliteIsolation`（七事件自吞）；键盘 Esc/Tab 在卡片根捕获处理，
  其余键冒泡到卡片根截断——画布命令（Delete/undo/…）不会在对话框开着时触发。

### 6. 与 19 / 04 / 05 / 07 / 08 / 09 的接缝

- **19 低配档**：底层节点保持当前档位，抬升不强制改档；卡片永远 `lod:'full'`。
  抬升期间被抬升节点**豁免「选中回全量」**（卡片已是唯一全量渲染）；新增
  `LodOptions.selectionFull?: boolean`（缺省 true = 19 零变化）。全量公式：
  ```
  full = (selected.has(id) && selectionFull !== false && id !== liftedId)
      || titleEdit.open?.nodeId === id
      || hostFullIds.has(id)
  ```
  观察窗配置 `lod: { selectionFull: false }`：选中只保留选中视觉；关掉卡后选中仍在、
  底层仍低配。中间/全量档下底层本来就挂内容，卡片多一份（只一个节点，可接受）；
  低配档下只有卡片一份。`selectionFull` 实装归 20。
- **04 内容组件**：卡片第二次挂载，props = `{ id, typeId, data, selected,
  width: contentW, height: contentH, lod: 'full', readOnly }`；`selected` 跟选区、
  `readOnly` 跟画布姿态。内容按 `liftedId` 键控——换节点卸旧挂新，不复用实例；
  挂/卸 1:1 于开/关（退场期间仍挂载，结束后卸）。未注册组件的 content 型 = 空内容区
  （04 §1 同规则），卡片照开。图片加载/错误/占位/缓存归宿主；两个实例（基座 + 卡）
  意味着宿主内容不得把 graph id 当 DOM id、不得用全局单例按 id 注册。
- **05 动画**：见 §4；`animation.lift` 是 v2 加性组；配置改动只影响下一次 run；
  `mode`/减动照旧；退场不 await；inline 样式收尾。
- **07 focus/dim**：卡片**不吃** `data-fl-focus` / `data-fl-dim`，不自动成为 focus；
  基座节点的 focus/dim 属性照落。宿主可自行用 `[data-fl-lift-node]` + 自己的状态
  给卡片上样式；卡片本身是模态，靠背板/对话框语义取焦点。
- **08 只读**：抬升的主场景；只读保留点选/框选/缩放/平移/宿主菜单，卡片里没有图写；
  内建手势只在只读；内容组件收 `readOnly:true`；程序化 `lift` 照开。
- **09 剔除**：卡片不住 `.fl-world`，**不参与剔除**；基座节点被剔除不影响卡片（卡片
  从图模型读 data，不依赖节点 DOM）；**不 pin** 被抬升节点（卡片不需要它挂载）；
  `data-fl-mounted-node-count` 不含卡片/内容组件。拖线/reroute/标题编辑/动画 run 的
  既有 pin 规则不变。
- **10 增量布局**：卡片几何跟着 `nodeSize` 变；布局不触发开卡，也不打断已开的卡。
- **导出**：`export-image` / `export-node` 从图模型拼 SVG，不含卡片；卡片不进
  `toUiFormat` / 序列化 / `semanticHash` / undo / 快照。
- **多视图**：`lift` 是 controller 侧车、按视图 prop 渲染；动画驱动沿用 05 的单槽
  边界（最后挂载的 CanvasView 生效）；宿主多视图共享 controller 时按 05 既有约定。

### 7. API 签名

```ts
// src/svelte/lift-props.ts（纯数据 + 呈现透传；focus-props 先例）
export interface LiftOptions {
  /** 卡片上限框（含标题条），缺省 { width: 560, height: 420 }；坏值回落缺省。 */
  maxSize?: { width: number; height: number };
  /** 卡片与画布边缘最小间距（px），缺省 24；clamp ≥ 0。 */
  margin?: number;
}

// CanvasView props（加性）
lift?: boolean | LiftOptions; // 不传/false = 关（DOM 零变化）；true = 缺省上限框
```

```ts
// CanvasController 加性面（旁挂侧车：不进图/undo/序列化/semanticHash/getState）
lift(nodeId: string): Promise<AnimationResult>;
closeLift(): void;
getLiftedId(): string | undefined;
```

```ts
// 05 动画核心（12 实装；driver 是渲染层内部缝，05 §2 先例）
export type AnimationChannel = 'graph' | 'lift' | 'tier';

export interface AnimationRun {
  readonly channel: AnimationChannel;
  readonly finished: Promise<AnimationResult>;
  abort(reason: AnimationResultReason): void;
}

export interface LiftRunRequest {
  nodeId: string;
  from: Rect;       // 节点屏幕矩形（画布本地）
  to: Rect;         // 卡片矩形（画布本地）
  viewSize: Size;   // 画布可视区
  config: ResolvedLiftAnimationConfig;
}

export interface AnimationDriver {
  entry(targets: EntryTargets, options: EntryRunOptions): AnimationRun;
  fly(plan: FlyPlan): AnimationRun;
  lift(request: LiftRunRequest): AnimationRun;
  abort(reason: AnimationResultReason, channel?: AnimationChannel): void;
}
```

- `lift` 状态 = `liftedId` 侧车（controller）；`getLiftedId()` 在关闭开始时立即
  `undefined`（退场窗口内 DOM 还在、`data-fl-lift-active` 还在）。
- 通知走既有 `controller.subscribe`：开/关/换节点/失效关闭各恰一次；同值不通知。
- 失效规则：节点不在当前容器、非 content 档、保留型 → `noop`；节点消亡/切容器 →
  清侧车 + 瞬时收场 + 开场 run `aborted`。
- 侧车零快照：`lift` 不进 `getState()`、`toUiFormat`、剪贴板、undo、`semanticHash`；
  不被 `applyExternal` 整包替换冲掉（节点不存在才清）。

### 8. 可访问性：模态对话框

- 卡片根：`role="dialog"`、`aria-modal="true"`、`aria-labelledby="${idPrefix}-lift-title"`、
  `tabindex="-1"`、`id="${idPrefix}-lift"`；标题元素 id `${idPrefix}-lift-title`；
  类型 label 小徽章 `aria-hidden`。卡片不是节点：无 `role="group"`、无 node `aria-label`、
  不改 `aria-activedescendant`；节点 DOM id `${idPrefix}-${node.id}` 与卡片 id 不冲突。
- 背板 `aria-hidden="true"`；卡片是唯一 dialog；画布其余部分靠 `aria-modal` 被 AT 忽略。
- 打开：焦点移到卡片内第一个可聚焦元素，没有则卡片根；Tab/Shift+Tab 在卡内循环
  （无焦点元素时停在卡片根）；Esc 关闭并把焦点还给画布根（`root.focus()`）。
- 键盘隔离：Esc/Tab 在卡片根捕获处理；其余键冒泡到卡片根时截断——画布键盘桥
  （Delete/undo/Tab 遍历/Esc 清选区）不会在对话框开着时触发。
- 宿主内容里的可聚焦元素由内容组件负责；焦点陷阱用标准选择器收集，shadow DOM 内的
  元素不在收集面（宿主需自行保证可达/或避免）；内容不得把 graph id 当 DOM id。
- 只读：内容组件收 `readOnly:true`；对话框语义与选择/聚焦互不接管。
- 验收：dialog/aria-modal/labelledby 落点；焦点进入/循环/归还；Esc 不改选区；
  Delete 等命令不穿透；节点删除/切容器时焦点也归还；卡片 id 与节点 id 不重复。

### 9. 验收面（22 的实装验收）

**A. 纯函数**

- 卡片几何：16:9 / 3:4 / 1:1 / 21:9 四例（§3 数字）；上限框/边距/视口夹取；坏 width/height
  回落缺省；`viewSize` 0×0 fail-open（不炸）。
- 起点：flip 的 `sx/sy/dx/dy`；grow 的等比缩放与起点夹取；center 的 `fromScale`；
  节点完全出视口时起点夹取。
- 配置：`resolveAnimationConfig(undefined).lift` 逐字钉 §4 缺省；`version:1` 旧配置
  接受并填 lift 缺省；坏 shape/easing 回落；duration/exit 负数 clamp 0。
- `selectionFull` 全量公式四路（选中/编辑目标/fullIds/抬升豁免）；缺省 true 零变化。

**B. jsdom 渲染（动画 mode:'none' 或全 0 时长）**

- `lift` 不传：DOM 逐字同今天、无 `data-fl-lift*`；双击/Enter 不开卡；`lift(id)` 状态
  开但无 DOM（inert）。
- `lift` + 只读：双击 content 节点开卡；`data-fl-lift` / `data-fl-lift-node` /
  `data-fl-lift-type` / `data-fl-lift-active` / `data-fl-lift-backdrop` 落点；
  dialog 三角；卡片几何（560×347 / 560×315）；内容组件 props 全等；标题/类别/类型。
- 宿主钩子返回 true → 不开卡；default 档 → 不开卡；可编辑双击照旧改名/无动作；
  Enter 同路；单击/Tab/框选/多选/子图导航不开卡。
- 收起：Esc 关且保留选中（第二次 Esc 清）；点背板关且不穿透；背板滚轮/拖拽关且
  视口零变化；Tab 选中变化关；节点数据更新/`setViewport`/`animate` 不关；节点删除/
  切容器瞬时关；窗口尺寸变化重居中；`lift(id2)` 瞬时换内容；重激活 no-op。
- 低配：`lod:{selectionFull:false}` + 低配 + 抬升 → 底层 `data-fl-lod='low'` 不变、
  内容组件只有卡片一份；关掉卡后选中仍在、底层仍 low；`selectionFull:true` 时底层
  回全量（19 基线）；抬升节点豁免选中覆盖；`fullIds`/titleEdit 照旧。
- 只读：内容组件收 `readOnly:true`；卡片内容无图写；基座点选/缩放/平移不被卡片抢。
- 剔除：卡片不在剔除面；基座被剔除后卡片仍在；挂载计数不含卡片/内容组件；不 pin。
- 可访问性：焦点进入/循环/归还；Delete 不穿透；卡片 id 与节点 id 唯一；宿主内容
  第二次挂载不撞 DOM id（测试用带 focusable 的假内容组件）。
- 往返无泄漏：开/关 10 次，内容组件挂/卸 1:1、DOM id 无重复、卡片/背板不残留；
  换节点键控卸旧挂新；视图卸载开场 run `disposed`。
- 失效：未知 id / default 档 / 不在当前容器 → `noop`、零通知；节点删除 → `aborted`。

**C. 文档与门禁**

- `docs/usage.md` + `.en.md` 新节：`lift` prop / API / 内建手势只读 / 卡片几何 /
  `animation.lift` v2 / `selectionFull` / dialog 与焦点 / 数据属性 / 宿主景深 CSS
  配方 / 边界；`CHANGELOG` 归 18。
- `npm run check` 全绿；`dist` 本票不重建（18）；`dist/kernel.js` 不拖 Svelte
  （lift 几何/卡片在 svelte 层，配置枚举在 kernel 纯 TS）。
- 17 验收页更新：全貌档双击/Enter 低配块 → 细节卡；Esc/点背板收起；底层块保持低配
  （`selectionFull:false`）；挂载计数不变，卡片内容挂/卸与底层回基线。
- 原型资产：`playground/lift-proto.html`（+ `.css` / `.js` / 四模块）保留为抬升调参台
  种子；缺省 B / 560×420 / 640ms / spring / 1×；panel 的 speed/zoom/loop/depth 只是
  调参预览，不进 dist；「调参台产品化 + 一键回贴」仍归发布后 DX（地图 Out of scope）。

**D. 边界清单（不做）**

- 不做：钉住/多卡/可拖动可缩放卡、底图微缩/透视、C 第四种 shape、通用 keyframe/
  时间轴引擎、调参面板进 dist、可编辑画布内建双击抬升、default 档节点的克隆卡、
  端口/widget/状态徽章进卡、卡片进剔除/挂载计数/导出/序列化/undo、`--fl-focus-*`、
  `aria-activedescendant` 改动、右上角关闭按钮（Esc/点背板足够）、触摸长按、
  `lift.speed` 播放速率参数（时间只由 duration 表达）、自动镜头飞行。
- fail-open：无 `lift` prop 的视图不渲染卡；无驱动层 Promise instant；无效 id noop；
  节点消亡瞬时收场；极小视口卡片只保标题条、内容可压到 0，不抛。
- 卡片与基座可同时挂内容（中间/全量档），只一个节点、可接受；低配档只有卡片一份。

### 10. 术语与缝线修订

- 术语已进 `GLOSSARY.md`（2026-10-30）：**选中**、**激活**、**抬升查看**、**细节卡**。
- 05 修订：配置 v2（`lift` 组）、`AnimationResult.reason` 增 `'noop'`、「单 run」改为
  「每频道一个 run」；12 实装核心 + 入场，22 实装 lift 效果。
- 20 补：`LodOptions.selectionFull`（缺省 true）+ 抬升节点豁免选中覆盖。
- 22 依赖：11 / 12 / 14 / 20 / 21（12 提供频道/run 核心，14 提供只读姿态）。
- 17 的抬升验收句按「双击/Enter」与 `selectionFull:false` 更新；18 下游交接单带
  `lift` prop / API / `animation.lift` 配置 / 宿主景深 CSS。
- 地图：Decisions so far 增本票；Notes 记原型资产；「换档/视图过渡」留 `tier` 频道
  （本版八项不含，是否另立第九项待定）。

