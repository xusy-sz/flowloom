Status: resolved
Type: task
Blocked by: 04（已 resolved）；顺序边 13, 16
AFK

# 实装：富内容节点槽

## Question

按 04 号票 `## Answer` 的 API 定稿实装富内容节点：

1. 渲染层组件注册位与节点档位（现有三段式 / 整节点内容）落地；内容组件 props 契约。
2. 尺寸权威打通：`nodeSize` 富节点分支、`ExternalNodeChange.width/height` 摄入、`LayoutEntry` 持久化、命中/框选/包围盒/适配全链一致。
3. 端口与边锚点：富节点左右缘垂直中心锚定；`portPositions` / `link-render` / `hittest` / 箭头数学同步；零端口边表达按定稿。
4. 文档：`docs/usage.md` 新节（样例+边界），英文镜像同票补。
5. 测试：kernel 纯函数（尺寸/命中/锚点）+ jsdom 渲染（内容挂载/卸载、档位切换）；`npm run check` 全绿，`dist` 本票不重建（发版票统一）。
6. playground：`content-nodes.html/js`（图片预览节点固定尺寸 + 网格视图节点经 `applyExternal` 切尺寸），挂 `hub.html` 索引——04 §7 指定交付物，非可选。

边界：kernel 零 Svelte 依赖；存量三段式节点零行为变化（缺省不启用富档）。

## Notes

- 2026-10-29：抢跑实装的部分改动已回退；存档 `.scratch/observation-window/spikes/11-rich-node-partial.patch`（含 `node-components.ts` 副本）。未验证，重启时以 04 `## Answer` 为准。

## Answer

2026-10-30 实装完成，按 04 号票 §1–§8 全量落地（`npm run check` 全绿 922/922；`dist` 未重建——归发版票统一）。基线 `8b67776`，`feat/observation-window` 已并入（当时已是最新）。

**公共 API（后续票 14/15/17/20/22 消费面）**
- kernel 纯数据：`NodeChrome = 'default' | 'content'`、`NodeTypeDef.chrome?`、`NodeTypeDef.defaultSize?: { width; height }`（`src/kernel/types.ts`，零 Svelte/零 DOM）。
- 渲染层注册位：`NodeContentProps<TData = Record<string, unknown>>`（`id/typeId/data/selected/width/height`，宽高=内容区标称尺寸：宽=`nodeSize.width`、高=`max(0, 高−NODE_HEADER_HEIGHT)`）+ `NodeComponent = Component<NodeContentProps>`（`src/svelte/node-components.ts`，barrel 导出）；`CanvasViewProps.nodeComponents?: Record<string, NodeComponent>`（`canvas-props.ts`，CanvasNodes 经 props 透传）。
- 结构钩：content 节点根 `class="fl-node-content"` + `data-fl-chrome="content"`（默认档**无此属性**——DOM 零变化）；内容包裹 `data-fl-node-content`；端口点 `data-fl-node`/`data-fl-type`。`fl-node-rich` 仍=默认档且 widgets 在场。
- 外部门：`ExternalNodeChange.width?/height?`（`external.ts`）、`ExternalGraphNode.width?/height?`（`external-diff.ts`）；`dataEquals` 公共面经 `external.ts` re-export 不变。
- kernel 查询面：`nodeChrome(source, node)` / `nodeContentSize(source, node)`（`src/kernel/geometry.ts`）。
- controller：`toggleNodeCollapsed` 对 content 档 no-op 返回 false（实现住 controller，kernel `toggleNodeCollapse` 签名不动）。

**语义要点**
- content 几何精确：显式 `node.width/height` > `defaultSize` > 默认常量，高度下限=标题条 24，跳过 `WIDGET_MIN_WIDTH`/端口行/widget 块/折叠分支；default 档零变化（`defaultSize` 只作派生下限基础）。
- 端口：content 档沿**内容区**左右缘垂直均分（`y=node.y+24+(i+1)/(n+1)×bodyHeight`；单口=内容区中心），`portPositions` 单源，命中/箭头/link-render/reroute 自动跟随；零端口不可连（`PortRef` 模型不变）。
- 外部门：宽高仅 content 型可写（新客+既有）；default 型严格路抛教学错（病因+`chrome:'content'`/`defaultSize` 出路+恢复动词）、resilient 路跳尺寸仍应用 data；整图镜像只在新客消费宽高（既有尺寸不差）；`near`/默认档按 entry 尺寸居中与占检，`below` 只吃锚尺寸；外部写尺寸恒零快照，无 `setNodeSize`。
- 渲染/交互：标题条恒在（标题/类别带/徽章/aria），无端口行/widget 行/chevron；未注册组件=空内容区（不回退三段式、不抛错）；内容包裹默认不吞 pointer；content 忽略存储 `collapsed`；双击/Enter 先问 `onNodeDoubleClick`（不吃即 no-op，不进原位改名）；导出 SVG/PNG=标题条+空内容区（内容组件不可光栅化）。
- 红线拆件（行为零变）：`data-equal.ts`、`external-node-patch.ts`、`external-remove.ts`（`external.ts` 470→359 行）；`NodeContent.svelte`（`CanvasNodes.svelte` 399 行）；内容几何测试拆 `geometry-content.test.ts`。

**测试（+47 面，922/922）**
- kernel 33：`geometry-content.test.ts` 8（显式/defaultSize/高度下限/collapsed 忽略/nodeChrome/nodeContentSize/default 零变化/rect+bounds）；`hittest.test.ts` +5（多口均分/显式尺寸/collapsed 忽略/零口/命中）；`external-size.test.ts` 19（形状守卫正有限数+collapsed 仍拒/新客尺寸入存储/既有 content 写入/严格教学错/resilient 跳尺寸仍应用 data/near+默认档吃 entry 尺寸/below 锚尺寸/整图新客消费+既有不差）；`serialize.test.ts` +1（宽高不入 semanticHash）。
- 门面 14：`CanvasViewContentNodes.test.ts` 10（标题条+内容区/行与 chevron 不在/props 精确/选中透传/未注册空内容区/默认档无新钩/外部尺寸重渲染/collapsed 忽略+toggle no-op/双击与 Enter 边界/包裹不吞 pointer/端口钩+内容区锚点）；`export-content.test.ts` 3；`external-teachability.test.ts` +1。
- 既有 jsdom 节点选择器随端口点 `data-fl-node` 钩收窄到 `.fl-node[...]`（行为零变，仅选择面）。

**文档/演示**：`docs/usage.md`+`usage.en.md` 新「富内容节点」节（注册/词表/尺寸/端口/外写/导出/边界）+节点词表样例、外摄字段政策、API 参考 props 表、`data-fl-node` 选择器口径、演示页清单同步；`CHANGELOG.md` `## 未发布` 新条目；`playground/content-nodes.html`+`content-nodes-demo.js`+`content-image.svelte`+`content-grid.svelte` 挂 `hub.html`。`GLOSSARY.md` 术语已备，零增补。
