# flowloom 1.33.0 下游交接单（agent-labeling 观察窗）

Status: 交接单（跨仓说明，不进发布包） · 2026-10-30

## 钉住的版本

- `flowloom@1.33.0`，git ref `feat/observation-window`（已合并到发布树；`package.json` version=1.33.0）。
- 分发面=入仓 `dist/` 四件套（`index.js` / `kernel.js` / `svelte.js` / `tokens.css`）或源码四键（`flowloom` / `flowloom/kernel` / `flowloom/svelte` / `flowloom/tokens.css`）。
- **不需要 fork，也不需要私有补丁。** 观察窗所需的每一项能力都已成公共面；此前若为观察窗自建过 canvas 分支/补丁（剔除、低配、只读、动画、抬升等），直接换成下列 props/方法即可。
- 升级说明与行为变化审计见 `CHANGELOG.md` 1.33.0 条：八项能力全部默认关闭；不传新参数时图模型、布局、交互、DOM 结构与既有视觉不变。唯二无条件新增的 DOM 钩=画布根/边的挂载计数属性与端口点 `data-fl-node`/`data-fl-type`（纯加法）。

## 观察窗需要的公共面（逐项）

| 能力 | 用法一句话 | 文档锚点 |
|---|---|---|
| `cull`（含保留圈） | `cull={{ overscanPx: 200, pinnedIds: [...] }}`；`true`=全套缺省（保留圈 200 屏幕 px）；只压 DOM，图模型/命中/选区/undo 不变；读数看画布根 `data-fl-mounted-node-count` 与 `.fl-edges` 的 `data-fl-mounted-edge-count` | [视口剔除](../../docs/usage.md#视口剔除) |
| `lod` 阈值 + `selectionFull:false` | `lod={{ lowBelowScale: 0.3, midBelowScale: 0.6, selectionFull: false }}`；选中只保留选中视觉、底层保当前档；抬升节点自动豁免「选中回全量」 | [缩放档低配](../../docs/usage.md#缩放档低配) |
| `lift` `maxSize` / `margin` | `lift={{ maxSize: { width: 560, height: 420 }, margin: 24 }}`；卡片按内容区比例装框、视口居中；`true`=560×420 / 24 | [抬升查看（细节卡）](../../docs/usage.md#抬升查看细节卡) |
| `animation.lift` shape / duration / easing | `animation={{ version: 2, lift: { shape: 'flip', duration: 640, easing: 'spring' } }}`；退场 `exitDuration: 160`（不 await）；`shape: 'flip'` 缺省，可换 `'grow'` / `'center'` | [动画（入场与镜头）](../../docs/usage.md#动画入场与镜头) |
| `controller.lift` / `closeLift` / `getLiftedId` | `await controller.lift(id)`（开场 run 的 Promise，永不 reject）/ `controller.closeLift()` / `controller.getLiftedId()`；`liftedId` 侧车不进图/undo/快照/序列化 | [抬升查看（细节卡）](../../docs/usage.md#抬升查看细节卡) |
| 抬升卡片 DOM 钩 | 卡片根 `data-fl-lift` / `data-fl-lift-node` / `data-fl-lift-type` / `data-fl-satellite`；标题条 `data-fl-lift-head`；内容区 `data-fl-lift-content`；背板 `data-fl-lift-backdrop`；画布根 `data-fl-lift-active` | [抬升查看（细节卡）](../../docs/usage.md#抬升查看细节卡) |
| `ExternalNodeChange.below` + `controller.stackNodes` | 流式追加：`applyExternal({ nodes: { upsert: [{ id, typeId, below, x }] } })`（y 由库按锚实际高 + 80 算）；收列：`controller.stackNodes(ids, { top, left })`（名单序即列序，不清 reroute） | [增量布局](../../docs/usage.md#增量布局) |
| `focus` | `focus={{ nodes: chain, edges: chainEdges, dim: { nodes } }}`；宿主算谱系，库只落 `data-fl-focus` / `data-fl-dim` / `data-fl-focus-active` 钩，视觉全宿主 CSS | [聚焦与调暗](../../docs/usage.md#聚焦与调暗) |
| `readOnly` | `readOnly` prop 或 `controller.setReadOnly(true)` / `isReadOnly()`；保留看/选/缩放/平移/宿主右键菜单，锁死一切用户发起的图写入 | [只读姿态](../../docs/usage.md#只读姿态) |
| `nodeComponents` | `nodeComponents={{ frame: FrameContent, grid: GridContent }}`；content 档节点标题条以下整块交宿主组件（props `{ id, typeId, data, selected, width, height }`） | [富内容节点](../../docs/usage.md#富内容节点) |

观察窗常用组合：`cull` + `lod={{ selectionFull: false }}` + `readOnly` + `lift` + `focus`；历史灌入不传 `{ animate }`（0ms 瞬现），新事件 `applyExternal(changes, { animate: true })`，镜头 `controller.animate({ to: { kind: 'ids', ids } })`。`stackNodes` 在只读下按程序化写面放行（宿主的手不受只读管）。

## 如何 vendor

- **dist 四件（推荐）**：拷 `dist/index.js`、`dist/kernel.js`、`dist/svelte.js`、`dist/tokens.css` 到宿主 vendor 目录；`svelte` 说明符保持 external（宿主自供 peer `svelte ^5`）；`dist/svelte.js` 内部只相对引用 `./kernel.js`，四件同拷即闭合。纯浏览器 ESM，宿主构建管线零 Svelte 编译知识；`dist/kernel.js` 零 import。重建=`npm run dist:build`（只在版本 bump 时）。
- **源码消费**：`exports` 源码四键 → `src` 树；`.svelte` 组件与 `.svelte.ts` runes 模块必须过 Svelte 编译器（`compile` / `compileModule` 双轨 esbuild 样例见 [`docs/usage.md`「dist 入口与源码消费」](../../docs/usage.md#dist-入口与源码消费)）。TS 类型只能走源码键（v1 dist 不带 `.d.ts`）。
- tokens：dist 路引 `<flowloom>/dist/tokens.css`（源码路 `src/svelte/tokens.css`）；主题属性挂 `<html data-fl-theme="dark|light">`。

## 观察窗 demo

- `playground/observation.html`（`npm run play` → `http://localhost:5199/observation.html`；枢纽 `playground/hub.html`）。假 manifest 流走完构想 v2：抽帧 → 帧图片 → 网格视图 → 结果节点；只读 + 聚焦 + 镜头 + 剔除 + 低配 + 抬升同场。
- 取证句柄 `window.flObservation`：`assertions.summary()`、`probes.cullRoundTrip()` / `readOnlyProbe()` / `liftCycle()`、读数快照与 controller 引用。
- 相关压力页：`playground/cull.html`、`playground/lod.html`、`playground/content-nodes.html`。

## G1–G9 答案索引（回 agent-labeling 08 号票）

**G1 是用户裁定，不是库推断**：树归宿主。flowloom 不建树、不加 lane、不认「列」；父子关系由 agent-labeling 按「同原图 + crop 包含 + 时间序」推导后经 `applyExternal` 喂入（agent-labeling 02 号票 schema 不动）。库只提供坐标原语（`below`/`stackNodes`）与呈现原语。

| G | 上游问题 | 落点 | 机制 / 交接 |
|---|---|---|---|
| G1 | 树的边从哪来 | **宿主（用户拍板）** | 宿主 sidecar 推导父子；`below`/`stackNodes` 只码位、不建语义；不要等库加 lane |
| G2 | 一次调用的多个视图 | **宿主** | 宿主算同列扇出坐标，`applyExternal` + `below` 落位；库不量列宽、不做列间碰撞 |
| G3 | 结果节点 | **宿主** | 宿主把 `update` 落库后的现状图作为独立节点经 `applyExternal` 加入；预览走 `nodeComponents` 内容组件 |
| G4 | 两类图片节点 | **宿主 + 库原语** | 同一 typeId 的内容组件按 `data` 切原图/网格两形态（`chrome:'content'`）；库不做 typeId 分裂 |
| G5 | 箭头语义（两端跳） | **宿主** | 左右跳转按钮/面包屑住宿主卫星 UI；库给 `focus` + `controller.animate` 组合（抬升查看是唯一进库的卫星件，用户裁定） |
| G6 | 多 session | **宿主** | v0.1 单 session 单树；多 session 各自开画布实例（一画布一 controller） |
| G7 | 「从这里开始看」 | **宿主** | 同页切换 + 面包屑宿主自绘；子图导航 / `navigateTo` / `enterSubgraph` / `fitView` 是库原语 |
| G8 | 空回合 | **宿主** | `nodeStates` 落 `data-fl-state-*` + 宿主 CSS 灰显；库零内建视觉 |
| G9 | 冷启动与实时 | **库 API** | 历史不传 `{ animate }` = 0ms 瞬现；新事件 `applyExternal(changes, { animate: true })`；总开关 `animation.mode:'none'`；剔除重挂恒 0ms 不误播 |
