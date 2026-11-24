Status: resolved
Type: research
Blocked by: （无）

# 同类库的富内容节点 API

## Question

flowloom 现在只支持固定三段式 chrome（标题条 + 端口行 + 24px widget 行），观察窗需要整节点自定义渲染（图片预览、固定尺寸、随视口卸载/重载）。调查并以一手来源核实同类库的做法：

1. 节点内容组件如何注册：按 typeId（词表）还是 per-node；内容组件拿到的 props（id / data / size / selected）；是否允许整节点替换 chrome。
2. 尺寸模型：存储尺寸 vs 测得 DOM 尺寸（React Flow `measured` / `width` / `height`、`NodeResizer`）vs 显式固定；外部数据源写入尺寸的通道与校验；尺寸变化如何触发布局/边锚点重算。
3. 可变尺寸下端口/边锚点：左右缘垂直中心 vs 固定行（flowloom 现在是标题条 24 + 端口行 20）；命中测试与框选口径。
4. 图片类内容的加载/卸载生命周期归谁；是否内置 lazy / placeholder；图像在缩放画布里的清晰度处理（`object-fit`、devicePixelRatio）。
5. 有没有「无 chrome 的纯内容节点」档；与选中/锁/状态徽章的层叠关系。
6. 结论面：给 04 号票（富内容节点槽）的三个 API 候选与推荐，标注与 flowloom 现有词表/派生尺寸/`applyExternal` 字段政策的冲突点。

产出写进本票 `## Answer`，逐条带来源链接/源码位置；不要改 `map.md`，不要改库源码。

## Answer

**核实口径**：xyflow monorepo `main`（GitHub API 取文件，2026-10-29；最新发布 `@xyflow/svelte@1.7.0`，2026-09-24）；LiteGraph.js `master`（release tag `release`，2024-03-07）；tldraw / Excalidraw 官方文档与 `master` 源码；flowloom `1.32.1` 本地源码。标注：【文档】=官网明说；【源码】=源码可证；【推断】=分析建议，非一手陈述。行号以取文当日为准。

### 1. 内容组件注册：四家全是 typeId 级，没有 per-node 注册

- **React Flow / Svelte Flow**：`nodeTypes` 是 `Record<string, Component>`，节点用 `type` 选键；注册对象要求定义在组件外避免重渲染。【文档】<https://reactflow.dev/learn/customization/custom-nodes>、<https://svelteflow.dev/learn/customization/custom-nodes>。源码侧按节点 `type` 取组件、未命中回退内建/`default`：React `NodeWrapper` 的 `nodeTypes?.[nodeType] || builtinNodeTypes[nodeType]`。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/react/src/components/NodeWrapper/index.tsx#L56-L61>；Svelte 类型面 `NodeTypes = Record<string, Component<NodeProps…>>`。<https://github.com/xyflow/xyflow/blob/main/packages/svelte/src/lib/types/nodes.ts>
- **NodeProps 全表**：`id / data / width / height / type / selected / selectable / deletable / draggable / dragging / isConnectable / zIndex / parentId / sourcePosition / targetPosition / dragHandle / positionAbsoluteX / positionAbsoluteY`。【文档】<https://reactflow.dev/api-reference/types/node-props>、<https://svelteflow.dev/api-reference/types/node-props>。没有 `measured` 字段，也没有 controller 句柄；改数据/改 internals 走 hook（`useReactFlow().updateNodeData`、`useUpdateNodeInternals`）。【文档】<https://reactflow.dev/api-reference/hooks/use-update-node-internals>
- **整节点替换 chrome**：是。自定义节点渲染在库的定位外壳（`react-flow__node` / `svelte-flow__node`，负责 transform/z-index/selected 类）之内，内层内容完全归宿主；默认节点本身只是 `data.label` + 两个 Handle。【源码】React `DefaultNode.tsx` <https://github.com/xyflow/xyflow/blob/main/packages/react/src/components/Nodes/DefaultNode.tsx>；Svelte `DefaultNode.svelte` <https://github.com/xyflow/xyflow/blob/main/packages/svelte/src/lib/components/nodes/DefaultNode.svelte>。默认宽高/边框/padding 的 CSS 只命中内建型 `-input/-default/-output/-group`，自定义型不吃。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/system/src/styles/style.css#L64-L95>
- **LiteGraph.js**：无组件注册；节点是 `LGraphNode` 子类实例，内容靠实例/原型上的 `onDrawBackground`（画节点体背景层）与 `onDrawForeground`（画 widget 前景层）回调，节点类型经构造函数/注册表登记。【源码】API 文档块 <https://github.com/jagenjo/litegraph.js/blob/master/src/litegraph.js#L2426-L2452>；调用点 <https://github.com/jagenjo/litegraph.js/blob/master/src/litegraph.js#L9105>（background）、<https://github.com/jagenjo/litegraph.js/blob/master/src/litegraph.js#L8641>（foreground）。
- **tldraw**：每个 shape 类型一个 `ShapeUtil`；`component(shape)` 返回该型渲染件，`getGeometry(shape)` 单独供命中/包围盒，`getIndicatorPath(shape)` 单独供选中指示。【文档】<https://tldraw.dev/docs/shapes>、<https://tldraw.dev/reference/editor/ShapeUtil>
- **flowloom 现状**：词表 `NodeTypeDef`（`src/kernel/types.ts:214`）是类型面，`widgetComponents` 是渲染层 `CanvasView` props（`src/svelte/CanvasView.svelte:33`，`kind→组件`）——已是「type/kind 级、组件住渲染层」的先例。【源码】本地，见 `src/svelte/widgets.ts:11-17`。
- **结论**：per-node 注册在四家均无先例；且 flowloom 的节点 id 由外部 `applyExternal`、剪贴板、子图占位/代理持续铸造，id→组件侧表无人维护、克隆即失配。【推断】注册面应锚 typeId。

### 2. 尺寸模型：xyflow 是「measured 权威 + width/height 显式提示」双层

- **两套字段**：`NodeBase` 同时有 `width? / height? / initialWidth? / initialHeight?` 与 `measured?: { width?; height? }`；内部节点 `InternalNodeBase` 把 `measured` 收成必有槽并挂 `internals.handleBounds`。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/system/src/types/nodes.ts#L49-L78>、#L88-L100。
- **优先级**：`getNodeDimensions(node) = measured?.width ?? width ?? initialWidth ?? 0`（高同式）——**measured 压过显式 width/height**。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/general.ts#L351-L362>。React 传给内容组件的 `width/height` 正是这个 `nodeDimensions`（即多为 measured 实测值）。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/react/src/components/NodeWrapper/index.tsx#L87>、#L246
- **React 文档口径**：`width/height` "should be considered read-only"，"shouldn't try to set … directly … calculated internally"，要控制尺寸用 `style`/`className`。【文档】<https://reactflow.dev/api-reference/types/node>。源码另证 `node.width` 仍会进外层行内样式（`width: node.width ?? node.style?.width`），所以它是「渲染提示」，实测后布局以 measured 为准。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/react/src/components/NodeWrapper/utils.tsx#L23-L39>
- **Svelte Flow 口径相反**：文档明确「不要直接设 `measured.width/height`，用 `width`/`height` 控尺寸」。【文档】<https://svelteflow.dev/api-reference/types/node>。源码：外层 style 优先吃 `width`（未实测时才回退 `initialWidth`），传给内容组件的 `{width}`/`{height}` 是**声明值**而非 measured。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/svelte/src/lib/components/NodeWrapper/NodeWrapper.svelte#L116-L123>、#L315-L320
- **尺寸变化如何回写布局**：DOM 尺寸变 → `ResizeObserver` 收 entry → `updateNodeInternals` 重算 `measured` 与 `handleBounds`，并在尺寸变化时向宿主发 `type:'dimensions'` 变更。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/react/src/container/NodeRenderer/useResizeObserver.ts>、<https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/store.ts#L441-L490>。编程式增删/移动 Handle 必须手动 `updateNodeInternals(id)`，否则边锚点不更新。【文档】<https://reactflow.dev/api-reference/hooks/use-update-node-internals>；实现 <https://github.com/xyflow/xyflow/blob/main/packages/react/src/hooks/useUpdateNodeInternals.ts>
- **显式尺寸的写入口**：`NodeDimensionChange.setAttributes` 注释直言「true 时写节点的 width/height，而不只是 measured」。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/system/src/types/changes.ts#L3-L11>。React `NodeResizeControl` 拖拽中以 `setAttributes` 发 dimensions 变更、结束再发一次，起点尺寸读 `node.measured`。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/react/src/additional-components/NodeResizer/NodeResizeControl.tsx#L85-L170>。Svelte 更直接：`store.nodes = store.nodes.map(... width: change.width ?? node.width ...)`。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/svelte/src/lib/plugins/NodeResizer/ResizeControl.svelte#L84-L97>。尺寸约束（`minWidth/minHeight/maxWidth/maxHeight/keepAspectRatio`）只在 resizer 控件层钳制，宿主仍可绕开直写节点尺寸。【文档】<https://reactflow.dev/api-reference/components/node-resizer>
- **LiteGraph.js**：`node.size=[w,h]` 是唯一存储权威；`setSize` 直接赋值并回调 `onResize`，`computeSize()` 给最小尺寸（端口行/标题/widget 公式），鼠标 resize 被 `computeSize` 钳下限。【源码】<https://github.com/jagenjo/litegraph.js/blob/master/src/litegraph.js#L2488>、#L3430-L3435、#L3674-L3737、#L6660-L6665。无 DOM 实测。
- **tldraw / Excalidraw**：尺寸也是存储形——tldraw 把 `w/h` 放 shape `props` 并由 schema 校验【文档】<https://tldraw.dev/docs/shapes>；Excalidraw 基类元素直接 `width: number; height: number`，且注释要求元素 JSON 可序列化、不得含 computed data【源码】<https://github.com/excalidraw/excalidraw/blob/master/packages/element/src/types.ts>
- **flowloom 现状**：`nodeSize` 纯派生（`src/kernel/geometry.ts:104-123`），`node.width/height` 只作**下限**（`width=max(width, WIDGET_MIN_WIDTH)`；`height=max(height, 标题+端口行+widget 块)`），折叠分支另算；`node.width/height` 存于 `CanvasNode` 且序列化进布局半边 `LayoutEntry`（`src/kernel/types.ts:26-27`、`:135-142`；`src/kernel/serialize.ts:232-236`），语义 hash 只吃 `[id,typeId,data]`（`src/kernel/serialize.ts:209-230`）。**无 measured 通道**，且内核零 DOM（`purity.test.ts` 纪律）。
- **外部写尺寸**：xyflow 的外部通道就是宿主自己改 nodes 数组（受控状态），无独立字段。【文档】<https://reactflow.dev/api-reference/types/node>。flowloom 则**明文禁止**：`ExternalNodeChange` 无 width/height（`src/kernel/external.ts:46-53`），guard 把 `width/height/collapsed` 列为派生字段并定向报错「宽高/折叠是词表派生的呈现字段不由外摄」（`src/kernel/external-guard.ts:81-86`、`:122-136`），变更单头注释也写着「几何视图字段既有节点恒不写」（`src/kernel/external.ts:7-9`）。
- **结论**：同类库一致把尺寸当**存储数据**（LiteGraph/tldraw/Excalidraw/xyflow 的 width-height 层），measured 只是 DOM 渲染层的实测缓存；flowloom 若引入 measured 会迫使内核在渲染后回写几何，破坏纯函数内核与离屏节点（09 剔除后无 DOM 可测）的可计算性。【推断】

### 3. 可变尺寸下的端口/边锚点

- **xyflow 不按行号算锚点，而是实测 Handle DOM**：`getHandleBounds` 对 `.source`/`.target` 逐个 `getBoundingClientRect`，产出相对节点左上角的 `x/y/w/h`；边端点直接吃这份 bounds。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/dom.ts#L68-L94>、<https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/edges/positions.ts#L99-L107>。因此节点多大、Handle 放哪（CSS/绝对定位）都自动跟随；只有**编程式增删 Handle** 才要 `updateNodeInternals`。【文档】<https://reactflow.dev/api-reference/hooks/use-update-node-internals>。默认节点 Handle 在上下边中点，不是左右行。【源码】默认节点见 §1。
- **LiteGraph.js 是固定行公式**：`y = pos.y + (slot_index + 0.7) * NODE_SLOT_HEIGHT + slot_start_y`，x 在左右缘（`offset = NODE_SLOT_HEIGHT * 0.5`，出边加 `size[0] + 1 - offset`）；`horizontal` 时改为沿宽度均分；单槽可用 `input.pos` 硬编码。【源码】<https://github.com/jagenjo/litegraph.js/blob/master/src/litegraph.js#L4754-L4842>。这与 flowloom 的「标题条 24 + 行高 20 + 行心 10」同族（`src/kernel/hittest.ts:105-131`）。
- **flowloom 现状**：常规档 `y = node.y + 24 + i*20 + 10`，x 在左右缘；折叠档沿高 `(i+1)/(n+1)` 均分。【源码】`src/kernel/hittest.ts:105-131`。端口点由 `CanvasLinks` 按 `portPositions` 统一绘制（`src/svelte/CanvasLinks.svelte:84-94`、`src/svelte/link-render.ts:309-315`），内容节点不用自绘端口。命中/框选：`hitTestNode` 与 `nodesIntersectingRect` 全吃 `nodeRect`（`src/kernel/hittest.ts:18-49`），尺寸源改一处即可全程跟随。
- **对 04 的含义**【推断】：内容档可复用折叠档的「均分」算式——单端口落在垂直中心，多端口 `(i+1)/(n+1)`；x 恒在左右缘。命中半径（`PORT_HIT_RADIUS=8`，屏幕 px）与框选口径不变。**「无边连到无端口节点矩形」不建议开**：`CanvasEdge` 两端是 `PortRef`（`src/kernel/types.ts:47-52`），放开等于新增「无端口锚点」模型，牵动 link-rules/clipboard/applyExternal/subgraph 全线；纯图片节点要边就连一个不可见端口（零标签、content 档不渲染端口行），端口点由库绘制。

### 4. 图片内容的加载/卸载生命周期

- **xyflow 不提供图片节点、lazy、placeholder、解码 API**；内容组件就是宿主自己的 `<img>`/组件。文档与源码中未出现图片专用 API（属「检索不到」而非「明说没有」）。
- **唯一的生命周期杠杆是剔除**：`onlyRenderVisibleElements`（默认 false）只渲染视口内节点/边；实现是 `useVisibleNodeIds` 仅返回可见 id、`NodeRenderer` 只 map 这些 id——**离屏节点组件被卸载**（不是 display:none）。【文档】<https://reactflow.dev/api-reference/react-flow>（"only render nodes and edges that would be visible"）；【源码】<https://github.com/xyflow/xyflow/blob/main/packages/react/src/hooks/useVisibleNodeIds.ts>、<https://github.com/xyflow/xyflow/blob/main/packages/react/src/container/NodeRenderer/index.tsx>。Svelte 同 prop、同实现（`store.visible.nodes` 仅在开关为真时取视口内集合）。【文档】<https://svelteflow.dev/api-reference/svelte-flow>（`onlyRenderVisibleElements`）；【源码】<https://github.com/xyflow/xyflow/blob/main/packages/svelte/src/lib/container/SvelteFlow/types.ts#L342-L346>、<https://github.com/xyflow/xyflow/blob/main/packages/svelte/src/lib/store/initial-store.svelte.ts#L257-L273>
- **LiteGraph.js 是画布绘制，无 DOM 生命周期**：节点每帧在 `onDrawBackground/onDrawForeground` 里画，图片加载/缓存/卸载全归宿主；库无懒加载约定（未检索到内建图片 API——未能从一手来源核实存在）。
- **缩放清晰度**：xyflow 的内容活在 `translate(...) scale(...)` 的 CSS 变换层里（`Viewport` 直接写 `viewport.style.transform`），图片由浏览器按合成层栅格化，库**不做 devicePixelRatio 特判**。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/react/src/container/Viewport/index.tsx>。LiteGraph 在 canvas 变换下画，清晰度取决于源图与 canvas 后备尺寸，同样无库级 DPR 方案（未核实）。
- **对 04 的含义**【推断】：图片加载/错误/占位/重算归宿主内容组件；库只保证「节点何时挂载/卸载」＝09 号剔除。v1 不要加 lazy/placeholder API；`loading="lazy"` 在 CSS 变换画布里不可靠（浏览器按视口相交启发式判断，变换层内容不是滚动容器）——靠剔除而非原生 lazy。清晰度用 `object-fit: contain|cover` + 源图分辨率上限；库不碰 DPR。

### 5. 「无 chrome 纯内容」档与选中/锁/状态徽章的层叠

- **xyflow 的自定义节点天然就是无 chrome**：库只给定位外壳和 `selected` 类；视觉边框/背景/选中阴影都只在内建型 CSS 里，自定义型要自己画。【源码】`style.css#L64-L95`；选中阴影走外壳 `&.selected`，内容组件另收 `selected` prop 自绘。【文档】<https://reactflow.dev/api-reference/types/node-props>。层序：viewport 内先边层再节点层（`NodeRenderer` 在 `EdgeRenderer` 之后），选中节点提 z（`SELECTED_NODE_Z=1000`）。【源码】<https://github.com/xyflow/xyflow/blob/main/packages/react/src/container/GraphView/index.tsx>、<https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/store.ts#L30>
- **LiteGraph.js 没有无 chrome 档**：标题条/槽位恒画，只有 `title_mode = NO_TITLE` 能藏标题，节点体仍由 `onDrawBackground` 画内容。【源码】<https://github.com/jagenjo/litegraph.js/blob/master/src/litegraph.js#L9050-L9056>、#L87
- **tldraw 把「内容 / 几何 / 选中指示」三分开**：`component` 画内容、`getGeometry` 供命中、`getIndicatorPath` 由编辑器选中层单独画——内容组件不拥有选中视觉。【文档】<https://tldraw.dev/reference/editor/ShapeUtil>（"SVG indicators are no longer rendered. Override ShapeUtil.getIndicatorPath instead."）
- **flowloom 现状层叠**：`.fl-node` 根持有边框/背景/圆角/阴影，`.fl-selected` 改边框+外发光；标题条内 absolute 徽章位；进度条 absolute 贴底；`nodeStates` 经 action 落到根（`src/svelte/CanvasNodes.svelte:95-111`、`:182-188`、`src/svelte/node-states.ts:62-74`）；锁单只影响交互、无视觉（`src/kernel/locks.ts:1-16`）。
- **对 04 的建议**【推断】：**保留根壳**（定位/选中/nodeStates 运输/进度条），content 档只不渲染标题条/端口行/widget 行；选中仍由根 `.fl-selected` 画（内容件不必自绘）；进度条贴底不变；徽章在无标题条时改锚节点右上（需新增 content 档 CSS 规则）；锁仍无视觉，宿主若需「锁定徽章」走 `nodeStates`。aria：根 `role=group` + `aria-label=displayNodeTitle` 保留（`src/svelte/CanvasNodes.svelte:95-105`），图片 `alt` 由内容件自给。

### 6. 给 04 号票的三个 API 候选与推荐

**候选 A（推荐）：typeId→组件注册位 + 词表 content 档 + 显式尺寸**
```ts
// src/kernel/types.ts（纯数据，零 Svelte）
interface NodeTypeDef {
  chrome?: 'default' | 'content';                  // 缺省 'default'
  defaultSize?: { width: number; height: number }; // content 档缺省尺寸
}
// src/svelte/nodes.ts（渲染层注册位，widgetComponents 同构）
interface NodeContentProps<TData = Record<string, unknown>> {
  id: string; typeId: string; data: TData;
  selected: boolean;
  width: number; height: number;   // nodeSize 终值（图坐标）
}
type NodeComponent = Component<NodeContentProps>;
// CanvasView 新增 props
nodeComponents?: Record<string, NodeComponent>;
// ExternalNodeChange 新增（仅新建节点消费）
width?: number; height?: number;
```
语义：content 档 `nodeSize` 返回**精确** `node.width/height ?? def.defaultSize ?? 默认`，跳过 `WIDGET_MIN_WIDTH`/端口行/widget 块/折叠分支；`collapsed` 与 content 档互斥（折叠开关不供件）。内容件填满根矩形，库仍画端口点与边。外部尺寸只在新节点落位时消费（与现有 x/y 同档），既有节点改尺寸另设渲染层/布局命令（如 `controller.setNodeSize`），不走 `ExternalNodeChange`。

**候选 B：per-node 解析器**
```ts
nodeComponent?: (node: CanvasNode) => NodeComponent | undefined;
```
优点：同 type 两形态（G4）可逐节点换件，不必换 `typeId`、不碰 data。缺点：组件身份不可序列化，节点经 `applyExternal`/剪贴板/子图铸造后需宿主自建映射；未命中要回退。四家同类库均无此先例（§1）。【推断】只宜作 A 的可选覆盖位，不宜作主面。

**候选 C：词表尺寸派生钩子**
```ts
NodeTypeDef.size?: (data: Record<string, unknown>) => { width: number; height: number };
```
优点：`ExternalNodeChange` 零改动，外部门继续 data-only（`applyExternal` 整包 data 天然带尺寸）；尺寸仍单源于 `nodeSize`。缺点：尺寸是布局，却由语义载荷驱动——`data` 一变 `semanticHash` 就变（`src/kernel/serialize.ts:209-230`）；「视图形态」这类纯展示开关若塞进 data，会把几何噪声记成语义差异；且与四家「尺寸=存储形」的惯例相反。【推断】仅在 04 拒绝开外部尺寸通道时作退路。

**推荐**：候选 A。注册面与 flowloom 现有 `widgetComponents` 完全同构，组件引子留渲染层；尺寸住布局半边（`CanvasNode.width/height` 已在、`LayoutEntry` 已序列化），语义 hash 不受影响；content 档解决「整节点内容、无标题/端口行」；端口仍走 `PortRef` 不破边模型。候选 B 作为后续可选覆盖位；候选 C 不推荐进 v1。

### 7. 与 flowloom 现有词表 / 派生尺寸 / `applyExternal` 字段政策的冲突点

1. **词表 vs 组件引用**：`NodeTypeDef` 住 kernel、零 Svelte（`src/kernel/types.ts:214-237`；`registry.ts` 只存数据）。组件**不能**进词表；只能像 `widgetComponents` 一样放 `CanvasView` props。`chrome`/`defaultSize` 是纯数据，可进词表（`edgeShape`/`color` 已有「渲染层消费、内核只搬运」先例，`src/kernel/types.ts:221-228`）。
2. **派生尺寸语义冲突**：`nodeSize` 现在把 `node.width/height` 当下限（`max(...)`，`src/kernel/geometry.ts:104-123`），content 档必须改「精确」语义；`WIDGET_MIN_WIDTH`、端口行高、widget 块、折叠分支都要在 content 档短路。所有消费者（hittest、组包围盒、`nodesBounding`、auto-layout、minimap、export）自动跟随——这是单一几何源的好处，但 `geometry.test.ts` 与 `CanvasViewBoxModel.test.ts` 的既有断言需补 content 档分支。
3. **`applyExternal` 字段政策正面冲突**：`ExternalNodeChange` 现无 width/height，guard 显式拒绝并提示「尺寸由词表派生不外摄」（`src/kernel/external.ts:46-53`、`src/kernel/external-guard.ts:81-95`、`:122-136`）。选 A 必须显式修订票 58 的政策面：建议只开「新节点创建」档（与 x/y 同阶梯），既有节点仍不写几何；若 04 需要外部改既有节点尺寸，另开 `layout` 子信封（几何住布局半边）而不是混进语义变更单。
4. **`near` 落位阶梯吃不吃尺寸**：`external-place.ts` 的 `candidateSize` 只按 typeId 派生（`src/kernel/external-place.ts:35-38`），若新节点携 width/height，阶梯必须改吃该尺寸，否则「近旁/默认」落点按错尺寸算重叠与步进（`:40-67`）。这是 A 的必改点。
5. **`collapsed` 冲突**：content 档无标题条/chevron，`node.collapsed === true` 的 32px 折叠公式（`geometry.ts:110-114`）必须对 content 档失效；否则宿主一次误写折叠键即把富节点压成标题条。
6. **状态徽章锚点**：`.fl-node-badge` 现锚标题条垂直中心（`CanvasNodes.svelte:340-349`），content 档无标题条需改锚节点右上；进度条（贴底）与 `nodeStates` 运输不受影响。
7. **端口/边模型**：content 档若无端口则不能有边（`CanvasEdge` 两端 `PortRef`，`types.ts:47-52`）；零端口纯图片节点要边必须声明不可见端口。端口点仍由 `CanvasLinks` 按 `portPositions` 画，content 档不画标签行不等于没有锚点。
8. **序列化/undo**：显式尺寸已投宿 `LayoutEntry` 且 `pickLayout` 无条件带 width/height（`src/kernel/serialize.ts:232-236`），选 A 零格式变更；选 C 也无格式变更但尺寸随 data 变，undo data 即回退几何（可接受）。
9. **只读姿态**：锁单是交互策略非视觉（`src/kernel/locks.ts:1-16`），content 档的选中/框选/缩放不受影响；内容件默认**不应**吞 pointer（否则画布拖不动、框选失效），需要交互的控件由宿主在组件内自断冒泡（现有 `satelliteIsolation` 是 widget 行专用机制，`src/svelte/satellite.ts`）。

### 8. 未能从一手来源核实

- xyflow 是否内置图片懒加载、占位、DPR 处理：文档与源码检索无对应 API（只能证「未发现」，不能证「绝不存在」）。
- LiteGraph.js 是否有内建图片节点辅助（`imgs` 等）与卸载策略：`src/litegraph.js` 未见图片专用接口，未穷尽其扩展/示例仓。
- Svelte Flow `NodeProps.width/height` 在实测前后的取值差异：源码显示传声明值（§2），文档未把这一点写成契约，属源码级结论。
- tldraw / Excalidraw 的视口剔除与 DPR 细节未查（与 04 无直接关系）。
