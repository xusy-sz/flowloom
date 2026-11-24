Status: resolved
Type: grilling
Blocked by: 03

# 富内容节点槽

## Question

定 flowloom 的富节点 API（吃 03 号研究）。要定死的面：

1. **注册面**：`CanvasView` 新增 `nodeComponents: Record<typeId, Component>`（`widgetComponents` 同构）还是词表 `NodeTypeDef` 加标志 + 独立注册位？kernel 必须零 Svelte 依赖（红线），组件引用只能住渲染层。
2. **尺寸权威**：`node.width/height` 作为显式尺寸（缺省走现有派生）；`ExternalNodeChange` 增 `width/height`（含 `near` 落位阶梯是否吃尺寸）；富节点是否跳过 widget/端口派生下限（`WIDGET_MIN_WIDTH` 等）；`nodeSize` 的单一几何源怎么保持。
3. **chrome**：富节点保留标题条/端口行（现有三段式），还是新增「整节点内容」档（内容组件拿全部矩形，无标题/端口行）；两种档能否同图混用。
4. **端口与边锚点**：富节点端口锚在左右缘垂直中心（而非 24+20 行心）；命中/连线/箭头/`portPositions` 的数学怎么改；零端口富节点（纯图片）是否允许边连到节点矩形（无端口）——若不允许，宿主怎么表达「从图到图」的边。
5. **生命周期**：内容组件卸载由 09 号剔除触发；库给不给「挂载/卸载」信号，还是宿主内容组件自管（图片加载/卸载/重算）。
6. **验收面**：图片预览节点（固定尺寸、无 chrome 档）+ 网格视图节点（尺寸切换）在 playground 各一例；单测钉尺寸/命中/边锚点。

产出写进 `## Answer`：API 类型签名 + 语义 + 边界清单。改 `GLOSSARY.md` 增补术语（若已建）。

## Answer

**定案 2026-10-29（用户裁定：内容档保留标题条——节点身份优先，图只是内容区；其余按推荐）。** 术语：**富内容节点**（content 档节点）、**内容档**（`chrome:'content'`）、**内容组件**、**内容区**（标题条以下）、**显式尺寸**（`node.width/height`）。

### 1. 注册面

```ts
// src/kernel/types.ts —— 纯数据，kernel 零 Svelte
export type NodeChrome = 'default' | 'content';
export interface NodeTypeDef {
  // …既有字段
  chrome?: NodeChrome;                              // 缺省 'default'
  defaultSize?: { width: number; height: number };  // 基础尺寸；content 档=精确缺省
}

// src/svelte/node-components.ts —— 渲染层注册位（widgetComponents 同构）
export interface NodeContentProps<TData = Record<string, unknown>> {
  id: string;
  typeId: string;
  data: TData;
  selected: boolean;
  width: number;   // 内容区宽 = nodeSize.width
  height: number;  // 内容区高 = max(0, nodeSize.height - NODE_HEADER_HEIGHT)
}
export type NodeComponent = Component<NodeContentProps>;

// src/svelte/CanvasView.svelte props
nodeComponents?: Record<string, NodeComponent>;   // typeId → 组件
```

- 组件引用只住渲染层；内核只吃 `chrome`/`defaultSize` 纯数据（缺了它 `nodeSize`/`portPositions`/命中在无头环境算不出 content 几何）。
- **typeId 级、一型一档**；不做 per-node 解析器（四家同类库无先例；id 由 applyExternal/剪贴板/子图持续铸造，侧表克隆即失配）。同图可混用 default/content 型。
- G4 同型两形态由内容组件内部按 `data` 切换，不换 typeId、不加侧表。
- 保留型 `fl:` 合成 def 恒无 chrome（默认档）。content 型未注册组件=**空内容区**，不回退 default chrome（内核几何/锚点已按 content 算，回退自相矛盾），不抛错。
- 不新增 controller 注册命令（`widgetComponents` 先例=props 注入口）。

### 2. 内容档 chrome（标题条保留）

- **恒渲染标题条**：标题文本、类别染色带、状态徽章、`role=group`/`aria-label`。不渲染端口标签行、widget 行、折叠 chevron。
- 内容区=标题条以下、根壳以内；内容组件填满。根壳（边框/底色/圆角/阴影）、选中态、`nodeStates` 运输、进度条、aria 全部不变。
- 结构钩：根 `class:fl-node-content` + `data-fl-chrome="content"`；内容包裹 `data-fl-node-content`。`fl-node-rich` 仅 default 档有 widget 时置位。
- 标题只读语义面：不进入原位改名（双击/Enter 先问 `onNodeDoubleClick`，宿主不吃则 no-op）；改名走 API/右键菜单。
- **不支持折叠**：无 chevron；`toggleNodeCollapsed` 对 content 档 no-op 返回 false；内核忽略存储的 `collapsed`；外部 guard 仍拒 `collapsed`。
- 不新增 bare 档；宿主用 `[data-fl-type]` + `--fl-node-border`/`--fl-node-bg` 自定边框底色。
- def 里的 widgets 仍供 PropertiesPanel，端口仍供边/命中/端口点——只是节点体不画行。

### 3. 尺寸权威

- content 档**精确**：`w0 = node.width ?? def.defaultSize?.width ?? NODE_DEFAULT_WIDTH`，高同；`nodeSize = { width: w0, height: max(NODE_HEADER_HEIGHT, h0) }`（标题条恒可见=高度下限）。跳过 `WIDGET_MIN_WIDTH`、端口行、widget 块、折叠分支。
- default 档**零变化**：`w0/h0` 仍作下限，派生行照旧；`defaultSize` 在 default 档只作基础下限（新可选字段，存量词表不声明=零变化）。
- 显式 `node.width/height` > `defaultSize` > 默认常量。尺寸仍住 `CanvasNode.width/height` + `LayoutEntry`（已序列化）；`semanticHash` 不含；剪贴板已携宽高。
- 内容区标称尺寸给内容组件：`width = size.width`、`height = max(0, size.height - NODE_HEADER_HEIGHT)`；1px 边框含在节点盒内，组件用 100% 填满。

### 4. 端口与边锚点

- content 档端口锚在**内容区**左右缘、垂直均分：`y = node.y + NODE_HEADER_HEIGHT + (i+1)/(n+1) × bodyHeight`（每侧按自家口数；单口=内容区垂直中心）；x=`node.x` / `node.x + width`。
- 命中半径、框选、箭头、`portPositions`、`link-render` 全走同一几何源，自动跟随。
- 零端口 content 节点不能连边（`PortRef` 模型不变）；「图到图」边=声明端口（端口行不渲染）；端口点仍由 CanvasLinks 画。
- 端口点新增 `data-fl-node`/`data-fl-type` 钩，宿主可按型 CSS 隐藏（不可见端口 v1 用样式表达，不加 `PortDef.hidden`）。

### 5. 生命周期与交互

- 内容组件挂载/卸载由节点渲染（09 剔除=卸载）；库**不给**挂载/卸载信号；图片加载/错误/占位/重算/缓存归宿主。v1 不内置 lazy/placeholder/DPR。
- 内容包裹默认**不吞 pointer**（画布拖动/框选照常）；需要交互的内容用 `satelliteIsolation`/stopPropagation 自断；图片自设 `draggable=false`。

### 6. 外部尺寸门

- `ExternalNodeChange` 增 `width?/height?`；**仅 content 型可写**（新客+既有）。default 型带宽高：严格路抛教学错误（提示改 `chrome:'content'` 或词表 `defaultSize`），resilient 路跳过尺寸仍应用 data。
- `near`/默认落位阶梯吃 entry 尺寸（重叠与居中按该尺寸算）。
- `ExternalGraphNode` 增 `width?/height?`；**只在新客消费**（与 x/y 同档）；既有 content 节点尺寸变更走 `applyExternal`，整图镜像不差既有尺寸。
- 形状守卫放行正有限数宽高；`collapsed` 仍拒；类型裁决在应用路（有 `DefSource`）。x/y 仍只新客，既有位置写留给 10 号票。
- 不新增 `setNodeSize` 命令；不新增 layout 子信封（10 号票再议）。58 号政策定向修订：宽高从「派生字段恒拒」改为「content 档可写几何；default 档仍词表派生」。

### 7. 验收面

- playground `content-nodes.html/js`：图片预览节点（固定尺寸、标题条+图）+ 网格视图节点（按钮切换尺寸经 `applyExternal`），挂 hub。
- 单测：geometry（content 精确/defaultSize/高度下限/default 不变）、hittest（端口锚点/命中）、external（新客/既有/拒绝/resilient/near 阶梯）、external-diff（新客尺寸）、serialize/clipboard 往返、jsdom 渲染（标题条在/行不在/内容组件 props/未注册空内容区/默认节点零变化）。
- 文档：`docs/usage.md` + `docs/usage.en.md` 新节（注册、词表、尺寸、端口、外部写入、边界）；`GLOSSARY.md` 新建。
- `npm run check` 全绿；dist 不重建（发版票）。

### 8. 边界清单

- default 档零行为变化（defaultSize 未声明时）；content 高度下限=标题条高，宽度按给定（外部守卫要求正数）。
- 未注册 content 型=空内容区；保留型恒 default；组件引用不序列化、不进 kernel；多画布实例各自 `nodeComponents`。
- 折叠：content 忽略；无 chevron；toggle no-op。标题编辑：content 不进入原位改名。
- 导出 SVG：content 节点画标题条+空内容区（内容组件不可光栅化，宿主图片不进导出）；诚实呈现，文档记档。
- minimap/搜索/属性面板/组/子图/自动布局沿用 `nodeSize`，content 精确尺寸自动跟随。
