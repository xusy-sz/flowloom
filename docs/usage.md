# flowloom 使用手册

面向把 flowloom 接进自家应用的宿主开发者：从装配基线到全部能力面。配套 flowloom 1.33+；示例为 TypeScript，JS 宿主去掉类型标注即可。

文档面一览：卖点与功能概览见 [README](../README.zh-CN.md)（[English](../README.md)）；本文为中文手册源面，英文镜像 [usage.en.md](usage.en.md)。变更史见 `CHANGELOG.md`。

> **1.35.0 行为变化（升级必读）**
>
> - **点边改为选中**：普通点击边路径只选中边（替换选区、图零变化、零快照）；按住拖动越过 3px 才在原按压点插入中继点并拖动。1.34.0 的「点击留点」已移除（见[边交互](#边交互选中剪断与隐藏)）。
> - **新能力默认关**：`snap` / `edgeTools` / `edgeHidden` / `background` / `overlay` / `edgeLayer` 等新 props 不传即 1.34.0 行为；内建命令新增 `fl:duplicate`（缺省 Mod+D）。
> - **小地图缺省改 Canvas 位图**：`renderMode` 缺省 `'canvas'`；2D 上下文不可用自动回退旧 SVG，显式 `renderMode:'svg'` 恒走逐节点 SVG。

## 目录

- [装配基线](#装配基线)
- [节点词表](#节点词表)
- [节点落位](#节点落位)
- [连线与连接校验](#连线与连接校验)
- [边交互（选中、剪断与隐藏）](#边交互选中剪断与隐藏)
- [边数据与自定义边内容](#边数据与自定义边内容)
- [选区、复制与撤销](#选区复制与撤销)
- [历史时间线](#历史时间线)
- [分组、子图与连线路径](#分组子图与连线路径)
- [分组折叠与组框缩放](#分组折叠与组框缩放)
- [排布与对齐](#排布与对齐)
- [拖拽吸附与参考线](#拖拽吸附与参考线)
- [间距手柄、复制与批量连线](#间距手柄复制与批量连线)
- [增量布局](#增量布局)
- [命令注册制与快捷键](#命令注册制与快捷键)
- [输入配置（`input`）](#输入配置input)
- [无障碍（键盘与 aria）](#无障碍键盘与-aria)
- [节点呈现定制](#节点呈现定制)
- [观察窗能力一览](#观察窗能力一览)
- [聚焦与调暗](#聚焦与调暗)
- [富内容节点](#富内容节点)
- [动画（入场与镜头）](#动画入场与镜头)
- [视口剔除](#视口剔除)
- [规模化渲染（小地图、边层与低配槽）](#规模化渲染小地图边层与低配槽)
- [缩放档低配](#缩放档低配)
- [缩放控制与锁定](#缩放控制与锁定)
- [背景与世界坐标 overlay](#背景与世界坐标-overlay)
- [抬升查看（细节卡）](#抬升查看细节卡)
- [卫星组件](#卫星组件)
- [外部数据源与 AI agent 接入](#外部数据源与-ai-agent-接入)
- [只读姿态](#只读姿态)
- [持久化](#持久化)
- [PNG·SVG 导出](#pngsvg-导出)
- [TS 类型收窄](#ts-类型收窄)
- [无头内核](#无头内核)
- [API 参考](#api-参考)
- [本地演示页](#本地演示页)
- [dist 入口与源码消费](#dist-入口与源码消费)

## 装配基线

flowloom 是双件套：框架无关内核（`flowloom/kernel`，纯 TS 零 DOM 依赖）+ Svelte 5 渲染层（`flowloom/svelte`）。运行时零依赖，peerDependencies 仅 `svelte ^5`。

```js
import { createNodeRegistry, createGraph } from 'flowloom/kernel';
import { createCanvasController, CanvasView } from 'flowloom/svelte';
import 'flowloom/tokens.css'; // 浅色默认+深色覆写两段 token 表

const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);
const controller = createCanvasController({ registry, initialGraph: createGraph() });
// Svelte 宿主：<CanvasView {controller} />
// 非编译宿主（插件等）：mount(CanvasView, { target: el, props: { controller } })
```

主题：`tokens.css` 不挂属性时跟随系统 `prefers-color-scheme`；挂 `<html data-fl-theme="dark|light">` 即显式锁主题（挂属性与持久化归宿主壳，首帧前应用可免闪白）：

```js
const choice = localStorage.getItem('theme'); // '' | 'light' | 'dark'
if (choice === 'dark' || choice === 'light') {
  document.documentElement.dataset.flTheme = choice;
} // 无值不挂属性 = 跟随系统
```

一张画布一个 controller。卫星组件（NodeSearchBox / PropertiesPanel / Minimap / SelectionToolbox / ContextMenu）与画布共享同一 controller，各自挂载即用。`CanvasView` 自带 DOM 事件归一化管线：滚轮缩放（指针锚定）、空画布左键拖/空格/中键平移、Ctrl+拖框选、FitView 开箱即用。

装配三件易漏项：① `tokens.css` 必须引入（不引则组件走内建浅色回退值）；② 主题属性挂 `<html>` 上；③ 容器尺寸归宿主测量（Minimap 除外，见[卫星组件](#卫星组件)）。

## 节点词表

节点词表（registry）是宿主数据：库不枚举任何节点型，`createNodeRegistry([...])` 注入开放集。每项 `NodeTypeDef` 声明节点形状：

```js
createNodeRegistry([
  {
    typeId: 'ckpt',                    // 型标识（宿主自定义）
    label: '模型检查点',                // 显示名
    color: '#b39ddb',                  // 可选：类别色，染标题带
    edgeShape: 'step',                 // 可选：该型作为边源时的形状（见「边形状」）
    chrome: 'content',                 // 可选：'content'=富内容节点（见「富内容节点」）
    lowTier: 'content',                // 可选：低配档仍挂内容组件（仅 chrome:'content'，见「规模化渲染」）
    defaultSize: { width: 320, height: 220 }, // 可选：未给显式尺寸时的基础尺寸
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出', typeId: 'model' }], // port typeId=数据类型 id
    widgets: [                          // 可选：节点体/属性面板双入口的控件声明
      { name: 'steps', kind: 'number', label: '步数', min: 1, max: 150 },
      { name: 'mode', kind: 'enum', label: '采样器', options: ['euler', 'ddim'] },
    ],
    initialData: () => ({ status: 'todo' }), // 可选：落位播种工厂（见下）
  },
]);
```

widget 内建五型：`text` / `number` / `boolean` / `enum` / `textarea`；自定义 kind 走注册位接管（见[节点呈现定制](#节点呈现定制)）。端口 `typeId` 是数据类型 id：端口点与连线取 `--fl-port-{typeId}` / `--fl-link-{typeId}` 开放集 token（宿主 CSS 供值，未声明走中性缺省）：

```css
:root { --fl-port-model: #b39ddb; --fl-link-model: #b39ddb; }
```

### initialData 播种

词表项声明 `initialData?: () => Record<string, unknown>` 工厂，落位时调用产节点初始 data：widget 默认值、必填字段种子的官方通道。工厂必须返回新对象（每次落位调用一次；裸对象会让同型多节点共享引用，克隆与撤销语义都会脏）。三条落位路（`placeNode` / `placeNodeConnected` / 搜索面板确认、侧栏拖放）统一吃播种，种子进落位的那一张快照，undo 一次即连点带线带种全消：

```js
const registry = createNodeRegistry([
  {
    typeId: 'phase',
    label: '阶段',
    inputs: [],
    outputs: [{ portId: 'next', label: '下一步' }],
    initialData: () => ({ status: 'todo', level: 1 }),
  },
]);
```

边界：未声明 `initialData` 或未注册型照旧 `data: {}`；`addNode` 是全自持通道，直带 data 不吃播种；外部门 `applyExternal` 不吃播种（`entry.data` 通道既有）；工厂抛错透传（落位中止，零快照）。返回类型恒为宽 `Record<string, unknown>`，泛型收窄不级联到返回值（见[TS 类型收窄](#ts-类型收窄)边界）。

## 节点落位

三路落位，全部产生恰一张可撤销快照：

1. **双击空白**弹出节点搜索面板（词表过滤 / 键盘导航 / 回车落位，CanvasView 内置接线）。
2. **侧栏拖放**：宿主侧栏项 dragstart 写结构化 MIME，画布侧自动放行并在放置点落节点：

```js
import { setNodeDragData } from 'flowloom/svelte';
// 侧栏项 dragstart：写入 application/x-flowloom-node-type + text/plain 回退
item.addEventListener('dragstart', (e) => {
  if (e.dataTransfer !== null) setNodeDragData(e.dataTransfer, def.typeId);
});
```

3. **拖线到空白**：弹出搜索面板，确认后落新节点并自动连兼容端口（同名优先）。宿主也可自接落位 UI：`controller.onLinkEmptyDrop = (origin, at) => {...}`。

命令式落位：

```js
controller.placeNode('step', 200, 140); // 返回新节点
controller.placeNodeConnected('step', 200, 140, originPortHit); // 落节点+连线一步
```

双击节点可改道宿主：`controller.onNodeDoubleClick = (node, screen) => openNodeDialog(node, screen)`，在位即接管（不吃内建改名），返回 `false` 回落内建原位改名；参数=命中节点+画布本地屏幕坐标（锚浮层用）。改道只及节点体：空白、子图占位双击照旧。

## 连线与连接校验

**端口拖线**：从输出端口拖到输入端口建边；拖已连输入端口=改连（旧边摘除新边顶替，同一张快照）；拖线到空白=落新节点自动连。连线视觉：边默认 3px `#64748b`（缩放不敏感线宽，`--fl-link` 可定制），端口点与中继点在节点缘可见，选中节点的邻接边高亮加粗（选区色，选中即见其连接面）。

**有向边箭头**：边 to 端实心三角，屏幕恒定 11px（镜头缩放箭头屏幕尺寸不变），色随边族（类型色同链 / 中性缺省 / 选中邻接变选区色 / 浅深主题自适应），后退边朝向自动反转，层序=边路径之上端口点之下（端口点压箭头尖=箭入端口）。

**连接校验**（`connectionRules`）：声明哪些连接合法。校验单是宿主旁边声明，不进 node.data / undo / semanticHash / UI 格式，换单即时生效（props 形卸载自动复位）。两形同供为 AND 合流：

```js
// 词表兼容矩阵糖：typeId 对 typeId 有向映射（纯类型图零样板，数据可序列化）
controller.setConnectionRules({
  portTypeCompat: { image: ['image', 'mask'], control: ['control'] },
});
// 谓词主形：动态逻辑（连接数上限/跨字段/运行时状态），入参=富载荷端点
controller.setConnectionRules({
  isValidConnection: (from, to) => from.node.id !== to.node.id,
});
controller.setConnectionRules(undefined); // 撤销（opt-out）
```

选型：纯类型图用矩阵（只拦在册行，from 型不在册即放行，免全枚举门槛）；动态逻辑用谓词（入参 `ConnectionEndpoint = { node, port, side }`，方向恒 from=输出侧→to=输入侧）。同节点自连=基础面放行、谓词裁量（环归消费者语义）。

作用域=三路刷卡、四门不刷。刷卡：拖线新手势、改连换头、拖线搜索确认的自动连；校验不过=预览线即时红档（`data-fl-link-valid='false'`）、松手静默终止零快照。不刷：`applyExternal` 两门（真源权威）、直连 `addEdge`（宿主自己的手）、undo/redo（回放既成历史）、粘贴（忠实再现不滤边）。锁定落点的拖线预览同样显红、松手静默终止，失败反馈无弹窗无 toast，红档即时可感。

## 边交互（选中、剪断与隐藏）

边成为可选对象：选区机新增边集（`SelectionMachineState.edges`），节点与边选区共存。点击边=替换整选区（节点清空、只留该边）；Ctrl/Shift 点击=在边集里加选/减选并保留节点选区；点空白/Esc 同时清节点与边；框选仍只选节点。边选中是交互态：零图变、零快照、零 `semanticHash` 扰动；只读画布照常可选（选=看，Delete 才拦）。端点端口不可解析（中心回退边）的边不参与选中。

**行为变化（1.35.0）**：点边不再原位插点。按压边路径只进入选中；指针越过 3px 死区才在原按压点插入中继点并开始拖动（恰一张快照）；未越阈松开=零图变零快照。中继点点选删点、拖中继点改路径保持原语义。

```js
controller.getSelectedEdges(); // 图序边对象数组（空集=[]）
controller.selectEdge('e2', { additive: true }); // 切换该边并保留节点选区
controller.clearEdgeSelection(); // 只清边集，保留节点选区与在途手势
controller.removeEdge('e2'); // 删单边：恰一张快照；未知边 false
```

Delete 同时删除选中边与选中节点（一张快照）；任一端节点锁定的边冻结、不删；存活者保选。渲染钩子：边轨道与箭头 path 带 `data-fl-edge-selected` / `data-fl-edge-hover`（在场即空串），颜色只走 `--fl-edge-selected`（缺省别名 `--fl-selection`）/ `--fl-edge-hover`，库零内建颜色。

**悬停剪断（`edgeTools`）**：缺省 `false`；开启后悬停边约 400ms 在边中点（形状折线弧长中点）出现剪断钮，点击删边一张快照，指针离开/Esc 收起。触屏、只读姿态、`edgeHidden`、冻结边（任一端锁定）不启用；按钮只吃自身命中面，`data-fl-edge-cut="<edgeId>"`，token `--fl-edge-cut-bg/-border/-fg`。Esc 只在按钮揭示时被消费（只收工具，不清选区/不出口）。

**隐藏连线（`edgeHidden`）**：缺省 `false`；开启时卸载整个连线视觉层及其几何派生订阅（`.fl-edges` 不挂），保留图、连接关系/索引与素材引用；进入隐藏清空边选中（零图变零快照），画布根落 `data-fl-edge-hidden="true"`。不影响剔除、LOD、PNG/SVG 导出（导出恒吃图数据）；`data-fl-edge-count` 仍是图总数。

| prop | 缺省 | 语义 |
|---|---|---|
| `edgeTools` | `false` | 悬停 400ms 中点剪断钮；触屏/只读/锁定边不启用 |
| `edgeHidden` | `false` | 卸载连线视觉与几何订阅；图/连接/导出保留 |

```svelte
<CanvasView {controller} edgeTools />
<CanvasView {controller} edgeHidden />
```

## 边数据与自定义边内容

**边宿主数据** `CanvasEdge.data?: Readonly<Record<string, unknown>>`：住语义半边——`toUiFormat`/`fromUiFormat` 往返、`semanticHash` 稳定序列化纳入、剪贴板随边复制、`duplicateSelection` 随副本携带、`addEdge` 接收；布局半边（`layout.reroutes`）不重复存。旧 UI 格式无此键照读；无 data 的边 hash 与 1.34.0 逐字相同（键序不扰动）。外部写入面 v1 不变：`applyExternal` 仍只吃节点变化。

```js
controller.addEdge({
  id: 'e9',
  from: { nodeId: 'a', portId: 'out' },
  to: { nodeId: 'b', portId: 'in' },
  data: { kind: 'flow', label: '采样' },
});
controller.setEdgeData('e9', { status: 'running' }); // 浅合并；恰一张快照
```

`setEdgeData(edgeId, patch)` 键覆写、余键保留；未知边/空 patch no-op 返回 `false` 零快照；只读姿态只拦用户手势，本程序化方法恒放行。

**自定义边内容** `CanvasView.edgeComponent` 单槽（不是按 typeId 的边词表）：宿主返回 SVG 内容，渲染在每条边路径与箭头之后（`data-fl-edge-content="<edgeId>"` 包裹），路径、箭头、命中区与 `data-fl-edge-selected/-hover` 钩子仍由库负责。props=`{ edge, selected, hovered, scale }`（scale=当前镜头缩放）；宿主按 `edge.data.kind` 自行分支，v1 不引入边类型注册表。槽内容不进图数据/undo/序列化/`semanticHash`，也**不进 PNG/SVG 导出**（导出从图模型拼装，不含宿主 SVG 槽）。

```svelte
<script lang="ts">
  import type { EdgeComponentProps } from 'flowloom/svelte';
  let { edge, scale }: EdgeComponentProps = $props();
</script>

{#if edge.data?.kind === 'flow'}
  <text class="flow-label" text-anchor="middle" style:font-size={`${11 / scale}px`}>
    {String(edge.data.label ?? '')}
  </text>
{/if}
```

```js
import FlowEdgeLabel from './FlowEdgeLabel.svelte';
mount(CanvasView, { target: el, props: { controller, edgeComponent: FlowEdgeLabel } });
```

## 选区、复制与撤销

**选区**：框选（缺省 Ctrl+拖空白；`emptyDrag:'box'` 时为 plain 拖空白）、Ctrl 点选增减、整体拖动、Delete 删除（节点与边；均为手势级快照粒度：拖动帧不入队，松开恰一张）。

**复制粘贴**：画布聚焦时 Ctrl/Cmd+C 复制选中集、Ctrl/Cmd+V 粘贴。id 全量重映射、集内边保留、集外边不带入、连续粘贴逐次偏移、恰一张快照。剪贴板为版本化 JSON 契约（未知版本拒绝不炸），跨标签页/跨应用粘贴开箱成立：

```js
const text = controller.copySelection(); // 选区→契约文本；空选区 undefined
controller.paste(text); // 粘贴（缺省用本页内部缓存）；坏文本/未知版本 no-op
```

**撤销/重做**：`controller.undo()` / `controller.redo()`，快照式，覆盖一切图编辑（视口不入 undo）。栈状态查询 `canUndo()` / `canRedo()`，栈变必伴随 subscribe 通知，宿主按钮灰化免轮询。工具条按钮与键位同源：`controller.commands.executeCommand('fl:undo')`。

**多开标签**：每标签一套 controller+组件族独立实例，图/视口/选区/undo 四面互不串扰（库面零共享可变模块态）。切换形：

```js
const registry = createNodeRegistry([...]); // 词表只读，可跨标签共享
const tabs = new Map(); // tabId → controller（标签壳归宿主自管）
let view;

function activate(tabId) {
  if (view !== undefined) unmount(view); // 切走：卸载视图，controller 保留全量状态
  let controller = tabs.get(tabId);
  if (controller === undefined) {
    controller = createCanvasController({ registry, initialGraph: createGraph() });
    tabs.set(tabId, controller);
  }
  // 切回：同 controller 重挂即还原图/视口/选区/undo
  view = mount(CanvasView, { target: panelEl, props: { controller } });
}
function close(tabId) { tabs.delete(tabId); } // 关标签=丢弃引用；持久化按标签各存各键
```

常驻形（同页多 `CanvasView` 同时挂载）同样成立：实例互不感知，键位只在各自画布聚焦域触发；卫星组件按标签各挂各的，共享该标签的 controller。

## 历史时间线

撤销栈从 `canUndo`/`canRedo` 扩成可读时间线。内核 `describeChange(before, after)` 按前后快照差异返回判别联合；`SnapshotStore` 增只读 `entries()` 与 `goTo(index)`。控制器两个方法：

| 方法 | 语义 |
|---|---|
| `getHistory()` | `readonly HistoryEntry[]`：`{ index, label, current }`，index 自 0（最旧）连续编号、current=当前指针；**条目不含图快照** |
| `jumpToHistory(index)` | 指针跳到任意格；终态与连续 \|Δindex\| 次 undo/redo 完全等价；同格 `true` 零通知，越界 `false` 零状态 |

标签在**读取时**由相邻快照差分算出（提交点不存名字）；首格按空图→首态描述（空图得 `data` 0 哨兵「初始版本」）。外部写入仍零快照但 rebase 每格补拍：时间线条目不增、标签按真实差异重算。既有 `canUndo`/`canRedo`/`undo`/`redo` 不变。

`describeChange` 类别（时间线缺省中文文案同源）：

| kind | 参数 | 缺省文案 |
|---|---|---|
| `add-nodes` | `count` / `typeIds` | 新增 N 个节点 |
| `remove-nodes` | `count` / `typeIds` | 删除 N 个节点 |
| `move` | `count`（节点/组坐标+边中继点合计） | 移动 N 项 |
| `resize` | `count`（节点/组宽高合计） | 调整 N 项尺寸 |
| `connect` / `disconnect` | `count`（边件数） | 连接/断开 N 条边 |
| `rename` | `count` | 重命名 N 项 |
| `group` | `count` / `groupIds` | 调整 N 个分组 |
| `collapse` | `count` / `expanded` | 折叠/展开 N 个节点 |
| `data` | `count`（0=初始版本） | 修改 N 项数据 |
| `mixed` | — | 多项修改 |

`HistoryTimeline` 卫星：倒序列出（最新在上）、当前行 `aria-current` 高亮、点击行调 `jumpToHistory`；可选撤销/重做按钮（`undoRedo`，缺省 `false`）；`labels` 覆写整组文案（缺省中文）。列表 `role="list"`、行是按钮、`data-fl-history-row` 携带快照栈原索引。纯呈现面：只吃 controller 公共 API，不合成画布事件。

```svelte
<HistoryTimeline {controller} undoRedo />
<HistoryTimeline {controller}
  labels={{ list: 'History', undo: 'Undo', redo: 'Redo', change: (d) => `变更: ${d.kind}` }} />
```

## 分组、子图与连线路径

**分组**：Ctrl/Cmd+G 对选中集 toggle（选中集 ⊆ 某组即解组整组，否则成组；成员籍互斥，组框=成员包围盒+padding）。点组框=成员全选、拖组框=整组平移；Delete 删成员级联修剪、组随末成员消亡。组数据入 UI 格式布局半边，恒不入 semanticHash（分组是组织关注点，revision 不被扰动）：

```js
controller.toggleGroupSelection();
controller.fitGroupsToContents(); // 组框重算回包围盒
```

**子图**：Ctrl/Cmd+Shift+E 把选中集转换为嵌套容器，跨边界连线自动拆为「占位端口↔边界代理」配对（父层连线挂占位口、子层连线挂代理）。双击占位进入、面包屑回溯、`navigateBack()` 栈回退；每容器独立镜头（视口 LRU 记忆，重进复原）。子图入 UI 格式语义半边（转换/内容变更改变 semanticHash）；剪贴板不携子图：

```js
controller.convertSelectionToSubgraph(); // 空选区 no-op
controller.enterSubgraph('fls-1', { width, height }); // 尺寸可选=无镜头记忆时适配兜底
controller.exitSubgraph();
controller.navigateBack();
controller.getNavPath(); // 自根子图 id 链；getBreadcrumb() 取路径段
```

删占位=子图连同内容整体消亡；删边界代理=配对口与父侧挂口连线同删。节点/边 id 跨容器全局唯一。

**reroute 中继点**：从连线路径任意处按住拖动越过 3px 原位加中继点（分段贝塞尔即时随动；普通点击=选中边、图零变化，见[边交互](#边交互选中剪断与隐藏)）、拖中继点改路径、点中继点删点，每个写入动作恰一张快照（手势级粒度）。中继点入 UI 格式布局半边（`layout.reroutes`，键=边 id）、恒不入 semanticHash；删边时随边级联消亡；剪贴板不携。纯手势交互，渲染层零接线即得；无头环境直喂归一化事件同效：

```js
controller.dispatchInput({ type: 'pointer-down', x, y, button: 0, modifiers: [] });
controller.getRerouteState(); // 在途手势
import { edgeWaypoints, insertReroute, hitTestEdgePath } from 'flowloom/kernel';
```

## 分组折叠与组框缩放

**折叠态**：`CanvasGroup` 增三个可选布局字段——`collapsed?: true`、`expandedBounds?: Bounds`（折叠前的展开框）、`collapseShifts?: Record<nodeId, Point>`（让位锚点）。三者住 UI 格式布局半边（`layout.groups`），**不进 `semanticHash`**、不进语义半边；旧档无键读展开，缺 bounds 的折叠态按坏档读展开。

`controller.toggleGroupCollapsed(groupId)`：折叠=组框存 `expandedBounds` 并压成固定 220×64 卡片盒（导出常量 `GROUP_COLLAPSED_WIDTH`/`GROUP_COLLAPSED_HEIGHT`），成员、边、图数据全不动；展开=原框复原并清空折叠字段。折叠/展开各恰一张快照；只读拦截、未知组 `false` 零快照。

折叠态下成员节点不挂载；**仅两端同属该折叠组的内部边不挂载**，跨组边（一端在组内、另一端在组外，含两个不同折叠组之间）保留，并把组内端锚定到折叠卡片最近一侧的边中点（1.35.1/1.35.2 修正；图、选区、剪贴板与序列化保持原样，已选中的折叠成员仍保持选中但不可见，点原位不再命中）。组框悬浮或成员选中时左上角出折叠钮（`aria-expanded` 同步），双击组头同义；折叠卡片显示成员数与展开箭头。重新展开后按剔除/缩放档正常挂载。

**让位 reflow**：折叠按压缩后组框重算布局——同排/同列后继按 `GROUP_REFLOW_TOLERANCE = 28`（图坐标）识别，按 signed 位移向压缩盒靠拢（收起空间真正被利用）；压缩盒反而更大时外推避让。目标矩形与任一节点产生**新**重叠即放弃该轴（另一轴仍按剩余投影重试）；锁定节点不被推动并成为同轴屏障；组外普通节点/他组成员只按自身位置移动，组框不随动。`collapseShifts` 存被推动节点的**折叠前位置锚点**：展开仅当节点仍在「锚点+折叠位移」位置时还原，用户折叠后手动移动过的节点保留新位置。折叠+让位、展开+还原各仍恰一张快照，undo/redo 精确回相位。

**组框缩放**：选中组且未折叠、非只读时出现八向缩放手柄；拖动只更新本地预览框，松手一次提交。`controller.resizeGroup(groupId, bounds)`（`bounds={minX,minY,maxX,maxY}`，反向自动规范化）按节点**中心**结算成员：

| 规则 | 行为 |
|---|---|
| 中心在框内 | 未归组的普通节点加入（四边闭区间，边界算内） |
| 中心在框外 | 本组直接成员移出，解除组归属 |
| 锁定节点 | 不移入也不移出 |
| 他组成员 | 不被抢占 |
| 子图容器 | 只结算当前容器视图内的节点 |

成员籍仅以 id 表示，节点恒持绝对图坐标（无相对坐标换算）；连线、`nodeStates`、素材身份与选区集不变。框几何+成员籍合并为恰一张快照（undo 同时还原尺寸与归属）；折叠组禁用缩放（手柄不渲染，内核/门面双拒）；框与成员籍皆无变化 `false` 零快照。缩放拖动复用吸附（`align:'edges'`，只吸边、不吸中心；`SnapOptions.resize:false` 关档），参考线同源。只读只拦手柄手势，程序化 `resizeGroup` 恒放行。

```js
controller.toggleGroupCollapsed('g1'); // true=已翻转
controller.resizeGroup('g1', { minX: 0, minY: 0, maxX: 640, maxY: 360 });
```

## 排布与对齐

kernel 排布数学是纯函数（零 DOM/零词表依赖），命令式门面均恰一张快照、排布后选区不丢、涉及组框自动重适配：

```js
controller.alignSelection('left'); // 六轴：left/center-x/right/top/center-y/bottom
controller.distributeSelection('horizontal'); // 等间隙分布（首末不动）
controller.autoLayout(); // 整图分层自动排布（Sugiyama 简化版：破环/分层/重心定序/锚定原域）
controller.autoLayout({ direction: 'tb' }); // 默认 L→R（层沿 x 推进）；显式回纵向
controller.autoLayoutSelection(); // 选区排布（分组域=点组框选全体成员后走此路）
```

排布时所涉边中继点清空重置（边随新分层直接走新路径，恰一张快照位移+清点同回）；已就位且无中继点可清时 no-op 零快照。默认单键 L（`fl:auto-layout` 命令，可换绑）。

## 拖拽吸附与参考线

`CanvasView.snap?: boolean | SnapOptions`，缺省 `false`（1.34.0 行为零变化）；`true`=全套缺省，对象档逐键覆盖：

| 选项 | 缺省 | 语义 |
|---|---|---|
| `thresholdPx` | `8` | 吸附阈值，**屏幕 px**（求解时折图单位）；非有限/负数回落，`0`=只认精确对齐 |
| `align` | `'edges+centers'` | 吸附锚点面：边+中心 / 只认边（`'edges'`） |
| `equalSpacing` | `true` | 同行/同列等间距吸附（关=只做对齐） |
| `multiSelect` | `true` | 多矩形（多选/整组）按并集包围盒吸附；`false`=多矩形不吸附 |
| `resize` | `true` | 组框缩放吸附开关（复用同一求解，只用边锚点） |
| `guides` | `true` | 是否产参考线；`false` 仍吸附但不出线 |

单节点、多选包围盒与整组拖动都吸附：整组以组框为主吸附盒（框无锚点时回落成员内容并集），成员随框刚性平移；组框缩放只吸边、不吸中心。候选集由渲染层先按视口剔除（可视图矩形+200px 保留圈）并排除移动中的节点，内核 `computeSnap` 不做空间索引/全图扫描。拖动中按住 Alt **临时关闭**吸附（与 Alt 复制分层：pointer-down 的 Alt=复制起手，pointer-move 的 Alt=关吸附）；程序化移动（`moveNode`/`previewNodePositions`/排布）不吸附；只读画布零图写。

参考线挂世界坐标层、节点之后，`pointer-events:none`，不合成画布事件。对齐线 `data-fl-snap-guide="vertical|horizontal"`；等间距标注是两段括号线+端点刻度+两段距离标签（`data-fl-snap-spacing-guide/-segment/-tick/-label`）。视觉走 token：`--fl-guide`（线）、`--fl-guide-label-bg` / `--fl-guide-label-fg`（标签）。参考线不进图/undo/序列化/`semanticHash`。

等间距 v1 只做「移动盒夹在同行/同列两候选之间居中」：交叉轴容差 28 图坐标 px、最小间隙 8；不做相邻节奏延续。`equalSpacing:false` 逐字回到纯对齐。

```svelte
<CanvasView {controller} snap />
<CanvasView {controller} snap={{ thresholdPx: 12, equalSpacing: false, guides: false }} />
```

## 间距手柄、复制与批量连线

**间距手柄 `GapHandles`**：与 `SelectionToolbox` 并列的宿主挂载卫星。选中 ≥2 个普通节点时，在轴序相邻节点的水平/垂直间隙上显示手柄（交叉轴投影交叠 ≥ 较小尺寸 50% 才认行/列；负间隙不出）。拖动手柄调整该段间距、后续节点按序整体推移；双击手柄把该轴间距均分（与 `distributeSelection` 同一份数学）；松手恰一张快照。拖动帧经 `controller.previewNodePositions(map)` 只写视图不落快照，松手/取消经 `commitNodePositions()` 收一张。手柄不改变选区、不触发吸附、不抢画布手势；组、子图保留型与组内成员不参与；只读隐藏。

```svelte
<GapHandles {controller} />
```

**复制**：`controller.duplicateSelection(offset?)` 复制选中节点、两端都在选区的内部边、全体成员都被选中的组；副本取新 id，组框与成员关系重建；外部边不带入，保留型节点（子图占位/边界代理）不复制，`nodeStates` 旁挂永不复制，节点 data 按剪贴板同口径搬运（深拷可序列化由宿主保证）。默认偏移 `PASTE_OFFSET_PX`（20px）；新集即当前选区、恰一张快照（undo 只删副本）。空选区/全为保留型返回 `undefined` 零快照。只读拦用户手势与内建命令，程序化方法恒放行。

命令 `fl:duplicate`（缺省 **Mod+D**，即 Ctrl/Cmd+D）与 Alt+拖拽共用同一内核路径：Alt 在拖动起点克隆，克隆体跟随指针、原节点不动；Alt 单击（未越拖动阈值）不复制；拖动中松开 Alt 不取消克隆；内部边/完整组随副本、外部边不带。一次手势一张快照。

**批量连线**：选中 ≥2 个普通节点时，选区包围盒右边出现连接柄；拖到目标节点体或端口，`controller.connectSelectionTo(target)` 逐源在自身输出口声明序里找首个兼容口（锁单/词表矩阵/宿主谓词三面同源），兼容者建边、不兼容/重复/未知源跳过；`target` 为节点体时目标口=该节点首个输入口，显式 `{ nodeId, portId, side? }` 直用。返回 `{ graph, created, skipped }`；`created === 0` 时 graph 与入参同引用、零快照零通知，成功则恰一张快照（一次 undo 撤掉全部新建边）。目标端口是否接受多条边仍由宿主 `ConnectionRules` 决定，不新增基数规则；拖到空白回落既有搜索落位单连（v1 不做空白批量落位）。`onBatchConnect` 回调报告同一结果（零条也报）；只读不出柄、命令路零结果（内核纯函数是程序化面）。

```js
controller.duplicateSelection(); // 默认 +20px；返回新节点 id 集
controller.duplicateSelection({ x: 40, y: 0 });
controller.connectSelectionTo({ nodeId: 'sink' }); // { graph, created, skipped }
```

## 增量布局

流式追加不重排：`autoLayout` 是整图/选区的初始摆位；直播式逐批追加走两个原语——外部单 `below`（新节点往下挂）与命令 `stackNodes`（既有节点按名单收成一列）。两者共用 `nodeSize` 派生尺寸与 `AUTO_LAYOUT_GAP_Y`（80），折叠高/widget 行高自动随动，先用 `autoLayout` 摆整图再流式续列看不出接缝：

```js
// 流式追加：新节点挂在上一个节点正下方（x=宿主钉的列左缘；省略 x 则取锚左缘）
controller.applyExternal({
  nodes: { upsert: [{ id: 'T-110', typeId: 'ticket', below: 'T-109', x: 400 }] },
});
// 既有节点收列：名单序即列序，首节点落 {top,left}，其后按前驱实际高+80 递进
controller.stackNodes(['T-101', 'T-104', 'T-110'], { top: 120, left: 400 });
```

`below` 允许重叠、不做占用扫描（同锚挂两节点重叠=宿主 bug，不报错），缺锚降级到默认档不抛错，与 `near`/`y` 互斥（守卫抛错），也不自动连边（边恒由宿主 `edges.upsert` 递）；批内后项可 `below` 前项。`stackNodes` 只动名单内、不清 reroute、恰一张快照可撤销（no-op 零快照返回 false），死 id 跳过、重复 id 去重保首见。两条边界：**列 x 与列宽宿主自管**（`below` 的 x 可被宿主覆写，库不量列宽、不做列间碰撞）；**gap 不可覆写（v1 有意）**——覆写会让 `autoLayout` 与 `below`/`stackNodes` 两条路径的间距漂开。列内插队=两步：`below` 落到目标前驱下方（此时与后邻重叠），随后对整列 `stackNodes` 收干净；删中间/头部留洞同理用 `stackNodes` 收列。

## 命令注册制与快捷键

命令（id+label+可执行）与键位绑定分离：内建廿六命令已注册+默认键位表在册；宿主注册自家命令、换键、查表、存档全程不碰库码。键位只在画布聚焦域触发（不劫持宿主全局键）；未命中组合键照常落内核交互机：

```js
controller.commands.register({ id: 'host:ping', label: '宿主命令', run: () => {...} });
controller.commands.bind({ key: 'p', ctrl: true, alt: true, shift: false }, 'host:ping');
controller.commands.bindings(); // 当前绑定表（拷贝）
controller.commands.executeCommand('fl:undo'); // 工具条按钮与键位同源
import { serializeKeyBindings, parseKeyBindings } from 'flowloom/kernel';
const revived = parseKeyBindings(serializeKeyBindings(controller.commands.bindings()));
// 键位存档=独立键版本化文档，不入 UI 格式，存储介质归宿主；坏档 undefined→回退默认表
```

内建命令：`fl:undo` `fl:redo` `fl:copy` `fl:paste` `fl:duplicate` `fl:delete-selection` `fl:cancel-gesture` `fl:fit-view` `fl:auto-layout` `fl:group-toggle` `fl:convert-subgraph` + 键盘面 `fl:select-next` `fl:select-prev` `fl:nudge-up/down/left/right` 与 `*-large` 八件、`fl:activate-selection` `fl:zoom-in` `fl:zoom-out` + 出口 `fl:exit-canvas` `fl:exit-canvas-backward`（无头 no-op，`CanvasView` 挂载后为 DOM 焦点转移）。

默认键位：Delete 删除 / Escape 取消手势（无手势无选区时向前出口） / Shift+Esc 向后出口 / Ctrl+C·V / Ctrl+D 复制选区并偏移 / Ctrl+Z·Ctrl+Shift+Z·Ctrl+Y / F 适配全图 / L 自动排布 / Ctrl+G / Ctrl+Shift+E + 键盘面（Tab·Shift+Tab 遍历 / 方向键 nudge / Shift+方向 大步 / Enter 激活 / +·=·- 缩放）。Delete/Escape 语义住内核交互机，命令是其绑定面别名，解绑后回落机内原语义。

## 输入配置（`input`）

`CanvasView` 的 `input` 是唯一新增的输入配置入口；键位仍归 `controller.commands`。分层心智（谁管什么）：

| 层 | 面 |
|---|---|
| 注册/数据 | `controller` 的 `nodeComponents` / `widgetComponents` / `contextMenuItems` / `nodeStates` / `nodeLocks` / `connectionRules` |
| 呈现 | `focus` / `edgeShape` / `edgeJump` / `labels` / `cull` / `lod` / `lift` / `animation` + 焦点环 token |
| 输入/姿态 | `readOnly` + `input.keyboard`（`tabTraversal`）+ `input.pointer`（`emptyDrag` / `boxModifier`） |
| 键位 | `controller.commands`（`bind` / `unbind` / `match` / `bindings` + `condition`） |

```svelte
<CanvasView {controller} input={{ keyboard: { tabTraversal: false } }} />
```

`input.keyboard.tabTraversal`=Tab 遍历开关，缺省 `true`。`false` 时 Tab/Shift+Tab 不再被画布消费，浏览器原生 tab 序穿过画布（画布内控件/折叠钮照常停靠，最终离开画布）；`true` 逐字回到图序遍历（选区与 `aria-activedescendant` 跟随）。声明式语义：`input` 整体省略=不碰 controller 槽；部分对象只覆盖指定项；卸载或回 `undefined` 恢复挂载前的值（不冲掉宿主手调）。子对象省略（只给 `keyboard` 不给 `pointer`）=该子对象对应的槽不写入（no-touch）；`pointer` 子对象在场时未指定的键按缺省解析（`pointer: {}` 即 pan/ctrl，不沿用上一次值），`keyboard.tabTraversal` 未给则不碰条件槽。不持久化、不进图数据/undo/序列化/`semanticHash`；多画布各自解析。

**指针（`input.pointer`）**：空画布左键拖的总档位（只影响「从空白按下」的路由；点/拖节点、端口、边、中继点、组时既有行为逐字不变）。

| 输入 | 缺省（`emptyDrag:'pan'`） | `emptyDrag:'box'`（1.33.0 兼容档） |
|---|---|---|
| plain 左键从空白拖 | 平移画布（与空格/中键同一条视口机路径） | 框选 |
| plain 左键点空白（总位移 ≤3px） | 清空选区 | 清空选区 |
| `boxModifier`（缺省 Ctrl；box 档忽略）+ 拖空白 | **替换**框选（按下即清现选、空基底起框） | 追加框选（Ctrl/Shift 均追加；该档忽略 `boxModifier`） |
| Shift + 拖空白 | **追加**框选（现选为基底） | 追加框选 |
| 中键拖 / 空格+拖 | 平移 | 平移 |
| 双击空白 | 节点搜索面板 | 节点搜索面板 |

```svelte
<CanvasView {controller} input={{ pointer: { emptyDrag: 'pan', boxModifier: 'ctrl' } }} />
<!-- 保留 1.33.0 框选缺省：plain 拖=框选，Ctrl/Shift 追加 -->
<CanvasView {controller} input={{ pointer: { emptyDrag: 'box' } }} />
```

- `emptyDrag` 缺省 `'pan'`；`'box'` 逐字回到 1.33.0（`boxModifier` 在该档忽略）。
- `boxModifier` 缺省 `'ctrl'`，可选 `'meta'` / `'alt'`；macOS 上 Ctrl+左键常被系统当右键——需要框选时设 `boxModifier: 'meta'`。
- 空白按下后总位移 ≤3px 松开=点击：清空选区、不产生平移；>3px 才起平移。两次 ≤3px 点击不产生平移，双击空白照常开搜索。
- 升级迁移：不传 `input.pointer` 的旧宿主升级后得到 `emptyDrag:'pan'` 新缺省；要逐字保留 1.33.0 的 plain 拖=框选，显式设 `emptyDrag:'box'`（`boxModifier` 在该档忽略）。
- 只读：平移、框选、点空白清选区照常（选区是交互态不是图写）；空白拖动全程零图写、零快照。
- 触摸：无修饰键，缺省即平移；需要框选的触摸宿主设 `emptyDrag:'box'`（本版不做触摸专用手势/双指平移）。
- 光标钩：画布根**仅**在 `emptyDrag:'pan'` 档带 `data-fl-empty-drag="pan"`，供宿主 CSS 自定光标；库不强制整块 `cursor: grab`（节点/边/组语义不同会误导），拖拽中沿用 `.fl-panning` 的 `grabbing`。
- 与 `input.keyboard` 同一套声明式语义：省略不碰槽、部分对象只覆盖指定项（**未指定键取缺省，不沿用旧值**）、卸载/回 `undefined` 恢复挂载前值；多画布各自解析。

**渐进披露：普通宿主只碰开关，自定义键位宿主才碰条件。** 开关在实现上是默认 Tab/Shift+Tab 两条绑定的可序列化生效条件（`condition: 'tabTraversal'`），不删绑定；`bindings()` 与键位存档如实带该字段。只有宿主自己装配条件键位时才需要条件面：

```js
import { TAB_TRAVERSAL_CONDITION } from 'flowloom/svelte'; // 也可从 flowloom/kernel 取
controller.commands.bind(combo, 'host:command', 'canvas', 'host:mode'); // 第四参=条件名
controller.commands.setCondition('host:mode', false); // 条件关=该绑定不参与 match
controller.commands.isConditionEnabled('host:mode'); // false
controller.commands.executeCommand('host:command'); // 条件不影响命令执行
```

条件名缺省全开（含宿主自定义名）；关闭只让携该条件的绑定不参与 `match`，绑定仍在表里、可序列化。`condition` 是键位存档的加性可选字段，`KEYBINDINGS_DOC_VERSION` 不变、旧档照常解析。

## 无障碍（键盘与 aria）

声明口径照实：键盘能到达+能操作核心动作+读屏能识别的**最小声明集**（交互可达档）；不声明 WCAG 合规、不声明读屏完整叙事（aria-live 播报不做）。

键盘能力（键位只在画布聚焦域消费，全部经命令注册制可换绑）：

- **遍历**：Tab/Shift+Tab 图序遍历改选区（单选语义，与点击选中同权；无选区=图序首/末，循环 wrap）。「选区即焦点」：DOM 焦点恒留画布根（单 tab stop），节点无第二真源焦点态。
- **nudge**：方向键=选中集位移 1px、Shift+方向=10px，每有效按键恰一张快照；锁定节点放行（锁拦存在性/连接不拦挪位）；按住连击有 repeat 防抖。
- **Enter 激活**：选中节点上 Enter=双击面完整等效（`onNodeDoubleClick` 钩子改道优先，缺省回落原位改名）；子图占位=进入；空选区 no-op。
- **缩放**：`+`/`=`/`-` 绕视口中心步进 ×1.2。
- **平移**：空格按住+方向键=屏幕域 50px 步进。
- **出口**：Esc 三层（手势→取消、选区→清选区、都无→向前出口）；Shift+Esc 向后出口。

### 画布出口（Esc / Shift+Esc）

画布根是单 tab stop 的 `role="application"` 区域，库在接管键盘的同时提供出口。plain Esc（无 Ctrl/Alt/Meta/Shift）按三层判定——仅当它仍指向内建 `fl:cancel-gesture` 或该组合键未绑定时生效：

| 状态 | 行为 |
|---|---|
| 有手势（框选/拖动、连线、reroute） | 取消手势（既有语义） |
| 无手势、有选区 | 清空选区（既有语义） |
| 无手势、无选区 | 执行 `fl:exit-canvas` 向前出口，不修改选区 |

`Shift+Esc` 默认执行 `fl:exit-canvas-backward`（向后出口）：有在途手势时 no-op（不抢取消手势），有选区照常出口且不清选区；按键 repeat 只消费不执行。两条出口命令都可 `bind` / `unbind` 换绑，只读姿态下照常可用；无头装配下执行为 no-op。

**菜单开面期**：右键菜单开着时，plain Esc 归关菜单（不出口、不清选区）；两条出口命令（含 `Shift+Esc`）此时 no-op——焦点不被从菜单下抽走。

**宿主改绑接管**：把 plain Esc 改绑到任何其他命令后，Esc 完全归宿主，三层出口不再介入；只解绑不另绑时，plain Esc 仍走分层出口（spec 明定的「或该组合键未绑定」）。`Shift+Esc` 与两条出口命令同样可被宿主换绑。

**升级注意**：1.33.0 中「无手势、无选区按 Esc」是无操作，本版起改为向前出口；依赖旧无操作语义的宿主把 plain Esc 改绑到自家命令（含 no-op 命令）即可完全接管。

**出口落点与限制**：在画布所属文档按 DOM 序取画布之后/之前的首个可聚焦元素（与抬升卡同一可聚焦词表），跳过画布根及其子树与 `aria-hidden="true"` / `inert` 区；本向没有则试对侧，两侧都没有则焦点回 body。限制：正 `tabindex` 不重排（按 DOM 序而非 tabindex 值序）、不穿 shadow DOM；目标滚入视口用浏览器默认滚动。

焦点环：画布根键盘聚焦（`:focus-visible`）显示 2px `--fl-focus-ring`（缺省别名 `--fl-selection`，深色自动跟随）内缩 outline；鼠标点选不出现。

### `role="application"` 键盘契约与 Tab 开关

画布根 `role="application"` 的契约：焦点进入画布后键盘由库接管——Tab/Shift+Tab 图序遍历、方向键 nudge、Enter 激活、Esc/Shift+Esc 出口。Tab 遍历开关（`input.keyboard.tabTraversal`，缺省开）关闭时，两条 Tab 绑定仍在表里但不参与匹配，浏览器原生 tab 序穿过画布（画布内折叠钮/widget 输入框成为正常 tab stop）；宿主自绑的 Tab 命令（无 condition）不受开关影响。所有键位仍经 `controller.commands` 可换绑。

Tab 默认绑定是行为变化（升级注意）：画布聚焦时 Tab 从「离开画布」变「遍历节点」。需要 Tab 跳出画布的宿主优先用开关（保留绑定、随时切回，见[输入配置](#输入配置input)）；也可 `controller.commands.unbind({ key: 'tab', ctrl: false, alt: false, shift: false })`。

### 宿主入口：skip link / 入口按钮

库不做库内「进入画布」入口——`role="application"` 仍需要宿主把焦点送进来。两种常见装配：

```svelte
<script>
  let host;
  const focusCanvas = () => host?.querySelector('.fl-canvas')?.focus();
</script>

<a href="#node-canvas" onclick={(event) => { event.preventDefault(); focusCanvas(); }}>
  跳到节点画布
</a>
<button type="button" onclick={focusCanvas}>进入画布（Esc 出口）</button>
<div id="node-canvas" bind:this={host}>
  <CanvasView {controller} />
</div>
```

skip link 放文档最前（视觉隐藏、聚焦可见）；入口按钮适合嵌在工具条。焦点进入后 Esc/Shift+Esc 一次即可离开，不会形成键盘陷阱。

aria：画布根 `role="application"` + `aria-label` + `tabindex=0`；`aria-activedescendant` 跟随选区；节点 `role="group"` + `aria-label`=`displayNodeTitle` 单源；折叠钮两态 `aria-label`+`aria-expanded`。边不挂 aria（视觉路径关注点）、`aria-selected` 不用（中性容器角色不合法承载，选中语义由 activedescendant 单点表达）。i18n：库产 aria-label 经 `CanvasView` 可选 `labels` props 覆写：

```svelte
<CanvasView {controller} labels={{ canvas: 'Node canvas', collapseNode: 'Collapse node', expandNode: 'Expand node' }} />
```

键盘隔离守卫（表单兼容的前提）：起自控件域（节点内 widget `data-fl-widget` / 卫星件 `data-fl-satellite`）的键事件不进命令接线与派发环；画布聚焦时 Tab 遍历节点，输入框内 Tab 照常走宿主 tab 序不被吞。

## 节点呈现定制

**节点内 widget**：词表声明了 `widgets` 的节点在节点体上直接长出控件（标题条+端口标签行+widget 行三段形），与属性面板双入口同数据两视图零冲突。控件提交=`setNodeData` 恰一张快照；点控件不改选区不起节点拖动（widget 行事件自吞）；控件内键入不触发画布命令键。节点高度/宽度=kernel 派生单源（标题条 24+端口行 20×行数+widget 块；有 widgets 节点最小宽 240），端口沿新高度均分、组框/排布/连线锚定全吃新高度。

**复杂结构挂自定义 widget**：内建五型是扁平单值，嵌套结构（如 `data.pos = {x, y}`）表达不了。注册位 `widgetComponents` 按 kind 指名挂自定义组件，面板/节点体两入口同一覆盖面。三步：①词表声明自定义 kind、②写组件、③注册位贯入：

```js
// ① 词表声明自定义 kind（与内建型同一名空间，注册位指名即接管）：
createNodeRegistry([{
  typeId: 'mover', label: '移动节点', inputs: [], outputs: [],
  widgets: [{ name: 'pos', kind: 'vec2', label: '位置' }], // data.pos = { x, y }
}]);
```

②组件本体（与 `playground/vec2-widget.svelte` 逐字同源，演示页即活例）：

```svelte
<script lang="ts">
  /** 自定义 widget 活例组件：嵌套对象型 data（pos={x,y}，内建五型表达不了的结构）
   * 经注册位 widgetComponents 按 kind='vec2' 接管。props 契约=WidgetComponentProps：
   * value=节点 data 键现值、def=词表项描述、onCommit=提交单口（调用方接
   * controller.setNodeData，恰一张快照可撤销）。使用手册「复杂结构挂自定义 widget」
   * 样例与本品逐字同源（文档骗人零容忍）。 */
  import type { WidgetComponentProps } from 'flowloom/svelte';

  let { value, def, onCommit }: WidgetComponentProps = $props();

  /** 值宽松读：未初始化/缺键/异形 → 空对象兜底（组件自卫，首编辑前 data 无此键不炸）。 */
  const cur = $derived(
    typeof value === 'object' && value !== null
      ? (value as { x?: number; y?: number })
      : {},
  );

  /** 轴现值：缺键读 0（显示兜底非数据补全，不写回 data）。 */
  function axis(k: 'x' | 'y'): number {
    const v = cur[k];
    return typeof v === 'number' ? v : 0;
  }

  /** 无障碍标签：词表 label 冠头+轴名（def 随词表项原样到达，用不用随意）。 */
  function axisLabel(k: 'x' | 'y'): string {
    return `${def.label ?? def.name} ${k}`;
  }

  /** 每轴一提交：合法值整对象回写（浅合并单键 pos）恰一张快照可撤销；空串/非有限
   * 数不写、控件回显数据现值（内建 number 同款纪律：type=number 输入框非法输入
   * DOM 值即空串，空串须显式拒绝：Number('')===0 会被当合法 0 写入）。 */
  function commit(k: 'x' | 'y', e: Event & { currentTarget: HTMLInputElement }) {
    const raw = e.currentTarget.value;
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n)) {
      onCommit({ ...cur, [k]: n });
    } else {
      e.currentTarget.value = String(axis(k));
    }
  }
</script>

<div class="vec2-widget" data-fl-vec2>
  <input
    class="vec2-input"
    type="number"
    aria-label={axisLabel('x')}
    value={axis('x')}
    onchange={(e) => commit('x', e)}
  />
  <input
    class="vec2-input"
    type="number"
    aria-label={axisLabel('y')}
    value={axis('y')}
    onchange={(e) => commit('y', e)}
  />
</div>

<style>
  /* 自定义件自带样式（库 .fl-widget-input 是 WidgetControl 的 scoped 类不落宿主件，
   * 同 token 面手写同款视觉：两轴并排填满字段格；user-select 覆写=画布域
   * user-select:none 会杀输入框内文本选择，供件面同款）。 */
  .vec2-widget {
    display: flex;
    width: 100%;
    min-width: 0;
    gap: 4px;
  }
  .vec2-input {
    box-sizing: border-box;
    min-width: 0;
    flex: 1;
    padding: var(--fl-panel-space-xs, 2px) var(--fl-panel-space-sm, 5px);
    border: 1px solid var(--fl-panel-border, #e2e8f0);
    border-radius: var(--fl-panel-radius, 4px);
    font: inherit;
    color: inherit;
    background: var(--fl-panel-bg, #ffffff);
    user-select: text;
  }
  .vec2-input:focus {
    outline: 2px solid color-mix(in srgb, var(--fl-selection, #2563eb) 45%, transparent);
    outline-offset: -1px;
  }
</style>
```

```js
// ③ 注册位贯入（两入口同形 props）：
import Vec2Widget from './Vec2Widget.svelte';
// mount(PropertiesPanel, { target: panelEl, props: { controller, widgetComponents: { vec2: Vec2Widget } } })
// mount(CanvasView, { target: el, props: { controller, widgetComponents: { vec2: Vec2Widget } } })
```

`def` 随词表项原样到达（label/min 等），消费与否随意；自定义件自带样式（token 面 `--fl-panel-*` 开放同用）。

**主题与节点 chrome**：暗色为 slate 冷灰族（画布底 `#10131a`/节点面 `#1e293b`，全表见 tokens.css）；选中族保蓝贯穿浅深（`--fl-selection` 浅 `#2563eb`/深 `#60a5fa`）。单 token 覆盖：表内任意 `--fl-*` 在宿主 CSS 可覆写（表先载入、宿主规则后写即胜）。类别色 `NodeTypeDef.color` 染标题带（color-mix 混节点底色，浅深自适应）。

**节点折叠**：词表声明了 `widgets` 的节点标题条左侧有 chevron 开关，点击折叠成标题条形（高 32，宽不变）、再点复原。恰一张快照可撤销：

```js
controller.toggleNodeCollapsed(nodeId); // true=已翻转；未知节点 false 零快照
```

折叠是纯视图关注点：随 UI 格式布局半边持久化（`layout.nodes[id].collapsed`）、恒不进 semanticHash、剪贴板不携（粘贴默认展开）。端口沿折叠高均分、组框/排布/命中全吃折叠高。

**节点状态呈现**（`nodeStates`）：per-instance 呈现数据（状态/进度等活图）经 props 直达渲染层，零 kernel 缝、零 node.data 写、零 undo/semanticHash 污染：呈现契约与存储分离，真源宿主持有（轮询/推送随意）。两子袋开放集键（status/priority/severity/progress/load…全走得通）：

```js
// 离散值走 data 轨（选择器钩）、连续量走 vars 轨（可参与 calc/width、携带颜色/带单位串）
const nodeStates = {
  n1: { data: { status: 'running' }, vars: { progress: '42%', load: 3, tone: '#ffd500' } },
};
// mount(CanvasView, { target, props: { controller, nodeStates } })
```

运输契约：`data` 袋逐键→节点根 `data-fl-state-{key}` 属性、`vars` 袋逐键→根 inline `--fl-state-{key}` 变量，只落节点根（宿主 CSS 后代选择器自根取用）；键形状守卫 `^[A-Za-z0-9_-]+$`（不合规键整对跳过）；活图更新=替换袋对象（新引用）。结构位两件（结构 CSS 入库、视觉面零预置，宿主不写即不可见）：徽章位=标题条右端 `.fl-node-badge` 空 span 恒渲染；进度条位=底缘 `.fl-node-progress` overlay（`vars.progress` 约定键在场才渲染）+fill `width: var(--fl-state-progress, 0)` 机械消费。两位皆盒内 overlay 零高度，kernel 几何不知情：

```css
/* 宿主视觉最小集（色/动效全权在宿主）。特异度姿势：库 scoped 节点样式与宿主属性
   选择器同特异度且注入在后赢平局，宿主选择器加 id 前缀提权 */
#app .fl-node[data-fl-state-status='running'] { border-color: #2563eb; }
#app .fl-node[data-fl-state-status='done'] .fl-node-badge { background: #16a34a; }
#app .fl-node-progress { background: rgb(100 116 139 / 20%); }
#app .fl-node-progress-fill { background: #2563eb; transition: width 120ms linear; }
```

**边形状**：连线几何路由四型 `EdgeShape = 'bezier' | 'straight' | 'step' | 'smoothstep'`，纯渲染层配置不进 kernel 图数据/序列化。横平竖直（step/smoothstep）是管线图/审批流/状态机一类图的版式语言。声明面双供，解析优先级=from 侧节点型词表 `NodeTypeDef.edgeShape` > 全局缺省 > `'bezier'`：

```js
mount(CanvasView, { target: el, props: { controller, edgeShape: 'smoothstep' } }); // 全局缺省
controller.setEdgeShape('step'); // 命令式同效（undefined=回 bezier）
```

四型对照：bezier=水平切线贝塞尔（缺省）；straight=两点直线（端口锚定制下后退边可能穿越节点，型内固有）；step=正交最少拐点折线；smoothstep=step 圆角档（拐点切角半径屏幕恒定 6px）。三连带：箭头朝向跟末段切向、边路径命中跟形状、拖线预览跟声明形状。reroute 中继点=固定必经拐点（折线形下相邻顶点间各自走形状段，所见即所得）。

**跨线桥**（`edgeJump`）：边-边交叉处往跳边插半圆弧「跳过」的清晰化件（工程制图惯例），连线密集的图里两条线在哪相交一眼可读。全局开关缺省 `false`，纯图面风格约定不进词表不进图数据/序列化/undo：

```js
mount(CanvasView, { target: el, props: { controller, edgeJump: true } });
```

跳边=边 id 字典序大者（稳定裁定，拖动时弧随交叉出现/消失而跳边不换侧不闪）；同端口扇出边的近锚交叉不画弧；弧半径屏幕恒定 7px。与绕障正交：本件只处理边-边交叉（不改道），边-节点穿越的绕障路由不在库内；minimap 无连带。

## 观察窗能力一览

观察窗能力清单：八项面向外部数据源与直播观察窗的能力，全部默认关闭、互不耦合、不传即零变化，按需开启。每项小节都带声明样例与边界清单：

| # | 能力 | 入口 | 一句话 |
|---|---|---|---|
| 1 | [富内容节点](#富内容节点) | `chrome:'content'` + `nodeComponents` | 标题条保留，以下整块内容区交宿主组件（图片/网格/自定义） |
| 2 | [聚焦与调暗](#聚焦与调暗) | `focus` prop | 宿主给成员名单，库落 `data-fl-focus*`/`data-fl-dim` 钩，视觉全归宿主 CSS |
| 3 | [动画（入场与镜头）](#动画入场与镜头) | `animation` + `{ animate }` / `controller.animate` | 外部门驱动的入场与镜头飞行，单份版本化配置 |
| 4 | [视口剔除](#视口剔除) | `cull` prop | 只挂视口与保留圈内的节点/边/组，只压 DOM |
| 5 | [缩放档低配](#缩放档低配) | `lod` prop | 按缩放切全量/中间/低配三档保真度 |
| 6 | [抬升查看（细节卡）](#抬升查看细节卡) | `lift` prop + `controller.lift` | 只读画布双击 content 节点，浮出细节卡 |
| 7 | [增量布局](#增量布局) | `ExternalNodeChange.below` + `controller.stackNodes` | 流式追加不重排，库不认「列」 |
| 8 | [只读姿态](#只读姿态) | `readOnly` prop / `controller.setReadOnly` | 保留看与导航，锁死用户发起的一切图写入 |

能力之间可自由组合（观察窗同时开 `cull` + `lod` + `focus` + `readOnly` + `lift`，并用 `below`/`stackNodes` 接流）；两两接缝见各小节末尾的「接缝/边界」段。

## 聚焦与调暗

聚焦与调暗（`focus`）是观察/回放场景「只亮一条线、其余压暗」的呈现通道——宿主把算好的成员名单经画布级 prop `focus` 声明式贯入，库逐元素查表落属性：零内建视觉、零 `--fl-*` 变量、零 controller 入口、零快照/undo/`semanticHash` 污染（`nodeStates` 同款纪律）。谱系/同列/该亮谁由宿主持有真源并计算（G1 延伸：库不认树语义）。类型 `FocusSet` 从 `flowloom/svelte` type-only 导出：

| 面 | 类型 | 语义 |
|---|---|---|
| `focus` | `FocusSet \| null` | CanvasView prop；不传/`null`=关闭（无旗标无成员属性）；空集=旗标亮零标记 |
| `FocusSet.nodes` | `readonly string[]` | 聚焦节点 id。集合不是单点——一条线谱多个节点一起亮是本意 |
| `FocusSet.edges` | `readonly string[]?` | 聚焦边 id（箭头随边同标） |
| `FocusSet.dim` | `{ nodes?; edges? }?` | 点名调暗袋：与聚焦成员互不影响；不给就没有 `data-fl-dim` |

呈现契约（属性名是公共契约，宿主 CSS 依赖——改名=破坏性变更）：

| 落点 | 属性 | 何时在 |
|---|---|---|
| 节点根 | `data-fl-focus` | id ∈ `nodes` |
| 边轨道 path + 箭头 path | `data-fl-focus` | id ∈ `edges` |
| 节点根 / 边两 path | `data-fl-dim` | id ∈ `dim.nodes` / `dim.edges` |
| 画布根 | `data-fl-focus-active` | prop ≠ null/undefined（空集也亮） |

```js
const focus = { nodes: ['n3', 'n4'], edges: ['e2'], dim: { nodes: ['n1'] } };
// mount(CanvasView, { target: el, props: { controller, focus } })
// 活图更新=换对象引用（新数组实例）；原地改数组不触发
```

宿主 CSS 单源（「全场其余调暗」一行补集；点名档用 `data-fl-dim`）：

```css
/* 补集档：聚焦激活时，所有未标记成员压暗（节点与边/箭头各一行） */
[data-fl-focus-active] .fl-node:not([data-fl-focus]) { opacity: 0.25; }
[data-fl-focus-active] path:not([data-fl-focus]) { opacity: 0.15; }
/* 点名档：宿主自己决定暗谁（与聚焦成员可叠加，库不仲裁） */
.fl-node[data-fl-dim] { opacity: 0.2; }
.fl-node[data-fl-focus] { outline: 2px solid var(--fl-selection, #2563eb); }
```

逐元素自查的三个天然边界：图里不存在的 id 静默无效；集合先到、节点后到（`applyExternal` 新增）挂载即命中；被聚焦节点删除后元素与标记一起消失。空集 `{nodes: []}`=旗标亮零标记——配合补集 CSS 即「全场调暗」，是否使用由宿主数据决定。

**镜头组合（目标范式）**：聚焦与飞行是两个独立动作——库不自动飞、不提供 `focusNode` 糖或跟随模式，宿主按产品语义组合：

```js
const chain = lineageOf(clickedId);               // 宿主 util，读 sidecar 真源
view.focus = { nodes: chain, edges: chainEdges }; // ① 视觉：亮线暗其余
// ② 怼脸那一个（镜头飞行见「动画」节）：
await controller.animate({ to: { kind: 'ids', ids: [clickedId] } });
// ……或 ids: chain——整条线取景。两种产品语义宿主自选，库不猜
```

飞行是每次一次性动作；用户滚轮/拖拽即接管镜头（飞行停止、视口留用户值），「跟播」由宿主在流事件里决定是否再调一次 `animate`。

边界：无 `controller.setFocus`/双入口（宿主从外面注入的呈现态走 prop）；无自动飞、`focusNode` 糖、跟随模式；不出遍历助手（谱系推导在宿主 sidecar，未来形态=单跳邻接原语）；组框/端口点/小地图不参与；视口剔除不 pin 聚焦 id（按空间规则离屏即卸）；selected 与 focus 独立通道可叠加（同一节点可既选中又聚焦）；只读画布照常可用（纯呈现零写路径）；导出不识 focus/dim，取中性态（要带调暗的图走 `nodeStates` 或截活动 DOM）。

## 富内容节点

**整块内容区交宿主组件**：词表项声明 `chrome: 'content'` 的节点是富内容节点——标题条（标题/类别染色带/状态徽章/aria）照常由库渲染，标题条以下整块是内容区，由宿主按 typeId 注册的内容组件填满。同图可混用富内容节点与普通三段形节点；一型一档（typeId 级，不做逐节点解析器）。默认档（未声明 `chrome`）零行为变化。

```js
// ① 词表：内容档 + 精确缺省尺寸（defaultSize 可选）；端口/widgets 声明照旧
//    （端口供边/命中/端口点，widgets 仍供属性面板——只是节点体不画行）
createNodeRegistry([
  {
    typeId: 'preview',
    label: '图片预览',
    chrome: 'content',
    defaultSize: { width: 320, height: 220 },
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);
```

② 内容组件（props = `NodeContentProps`：`id` / `typeId` / `data` / `selected` / `width` / `height`；宽高是**内容区**标称尺寸——宽=节点宽、高=节点高−标题条 24）：

```svelte
<script lang="ts">
  import type { NodeContentProps } from 'flowloom/svelte';

  let { data, width, height }: NodeContentProps = $props();
</script>

<img
  src={data.src}
  alt=""
  draggable="false"
  style="width: 100%; height: 100%; object-fit: cover"
/>
```

③ 注册位贯入（typeId→组件，多画布实例各自一份；组件引用只住渲染层，不进图数据/序列化/kernel）：

```js
import { CanvasView, createCanvasController } from 'flowloom/svelte';

const nodeComponents = { preview: PreviewContent };
mount(CanvasView, { target: el, props: { controller, nodeComponents } });
```

**尺寸权威**：显式 `node.width/height` > 词表 `defaultSize` > 默认常量（content 档高度下限=标题条 24，宽度按给定；跳过控件最小宽/端口行/widget 块/折叠推导）。default 档零变化——`defaultSize` 在默认档只作派生公式的下限基础。尺寸住 UI 格式布局半边（`layout.nodes[id].width/height`），`semanticHash` 不含，剪贴板随行；命中/框选/组框/适配/端口锚点全部经 `nodeSize` 同源跟随。

**端口与边锚点**：content 档端口仍由词表声明，`portPositions` 单源锚在**内容区**左右缘、按侧垂直均分：`y = 节点y + 24 + (i+1)/(n+1) × 内容区高`（单口=内容区垂直中心），x=节点左右缘。零端口节点不能连边（`PortRef` 模型不变）。端口点带 `data-fl-node`/`data-fl-type` 钩，宿主可按型隐藏不可见端口：`circle[data-fl-type='preview'] { display: none; }`（几何与命中不随之收窄——样式面表达，不加 `PortDef.hidden`）。

**外部写尺寸**：`applyExternal({ nodes: { upsert: [{ id, width, height }] } })` 对 content 档节点可写（新客与既有同门）——富内容节点几何归宿主。default 档节点携宽高：严格路抛教学错（提示改 `chrome:'content'` 或词表 `defaultSize`），resilient 栈再锚路跳过尺寸仍应用 data。整图镜像 `applyExternalGraph` 的节点项宽高只在新客消费（既有节点尺寸变更走变更单门）；外部写入恒零快照：不占 undo 历史格。不新增 `setNodeSize` 命令。

**结构钩与导出**：content 档节点根带 `class="fl-node-content"` + `data-fl-chrome="content"`（默认档无此属性——DOM 不变），内容包裹带 `data-fl-node-content`；`fl-node-rich` 仍只表示默认档的 widget 行面。导出 SVG/PNG=标题条+**空内容区**（内容组件不可光栅化，宿主图片不进导出——诚实呈现；需要带内容归档走 DOM 截图）。尺寸自动吃 `nodeSize`。

**边界**：content 档不支持折叠——无 chevron、存储 `collapsed` 被几何忽略、`toggleNodeCollapsed` no-op 返回 false（零快照）；双击/Enter 不进入原位改名（先问 `onNodeDoubleClick`，宿主不吃即 no-op），改名走 API/右键菜单；内容包裹默认不吞 pointer（拖动/框选照常），需要交互的内容用 `satelliteIsolation` 自断、图片自设 `draggable=false`；未注册组件的 content 型=空内容区（不回退三段形，不抛错）；保留型 `fl:` 合成 def 恒为默认档。

## 动画（入场与镜头）

动画是**纯呈现旁挂**：kernel 只出几何/时间线计划，DOM 过渡与 rAF 全在渲染层；不写 `node.data`、不进快照/undo/序列化/`semanticHash`。**默认不播**——不传 `{ animate }` 也不调 `controller.animate` 就没有动画运行（历史灌入/首屏恒静默）。

### 配置（`CanvasView` prop `animation`）

配置是纯数据、可序列化、带版本；不传 prop = 06 原型定稿的全套缺省（`applyExternal(g, { animate: true })` 直接可跑）。`version: 1 | 2` 皆收（v1 旧档自动补 `lift` 组）。改 prop **只影响下一次 run**：过渡参数在动画开始那刻求值并缓存。

| 配置路径 | 缺省 | 语义 |
|---|---|---|
| `mode` | `'full'` | `'full'` 常开；`'none'` 关档；`'system'` 跟 `prefers-reduced-motion`（run 开始时惰性探针，jsdom 安全） |
| `entryDelay` | `320` | 入场预备拍（ms） |
| `edge.duration` | `600` | 边生长时长 |
| `edge.reveal` | `'endpoint'` | 揭示方式：`'endpoint'` 端点插值 / `'dash'` dash 揭示 |
| `edge.easing` | `'outCubic'` | 边缓动 |
| `edge.arrowFade` | `0.12` | 箭头在边轨道末段的淡入窗口（视觉进度比例） |
| `node.duration` | `340` | 节点进场时长 |
| `node.style` | `'opacity'` | `'opacity'` 纯淡入 / `'offset'` 从入边邻居方向位移 |
| `node.offset` | `14` | offset 档起始位移（px）；opacity 档不生效 |
| `node.easing` | `'linear'` | 节点缓动 |
| `node.overlap` | `0.35` | 节点起点相对**边时长**的比例（例：0.35 时边视觉上已长出约 72%——口径不改成视觉进度） |
| `node.stagger` | `0` | 同批新增节点逐个延迟（ms）；次序 = (y, x, id) 升序 |
| `node.exitDuration` | = `node.duration` | 退场淡出时长；**不计入**入场 Promise |
| `camera.enabled` | `true` | 入场是否跟镜头 |
| `camera.when` | `'always'` | `'ifNeeded'`：目标已完整可见 → 不立镜头轨 |
| `camera.mode` | `'zoom'` | `'zoom'` 用绝对 `camera.scale`；`'pan'` 保持当前缩放纯平移 |
| `camera.scale` | `0.86` | **绝对**目标缩放（非倍数），夹 `controller.viewportLimits` |
| `camera.anchor` | `0.5` | 目标中心落在屏幕宽度的比例；y 恒居中 |
| `camera.duration` | `1000` | 入场镜头时长 |
| `camera.easing` | `'outCubic'` | 镜头缓动 |
| `camera.delay` | `'parallel'` | 镜头起点：`'parallel'` 与边并行 / `'afterEdges'` / `'afterNodes'` |
| `camera.focusDuration` | `460` | `controller.animate(plan)` 的缺省时长 |
| `lift.shape` | `'flip'` | 细节卡开场形（v2 加性组；效果见[抬升查看](#抬升查看细节卡)） |
| `lift.duration` / `lift.easing` | `640` / `'spring'` | 细节卡开场节奏 |
| `lift.exitDuration` | `160` | 细节卡退场淡出 |
| `lift.fromScale` | `0.94` | `'center'` 档起始缩放 |

枚举坏字面量回落缺省、负时长归零、`overlap`/`anchor`/`arrowFade` 夹 [0,1]（词表宿主数据不设信）。缓动词表：`linear` / `outCubic` / `inOutCubic` / `spring`（`spring` = 06 原型公式，约 4% 过冲）。

### 两个入口

**入场（唯一的播放触发点）**：外部门 `applyExternal` / `applyExternalGraph` / `applyGraph` 传 `{ animate: true }`（或 `{ animate: { camera: false } }` 关本批镜头），返回一条 `Promise<AnimationResult>`（「本批视觉轨道走完」；**永不 reject**）：

```ts
const result = await controller.applyExternalGraph(nextGraph, { animate: true });
// { completed: true }
// | { completed: false, reason: 'aborted' | 'superseded' | 'disposed' | 'noop' }
// | { completed: true, instant: true }（关档/减动/空目标/无渲染层/全零时长）
```

- 目标 = 吸收后根态（含级联 prune）的 id 差集；保留型节点（子图占位/代理）与机器边恒不参与。
- 不传 `{ animate }` = 静默入库（零 run，存量零变化）；本地编辑（`addNode`/`placeNode`/粘贴/成组/转子图）**不播**。
- `signal` 取消 → 图照应用、resolve `reason:'aborted'`；新的入场/飞行顶替旧 run（旧 resolve `superseded`）。
- 退场淡出只在本批 run 期间对退场名单生效、**不 await**；纯退场批 Promise 立刻 `instant`（DOM 淡出照播）。

**飞行（只动镜头不动图）**：

```ts
await controller.animate({ to: { kind: 'ids', ids: ['n1', 'n2'] }, scale: 1.4, duration: 600 });
// to: { kind:'ids', ids } 节点并集包围盒 | { kind:'point', x, y } | { kind:'rect', x, y, width, height }
```

`scale` 绝对（缺省保持当前=纯平移）、`anchor` 缺省 `camera.anchor`、`duration` 缺省 `camera.focusDuration`、`easing` 缺省 `camera.easing`；结果夹 `controller.viewportLimits`。滚轮/拖拽/`fitView`/`navigateTo` 等任何外部视口写入都会接管镜头轨：视口留在用户值，run resolve `{ completed: true, cameraInterrupted: true }`。

### 时间线（入场）

```
edgeStart = entryDelay                                  320
edgeEnd   = edgeStart + edge.duration                   920
nodeStart = edgeStart + edge.duration × node.overlap    530   ← 按边时长比例
lastStart = nodeStart + node.stagger × (n − 1)          n = 本批新增节点数
nodeEnd   = lastStart + node.duration                   870
camStart  = parallel→edgeStart | afterEdges→edgeEnd | afterNodes→nodeEnd
camEnd    = camStart + camera.duration                  1320
```

三段是**同一条时间线的三个偏移**（并行），宿主不编排分段；Promise 在存在的轨道全部收尾时 resolve（镜头轨不立时不等 `camStart + camera.duration`；纯退场批直接 instant）。镜头 `camFrom` 取 run 武装那一刻的视口，`camTo` = anchor 落点 + 绝对缩放（kernel `entryCameraViewport`），插值走 cam 空间线性（不是 offset 空间——那个会走出弧线）。

### 关档与减动

- `mode:'none'`：等同关档——DOM 同步增删、零 WAAPI 调用、`instant`；`controller.animate(plan)` 仍会落到目标视口（导航不失效）。
- `mode:'system'`：run 开始时读一次 `matchMedia('(prefers-reduced-motion: reduce)')`（假值/无实现=不减动）；命中即等同关档。模块顶层不读、不 import `svelte/motion`。
- 全零时长 → instant；视图卸载 → 在途 run `disposed`（视口保持）。

### 接缝与边界

- **只读**：动画与写操作无关——只读画布照常可播（宿主调 `{ animate }` 即可），不加开关。
- **focus/dim**：进场淡入期间会短暂压过宿主的 opacity 类属（可接受）；动画收尾由 Svelte 撤销 WAAPI、库自写的边/箭头 inline 覆写收尾撤净，宿主 CSS 不被常驻覆盖。
- **剔除**：run 期间 `run.nodes` / 退场名单的节点与 run 的新增/退场边恒钉住（驱动 `pinnedNodeIds()` / `pinnedEdgeIds()` 是渲染层读取面；剔除接线自动消费）；两边同住渲染层，不加公共 API。
- **导出**：动画不影响导出（导出取当前图/视口——飞行途中导出取当时视口）。
- **跨线桥**：`edgeJump` 开启时端点档自动退化为 dash（前缀会破桥形，与 `edge.reveal:'endpoint'` 的组合记档）；箭头是独立 path，按 `arrowFade` 末段淡入。
- **无渲染层**（无头/jsdom）：两个入口照常解析 `{ completed: true, instant: true }`、图照应用——无头/测试环境可跑。
- **多 CanvasView 共享 controller**：驱动缝单槽，最后挂载者生效（多实例隔离沿用现约定，不做广播）。
- 不做：动画时间轴编辑器、点名重播入场、入场期间的图变重排动画、组框动画、`alt`/`auto` 自动档、`|global` 过渡。

## 视口剔除

长图/长直播流的 DOM 压力面：`CanvasView` 的 `cull` prop 只把当前画面及外侧保留圈内的节点、边、组挂进 DOM，其余留在图模型里不渲染。**剔除只压 DOM 挂载**——图模型、`nodeStates` 袋、图片解码缓存不降；命中、选区、锁、连接校验、只读、undo、序列化、导出全在 kernel 全图面，不受影响。

```svelte
<CanvasView {controller} cull />                                       <!-- 全套缺省 -->
<CanvasView {controller} cull={{ overscanPx: 320, pinnedIds: ['inspector'] }} />
```

| 选项 | 缺省 | 语义 |
|---|---|---|
| `cull` | 不传/`false` | 关：DOM 与不开启时逐字一致（存量零变化） |
| `cull: true` | — | 全套缺省 |
| `overscanPx` | `200` | 视口外保留圈，**屏幕 px**（所有缩放档一致，不是图 px）；clamp `[0, 2000]` |
| `pinnedIds` | `[]` | 宿主强制挂载的节点/边 id（同时匹配两个命名空间） |

- **保留圈**：视口外一圈已挂载但还看不见的内容——平移时先进入画面、不用现挂。缺省 200 屏幕 px ≈ 1x 下默认节点宽加一档间隙；宿主节点组件很重或平移很快时可调 300–400（常驻 DOM 增加）。没有任何「停留/迟滞」窗口：出圈立即卸载。
- **剔除口径**：节点=派生矩形与剔除矩形相交（折叠/content/未注册型全走 `nodeSize`）；组=组框相交（不看成员）；边=两端节点矩形∪中继点包围盒外扩屏幕恒定 20px 后相交（横穿视口的长边即使两端都在圈外也保留；不按「任一端点可见」）。端口点只给可见节点，中继点跟边可见性。
- **钉住（只为正确性钉）**：`aria-activedescendant` 锚点节点、标题编辑目标、连线手势起点、reroute 拖拽边、动画 run 的新增/退场节点与边、宿主 `pinnedIds`。**选区、focus 集合、`nodeLocks`、`readOnly` 不钉**——选中但完全离屏的节点会被卸载（选区住 kernel，平移回来重挂、选中态照旧）；需要「选中即保留」用 `pinnedIds` 显式表达。
- **挂载读数**：`.fl-canvas` 根 `data-fl-mounted-node-count`（当前挂载节点数）、`.fl-edges` svg `data-fl-mounted-edge-count`（当前挂载边数）；`data-fl-node-count` / `data-fl-edge-count` 仍是**图总数**（语义不变）。
- **动画接缝**：剔除导致的卸载/重挂恒 0ms（不播退场/入场，配了 `node.exitDuration` 也一样）；图删除且可见的节点照常播一次退场、删除已剔除的节点零退场；动画 run 的 id 全程钉住。
- **fail-open**：`viewSize` 未发布或 0×0（jsdom / 首帧 / 晚布局的嵌入环境）→ 全量挂载，尺寸发布后收窄。超大图首帧全量成本由宿主控制（先给尺寸或先小图）。
- **边界**：零内建 CSS/token 面（既有选择器与变量不受影响；唯一可观察差异=节点/组/边的卸载与重挂）；节点/组/边随剔除真正卸载重挂——内容组件局部 DOM 状态（图片加载、滚动位置、textarea 光标）随之重置，需要离屏继续的动画请用 `pinnedIds`（tldraw `canCull=false` 同义）；低缩放档（如 scale=0.1）几乎全图可见、剔除收益自然下降，此时用 [`lod` 缩放档低配](#缩放档低配) 压保真度；导出从图模型拼 SVG，不受剔除影响；与只读/focus/locks/`edgeJump` 正交（`edgeJump` 的跨线桥只对可见边两两检测）。

## 规模化渲染（小地图、边层与低配槽）

**小地图 Canvas 位图**：`Minimap` 的 `renderMode?: 'canvas' | 'svg'` 缺省 `'canvas'`——节点/组/边塌成单张 `<canvas>` 底图，视口矩形保留为 SVG overlay；平移/缩放只更新 overlay，图几何变化才重画底图。DPR 放大、位图上限（8M 像素）降采样；2D 上下文不可用（jsdom/老环境）自动回退逐节点 SVG；显式 `renderMode:'svg'` 恒走旧路。`stats?: boolean` 缺省 `false`：悬浮时显示「共 N 个节点」+ 按 typeId 计数（类型名取 `controller.registry` 的 label，词表外回退 typeId），不悬浮不计算；`data-fl-minimap-stats` 为非交互层。

```svelte
<Minimap {controller} />                            <!-- 缺省 canvas -->
<Minimap {controller} renderMode="svg" stats />
```

**2D 基础边层**：`CanvasView.edgeLayer?: 'svg' | 'canvas' | 'auto'`，缺省 `'svg'`（1.34.0 行为逐字不变）。`'canvas'` 只把**简单边**的基础描边（3px 屏幕恒定，无箭头/标签/中继点/跨线桥/入场动画/选中光晕）画进一张位图；复杂边仍走 SVG：

| 判复杂（恒走 SVG） | 说明 |
|---|---|
| 有中继点 | 路径由中继点决定 |
| 存在 `edgeComponent` | 单槽全边有宿主内容 |
| 选中/悬停/动画中/手势隐藏边 | SVG 钩子与高亮光晕 |
| `edgeJump` 开启 / `focus` 活跃 | 桥与 focus/dim 是 SVG 面 |
| 邻接选中节点 | 邻接高亮在 SVG |

命中、选中/悬停钩子、剪断钮、箭头与装饰始终由 SVG 层负责。`'auto'` 在简单边数 ≥ `EDGE_LAYER_AUTO_THRESHOLD`（1000）且 2D 上下文可用时切 canvas；位图按 DPR 放大，超 8M 像素或上下文缺席自动回退 SVG。canvas 恒按视口裁剪，路径按几何修订缓存（平移只重描不重建）。纯渲染旁挂：不改图/序列化/`semanticHash`/交互语义；`edgeHidden` 仍整层卸载。位图元素 `[data-fl-edge-canvas]` 带 `data-fl-canvas-edge-count`（本帧可画简单边数）与 `data-fl-canvas-drawn`（实际描边数）。

**低配档内容槽（`lowTier`）**：`NodeTypeDef.lowTier?: 'block' | 'content'`，缺省 `'block'`（1.34.0 行为）。仅 `chrome:'content'` 型可声明 `'content'`：低配档仍挂宿主内容组件并传 `NodeContentProps.lod:'low'`，宿主可渲染廉价缩略图（`<img>`/单色块）；default 型声明按 `'block'`，低配档仍只渲染零子树占位块。纯词表数据，不进图/序列化/`semanticHash`；`lowTier:'content'` 但未注册内容组件时保持块形（不挂空包裹）。低配档内容组件收节点全盒宽高（无标题条），中/全量档语义不变。

```js
createNodeRegistry([
  {
    typeId: 'thumb',
    label: '缩略图',
    chrome: 'content',
    lowTier: 'content', // 低配档仍挂内容组件，收 lod:'low'
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);
```

## 缩放档低配

剔除之后的口子：全貌档（缩到全图）视口内节点就有数千，剔除一个也筛不掉，全量节点（标题条+端口行+widget 行+内容组件/图片）照样挂载。`lod` prop 让节点渲染保真度跟随 `viewport.scale`：低配档默认只留节点占位矩形，选中/编辑目标/宿主点名的少数节点回全量。**opt-in**——不传 `lod` 时 DOM 与今天逐字相同、无 `data-fl-lod`。

```svelte
<CanvasView {controller} lod />                                <!-- 三档缺省 -->
<CanvasView {controller} lod={{ lowBelowScale: 0.25, midBelowScale: false }} />
<CanvasView {controller} lod={{ fullIds: ['overview'], selectionFull: false }} />
```

| 选项 | 缺省 | 语义 |
|---|---|---|
| `lod` | 不传/`false` | 关：DOM 逐字同今天（无 `data-fl-lod`）；`true`=三档缺省 |
| `lowBelowScale` | `0.3` | `scale <= 此值` → 低配档（闭区间；无上限，设到视口上限之上=常驻低配） |
| `midBelowScale` | `0.6` | `scale <= 此值` → 中间档；`false`=两档；`mid <= low` 归一为关闭中间档 |
| `fullIds` | `[]` | 宿主点名**恒全量**的节点 id；只影响保真度，**不强制挂载**（剔除仍决定成员） |
| `selectionFull` | `true` | 选中回全量；`false`=选中只保留选中视觉（21/22 抬升查看用，底层保持当前档） |

- **自动切档**：档位是 `viewport.scale` 的纯函数（kernel `resolveLodTier`），闭区间、无回差（阈值附近来回拨会换档——宿主在意可把阈值调离常用停留缩放）。`scale` 非有限/≤0 → 全量（fail-open）；阈值非有限/负值回落缺省；`mid <= low` 关闭中间档。**阈值即控制口**，不设 mode 枚举；**无 controller 面**（没有 `setLod`/`getLod`），不进图数据/undo/序列化/`semanticHash`；多画布各自解析、无共享模块态。

| 部件 | 全量档 | 中间档 | 低配档 |
|---|---|---|---|
| 根块（边框/底色/圆角） | ✓ | ✓ | ✓（库侧去阴影） |
| 标题条（标题 + 类别带） | ✓ | ✓ | ✗ |
| 状态徽章 | ✓ | ✓ | ✗ |
| 端口标签行 | ✓ | ✗ | ✗ |
| widget 行 | ✓ | ✗ | ✗ |
| 折叠 chevron | ✓（有 widgets） | ✗ | ✗ |
| 内容组件 | ✓ | ✓ | ✗（`lowTier:'content'` 时仍挂载并传 `lod:'low'`） |
| 进度条 overlay | ✓ | ✓ | ✗ |
| 状态 / focus / dim / 只读根属性 | ✓ | ✓ | ✓（落根） |

- **覆盖规则**（逐节点，渲染层一次算成集合）：选中（`selectionFull !== false`）、标题编辑目标、宿主 `fullIds` 回全量；**focus/dim、剔除钉住、连线/reroute 手势、动画 run、只读、`nodeLocks` 都不回**。没有 hover 回全量。`Ctrl+A` 全选 → 全部回全量（低配收益归零，照实记录、不加选中数上限魔法）。
- **低配形态（默认 `block` 档）**：节点根仍带 `.fl-node`、`data-fl-node`/`data-fl-type`、DOM id、`role="group"`、`aria-label`、`--fl-node-cat`、选中类与状态/focus/dim 属性，但**零子元素**（`childElementCount === 0`）。库侧唯一的视觉动作是去 `box-shadow`（3000 个模糊阴影是绘制成本）；块的样子全归宿主 CSS：

```css
/* 宿主样式表：低配块=类别色淡底+描边（库不写 LOD 颜色规则） */
.fl-node[data-fl-lod='low'] {
  background: color-mix(in srgb, var(--fl-node-cat, #64748b) 14%, white);
  border-color: color-mix(in srgb, var(--fl-node-cat, #64748b) 55%, transparent);
}
```

- **数据属性**：开 `lod` 后每个节点根带 `data-fl-lod="full|mid|low"`=**实际档位**（含逐节点覆盖）；`.fl-edges` svg 根的 `data-fl-lod`=**基准档**（不受逐节点覆盖影响，宿主可据此调线宽/透明度）。`data-fl-mounted-node-count` / `data-fl-mounted-edge-count` 永远等于剔除结果，不随档位变。
- **边与配件**：只有低配档退化——每条边仍保留一根 `<path>`（形状/`data-fl-edge`/高亮类不变，无桥时 `d` 与全量档相同）；**不挂箭头、中继点、跨线桥，`detectEdgeJumps` 不执行**；端口点只给回全量的节点（从低配块拉线需先点选——一次点击回全量）。中间档与全量档逐字相同。线宽不改（仍是屏幕恒定 3px）。
- **内容组件**：`NodeContentProps` 增 `lod?: 'full' | 'mid' | 'low'`——中间档挂组件传 `'mid'`（可切低清图/占位），低配档回全量时传 `'full'`；低配档默认不挂组件（图片解码内存释放，重挂/缓存归宿主），词表 `lowTier:'content'` 的内容档除外（传 `'low'`，见[规模化渲染](#规模化渲染小地图边层与低配槽)）。
- **动画接缝**：换档**不算**入场/退场——节点根按 id 键控不重挂，只增减子树；run 跑到一半跨阈值=档位当场切、不新开 run（桥弧有无使 `d` 跳一帧，记为边界）；低配档入场批按块淡入、边走骨架端点生长，箭头不挂故无箭头淡入。
- **边界**：低配只压 DOM——图模型/`nodeStates` 袋/命中/选区/undo/序列化不降；导出从图模型拼 SVG，恒全量；低配块仍可点选/框选/拖动/平移/缩放（拖动先点选→回全量，几何不变）；原位改名需先点选回全量；不做逐档层配方配置、hover 回全量、边配件配置开关、按节点数触发（只按 scale）；与剔除正交（剔除定成员、LOD 定保真度）。真浏览器压力见 [`playground/lod.html`](../playground/lod.html)。

## 缩放控制与锁定

controller 四个视口方法（全部不入 undo）：

| 方法 | 语义 |
|---|---|
| `setZoom(scale, { anchor? })` | 绝对缩放；夹取到构造期 `viewportLimits` 后绕锚点落镜头；同值/锁定/非法值返回 `false` 零通知 |
| `zoomBy(factor)` | 相对缩放（`factor>1` 放大 / `<1` 缩小）；与键位 `+`/`-` 同源 |
| `setZoomLocked(bool)` | 缩放锁定开关（旁挂交互态） |
| `isZoomLocked()` | 当前锁定态，缺省 `false` |

`SetZoomOptions.anchor` 是画布本地屏幕坐标（缩放前后该点下图坐标不动）；缺省=视口中心（`viewSize` 槽未发布时回退屏幕原点，与键盘缩放同源）。`setZoom`/`zoomBy`/滚轮/键盘共用 kernel `zoomTo` 的同一夹取与锚点数学，预设按钮与宿主重放不会出现第二套公式；`fitView` 的目标缩放同样夹到同一 `viewportLimits` 上下限。

**锁定只拦缩放**：滚轮/捏合（ctrl+wheel）、键盘 `+`/`-`、卫星按钮、`setZoom`/`zoomBy` 全部 no-op；平移（中键/空格拖拽/空格+方向键）、框选、节点定位照旧；`fitView` 退化为「只居中不缩放」（中心仍取适配包围盒中心，`scale` 保持当前值）。锁定态不进图/undo/`semanticHash`/UI 格式/导出，恒不落快照、不被 `applyExternal` 冲掉、不持久化；`CanvasView` 卸载不重置——只有宿主显式 `setZoomLocked(false)` 解除。

**`ZoomControl` 卫星**：适配、预设（缺省 35%/50%/100%）、加减、锁定；宿主负责摆放与外壳样式。按钮与 `F`/`+`/`-` 同源；锁定时缩放按钮禁用，适配保留（只居中）。`labels` 覆写 aria 文案（`group`/`fit`/`zoomIn`/`zoomOut`/`lock`/`unlock`/`preset` 七键）；`onViewportChange` 只在视口值变化时触发（图变化/锁定翻转不发），供宿主持久化；**库不写 localStorage**。

```svelte
<ZoomControl {controller} />
<ZoomControl {controller} presets={[0.5, 1, 2]} labels={{ group: 'Zoom' }}
  onViewportChange={(vp) => localStorage.setItem('vp', JSON.stringify(vp))} />
```

```js
controller.setZoom(1.5, { anchor: { x: 320, y: 200 } });
controller.zoomBy(1.2);
controller.setZoomLocked(true);
controller.isZoomLocked(); // true
```

## 背景与世界坐标 overlay

**点阵/网格/十字背景**：`CanvasView.background?: BackgroundOptions`，缺省不渲染（DOM 与 1.34.0 一致）。`variant` 必填 `'dots' | 'grid' | 'cross'`；`gap` 是屏幕 px 缺省 24；`size` 为点径/线宽/十字臂粗（dots 2、grid 1、cross 2）。背景挂 `.fl-world` 首子、随平移缩放，世界格距按 2 的幂自适应，屏幕间距恒落在 `[gap, 2×gap)`；`pointer-events:none` 不抢手势，配色只走 `--fl-bg-dot` / `--fl-bg-line` / `--fl-bg-cross`。纯呈现旁挂：不进图/undo/序列化/`semanticHash`，PNG/SVG 导出保持中性底；图片背景不在 v1（用 overlay 或宿主 CSS）。

**世界坐标 overlay**：`CanvasView.overlay?: Snippet`（Svelte 5）渲染在 `.fl-world` 变换层内——随画布平移缩放，坐标原点=世界原点；层序固定为节点之上、卫星 UI 之下（DOM 插入点钉死，无 z-index 配置）。缺省 `pointer-events:none`，永不抢画布手势；`overlayInteractive` 缺省 `false`，置 `true` 时层切 `pointer-events:auto`，命中与内部手势全归宿主（装饰子件自行设 `none`，需要画布不接同一事件时自行 `stopPropagation`）。不进图/undo/序列化/`semanticHash`；宿主经闭包拿 `controller` 读状态。**无 Svelte 上下文的宿主不能用此槽**，改用自定义节点/卫星件。

```svelte
{#snippet annotationLayer()}
  <div class="annotation" style="left: 480px; top: 120px">发布窗口</div>
{/snippet}

<CanvasView {controller}
  background={{ variant: 'dots', gap: 24 }}
  overlay={annotationLayer} />
```

overlay wrapper 带 `data-fl-overlay`；`overlay` 不传=零 DOM。需要更高层 HUD 用卫星件，需要更底层内容用 `background`。

## 抬升查看（细节卡）

全貌档里节点只有几十像素，选中回全量也看不清内容图。「抬升查看」把当前容器的 **content 档节点**放大成一张屏幕居中的细节卡（标题条 + 全量内容区），底图保持当前档位。**opt-in**——不传 `lift` 时 DOM 与今天逐字相同、无 `data-fl-lift*`。

```svelte
<CanvasView {controller} readOnly lift />                          <!-- 缺省上限框 560×420 -->
<CanvasView {controller} lift={{ maxSize: { width: 720, height: 520 }, margin: 32 }} />
```

| 选项 | 缺省 | 语义 |
|---|---|---|
| `lift` | 不传/`false` | 关：不渲染卡片/背板，内建手势不触发（`controller.lift(id)` 仍改状态但无 DOM） |
| `maxSize` | `{ width: 560, height: 420 }` | 卡片**上限框**（含 32px 标题条）；逐维非有限/≤0 回落缺省 |
| `margin` | `24` | 卡片与画布边缘最小间距（屏幕 px）；非有限回落缺省、负值 clamp 0 |

### 触发

**选中不是打开。** 内建手势只在**只读画布**（`controller.isReadOnly()`）且 `lift` 开启时生效：

| 手势 | 行为 |
|---|---|
| 双击 content 档节点 / Enter（`fl:activate-selection`） | 开卡；宿主 `onNodeDoubleClick` 返回 `true`（吃掉）则不开 |
| default 档节点双击/Enter | 照旧（可编辑=原位改名、只读=无动作）——**永不**开卡 |
| 子图占位双击/Enter | 照旧导航 |
| 单击 / Tab / 框选 / Ctrl 多选 / 程序化选中 | **不**开卡 |
| 可编辑画布双击 | 不劫持；抬升只走 `controller.lift(id)`（宿主右键菜单/工具条） |
| 触摸 | 只认浏览器 `dblclick`（双触）；不做长按 |

内建触发与 `lift(id)` 都**不改选区**。保留型节点（占位/代理）忽略。

### API（controller 侧车）

```ts
controller.lift(nodeId): Promise<AnimationResult> // 开场 run 的 finished，永不 reject
controller.closeLift(): void                       // 立即关状态；退场 160ms 不 await
controller.getLiftedId(): string | undefined       // 关一开始即 undefined
```

- 侧车纪律：`liftedId` 不进图数据 / undo / 快照 / 序列化 / `semanticHash` / `getState()` / `toUiFormat` / 剪贴板；`applyExternal` 不冲掉它（节点不存在或切容器才清）。
- 通知走 `controller.subscribe`：开 / 关 / 换节点 / 失效关闭各恰一次，同值不通知。
- 结果：有效开场 `completed:true`；`closeLift()` 中途 `aborted`；同频道换卡 `superseded`；视图卸载 `disposed`；关档/减动/无驱动/无 lift 视图面 `instant`；无效 lift（未知 id / 非 content 档 / 不在当前容器 / 保留型）`{ completed:false, reason:'noop' }` 且**零状态变化零通知**。
- 开着时 `lift(id2)` 瞬时换内容（无第二次 FLIP）；重激活同一节点 no-op（在途返回原 Promise，否则 instant）。

### 几何

内容区比例 = content 档 `nodeSize` 去掉 24px 节点标题条；卡片按比例装进上限框与视口：

```
availW = min(maxSize.width,  viewW − 2×margin)
availH = min(maxSize.height, viewH − 2×margin)
contentH = min(availH − 32, availW / aspect)
contentW = contentH × aspect
cardW = contentW, cardH = contentH + 32     // 视口居中
```

| 内容比例 | 卡片 | 内容区 |
|---|---|---|
| 16:9 | 560×347 | 560×315 |
| 3:4 | 291×420 | 291×388 |
| 21:9 | 560×272 | 560×240 |
| 1:1 | 388×420 | 388×388 |

纯图坐标/尺寸计算（`graphToScreen` + `nodeSize` + 已发布 `viewSize`），不读 `getBoundingClientRect`；`viewSize` 未发布/0×0 fail-open（极小视口只保标题条，内容可压到 0）。窗口 resize 重居中/重夹取、不关不重播；节点尺寸变化（content 档显式宽高经 `applyExternal`）重算几何并更新内容组件 props；`LiftOptions` 变更即时重算；`animation.lift` 变更只影响下一次 run。

### 动画（`animation.lift` 组）

| 字段 | 缺省 | 语义 |
|---|---|---|
| `shape` | `'flip'` | `'flip'` 整卡逐边映射节点屏幕矩形（非等比、`transform-origin:0 0`）；`'grow'` 从节点中心等比长出（`opacity 0.35→1`）；`'center'` 屏幕中心 `fromScale→1` 淡入 |
| `duration` | `640` | 开场时长（ms） |
| `easing` | `'spring'` | 05 `ANIM_EASING.spring` |
| `exitDuration` | `160` | 退场淡出（ms），不计入开场 Promise |
| `fromScale` | `0.94` | 仅 `'center'` 档 |

FLIP 起点 = 节点整块屏幕矩形（含低配块）；节点完全出视口时起点中心夹进视口（不从屏幕外飞入）。`mode:'none'` / `'system'` 命中减动 / 时长 0 / 无驱动 → 直接终态且**无退场**。数据更新与程序化镜头变化不打断开场 run。

### 收起契约

| 事件 | 行为 |
|---|---|
| Esc | 关卡、保留选中、焦点还画布根；第二次 Esc 才清选区 |
| 点/按背板 | 关、保留选中；事件被吞（不穿透选中/拖动） |
| 背板滚轮/拖拽 | 关并吞该次手势（不缩放/不平移） |
| 卡片内容手势 | 归宿主内容组件；卡片根隔离七事件，不关 |
| 选中变化（Tab/程序化/子图导航） | 关 |
| 节点数据/尺寸更新、`setViewport`/`animate`/`fitView` | **不关** |
| 节点删除/切容器/undo 移除 | **瞬时**关（无退场）、侧车清、焦点还根 |
| 视口尺寸变化 | 不关；重居中/重夹取 |
| 只读翻转 | 卡片在；内容组件 `readOnly` 跟随；内建触发随姿态开关 |
| 视图卸载 | 开场 run `disposed`；controller 侧车保留 |

无钉住、无多卡、无拖动/缩放、无 z 序管理；一次只预览一个。

### 层与视觉

卡片与背板住在 `.fl-canvas` 内、`.fl-world` 之外（屏幕空间定位，不随缩放/平移）。卡片自带中性皮：`--fl-lift-bg` / `--fl-lift-border` / `--fl-lift-radius` / `--fl-lift-shadow`（缺省接 `--fl-panel-*` 与中性值），`--fl-lift-z`（20）/ `--fl-lift-backdrop-z`（19）。**库不压暗/模糊/透视底图**——「3D 景深」= 背板 dim/blur + 卡片大阴影，全归宿主 CSS：

```css
/* 宿主样式表：背板压暗+模糊，卡片已有大阴影（可覆写 --fl-lift-shadow） */
.fl-canvas[data-fl-lift-active] [data-fl-lift-backdrop] {
  background: rgb(15 23 42 / 32%);
  backdrop-filter: blur(3px);
}
```

卡片结构 = 32px 标题条（类别色带 + `displayNodeTitle` + 类型 label）+ 内容区；**无**端口行/widget 行/chevron/徽章/进度条。内容区无 padding，宿主内容组件填满。

公共钩：卡片根 `data-fl-lift` / `data-fl-lift-node` / `data-fl-lift-type` / `data-fl-satellite`；标题条 `data-fl-lift-head`；内容区 `data-fl-lift-content`；背板 `data-fl-lift-backdrop`；画布根 `data-fl-lift-active="true"`（覆盖退场窗口）。

### 可达性与接缝

- 卡片根 `role="dialog"` / `aria-modal="true"` / `aria-labelledby="<liftPrefix>-title"` / `tabindex="-1"` / `id="<liftPrefix>-card"`；背板 `aria-hidden="true"`。`liftPrefix` 是卡片独立的随机前缀（`fl-lift-…`），**不与节点 id 前缀共享命名空间**——节点 id 恰为 `lift` 也不会撞卡片 id。卡片不是节点：无 `role="group"`、无 node `aria-label`、不改 `aria-activedescendant`。
- 打开时焦点进卡片首个可聚焦元素（没有则卡片根）；Tab/Shift+Tab 卡内循环；Esc 归还画布根。其余键在卡片根截断——Delete/undo 等画布命令不穿透。宿主内容里的可聚焦元素由内容组件负责；shadow DOM 不在焦点收集面；内容组件不得把 graph id 当 DOM id。
- 内容组件**第二次挂载**：props = `{ id, typeId, data, selected, width, height, lod:'full', readOnly }`，按 `liftedId` 键控（换节点卸旧挂新），开/关 1:1（退场期间仍挂载）；未注册内容组件 = 空内容区，卡片照开。
- focus/dim 不落卡片；剔除不含卡片、不 pin 被抬升节点、`data-fl-mounted-*` 不含卡片/内容；导出/序列化/toUiFormat/undo 不含卡片。
- LOD：底层节点保持当前档，被抬升节点**豁免「选中回全量」**（`full = selected && selectionFull !== false && id !== liftedId || titleEdit || fullIds`），卡片恒 `lod:'full'`。观察窗常用 `lod={{ selectionFull: false }}`：选中只保留选中视觉，底层保持低配，关掉卡片后选中仍在、底层仍低配。
- **边界**：不做钉住/多卡/可拖动可缩放卡、底图微缩/透视、第四种 shape、通用关键帧引擎、可编辑画布内建双击抬升、default 档克隆卡、右上角关闭钮、触摸长按、自动镜头飞行。多视图共享 controller 时按 05 既有单槽约定。

## 卫星组件

**属性面板 `PropertiesPanel`**：无壳卫星组件（不带容器壳，宿主嵌自有面板槽）。选中恰一节点即按词表 widget 描述渲染参数控件，编辑回写 data 恰一张快照；未注册 typeId / 无 widgets 的节点回退只读 data JSON 展示不炸。

**minimap `Minimap`**：缩略导航（节点矩形+中心连线+视口矩形随动；投影域=内容∪可视域恒同框）。点击=跳转、拖动=跟随（镜头不入 undo）。无壳无定位（宿主 overlay 自定）；颜色 token `--fl-minimap*` 可定制；开关=挂载/卸载。缺省渲染=单张 Canvas 位图（`renderMode:'canvas'`；2D 上下文不可用自动回退逐节点 SVG，显式 `renderMode:'svg'` 恒旧路），`stats` 悬浮类型统计（见[规模化渲染](#规模化渲染小地图边层与低配槽)）。零接线即用：不传 `viewportSize` 时读 `controller.viewSize` 旁挂缓存（CanvasView 挂载即量自身容器发布、resize 经 ResizeObserver 随动）：

```svelte
<Minimap {controller} /> <!-- 缺省自量：零接线 -->
<Minimap {controller} viewportSize={() => ({ width: canvasEl.clientWidth, height: canvasEl.clientHeight })} />
<!-- 显式读取器恒覆盖，用于非常规装配（自管画布容器测量）；读取器须真读画布元素，
     传常量会让视口矩形恒错 -->
```

**选区浮动工具条 `SelectionToolbox`**：选中集非空浮现、手势在途隐藏；锚定选区包围盒上方随镜头实时重算。按钮=对齐六轴+分布两轴（缺席操作隐藏：对齐 ≥2 节点、分布 ≥3）+成组/解组+删除（与键位同源走 executeCommand）。坐标域=画布容器左上原点，挂在与画布同几何的 overlay 容器内即得。

**间距手柄 `GapHandles`**：与 SelectionToolbox 并列的宿主挂载卫星——多选相邻节点的间隙拖拽/双击均分，一次手势一张快照（见[间距手柄、复制与批量连线](#间距手柄复制与批量连线)）。

**历史时间线 `HistoryTimeline`**：倒序只读时间线 + 当前行高亮 + 点击跳档；`undoRedo` 可选撤销/重做按钮、`labels` 覆写文案（见[历史时间线](#历史时间线)）。

**缩放控制 `ZoomControl`**：适配/预设（缺省 35%/50%/100%）/加减/锁定，全部按钮与 `F`/`+`/`-` 同源；`presets`/`labels`/`onViewportChange`（见[缩放控制与锁定](#缩放控制与锁定)）。

**右键菜单 `ContextMenu`**：items 全宿主注入、库零预置项。`CanvasView` 可选 props `contextMenuItems`（getItems 回调为主+静态数组退化糖），未注入=右键特性整体 opt-out（原生菜单保留）。行为：右键改选=Windows 规则（点中选区内保选/点中选区外 replace/空白等不动选区；ctrl 右键=并入）；手势在途不弹；菜单期 SelectionToolbox 让位；Esc=只关菜单。菜单项形状 `{ label, shortcut?, disabled?, items?(子菜单递归), run? }`、null=分隔线：

```js
mount(CanvasView, {
  target: el,
  props: {
    controller,
    contextMenuItems: (context) =>
      context.kind === 'node'
        ? [{ label: '开始此票', run: () => dispatch(context.nodeId) }, null, { label: '删除', disabled: true }]
        : [{ label: '自动排布', shortcut: 'L', run: () => controller.autoLayout() }],
  },
});
```

无头同效：`controller.dispatchInput({ type: 'contextmenu', x, y, modifiers: [] })`；`getContextMenuState()` 读开面态、`closeContextMenu()` 收场。

**标题编辑**：双击节点标题=原位改名（Enter/失焦提交、Escape 取消，恰一张快照；CanvasView 内置接线）。自定义标题住节点 data 保留键 `fl:title`（显示名回退链=自定义 > 词表 label > typeId），随剪贴板携带；悬停节点出 tooltip（显示名+typeId）。

## 外部数据源与 AI agent 接入

真源在别处（文件/数据库/轮询/事件流/AI agent 产出）、画布做镜像呈现，是 flowloom 的一等场景。

**外部静默摄入**：外部写画布走 `controller.applyExternal(changes)`（变更单·原语）或 `controller.applyExternalGraph(graph)`（整图·糖，别名 `applyGraph`）。外部变化不是用户操作：**恒零快照不占历史格**，但进门先做快照栈再锚（undo/redo 两堆每张历史格补拍同一变更），撤销/重做后外部变化恒存活、撤销严格只回退用户操作。按数据源完整度选门：态源（感知变化=重读全量）走整图门，流源（天然产增量）走变更单门；节流定在门上（宿主并单递一次，一调用至多一次通知）：

```js
// 态源（轮询重读全量）。「册上没有=删除」：不镜像的集显式递 []：
controller.applyGraph({
  nodes: [
    { id: 'T-101', typeId: 'ticket', data: { title: '修复登录', state: 'done' } },
      { id: 'T-102', typeId: 'ticket', data: { title: '跟随票' } },
  ],
  edges: [{ id: 'e1', from: { nodeId: 'T-101', portId: 'out' }, to: { nodeId: 'T-102', portId: 'in' } }],
  groups: [],
});

// 流源（事件增量）：宿主并单一张递一次：
controller.applyExternal({
  nodes: {
    upsert: [{ id: 'T-103', typeId: 'ticket', near: 'T-102', data: { title: '跟随票' } }],
    remove: ['T-101'],
  },
});
```

字段政策（外部写语义不写手艺）：节点 data 整包替换（缺省读 `{}`，画布手编被下次同步盖掉正是镜像语义）、typeId/x/y/折叠既有节点恒不写（换型=删旧加新两张单）、**宽高仅 content 档可写**（富内容节点几何归宿主；default 档携宽高严格路抛教学错、resilient 路跳过尺寸仍应用 data——见[富内容节点](#富内容节点)）、边连通可写拐点不写、组成员名单可写框几何自动。新节点落位四级阶梯：①信封带 x/y 照用 → ②`below` 正下方提示（锚底+80、左缘对齐、`x` 可被宿主覆写；允许重叠、不自动连边）→ ③`near` 近旁提示（锚节点右缘一步垂直居中、被占沿 +x 步进；居中与占检按新客尺寸）→ ④确定性默认（内容包围盒右外缘一步垂直居中、空图落原点；同态同单重放落点恒同）。三态保全：镜头不动、选区经 prune 收缩、拖拽在途撞入=这一下白拖不炸。辖域=根容器；形状坏大声抛错指明字段且零副作用。

状态与结构两缝分工：状态单走 `nodeStates` props（活图零污染），结构单走本门。同一份真源数据拆两张单。

**结构面锁**（`nodeLocks`）：「未来可重排、过去不可触碰」：锁定节点的结构半边（存在性+边连接）冻结、布局半边（挪位/框拖/分组/折叠）照旧。锁单是宿主旁边声明：不进 node.data/undo/semanticHash、不被 applyExternal 冲掉、换单即时生效（props 形与 `setNodeLocks()` 双入口同效）：

```js
// 谓词主形：策略推导，锁不落库，随宿主 data 字段派生（done 即锁，无需维护第二张名单）
mount(CanvasView, { target, props: { controller, nodeLocks: { predicate: (n) => n.data.status === 'done' } } });
// 编号集糖：状态快照，锁定名单来自别处的既成事实（Set 与数组双收）
controller.setNodeLocks({ ids: ['t27', 't31'] });
// 两形同供=并集；撤销 controller.setNodeLocks(undefined)
```

锁住什么：锁定节点不可删/不可被连拆线，其身上的边整条冻结；Delete 混选=过滤删除（只删可编辑部分）；复制放行、剪切=宿主复合复制+Delete；粘贴产物恒新 id（编号集形不在名单恒不锁，谓词形随克隆 data 自然推导）；子图转换含锁定者=整单 no-op；拖线落空白的自动连遵守锁单。与外部摄入对偶：锁拦的是画布上的用户手势与命令，外部门不刷卡（真源照常增删改锁定节点），宿主直连命令式 API 同样不刷卡。全图只读不用谓词恒真——锁单只冻结结构半边且放行挪位/改名/折叠/分组/排布，覆盖面对不上；只读姿态见[只读姿态](#只读姿态)节 `setReadOnly`。

**宿主响应式接线**：宿主 UI（侧栏/检查器）跟随「当前选中」用只读 store `createSelectionStore(controller)`（`svelte/store` readable 形、普通 `.ts` 模块），`$selection` 直用：

```js
import { createSelectionStore } from 'flowloom/svelte';

const selection = createSelectionStore(controller); // 值=选中节点对象数组（图序）
// Svelte 宿主模板内 $selection 直用（订阅/退订自动）；
// 非响应式场景：controller.getSelectedNodes() 一步拿节点对象
```

契约：订阅源=controller.subscribe 零第二真源（store 是投影非副本）；元素级发射去抖（图不可变值语义：节点未变=同引用，视口平移、未涉选区的图变零发射）；只读纪律=仅 `subscribe`。与 PropertiesPanel 共享同一 controller：面板编辑回写恰一张快照，侧栏经 store 同时看到新 data；删除选中节点经选区 prune 即发射新值不悬空。

**错误可教性**：公开门的 throw 消息带三要素（病因+合法选项+恢复动词），是写给 agent 的运行时文档：喂错形状（如把 `getState()` 产出直接回灌整图门）会得到指明字段与出路的报错，不会静默 no-op。图态已知键（subgraphs/selection/version/semantic/layout/viewport）命中给定向提示（疑似图态形→投影剥离机器面字段/不镜像的集显式递 []/增量源改走变更单门）。

## 只读姿态

只读姿态（`readOnly` / `controller.setReadOnly()`）保留看与导航、拦住用户发起的一切图写入。真源在 controller（旁挂槽：不进图数据/undo/semanticHash/UI 格式/导出，恒不落快照、不被 applyExternal 冲掉、不持久化——宿主偏好归宿主）。两入口同槽：`CanvasView` 的 `readOnly` prop 是声明式绑定（undefined=不表态不碰槽；true/false=挂载/变更写槽，卸载或回 undefined 复位 false），运行时手调 `controller.setReadOnly(bool)`、自检 `controller.isReadOnly()`——两者**不要混用**。

```js
mount(CanvasView, { target, props: { controller, readOnly: true } }); // 声明式
controller.setReadOnly(true); // 运行时切换（同值不通知；翻转恰一次 subscribe 通知）
```

- **保留**：点选/Ctrl·Shift 增选/框选、点边选中（选=看）、滚轮与命令缩放、空格/中键平移、右键菜单（宿主 items 照开；库零预置项不筛）、hover tooltip/边邻接高亮/aria/Tab 遍历/Enter 激活/订阅通知、双击或 Enter 进子图、复制、导出、导航。
- **锁死**：拖节点与组框、拖线建边/改连、边路径拖动插点/拖中继点（按边只选中不插点）、Delete、双击/Enter 改名（宿主 `onNodeDoubleClick` 照触发）、双击空白搜索、拖放落位、折叠 chevron（不渲染）、分组折叠钮/组框缩放手柄/间距手柄/批量连接柄（不渲染）、内建编辑命令（undo/redo/paste/duplicate/delete-selection/group-toggle/convert-subgraph/auto-layout/nudge×8 按 id 拦，返回 false——`setRunner` 覆写亦拦）、SelectionToolbox（整条隐藏）、内建 widget 五型（disabled，值可见、节点高不变）、自定义 widget/内容组件收加性 `readOnly` prop 自决只读脸。
- **程序化写面恒放行**：`applyExternal`/`applyExternalGraph`/`applyGraph`/`addNode`/`removeNode`/`addEdge`/`moveNode`/`setNodeData`/`toggleNodeCollapsed`/`toggleGroupCollapsed`/`resizeGroup`/`setEdgeData`/`duplicateSelection`/`placeNode(Connected)`/`paste`/`undo`/`redo`/排布/子图转换/`setNodeLocks`/视口/导航照常——只读只保证库自己的 UI 不写图，宿主代码调写 API 是宿主的手（锁单同款纪律）。
- **翻转立即生效并收场**：拖动/reroute 按松手收尾（已产生位移落恰一张快照、reroute 新插点保留）、连线中止（零写入零快照）、框选取消（选区不变）、右键菜单关闭；搜索面板/改名框（不提交）由渲染层随通知关闭。选区跨翻转存活；切回 false 只恢复入口。
- **视觉**：画布根只给 `data-fl-read-only="true"`（仅 true 时出现），零内建 CSS/`--fl-*` 变量——变灰/光标归宿主；aria 不加 `aria-readonly`。与 `nodeLocks` 是两套独立旁挂（无优先级、无耦合）：只读拦用户的手，锁单拦节点存在性+连接。

## 持久化

UI 格式（语义+布局+视口一体）=唯一持久化形，存取归宿主（库不绑定存储介质）：

```js
import { fromUiFormat } from 'flowloom/kernel';

// 存：每次变更整体投影（单键单 JSON）
controller.subscribe(() => localStorage.setItem(KEY, JSON.stringify(controller.toUiFormat())));
// 取（重开装配）：
const ui = JSON.parse(localStorage.getItem(KEY));
const canvas = createCanvasController({
  registry,
  initialGraph: fromUiFormat(ui),
  initialViewport: ui.viewport,
});
// 坏存档不炸：fromUiFormat 对未知版本 fail-loud 抛错，宿主 catch 后换新图启动
```

`semanticHash(ui)` 恒不随布局/视口调整变，revision 判定不被拖图/缩放污染（机械锁死于测试）。1.35.0 新字段按既有三分落位：边 `data` 住语义半边（进 `semanticHash` 与外部 diff），组折叠三字段（`collapsed`/`expandedBounds`/`collapseShifts`）住布局半边（不进 hash）；UI 格式仍为 version 1，缺省字段不写盘，旧档照读。

## PNG·SVG 导出

全图导出为自包含 SVG 串 / PNG Blob（报表/归档/文档嵌入）。数据出口门面（零快照零通知）：

```js
const svg = controller.exportSVG(); // 自包含 SVG 串（headless 全可用：纯字符串拼装）
const png = await controller.exportPNG({ pixelRatio: 2 }); // image/png Blob（需 DOM 光栅化环境）
// options：{ theme?: 'light' | 'dark', background?: string | 'transparent', pixelRatio?: number（PNG 独有，缺省 1） }
```

自包含口径：色值字面量化（token 表浅深两张随库、类别染色带预混成 rgba 字面量）、字体 `system-ui`/`ui-monospace` 声明随行不内嵌字体文件。域=全图唯一（节点∪组框∪边中继点+margin）；零过滤（要子图导出：先造子图再导）。主题缺省=旁挂槽 `controller.exportEnv`（CanvasView 挂载读 `data-fl-theme`/`prefers-color-scheme` 镜像发布，状态染色所见即所导）；浅深双出=传 `theme` 调两次。

保真口径（所见即所导·视觉 chrome 跟随、交互态不带）：跟随面=类别色染色带/节点状态四态（`status` 约定键 `todo`/`running`/`done`/`error` 档色、`vars.progress` 进度条）/锁角标（🔒）/折叠形/边形状四型/节点标题+widget 值文本（内建型按型格式化，自定义型退化为值 JSON 短文本）；不带面=选中高亮/框选/hover/拖拽预览/中继点编辑态（干净归档非交互快照）。`exportPNG` 在 headless 环境 fail-loud throw；`exportSVG` headless 全可用。

交付=返回产物不触发下载（下载是宿主 UX，一行接线）：

```js
const blob = await controller.exportPNG({ theme: 'dark' });
const a = document.createElement('a');
a.href = URL.createObjectURL(blob);
a.download = 'canvas.png'; // SVG 面：a.href = 'data:image/svg+xml,' + encodeURIComponent(svg)
a.click();
URL.revokeObjectURL(a.href);
```

边界：类型色族 `--fl-port-*`/`--fl-link-*`（宿主 CSS 开放集）导出面走中性色（宿主自定义色不进导出）；跨线桥弧不进导出（纯图面风格件）；状态四态呈现是导出侧固定档色（导出面无宿主 CSS 可搬）；文本溢出=节点矩形级裁剪；`background` 取值须为合法 CSS 色值；主题槽读取在发布时点（导出时显式传 `theme` 恒可用）；视口内裁剪/选中集过滤/JPEG 不在库内。

## TS 类型收窄

纯类型面公共 API（泛型参数全擦除，运行时零变；缺省参=既有宽形，存量代码零改动）。宿主声明「typeId→data 形状」映射表，`FlowloomNode<AppData>` 分布映射成判别联合：`node.typeId === 'phase'` 处 TypeScript 即把 data 收窄到 PhaseData：

```ts
import { createNodeRegistry, type FlowloomNode } from 'flowloom/kernel';
import { createCanvasController, createSelectionStore } from 'flowloom/svelte';

type PhaseData = { title: string; done: boolean }; // data 形状推荐 type alias 形（见下边界）
type ImageData = { path: string; scale: number };
type AppData = { phase: PhaseData; image: ImageData };
type AppNode = FlowloomNode<AppData>; // = CanvasNode<PhaseData,'phase'> | CanvasNode<ImageData,'image'>

const registry = createNodeRegistry<AppData>([
  // 词表漂移锁：typeId 编译期受映射表键约束（'bogus' 即报错）
  { typeId: 'phase', label: '阶段', inputs: [], outputs: [{ portId: 'out', label: '出' }] },
  { typeId: 'image', label: '图片', inputs: [{ portId: 'in', label: '入' }], outputs: [] },
]);
const controller = createCanvasController<AppNode>({ registry }); // 泛型槽（缺省=宽形零变化）

for (const node of controller.getSelectedNodes()) {
  if (node.typeId === 'phase') console.log(node.data.title); // data 已收窄：title 是 string
}
const selection = createSelectionStore(controller); // TNode 自 controller 推导，值流即 AppNode[]
```

收窄落位=读面与落位面五方法：`getSelectedNodes(): TNode[]`、`placeNode(typeId: TNode['typeId'], …): TNode`、`placeNodeConnected(…)`、`addNode(node: TNode)`、`setNodeData(id, patch: Partial<TNode['data']>)`（词表外键/错型值编译期拒）。词表先行（映射表后置）的宿主用 satisfies 锁反向：

```ts
import type { NodeTypeDef } from 'flowloom/kernel';

const defs = [
  { typeId: 'phase', label: '阶段', inputs: [], outputs: [] },
  { typeId: 'image', label: '图片', inputs: [], outputs: [] },
] satisfies readonly (NodeTypeDef & { typeId: keyof AppData })[]; // 'bogus' 在此即报错
```

边界（照实记档）：`getState()`/`toUiFormat()` 恒宽（图状态/序列化面不级联泛型）；回调属性（`onNodeDoubleClick` 等）恒宽 `CanvasNode`（回调内 `node as AppNode` 断言后判别）；TNode 是宿主断言非运行时校验：词表未声明 `initialData` 时落位 data 恒 `{}`，必填形状声明 `initialData` 工厂播种或映射表形状声明成全可选；data 形状推荐 type alias（interface 无隐式索引签名，在「窄 controller 递给宽消费者」等 Record 边界处被拦，TS 已知行为）。

## 无头内核

kernel 是纯 TS 零 DOM 依赖：node 环境可跑全部交互逻辑（测试即这么做的）。

```js
controller.dispatchInput({ type: 'wheel', x: 120, y: 60, deltaY: -100, modifiers: [] }); // 指针锚定缩放
controller.fitView(width, height); // 全图适配（含边距）；视口不入 undo
import { hitTestNode, hitTestPort, screenToGraph } from 'flowloom/kernel'; // 几何/命中纯函数
```

## API 参考

controller 公开面与 CanvasView props 全清单（对码全量盘点，勿凭记忆猜名：JS 里方法不存在是裸 TypeError，任何报错机制都拦不住调用之前的事）。TS 面签名以 `controller-types.ts` 与[TS 类型收窄](#ts-类型收窄)为准。

**controller 属性面**（4 只读+2 可置钩子）：

| 属性 | 语义 |
|---|---|
| `registry` | 词表注册表（构造注入） |
| `commands` | 命令注册制面：内建命令+bind/unbind/executeCommand/bindings+条件（setCondition/isConditionEnabled） |
| `viewSize` | 视图尺寸旁挂槽（CanvasView 挂载自量发布） |
| `exportEnv` | 导出环境旁挂槽（主题+状态袋） |
| `onLinkEmptyDrop` | 拖线到空白钩子（可置） |
| `onNodeDoubleClick` | 双击节点改道钩子（可置，返回 false 回落内建改名） |

**controller 方法面**（按主题分组）：

| 主题 | 方法 |
|---|---|
| 读态 | `getState()` / `getViewport()` / `getViewportMachineState()` / `getSelectionState()` / `getSelectedNodes()` / `getSelectedEdges()` / `getLinkState()` / `getRerouteState()` / `getContextMenuState()` / `getNavPath()` / `getBreadcrumb()` / `canUndo()` `canRedo()` / `toUiFormat()` |
| 订阅 | `subscribe(listener) → 退订函数` |
| 图写（恰一张快照） | `addNode(node)` / `removeNode(id)` / `addEdge(edge)` / `moveNode(id,x,y)` / `setNodeData(id,patch)` / `setEdgeData(id,patch)` / `removeEdge(id)` / `toggleNodeCollapsed(id)` / `toggleGroupCollapsed(id)` / `resizeGroup(id,bounds)` / `duplicateSelection(offset?)` / `connectSelectionTo(target)` |
| 边选中（交互态，零图变） | `selectEdge(id,{additive?})` / `clearEdgeSelection()`（选=看；Delete 才写图） |
| 批量位置预览（零快照） | `previewNodePositions(map)`（拖动帧只写视图）/ `commitNodePositions()`（有未落账位移恰一张快照） |
| 落位 | `placeNode(typeId,x,y)` / `placeNodeConnected(typeId,x,y,origin)`（词表 `initialData` 在场则播种） |
| 外部摄入（恒零快照） | `applyExternal(changes)` 变更单主名 / `applyExternalGraph(graph)` 整图主名 / `applyGraph(graph)` 整图别名（≡applyExternalGraph）；两门皆可传 `{ animate }` 重载取入场 Promise |
| 动画 | `animate(plan, opts?) → Promise<AnimationResult>`（镜头飞行）；`viewportLimits`（只读视口限）；`animationDriver`（渲染层驱动缝，宿主一般不必读写） |
| 抬升查看 | `lift(nodeId) → Promise<AnimationResult>` / `closeLift()` / `getLiftedId()`（侧车；零快照零序列化） |
| 剪贴板 | `copySelection()` / `paste(text?)` |
| 组与排布 | `toggleGroupSelection()` / `fitGroupsToContents()` / `alignSelection(axis)` / `distributeSelection(axis)` / `autoLayout(options?)` / `autoLayoutSelection(options?)` / `stackNodes(ids, options?)` |
| 子图 | `convertSelectionToSubgraph()` / `enterSubgraph(id,fitSize?)` / `exitSubgraph(fitSize?)` / `navigateTo(path,fitSize?)` / `navigateBack()` |
| 视口（不入 undo） | `setViewport(viewport)` / `fitView(width,height,margin?)`（缩放锁定时只居中不缩放） |
| 缩放（不入 undo） | `setZoom(scale,{anchor?})` / `zoomBy(factor)` / `setZoomLocked(bool)` / `isZoomLocked()`（夹取与锚点走 kernel `zoomTo`；锁定只拦缩放） |
| 输入 | `dispatchInput(event)`（归一化事件，无头直喂） |
| 内部缝（非宿主配置面） | `setInputPointer` / `getInputPointer` / `getContextHitAt` / `getSnapGuides` / `snapArena` / `setSnapGuides` / `setSnapOptions` / `isEdgeLocked`——渲染层内部面（animationDriver 先例）；宿主指针/吸附配置只走 `CanvasView.input`/`CanvasView.snap` |
| 旁边声明（零快照零通知） | `setNodeLocks(locks?)` / `setConnectionRules(rules?)` / `setEdgeShape(shape?)` |
| 只读姿态 | `setReadOnly(bool)` / `isReadOnly()`（翻转恰一次通知；同值不通知） |
| 历史 | `undo()` / `redo()` / `getHistory()` / `jumpToHistory(index)` |
| 右键菜单 | `closeContextMenu()` |
| 导出 | `exportSVG(options?) → string` / `exportPNG(options?) → Promise<Blob>` |

**CanvasView props 面**（`controller` 必填，余皆可选）：

| props | 语义 |
|---|---|
| `controller` | controller 实例（一画布一 controller） |
| `widgetComponents` | 自定义 widget 注册位 |
| `nodeComponents` | 富内容节点组件注册位（typeId→组件；content 档内容区填满，未注册=空内容区） |
| `contextMenuItems` | 右键菜单 items 注入（未注入=opt-out 原生菜单） |
| `nodeStates` | 节点状态袋 |
| `nodeLocks` | 结构面锁单 |
| `connectionRules` | 连接校验单 |
| `edgeShape` | 边形状全局缺省 |
| `edgeJump` | 跨线桥开关 |
| `edgeTools` | 悬停剪断（缺省 false；400ms 中点剪断钮，触屏/只读/锁定边不启用） |
| `edgeHidden` | 隐藏全部连线（缺省 false；卸载视觉层，保留图/连接/导出） |
| `edgeLayer` | 2D 基础边层（缺省 `'svg'`；`'canvas'` 简单边走位图、复杂边仍 SVG；`'auto'` 按 1000 条阈值） |
| `edgeComponent` | 自定义边内容单槽（`{edge,selected,hovered,scale}`；库仍负责路径/箭头/命中与选中钩子） |
| `snap` | 拖拽吸附（不传/`false`=关；`true`=缺省；对象档 `thresholdPx`/`align`/`equalSpacing`/`multiSelect`/`resize`/`guides`） |
| `background` | 点阵/网格/十字背景（不传=关；`variant` 必填，`gap` 屏幕 px 缺省 24，`size` 点径/线宽/臂粗） |
| `overlay` | 世界坐标 overlay（Svelte `Snippet`；不传=零 DOM；随平移缩放，默认不吃指针） |
| `overlayInteractive` | overlay 指针开关（缺省 false；true=宿主自管命中与手势） |
| `onBatchConnect` | 多选批量连线结果回调（`{graph, created, skipped}`；零条也报） |
| `labels` | 库产 aria-label 词表覆写 |
| `focus` | 聚焦/调暗集（`FocusSet`，属性钩纯呈现；不传=关闭） |
| `readOnly` | 只读姿态（undefined=不碰槽；true/false=声明式绑定槽，卸载复位 false） |
| `input` | 输入配置（`keyboard.tabTraversal` + `pointer.emptyDrag` / `pointer.boxModifier`；undefined=不碰槽，变更即写，卸载/回 undefined 恢复挂载前值） |
| `animation` | 动画配置（纯数据/可序列化/带版本；不传=06 全套缺省；关档用 `mode:'none'`） |
| `cull` | 视口剔除（不传=关；`true`=缺省；对象档 `overscanPx` 屏幕 px 保留圈 + `pinnedIds` 宿主常驻项） |
| `lod` | 缩放档低配（不传/`false`=关；`true`=三档缺省；对象档 `lowBelowScale`/`midBelowScale`（`false`=两档）/`fullIds`/`selectionFull`） |
| `lift` | 抬升查看（不传/`false`=关；`true`=缺省上限框；对象档 `maxSize`/`margin`——只读画布双击/Enter 开 content 档细节卡） |

**Svelte barrel 新增导出**（`flowloom/svelte`）：

| 导出 | 类型 | 语义 |
|---|---|---|
| `GapHandles` | 组件 | 多选间距手柄卫星（`{controller}`） |
| `HistoryTimeline` | 组件 | 历史时间线（`{controller, labels?, undoRedo?}`） |
| `ZoomControl` | 组件 | 缩放控制（`{controller, presets?, labels?, onViewportChange?}`） |
| `EdgeComponent` / `EdgeComponentProps` | 类型 | 自定义边内容槽契约（`{edge, selected, hovered, scale}`） |
| `SetZoomOptions` | 类型 | `setZoom` 的 `{ anchor? }`（画布本地屏幕坐标） |
| `HistoryEntry` / `HistoryTimelineLabels` | 类型 | 历史条目 `{index,label,current}` 与时间线文案覆写 |
| `ZoomControlLabels` | 类型 | 缩放控件 aria 文案覆写 |
| `BackgroundOptions` | 类型 | 背景配置（`variant`/`gap`/`size`） |
| `SnapOptions` / `SnapGuide` | 类型 | 吸附选项（`thresholdPx`/`align`/`equalSpacing`/`multiSelect`/`resize`/`guides`）与参考线判别联合 |
| `BatchConnectResult` / `BatchConnectTarget` | 类型 | 批量连线结果 `{graph, created, skipped}` 与目标 `{nodeId, portId?, side?}` |

**kernel 新增纯函数族**（`flowloom/kernel`）：

| 函数 | 语义 |
|---|---|
| `computeSnap(input)` → `{dx,dy,guides}` | 吸附求解：阈值折图单位、边/中心锚点、等间距、组框主盒；无候选=零结果 |
| `resolveSnapOptions(snap)` | 吸附选项归一：`undefined`/`false`=关，`true`=全套缺省 |
| `collapseGroupLayout(graph, groupId, options)` → `{graph, movedIds}` | 折叠/展开+让位布局（28px 容差、碰撞放弃轴、锁定屏障、手动移动保留） |
| `collapseGroup` / `expandGroup` / `toggleGroupCollapse` | 折叠相位几何（220×64 卡片、`expandedBounds` 复原） |
| `GROUP_COLLAPSED_WIDTH` / `GROUP_COLLAPSED_HEIGHT` / `GROUP_REFLOW_TOLERANCE` | 折叠卡片尺寸与让位容差常量 |
| `resizeGroupToBounds(source, graph, {groupId,bounds,locks?})` | 组框缩放成员结算（中心/边界/锁定/他组/当前容器） |
| `duplicateSelection(graph, selected, {offset, alloc})` → `{graph, newIds}` | 复制节点/内部边/完整组；外部边与保留型不带 |
| `connectSelectionTo(graph, sourceIds, target, env)` → `{graph, created, skipped}` | 批量连线：逐源找兼容输出口，零条同引用 no-op |
| `describeChange(before, after)` → `ChangeDescriptor` | 历史 diff 描述（11 类判别联合） |
| `distributeWithGap` / `dragGapSegment` | 间距手柄与等距分布几何（与 `distributeSelection` 同源） |
| `zoomTo(viewport, anchor, scale, limits)` / `zoomAt(...)` | 缩放夹取+锚点数学（绝对/相对两形同源） |
| `updateEdgeData(graph, edgeId, patch)` | 边数据浅合并；未知边/空 patch 返回同引用 |

`createSnapshotStore` 的 `SnapshotStore` 同步增只读 `entries()`（`[undo 堆…, 当前, redo 堆反序…]`，索引 0=最旧）与 `goTo(index)`（与连续 undo/redo 同构，rebase 后照常有效）。

### 消费指引

**执行态着色**（run 回放/执行反馈）：`nodeStates` props 直达渲染层，键开放集（`^[A-Za-z0-9_-]+$`）落节点根 `data-fl-state-{key}` 属性+`--fl-state-{key}` inline 变量，宿主样式表按属性选择器着色、动效走 keyframes：

```svelte
<CanvasView {controller} nodeStates={states} />
```

```js
// states: Record<nodeId, { data: 键值袋, vars: 键值袋 }>：活图更新姿势=替换袋对象
const states = { [nodeId]: { data: { status: 'running' }, vars: { progress: 0.4 } } };
```

```css
/* 宿主样式表（文件级，勿写进 Svelte 组件 <style>，缘由见本节末「宿主整合注意」） */
.fl-node[data-fl-state-status='running'] { border-color: var(--fl-selection); }
.fl-node[data-fl-state-status='error'] { border-color: #ef4444; }
.fl-node[data-fl-state-status='running'] .fl-node-badge { animation: fl-pulse 1.2s infinite; }
@keyframes fl-pulse { 50% { opacity: 0.35; } }
```

**`data-fl-node` 确定性选择器**（按节点 id 着色/高亮/双画布隔离）：节点根恒带 `data-fl-node="{id}"`（稳定、与挂载无关）。按 id 选节点用属性选择器 `.fl-node[data-fl-node="n1"]`，同页双画布用容器作用域隔离（`.canvas-a .fl-node[data-fl-node="n1"]`）。端口点同样带 `data-fl-node`/`data-fl-type` 钩（host 按型隐藏不可见端口），因此节点样式请用 `.fl-node` 收窄。注意 DOM `id` 属性带每次挂载的随机前缀（`fl-{random6}-{nodeId}`，a11y `aria-activedescendant` 防撞设计），且 `idPrefix` 不是公开 prop：DOM id 不当选择器用，`data-fl-node` 才是稳定选择面。

**端口热区几何**（自动化测试/Playwright 拖线的实测口径）：命中是坐标制，端口 dot 是 SVG（`pointer-events:none`）、端口 label 不响应，拖 label 中心无效。展开态锚点公式（kernel `portPositions` 单源）：input 端口 x=节点左缘、output 端口 x=节点右缘，y=`node.y + 24（标题条）+ i×20（行高）+ 10（行心）`，首行即 `y+34`；命中半径 8px（屏幕坐标）。折叠态端口沿折叠条 `(i+1)/(n+1)` 均分；content 档沿内容区 `24 + (i+1)/(n+1)×(高−24)` 均分。用 kernel 纯函数算坐标，别写死像素：`import { portPositions, nodeSize } from 'flowloom/kernel'`，或直接 `hitTestPort` 判命中。

**subscribe 退订**（Svelte 宿主防泄漏）：`$effect` 内订阅并返回退订函数，组件卸载即自动清理；「当前选中」跟随用 `createSelectionStore`（免手管退订）：

```svelte
<script>
  $effect(() => {
    const off = controller.subscribe(() => {
      /* 跟随图变化（读 getState 等） */
    });
    return off; // 清理函数=退订
  });
</script>
```

**宿主整合注意：Svelte 模板 `<style>` 是 raw-text 语境**：含 `</script>`、`<` 字样的 CSS 字面量会让 svelte-check 报错位。动态样式（运行时拼 keyframes 等）走 DOM `createElement('style')` 注入或宿主全局样式表，勿在组件 `<style>` 内拼字符串。

## 本地演示页

`npm run play` 启动 playground（vite，端口 5199），`playground/hub.html` 是演示枢纽（全能力清单直达+浅深主题联动）。各页演示内容：

| 页面 | 演示 |
|---|---|
| `index.html` | 主演练：基础八项能力逐项点亮 |
| `hub.html` | 演示枢纽：全能力导览直达+嵌套三镜头深链 |
| `nested.html` | 子图嵌套：转换/边界口代理/面包屑导航 |
| `layout.html` | 数据驱动布局：无坐标声明→自动排布+可读性读数 |
| `widgets.html` | 节点内 widget：三段形+宽度策略对照 |
| `theme.html` | 主题与节点 chrome：浅深切换+标题带染色三档 |
| `contextmenu.html` | 右键菜单：命中五路+改选两态+让位 |
| `dblclick.html` | 双击改道钩子 |
| `status.html` | 节点状态呈现：双轨透传/结构位/活图三版对照 |
| `arrows.html` | 有向边箭头：屏幕恒定+后退边反转 |
| `locks.html` | 结构面锁：谓词/编号集/无锁三档 |
| `integration.html` | 集成 demo I：六面同场（右键/改道/状态/外摄/箭头/锁） |
| `selection.html` | 宿主响应式接线：$selection 侧栏跟随+发射纪律 |
| `custom-widget.html` | 复杂结构自定义 widget：注册→渲染→编辑回写 |
| `content-nodes.html` | 富内容节点：图片预览固定尺寸+网格视图经 applyExternal 切尺寸 |
| `a11y.html` | 无障碍键盘面+aria 读数+Tab 遍历开关+指针 pan/box 档 |
| `edge-shapes.html` | 边形状四型对照+词表 per-type 覆盖 |
| `edge-jump.html` | 跨线桥：交叉弧+开关对照 |
| `cull.html` | 视口剔除压力页：5000 节点+剔除开关+保留圈滑杆+缩放+挂载/帧耗时读数 |
| `lod.html` | 缩放档低配压力页：5000 节点+两套图型+剔除/缩放档开关+阈值滑杆+逐档/配件/DOM/帧 p95/门槛/往返读数 |
| `connection-rules.html` | 连接校验：矩阵例+谓词例+读数面 |
| `export.html` | PNG·SVG 导出：浅深两档+透明背景+pixelRatio |
| `dist.html` | dist 分发面：整页 import 走 dist 入口 |
| `integration2.html` | 集成 demo II：审批流六面同场（README 配图来源） |
| `observation.html` | 观察窗验收载体：假 manifest 直播流八项能力同场（富内容/动画/聚焦/只读/剔除/增量布局/缩放档/抬升查看）+ 断言与探针读数 |
| `ai-canvas.html` | AI canvas 组合验收：15 项新能力一张图同场（富内容/状态/入场动画/聚焦/抬升/只读/吸附/折叠/边标签/历史/小地图/缩放/背景/overlay/2D 边层），每项开/关两态 + `window.flDemo.readout()` 逐项读数；右侧 22 项验收清单；hub 顶部入口卡 |

## dist 入口与源码消费

本库暂未发布 npm（`private: true`）；私有分发的官方通道是**入仓 dist 预构建产物**。`exports` 双面：

- **源码四键** `flowloom` / `flowloom/kernel` / `flowloom/svelte` / `flowloom/tokens.css` → `./src` 树（本仓 playground 与单测直接消费）。
- **dist 四子键** `flowloom/dist` / `flowloom/dist/kernel` / `flowloom/dist/svelte` / `flowloom/dist/tokens.css` → 入仓产物。

产物=三入口 bundle ESM 各一文件+tokens.css 原样（`dist/{index,kernel,svelte}.js`）：`.svelte`/TS 全部预编完、组件 css `'injected'` 内嵌（自含 JS 零 CSS 文件面）、`svelte` 恒 external（peerDep 宿主自供）。**优先 dist 的理由**：产物是纯浏览器 ESM，宿主构建管线零 Svelte 编译知识；说明符 external 单一实例，天然免疫「双 Svelte 运行时」类宿主坑。消费=拷 dist 四件+`svelte` 说明符 external（或 vendor 重写为宿主自供路径）；重建=`npm run dist:build`（随版本 bump）。v1 不带 .d.ts：TS 宿主走源码键吃类型。

三件宿主易漏项：

1. **容器尺寸处处宿主喂（Minimap 除外）**：kernel/controller 无头零 DOM，`fitView(width, height)` 全图适配、`enterSubgraph(id, { width, height })` 无镜头记忆时兜底仍由宿主喂；Minimap 不传 `viewportSize` 即缺省自量（显式读取器恒覆盖，且须真读画布元素，传常量视口矩形恒错）。
2. **tokens.css 引入与 `data-fl-theme`**：dist 路=`<flowloom>/dist/tokens.css`（源码路=`src/svelte/tokens.css`）+主题属性挂 `<html>`。宿主管线无 CSS import 通道（如浏览器插件）自带注入。
3. **源码兜底路径：`.svelte.[tj]s` runes 模块须过 Svelte 编译器**：包内 `src/svelte/{placement,hover-tooltip,title-edit}.svelte.ts` 用 `$state` 等 runes，esbuild/swc 默认 TS 直转会留裸 `$state` 调用，运行时 `ReferenceError: $state is not defined`（组件渲染即崩；库侧零提示，源码消费路径必踩；dist 路径产物已预编天然免疫）。正解=构建管线 onLoad 双轨：`.svelte` 组件走 `compile`、`.svelte.[tj]s` 先剥 TS 再 `compileModule`：

```js
// esbuild onLoad 双轨（插件环境用 esbuild-wasm，Node 构建换 esbuild 同形 API）：
import fs from 'node:fs';

function svelteLoader() {
  return {
    name: 'flowloom-svelte',
    setup(build) {
      // 组件 .svelte：compile（css:'injected'：scoped 样式运行时注入）
      build.onLoad({ filter: /\.svelte$/ }, async (args) => {
        const compiler = await import('svelte/compiler');
        const source = fs.readFileSync(args.path, 'utf8');
        const result = compiler.compile(source, { generate: 'client', dev: false, css: 'injected' });
        return { contents: result.js.code, loader: 'js' };
      });
      // runes 模块 .svelte.ts/.svelte.js：TS 剥离→compileModule（直转留裸 $state 运行时崩）
      build.onLoad({ filter: /\.svelte\.[tj]s$/ }, async (args) => {
        const compiler = await import('svelte/compiler');
        const { transform } = await import('esbuild-wasm');
        const source = fs.readFileSync(args.path, 'utf8');
        const loader = args.path.endsWith('.ts') ? 'ts' : 'js';
        const stripped = (await transform(source, { loader, format: 'esm' })).code;
        const result = compiler.compileModule(stripped, { generate: 'client' });
        return { contents: result.js.code, loader: 'js' };
      });
    },
  };
}
// 三入口各一 bundle（与 exports 面同源；svelte 标 external：宿主自供单一运行时）：
// entryPoints: ['<flowloom-src>/src/index.ts', '<flowloom-src>/src/kernel/index.ts',
//               '<flowloom-src>/src/svelte/index.ts'],
// bundle: true, format: 'esm', external: ['svelte', 'svelte/*'], plugins: [svelteLoader()]
```
